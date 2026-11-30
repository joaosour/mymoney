// Troca/empréstimo e carteira, na tela de detalhes do registro:
// - "Troca/empréstimo": o registro sai das análises (gastos, receitas, gráficos), mas continua
//   nas listas e no saldo. A saída pode ser vinculada à volta (e vice-versa).
// - Carteira: o Pix que virou dinheiro na mão entra na conta "Carteira (dinheiro)"; o depósito
//   de volta numa conta sai da carteira. Os dois lados ficam vinculados.
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftRightIcon, BanknoteIcon, Link2Icon, SearchIcon, UnlinkIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { useContas } from "@/lib/api-lancamentos"
import { useCartoes } from "@/lib/api"
import { tipoDaTransacao } from "@/components/mapa/LocalTransacao"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { comHora, temColunaTroca } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { ehEntrada, nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/** Entra dinheiro? (receita, transferência recebida, estorno do cartão) */
const entra = (t: Pick<Transacao, "natureza">) => ehEntrada(t.natureza) || t.natureza === "estorno"

/** A conta "Carteira (dinheiro)" (pelo banco "dinheiro" ou pelo nome) */
export function acharCarteira(contas: Conta[] | undefined) {
  return contas?.find((c) => c.banco === "dinheiro" || /carteira|dinheiro/i.test(c.nome))
}

type Vinculado = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "natureza" | "conta_id" | "cartao_id">

function useVinculados(vinculoId: string | null) {
  return useQuery({
    queryKey: ["lancamentos", "vinculo", vinculoId],
    enabled: !!vinculoId && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, natureza, conta_id, cartao_id")
        .eq("vinculo_id", vinculoId!)
      if (error) throw new Error(error.message)
      return (data ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as Vinculado[]
    },
  })
}

export function TrocaRegistro({ item }: { item: Transacao }) {
  const qc = useQueryClient()
  const contas = useContas()
  const [troca, setTroca] = useState(!!item.troca)
  const [vinculando, setVinculando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  // O vínculo muda nesta tela (vincular/desvincular): guarda aqui em vez de usar o do registro aberto
  const [vinculoId, setVinculoId] = useState<string | null>(item.vinculo_id ?? null)
  const vinculados = useVinculados(vinculoId)
  const carteira = acharCarteira(contas.data)
  const naCarteira = !!carteira && item.conta_id === carteira.id

  if (!temColunaTroca())
    return (
      <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
        <ArrowLeftRightIcon className="mr-1 inline size-3.5" />
        Para marcar trocas/empréstimos e usar a carteira, rode no Supabase a migração 20261201000300_trocas.sql.
      </p>
    )

  async function atualizar(promessa: () => Promise<void>, ok: string) {
    setOcupado(true)
    try {
      const marco = await marcoSeguro()
      await promessa()
      recarregarTudo()
      await qc.invalidateQueries({ queryKey: ["lancamentos", "vinculo"] })
      avisarComDesfazer(ok, marco)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setOcupado(false)
    }
  }

  const marcarTroca = (v: boolean) => {
    setTroca(v)
    void atualizar(async () => {
      const { error } = await supabase!.from("transacoes").update({ troca: v }).eq("id", item.id)
      if (error) throw new Error(error.message)
    }, v ? "Marcado como troca: fora das análises" : "Voltou para as análises")
  }

  const desvincular = () =>
    atualizar(async () => {
      const { error } = await supabase!.from("transacoes").update({ vinculo_id: null }).eq("vinculo_id", vinculoId!)
      if (error) throw new Error(error.message)
      setVinculoId(null)
    }, "Vínculo desfeito")

  const outros = (vinculados.data ?? []).filter((t) => t.id !== item.id)
  // Saídas e voltas do grupo: quanto ainda falta voltar (ou devolver)
  const grupo = [item, ...outros]
  const saiu = grupo.filter((t) => !entra(t)).reduce((a, t) => a + t.valor, 0)
  const voltou = grupo.filter((t) => entra(t)).reduce((a, t) => a + t.valor, 0)
  const falta = Math.round((saiu - voltou) * 100) / 100

  /** Pix → dinheiro na carteira (ou depósito do dinheiro numa conta) */
  async function carteiraMovimento(sentido: "para-carteira" | "da-carteira") {
    if (!supabase || !item.conta_id) return
    await atualizar(async () => {
      let alvo = carteira
      if (!alvo) {
        // Primeira vez: cria a conta "Carteira (dinheiro)" com saldo zero antes deste registro
        const { data, error } = await supabase!
          .from("contas")
          .insert({
            nome: "Carteira (dinheiro)",
            banco: "dinheiro",
            tipo: "corrente",
            saldo_inicial: 0,
            data_saldo_inicial: somarDias(item.data, -1),
            entidade_padrao: "pessoal",
          })
          .select("*")
          .single()
        if (error) throw new Error(error.message)
        alvo = data as Conta
      }
      const vinculo = vinculoId ?? crypto.randomUUID()
      const paraCarteira = sentido === "para-carteira"
      const r1 = await supabase!
        .from("transacoes")
        .update({ natureza: paraCarteira ? "transferencia_saida" : "transferencia_entrada", vinculo_id: vinculo, categoria_id: null })
        .eq("id", item.id)
      if (r1.error) throw new Error(r1.error.message)
      const r2 = await supabase!.from("transacoes").insert(
        comHora(
          {
            natureza: paraCarteira ? "transferencia_entrada" : "transferencia_saida",
            descricao: paraCarteira ? `Dinheiro de: ${nomeDe(item)}` : `Depositado: ${nomeDe(item)}`,
            valor: item.valor,
            data: item.data,
            status: item.data > hojeISO() ? "pendente" : "pago",
            conta_id: alvo.id,
            entidade: item.entidade,
            etiquetas: [],
            vinculo_id: vinculo,
          },
          item.hora ?? null,
        ),
      )
      if (r2.error) throw new Error(r2.error.message)
      setVinculoId(vinculo)
    }, sentido === "para-carteira" ? "Dinheiro na carteira registrado" : "Depósito: saiu da carteira")
  }

  const contaDoItem = contas.data?.find((c) => c.id === item.conta_id)
  return (
    <section className="grid min-w-0 gap-2 overflow-hidden rounded-xl border p-3">
      <label className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span className="min-w-0 flex-1">
          <ArrowLeftRightIcon className="mr-1.5 inline size-4 text-sky-300" />
          Troca / empréstimo
          <span className="block text-xs break-words text-muted-foreground">Não entra em gastos, receitas e gráficos. Continua no saldo e nas listas.</span>
        </span>
        <Switch className="shrink-0" checked={troca} disabled={ocupado} onCheckedChange={marcarTroca} />
      </label>

      {(troca || vinculoId) && (
        <div className="grid gap-1.5 border-t pt-2">
          <p className="text-xs font-medium text-muted-foreground">{entra(item) ? "Origem (o que saiu antes)" : "Volta (o que entrou depois)"}</p>
          {outros.length > 0 ? (
            <>
              <ul className="grid gap-1">
                {outros.map((t) => (
                  <li key={t.id} className="flex items-start gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                    <Link2Icon className="size-3.5 shrink-0 text-sky-300" />
                    <span className="min-w-0 flex-1 leading-snug break-words">{nomeDe(t)}</span>
                    <span className="shrink-0 text-muted-foreground">{dataCurta(t.data)}</span>
                    <span className={cn("shrink-0 font-medium tabular-nums", entra(t) ? "text-emerald-400" : "text-rose-400")}>
                      {entra(t) ? "+" : "−"}
                      {formatarMoeda(t.valor)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={cn("text-xs", Math.abs(falta) < 0.005 ? "text-emerald-400" : "text-amber-300")}>
                {Math.abs(falta) < 0.005
                  ? "Fechado: o que saiu já voltou."
                  : falta > 0
                    ? `Falta voltar ${formatarMoeda(falta)}`
                    : `Voltou ${formatarMoeda(-falta)} a mais`}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setVinculando(true)}>
                  <Link2Icon /> Vincular mais
                </Button>
                <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => void desvincular()}>
                  <UnlinkIcon /> Desvincular
                </Button>
              </div>
            </>
          ) : (
            <Button size="sm" variant="outline" className="h-auto max-w-full justify-self-start py-1.5 text-left whitespace-normal" disabled={ocupado} onClick={() => setVinculando(true)}>
              <Link2Icon /> {entra(item) ? "Vincular ao que saiu…" : "Vincular à volta…"}
            </Button>
          )}
        </div>
      )}

      {/* Carteira (só lançamentos de conta, fora da própria carteira) */}
      {item.conta_id && !naCarteira && !item.cartao_id && (
        <div className="grid gap-1.5 border-t pt-2">
          <p className="text-xs font-medium text-muted-foreground">
            <BanknoteIcon className="mr-1 inline size-3.5" /> Dinheiro em espécie
          </p>
          {!entra(item) ? (
            <Button size="sm" variant="outline" className="h-auto max-w-full justify-self-start py-1.5 text-left whitespace-normal" disabled={ocupado} onClick={() => void carteiraMovimento("para-carteira")}>
              Virou dinheiro na carteira
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="h-auto max-w-full justify-self-start py-1.5 text-left whitespace-normal" disabled={ocupado} onClick={() => void carteiraMovimento("da-carteira")}>
              Veio da carteira (depósito em {contaDoItem?.nome ?? "conta"})
            </Button>
          )}
          <p className="text-[11px] break-words text-muted-foreground">
            Vira transferência com a conta “Carteira (dinheiro)”{carteira ? "" : ", criada na primeira vez"}. Lance nela o que gastar em dinheiro.
          </p>
        </div>
      )}

      {vinculando && <VincularDialog item={{ ...item, vinculo_id: vinculoId }} onFechar={() => setVinculando(false)} onVincular={(ids) => void vincular(ids)} />}
    </section>
  )

  async function vincular(ids: string[]) {
    setVinculando(false)
    await atualizar(async () => {
      const vinculo = vinculoId ?? crypto.randomUUID()
      const { error } = await supabase!
        .from("transacoes")
        .update({ vinculo_id: vinculo, troca: true })
        .in("id", [item.id, ...ids])
      if (error) throw new Error(error.message)
      setTroca(true)
      setVinculoId(vinculo)
    }, ids.length > 1 ? `${ids.length} registros vinculados` : "Registros vinculados")
  }
}

/** Escolher os registros do outro lado (volta de uma saída, ou origem de uma entrada) */
function VincularDialog({ item, onFechar, onVincular }: { item: Transacao; onFechar: () => void; onVincular: (ids: string[]) => void }) {
  const [busca, setBusca] = useState("")
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const procurarEntradas = !entra(item)
  const candidatos = useQuery({
    queryKey: ["lancamentos", "candidatos-vinculo", item.id],
    enabled: !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, natureza, conta_id, cartao_id, vinculo_id")
        .in("natureza", procurarEntradas ? ["receita", "transferencia_entrada", "estorno"] : ["despesa", "transferencia_saida"])
        .gte("data", somarDias(item.data, -120))
        .lte("data", somarDias(item.data, 120))
        .neq("id", item.id)
        .limit(400)
      if (error) throw new Error(error.message)
      return (data ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as (Vinculado & { vinculo_id: string | null })[]
    },
  })
  const contas = useContas()
  const cartoes = useCartoes()
  const origemDe = (t: Vinculado) =>
    t.cartao_id ? (cartoes.data?.find((c) => c.id === t.cartao_id)?.nome ?? "cartão") : (contas.data?.find((c) => c.id === t.conta_id)?.nome ?? "conta")
  const q = chaveNome(busca)
  const lista = (candidatos.data ?? [])
    .filter((t) => !t.vinculo_id || t.vinculo_id === item.vinculo_id)
    .filter((t) => !q || chaveNome(`${nomeDe(t)} ${t.descricao} ${t.valor.toFixed(2).replace(".", ",")}`).includes(q))
    // Mais parecidos primeiro: valor perto do deste e data perto
    .sort(
      (a, b) =>
        Math.abs(a.valor - item.valor) - Math.abs(b.valor - item.valor) ||
        Math.abs(new Date(a.data).getTime() - new Date(item.data).getTime()) - Math.abs(new Date(b.data).getTime() - new Date(item.data).getTime()),
    )
    .slice(0, 60)
  const soma = (candidatos.data ?? []).filter((t) => marcados.has(t.id)).reduce((a, t) => a + t.valor, 0)

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden sm:max-w-lg">
        <DialogHeader className="min-w-0">
          <DialogTitle>{procurarEntradas ? "O que voltou?" : "De onde saiu?"}</DialogTitle>
          <DialogDescription className="text-xs break-words">
            {nomeDe(item)} · {formatarMoeda(item.valor)}. Marque {procurarEntradas ? "a(s) entrada(s) que devolveram" : "a(s) saída(s) que originaram"} esse valor.
            Os mais parecidos aparecem primeiro.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou valor" className="pl-9" />
        </div>
        <ul className="grid max-h-80 min-w-0 gap-1 overflow-x-hidden overflow-y-auto">
          {candidatos.isLoading && <li className="text-sm text-muted-foreground">Carregando…</li>}
          {!candidatos.isLoading && lista.length === 0 && <li className="text-sm text-muted-foreground">Nada parecido por perto (±120 dias).</li>}
          {lista.map((t) => {
            const m = marcados.has(t.id)
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() =>
                    setMarcados((s) => {
                      const n = new Set(s)
                      if (n.has(t.id)) n.delete(t.id)
                      else n.add(t.id)
                      return n
                    })
                  }
                  className={cn("flex w-full min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs", m && "border-sky-500/60 bg-sky-500/10")}
                >
                  <span className="min-w-0 flex-1">
                    {/* Nome inteiro (quebra a linha em vez de cortar) */}
                    <span className="block leading-snug break-words">{nomeDe(t)}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug break-words text-muted-foreground">
                      {dataCurta(t.data)} · {tipoDaTransacao(t as Transacao)} · {origemDe(t)}
                    </span>
                  </span>
                  <span className={cn("shrink-0 font-semibold whitespace-nowrap tabular-nums", entra(t) ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(t.valor)}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={marcados.size === 0} onClick={() => onVincular([...marcados])}>
            Vincular{marcados.size ? ` (${formatarMoeda(soma)})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
