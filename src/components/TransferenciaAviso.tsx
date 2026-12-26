// Revisão do Pix entre as suas contas que chegou por aviso do banco: de onde sai, para onde vai,
// valor, dia e hora. Só grava quando você confirma, e dá para desfazer.
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftRightIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoHoraNovo, horaAceita } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useCartoes } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { abrirAviso, formularioDoAviso, marcarLancado, useAvisosBanco, voltarAvisos, type AvisoBanco } from "@/lib/avisosBanco"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta, ehDataValida, hojeISO, somarDias } from "@/lib/datas"
import { desfazerDesde, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import type { Cartao, Conta } from "@/lib/tipos"
import { avisoDoOutroLado, dadosDoAviso, linhasDaTransferencia, transferenciaQueJaExiste } from "@/lib/transferenciaAviso"
import { cn } from "@/lib/utils"

/** A outra conta usada da última vez, para já vir marcada */
const chaveUltima = (conta: string, entrada: boolean) => `mymoney:transferencia-aviso:${conta}:${entrada ? "de" : "para"}`
const ultima = (conta: string | null, entrada: boolean) => {
  try {
    return conta ? localStorage.getItem(chaveUltima(conta, entrada)) : null
  } catch {
    return null
  }
}

function EscolherConta({ rotulo, contas, valor, onEscolher }: { rotulo: string; contas: Conta[]; valor: string | null; onEscolher: (id: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label>{rotulo}</Label>
      <div className="flex flex-wrap gap-1.5">
        {contas.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={valor === c.id}
            onClick={() => onEscolher(c.id)}
            className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm text-muted-foreground", valor === c.id && "border-sky-500/60 bg-sky-500/10 text-foreground")}
          >
            <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
          </button>
        ))}
      </div>
    </div>
  )
}

export function TransferenciaAviso({ aviso, onFechar }: { aviso: AvisoBanco; onFechar: () => void }) {
  const contas = useContas()
  const cartoes = useCartoes()
  const novos = useAvisosBanco()
  if (!contas.data || !cartoes.data || novos.isLoading) return null
  return <Revisao aviso={aviso} contas={contas.data} cartoes={cartoes.data} outro={avisoDoOutroLado(aviso, novos.data ?? [])} onFechar={onFechar} />
}

function Revisao({ aviso, contas, cartoes, outro, onFechar }: { aviso: AvisoBanco; contas: Conta[]; cartoes: Cartao[]; outro?: AvisoBanco; onFechar: () => void }) {
  const qc = useQueryClient()
  const config = useConfiguracoes()
  const inicial = dadosDoAviso(aviso)
  const entrada = !!aviso.entrada
  const [minha] = useState(() => formularioDoAviso(aviso, contas, cartoes).form.conta_id)
  const [outra] = useState(() => {
    const doPar = outro ? formularioDoAviso(outro, contas, cartoes).form.conta_id : null
    const id = doPar ?? ultima(minha, entrada)
    return id !== minha && contas.some((c) => c.id === id) ? id : null
  })
  const [de, setDe] = useState(entrada ? outra : minha)
  const [para, setPara] = useState(entrada ? minha : outra)
  const [valor, setValor] = useState<number | null>(inicial.valor)
  const [data, setData] = useState(inicial.data)
  const [hora, setHora] = useState(inicial.hora)
  const [outraVez, setOutraVez] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const valido = !!de && !!para && de !== para && !!valor && valor > 0 && ehDataValida(data) && data <= hojeISO() && horaAceita(hora)

  const parecidas = useQuery({
    queryKey: ["lancamentos", "transferencia-aviso", de, para, valor, data],
    enabled: valido,
    queryFn: async () => {
      const r = await supabase!
        .from("transacoes")
        .select("id, natureza, status, conta_id, valor, data, vinculo_id")
        .in("natureza", ["transferencia_saida", "transferencia_entrada"])
        .in("conta_id", [de!, para!])
        .eq("valor", valor!)
        .gte("data", somarDias(data, -7))
        .lte("data", somarDias(data, 7))
      if (r.error) throw new Error(r.error.message)
      return (r.data ?? []).map((t) => ({ ...t, valor: Number(t.valor) }))
    },
  })
  const achada = valido && parecidas.data ? transferenciaQueJaExiste(parecidas.data, { de, para, valor, data }) : null
  const ja = outraVez && achada ? ({ tipo: "nova" } as const) : achada
  const nome = (id: string | null) => contas.find((c) => c.id === id)?.nome ?? ""

  const tirarAvisos = async (id: string) => {
    await marcarLancado(aviso.id, id)
    if (outro) await marcarLancado(outro.id, id)
  }

  async function salvar() {
    if (!supabase || !valido || !ja) return
    setSalvando(true)
    try {
      // Nos dois sentidos: o aviso do outro banco sobre este mesmo Pix pode chegar depois
      try {
        localStorage.setItem(chaveUltima(de, false), para)
        localStorage.setItem(chaveUltima(para, true), de)
      } catch {
        // sem espaço: só não vem marcada da próxima vez
      }
      if (ja.tipo === "feita") {
        await tirarAvisos(ja.ids[0])
        await qc.invalidateQueries({ queryKey: ["avisos-banco"] })
        toast.success("Aviso resolvido", { description: "A transferência já estava no extrato: nada foi lançado de novo" })
        return onFechar()
      }
      const marco = await marcoSeguro()
      let id: string
      if (ja.tipo === "prevista") {
        const r = await supabase.from("transacoes").update({ status: "pago", data, ...(hora ? { hora } : {}) }).in("id", ja.ids)
        if (r.error) throw new Error(r.error.message)
        id = ja.ids[0]
      } else {
        const vinculo = crypto.randomUUID()
        const linhas = linhasDaTransferencia({ de, para, valor, data, hora: hora || null, nome: aviso.nome, vinculo }, contas, ja.tipo === "metade" ? ja.falta : undefined)
        const r = await supabase.from("transacoes").insert(linhas).select("id")
        if (r.error) throw new Error(r.error.message)
        id = (r.data as { id: string }[])[0].id
        // O lado que já estava no extrato passa a andar junto com este
        if (ja.tipo === "metade") {
          const v = await supabase.from("transacoes").update({ vinculo_id: vinculo }).eq("id", ja.id)
          if (v.error) {
            await supabase.from("transacoes").delete().eq("id", id)
            throw new Error(v.error.message)
          }
        }
      }
      // A transferência já está salva: se o aviso não sair da lista, ela não é gravada de novo
      await tirarAvisos(id).catch(() => toast.warning("A transferência foi salva, mas o aviso continua em Pendências"))
      await recarregarTudo()
      await qc.invalidateQueries({ queryKey: ["avisos-banco"] })
      const deltas = [
        ...(ja.tipo === "metade" && ja.falta === "entrada" ? [] : [{ contaId: de, delta: -valor }]),
        ...(ja.tipo === "metade" && ja.falta === "saida" ? [] : [{ contaId: para, delta: valor }]),
      ]
      avisarFeito({
        mensagem: ja.tipo === "prevista" ? "Transferência confirmada" : "Transferência lançada",
        linhas: [`${formatarMoeda(valor)} de ${nome(de)} para ${nome(para)}`],
        deltas,
        descricaoSaldo: "Transferência entre as suas contas",
        desfazer:
          marco === null
            ? null
            : async () => {
                await desfazerDesde(marco)
                await voltarAvisos([aviso.id, ...(outro ? [outro.id] : [])])
                await qc.invalidateQueries({ queryKey: ["avisos-banco"] })
              },
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível lançar a transferência", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !salvando && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRightIcon className="size-4 text-sky-300" /> Entre as suas contas
          </DialogTitle>
          <DialogDescription>Entra no extrato das duas contas e não conta como gasto nem receita.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4">
          <EscolherConta rotulo="Sai de" contas={contas} valor={de} onEscolher={(id) => (setDe(id), id === para && setPara(null))} />
          <EscolherConta rotulo="Entra em" contas={contas} valor={para} onEscolher={(id) => (setPara(id), id === de && setDe(null))} />
          <div className="grid gap-1.5">
            <Label htmlFor="ta-valor">Valor</Label>
            <MoneyInput id="ta-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor="ta-data">Data</Label>
              <Input id="ta-data" type="date" max={hojeISO()} value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label>Hora</Label>
              <CampoHoraNovo value={hora} onChange={setHora} data={data} atalhos={false} aria-label="Hora da transferência" />
            </div>
          </div>
          {(!de || !para) && <p className="text-xs text-amber-300">Escolha {!de ? "de qual conta saiu" : "em qual conta entrou"}.</p>}
          {parecidas.error && <p className="text-xs text-destructive">Não deu para conferir se ela já está lançada: {parecidas.error.message}</p>}
          {achada && achada.tipo !== "nova" && (
            <div className="grid gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <p>
                {achada.tipo === "feita"
                  ? "Já há uma transferência igual no extrato das duas contas."
                  : achada.tipo === "metade"
                    ? `O ${nome(achada.falta === "entrada" ? de : para)} já tem este registro: só falta o lado do ${nome(achada.falta === "entrada" ? para : de)}.`
                    : `Há uma transferência igual prevista para ${dataCurta(achada.data)}: ela é confirmada, em vez de criar outra.`}
              </p>
              <label className="flex items-center gap-2 text-foreground">
                <input type="checkbox" className="size-4" checked={outraVez} onChange={(e) => setOutraVez(e.target.checked)} /> É outra: lançar uma nova
              </label>
            </div>
          )}
          <button
            type="button"
            className="min-h-8 text-xs text-sky-200"
            onClick={() => {
              onFechar()
              abrirAviso(aviso, contas, cartoes, config.data?.adicaoRapida)
            }}
          >
            Não é entre as minhas contas: lançar como {entrada ? "receita" : "despesa"}
          </button>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={salvando} onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!valido || !ja || salvando} onClick={() => void salvar()}>
            <CheckIcon /> {salvando ? "Salvando…" : ja?.tipo === "feita" ? "Já está lançada: tirar o aviso" : ja?.tipo === "prevista" ? "Confirmar" : "Lançar transferência"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
