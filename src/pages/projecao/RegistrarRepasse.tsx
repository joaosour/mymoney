// Registrar o repasse do Pessoal × Empresa como transferência entre os dois bancos: já feita (entra
// no extrato na hora) ou prevista (fica em Pendências).
// Antes de gravar mostra uma revisão (de onde, para onde, valor, data e por quê) e só grava
// quando você confirma. Depois dá para desfazer pelo aviso.
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowDownIcon, ArrowLeftRightIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoHoraNovo, horaAceita, horaDoForm } from "@/components/CampoHora"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta, dataLonga, ehDataValida, hojeISO } from "@/lib/datas"
import { avisarComDesfazer, desfazerDesde, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { saldoDaConta } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { comHora } from "@/lib/hora"
import { etiquetasDoRepasse, type Uso } from "@/lib/pessoalEmpresa"
import { supabase } from "@/lib/supabase"
import type { Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export type PedidoRepasse = { de: Uso; valor: number; data: string; motivos: string[] }

function Banco({ conta, rotulo }: { conta: Conta; rotulo: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2">
      <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="size-8 rounded-full" />
      <span className="min-w-0">
        <span className="block text-[11px] text-muted-foreground">{rotulo}</span>
        <span className="block truncate text-sm font-medium">{conta.nome}</span>
      </span>
    </div>
  )
}

export function RegistrarRepasse({ pedido, bancos, onFechar }: { pedido: PedidoRepasse; bancos: Record<Uso, Conta>; onFechar: () => void }) {
  const origem = bancos[pedido.de]
  const destino = bancos[pedido.de === "empresa" ? "pessoal" : "empresa"]
  const [valorTexto, setValorTexto] = useState(pedido.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  const valor = Math.round(Number(valorTexto.replace(/\./g, "").replace(",", ".")) * 100) / 100
  const hoje = hojeISO()
  // "agora": a transferência já foi feita (ou está sendo feita); "previsto": fica em Pendências
  const [quando, setQuando] = useState<"agora" | "previsto">("agora")
  const [dataFeita, setDataFeita] = useState(hoje)
  const [hora, setHora] = useState("")
  const agora = quando === "agora"
  const data = agora ? dataFeita : pedido.data
  const valido = Number.isFinite(valor) && valor > 0 && (!agora || (ehDataValida(dataFeita) && dataFeita <= hoje && horaAceita(hora)))
  const saldo = useQuery({
    queryKey: ["lancamentos", "saldo-na-data", origem.id, data],
    enabled: agora && ehDataValida(data),
    queryFn: () => saldoDaConta(origem, data),
  })
  const semSaldo = agora && saldo.data !== undefined && valor - saldo.data > 0.005
  const [salvando, setSalvando] = useState(false)
  const motivos = [...new Set(pedido.motivos)]

  async function confirmar() {
    if (!supabase || !valido) return
    setSalvando(true)
    try {
      const marco = await marcoSeguro()
      const vinculo = crypto.randomUUID()
      const descricao = `Repasse ${pedido.de === "empresa" ? "da empresa" : "pessoal"}: ${origem.nome} → ${destino.nome}`
      const base = {
        valor,
        data,
        status: agora ? "pago" : "pendente",
        entidade: pedido.de,
        etiquetas: etiquetasDoRepasse(pedido.data),
        descricao,
        vinculo_id: vinculo,
      }
      const { error } = await supabase.from("transacoes").insert([
        comHora({ ...base, natureza: "transferencia_saida", conta_id: origem.id }, agora ? horaDoForm(hora, data) : null),
        comHora({ ...base, natureza: "transferencia_entrada", conta_id: destino.id }, agora ? horaDoForm(hora, data) : null),
      ])
      if (error) throw new Error(error.message)
      await recarregarTudo()
      const frase = `${formatarMoeda(valor)} de ${origem.nome} para ${destino.nome}`
      if (agora)
        avisarFeito({
          mensagem: "Repasse lançado no extrato",
          linhas: [`${frase} em ${dataCurta(data)}`],
          deltas: [
            { contaId: origem.id, delta: -valor },
            { contaId: destino.id, delta: valor },
          ],
          descricaoSaldo: descricao,
          desfazer: marco === null ? null : () => desfazerDesde(marco),
        })
      else avisarComDesfazer("Repasse previsto", marco, `${frase} em ${dataLonga(data)} (em Pendências)`)
      onFechar()
    } catch (e) {
      toast.error("Não foi possível registrar o repasse", { description: (e as Error).message })
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !salvando && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRightIcon className="size-4 text-sky-300" /> Revisar repasse
          </DialogTitle>
          <DialogDescription>Confira antes de registrar. {agora ? "A transferência entra no extrato dos dois bancos, já concluída." : "A transferência fica em Pendências até você confirmar."}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-1.5">
          <Banco conta={origem} rotulo={`Sai de (${pedido.de === "empresa" ? "empresa" : "pessoal"})`} />
          <div className="flex justify-center text-muted-foreground">
            <ArrowDownIcon className="size-4" />
          </div>
          <Banco conta={destino} rotulo="Entra em" />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["agora", "Lançar agora", "Já fiz a transferência"],
              ["previsto", "Deixar previsto", `Para ${dataCurta(pedido.data)}, em Pendências`],
            ] as const
          ).map(([v, titulo, texto]) => (
            <button
              key={v}
              type="button"
              aria-pressed={quando === v}
              onClick={() => setQuando(v)}
              className={cn("rounded-lg border px-3 py-2 text-left", quando === v ? "border-sky-500/60 bg-sky-500/10" : "text-muted-foreground")}
            >
              <span className="block text-sm font-medium">{titulo}</span>
              <span className="block text-[11px] text-muted-foreground">{texto}</span>
            </button>
          ))}
        </div>

        <dl className="grid gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Valor</dt>
            <dd>
              <Input inputMode="decimal" className="h-8 w-32 text-right tabular-nums" value={valorTexto} onChange={(e) => setValorTexto(e.target.value)} aria-label="Valor do repasse" />
            </dd>
          </div>
          {valido && Math.abs(valor - pedido.valor) > 0.005 && (
            <p className="text-right text-[11px] text-amber-300">Calculado: {formatarMoeda(pedido.valor)}. O que faltar continua como repasse sugerido.</p>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Data</dt>
            <dd className="text-right">
              {agora ? <Input type="date" max={hoje} className="h-8 w-40" value={dataFeita} onChange={(e) => setDataFeita(e.target.value)} aria-label="Data do repasse" /> : dataLonga(pedido.data)}
            </dd>
          </div>
          {agora && (
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Hora</dt>
              <dd>
                <CampoHoraNovo value={hora} onChange={setHora} data={dataFeita} atalhos={false} className="h-8 w-40" aria-label="Hora do repasse" />
              </dd>
            </div>
          )}
          {semSaldo && (
            <p className="text-right text-[11px] text-amber-300">
              O {origem.nome} tinha {formatarMoeda(saldo.data!)} em {dataCurta(data)}: vai ficar negativo.
            </p>
          )}
          {motivos.length > 0 && (
            <div className="grid gap-1 border-t pt-2">
              <dt className="text-muted-foreground">Por quê</dt>
              <dd className="text-xs break-words">
                Parte {pedido.de === "empresa" ? "da empresa" : "pessoal"} paga pelo {destino.nome}: {motivos.join(", ")}
              </dd>
            </div>
          )}
        </dl>

        <DialogFooter>
          <Button variant="outline" disabled={salvando} onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!valido || salvando} onClick={() => void confirmar()}>
            <CheckIcon /> {salvando ? "Registrando…" : agora ? "Lançar no extrato" : "Deixar previsto"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
