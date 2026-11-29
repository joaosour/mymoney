// Situação de pagamento da fatura (paga ou não) e as ações: pagar (cria o lançamento
// na conta) ou vincular um lançamento que já existe (ex.: importado do extrato).
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2Icon, ChevronDownIcon, CircleAlertIcon, ClockIcon, Link2Icon, Undo2Icon, WalletIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { PainelTransacoes } from "@/components/transacoes"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { normalizar, SELECT_COM_FATURA } from "@/lib/api-movimentos"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, dataDentroDaFatura, ehDataValida, hojeISO, nomeMes, somarDias, somarMeses } from "@/lib/datas"
import { estadoDaFatura, TOLERANCIA_PAGAMENTO } from "@/lib/composicao"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Cartao, type FaturaResumo, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
const r2 = (v: number) => Math.round(v * 100) / 100

function useInvalidar() {
  const qc = useQueryClient()
  return () =>
    Promise.all(["fatura", "faturas-a-pagar", "lancamentos", "pagamentos"].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

/** Lançamentos de conta que pagaram esta fatura. */
function usePagamentos(faturaId: string | undefined) {
  return useQuery({
    queryKey: ["pagamentos", faturaId],
    enabled: !!faturaId,
    queryFn: async () => {
      const { data, error } = await db()
        .from("transacoes")
        .select("*, categoria:categorias(id, nome)")
        .eq("fatura_paga_id", faturaId!)
        .order("data")
      if (error) throw new Error(error.message)
      return (data ?? []).map((t) => ({ ...t, valor: Number(t.valor), etiquetas: t.etiquetas ?? [] })) as Transacao[]
    },
  })
}

/** Saídas de conta perto do vencimento que podem ser o pagamento (ainda sem fatura vinculada). */
function useCandidatos(fatura: FaturaResumo, ativo: boolean) {
  return useQuery({
    queryKey: ["pagamentos", "candidatos", fatura.id],
    enabled: ativo,
    queryFn: async () => {
      const { data, error } = await db()
        .from("transacoes")
        .select("*, categoria:categorias(id, nome)")
        .not("conta_id", "is", null)
        .is("fatura_paga_id", null)
        .in("natureza", ["despesa", "pagamento_fatura"])
        .gte("data", somarDias(fatura.data_fechamento, -5))
        .lte("data", somarDias(fatura.data_vencimento, 15))
        .order("data")
      if (error) throw new Error(error.message)
      const restante = fatura.total_fatura - fatura.total_pago
      return ((data ?? []).map((t) => ({ ...t, valor: Number(t.valor), etiquetas: t.etiquetas ?? [] })) as Transacao[]).sort(
        // Valor mais parecido com o que falta pagar primeiro
        (a, b) => Math.abs(a.valor - restante) - Math.abs(b.valor - restante),
      )
    },
  })
}

/** "Pix enviado · Fulano de Tal" → tipo "Pix enviado" e detalhe "Fulano de Tal". Nome personalizado vira o tipo. */
function partesDaDescricao(t: Transacao) {
  if (t.apelido) return { tipo: t.apelido, detalhe: t.descricao }
  const [tipo, ...resto] = t.descricao.split(" · ")
  return { tipo, detalhe: resto.join(" · ") }
}

/** Registros da mesma conta perto do pagamento (para abrir a lista rolada até ele). */
function useExtratoPerto(t: Transacao | null) {
  return useQuery({
    queryKey: ["lancamentos", "perto", t?.id],
    enabled: !!t?.conta_id,
    queryFn: async () => {
      const { data, error } = await db()
        .from("transacoes")
        .select(SELECT_COM_FATURA)
        .eq("conta_id", t!.conta_id!)
        .gte("data", somarDias(t!.data, -10))
        .lte("data", somarDias(t!.data, 10))
        .order("data")
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar)
    },
  })
}

/** Marca a fatura como paga (ou não) conforme o total pago. */
async function atualizarSituacao(fatura: FaturaResumo, pagoAgora: number) {
  const paga = fatura.total_fatura > 0 && pagoAgora > 0 && pagoAgora >= fatura.total_fatura - TOLERANCIA_PAGAMENTO
  const status = paga ? "paga" : hojeISO() >= fatura.data_fechamento ? "fechada" : "aberta"
  const r = await db().from("faturas").update({ status }).eq("id", fatura.id)
  if (r.error) throw new Error(r.error.message)
}

export function PagamentoFatura({ fatura, cartao }: { fatura: FaturaResumo; cartao: Cartao }) {
  const pagamentos = usePagamentos(fatura.id)
  const invalidar = useInvalidar()
  const [pagando, setPagando] = useState(false)
  const [vinculando, setVinculando] = useState(false)
  const [desvinculando, setDesvinculando] = useState<Transacao | null>(null)
  const [vendoPagamento, setVendoPagamento] = useState<Transacao | null>(null)
  // Ações (pagar, vincular, desvincular...) ficam recolhidas atrás de uma seta
  const [acoesAbertas, setAcoesAbertas] = useState(false)
  const extratoDoPagamento = useExtratoPerto(vendoPagamento)
  const hoje = hojeISO()
  const restante = r2(fatura.total_fatura - fatura.total_pago)
  const estado = estadoDaFatura(fatura, hoje)
  // Pago com diferença pequena (ex.: R$ 0,05 que o banco credita na fatura seguinte)
  const diferenca = estado === "paga" && fatura.total_pago > 0 && restante > 0.005 ? restante : 0
  const parcial = estado !== "paga" && fatura.total_pago > 0

  const desfazer = useMutation({
    mutationFn: async (t: Transacao) => {
      // Lançamento criado aqui volta a ser uma despesa comum (dá para excluir depois, se quiser)
      const r = await db().from("transacoes").update({ natureza: "despesa", fatura_paga_id: null }).eq("id", t.id)
      if (r.error) throw new Error(r.error.message)
      await atualizarSituacao(fatura, fatura.total_pago - t.valor)
    },
    onSuccess: invalidar,
  })

  // Lança a diferença como crédito na fatura seguinte (como o banco faz)
  const creditar = useMutation({
    mutationFn: async () => {
      const r = await db()
        .from("transacoes")
        .insert({
          natureza: "estorno",
          descricao: `Diferença do pagamento da fatura de ${nomeMes(fatura.competencia)}`,
          valor: diferenca,
          data: fatura.data_vencimento,
          data_processamento: dataDentroDaFatura(somarMeses(fatura.competencia, 1), cartao.dia_fechamento),
          cartao_id: cartao.id,
          entidade: "pessoal",
          status: "pago",
        })
      if (r.error) throw new Error(r.error.message)
      const r2_ = await db().from("faturas").update({ status: "paga" }).eq("id", fatura.id)
      if (r2_.error) throw new Error(r2_.error.message)
    },
    onSuccess: invalidar,
  })

  if (fatura.total_fatura <= 0 && (pagamentos.data?.length ?? 0) === 0) return null

  const visual = {
    paga: { icone: CheckCircle2Icon, cor: "text-emerald-400", caixa: "border-emerald-500/30 bg-emerald-500/5", titulo: "Paga" },
    aberta: { icone: ClockIcon, cor: "text-sky-400", caixa: "border-sky-500/25 bg-sky-500/5", titulo: "Em aberto" },
    fechada: { icone: CircleAlertIcon, cor: "text-amber-400", caixa: "border-amber-500/30 bg-amber-500/5", titulo: "Fechada" },
    vencida: { icone: CircleAlertIcon, cor: "text-rose-400", caixa: "border-rose-500/40 bg-rose-500/5", titulo: "Vencida" },
  }[estado]
  const Icone = visual.icone
  const ultimoPagamento = pagamentos.data?.[pagamentos.data.length - 1]

  const subtitulo =
    estado === "paga"
      ? `${formatarMoeda(fatura.total_pago)} pago${ultimoPagamento ? ` em ${dataCurta(ultimoPagamento.data)}` : ""}${
          diferenca ? ` · diferença de ${formatarMoeda(diferenca)} compensada na fatura seguinte` : ""
        }`
      : estado === "aberta"
        ? `Fecha ${dataCurta(fatura.data_fechamento)} · vence ${dataCurta(fatura.data_vencimento)}`
        : parcial
          ? `Pago ${formatarMoeda(fatura.total_pago)} de ${formatarMoeda(fatura.total_fatura)} · ainda faltam ${formatarMoeda(restante)}`
          : estado === "fechada"
            ? `${formatarMoeda(fatura.total_fatura)} a pagar até ${dataCurta(fatura.data_vencimento)}`
            : `Venceu em ${dataCurta(fatura.data_vencimento)} · ${formatarMoeda(restante)} não pago`

  return (
    <div className={cn("mx-3 mb-3 grid min-w-0 grid-cols-1 rounded-xl border", visual.caixa)}>
      {/* Linha de situação; a seta mostra/esconde as ações */}
      <button
        type="button"
        onClick={() => setAcoesAbertas((v) => !v)}
        aria-expanded={acoesAbertas}
        className="flex min-w-0 items-center gap-2 px-3 py-2.5 text-left"
      >
        <Icone className={cn("size-5 shrink-0", visual.cor)} />
        <span className="min-w-0 flex-1">
          <span className={cn("block text-sm font-medium", visual.cor)}>
            {visual.titulo}
            {parcial && " · paga em parte"}
          </span>
          <span className="block text-xs text-muted-foreground">{subtitulo}</span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-muted-foreground">
          {acoesAbertas ? "Fechar" : "Ações"}
          <ChevronDownIcon className={cn("size-4 transition-transform", acoesAbertas && "rotate-180")} />
        </span>
      </button>

      {acoesAbertas && (
        <div className="grid min-w-0 grid-cols-1 gap-2 border-t px-3 py-2.5">
          {estado !== "paga" && (
            <div className="flex min-w-0 gap-1.5">
              {/* Vincular ocupa o espaço que sobrar; Pagar fica compacto */}
              <Button size="sm" variant="outline" className="min-w-0 flex-1" onClick={() => setVinculando(true)}>
                <Link2Icon /> <span className="truncate">Vincular pagamento</span>
              </Button>
              <Button size="sm" className="shrink-0" onClick={() => setPagando(true)}>
                <WalletIcon /> Pagar
              </Button>
            </div>
          )}

          {diferenca > 0 && (
            <div className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-2 text-xs">
              <span className="min-w-0 flex-1 text-muted-foreground">
                Pagou {formatarMoeda(diferenca)} a menos? Os bancos costumam devolver como crédito na fatura seguinte.
              </span>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                disabled={creditar.isPending}
                onClick={() =>
                  creditar
                    .mutateAsync()
                    .then(() => toast.success("Crédito lançado na fatura seguinte"))
                    .catch((e: Error) => toast.error("Não foi possível lançar", { description: e.message }))
                }
              >
                Lançar crédito
              </Button>
            </div>
          )}

          {pagamentos.isLoading ? (
            <Skeleton className="h-8" />
          ) : (pagamentos.data?.length ?? 0) === 0 ? (
            estado === "paga" && <p className="text-xs text-muted-foreground">Marcada como paga, sem pagamento vinculado.</p>
          ) : (
            <ul className="grid min-w-0 grid-cols-1 gap-1">
              <li className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Pagamentos</li>
              {pagamentos.data!.map((t) => (
                <li key={t.id} className="flex min-w-0 items-center gap-1">
                  {/* Tocar abre o extrato da conta já rolado até este pagamento */}
                  <button
                    type="button"
                    onClick={() => setVendoPagamento(t)}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left text-xs transition-colors hover:bg-muted/50"
                  >
                    <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{dataCurta(t.data)}</span>
                    <span className="min-w-0 flex-1 truncate">{nomeDe(t)}</span>
                    <span className="shrink-0 tabular-nums">{formatarMoeda(t.valor)}</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0"
                    aria-label="Desvincular este pagamento"
                    title="Desvincular este pagamento"
                    disabled={desfazer.isPending}
                    onClick={() => setDesvinculando(t)}
                  >
                    <Undo2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <AlertDialog open={!!desvinculando} onOpenChange={(o) => !o && setDesvinculando(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desvincular este pagamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {desvinculando && `${nomeDe(desvinculando)} · ${formatarMoeda(desvinculando.valor)} em ${dataCurta(desvinculando.data)}. `}
              Ele deixa de pagar a fatura {fatura.cartao_nome} de {nomeMes(fatura.competencia)} e continua na conta como uma despesa
              comum.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const t = desvinculando
                setDesvinculando(null)
                if (!t) return
                desfazer
                  .mutateAsync(t)
                  .then(() => toast.success("Pagamento desvinculado", { description: "O lançamento continua na conta como despesa." }))
                  .catch((e: Error) => toast.error("Não foi possível desfazer", { description: e.message }))
              }}
            >
              Desvincular
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PainelTransacoes
        conteudo={
          vendoPagamento
            ? {
                titulo: "Pagamento da fatura",
                subtitulo: `Extrato da conta perto de ${dataCurta(vendoPagamento.data)}`,
                explicacao: <>O pagamento está destacado. Toque em qualquer registro para ver ou editar.</>,
                itens: extratoDoPagamento.data ?? [],
                carregando: extratoDoPagamento.isLoading,
                destaque: vendoPagamento.id,
              }
            : null
        }
        onFechar={() => setVendoPagamento(null)}
      />

      <PagarDialog aberto={pagando} fatura={fatura} cartao={cartao} restante={restante} onFechar={() => setPagando(false)} />
      <VincularDialog aberto={vinculando} fatura={fatura} restante={restante} onFechar={() => setVinculando(false)} />
    </div>
  )
}

// ---------------------------------------------------------------------------

export function PagarDialog({
  aberto,
  fatura,
  cartao,
  restante,
  onFechar,
}: {
  aberto: boolean
  fatura: FaturaResumo
  cartao: Cartao
  restante: number
  onFechar: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        {aberto && <PagarForm fatura={fatura} cartao={cartao} restante={restante} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function PagarForm({ fatura, cartao, restante, onFechar }: { fatura: FaturaResumo; cartao: Cartao; restante: number; onFechar: () => void }) {
  const contas = useContas()
  const invalidar = useInvalidar()
  const [contaId, setContaId] = useState(cartao.conta_pagamento_id ?? contas.data?.[0]?.id ?? "")
  const [valor, setValor] = useState<number | null>(restante)
  const hoje = hojeISO()
  const [data, setData] = useState(hoje < fatura.data_vencimento ? hoje : fatura.data_vencimento)
  const valido = !!contaId && !!valor && valor > 0 && ehDataValida(data)

  const pagar = useMutation({
    mutationFn: async () => {
      const r = await db().from("transacoes").insert({
        natureza: "pagamento_fatura",
        descricao: `Fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)})`,
        valor,
        data,
        status: "pago",
        conta_id: contaId,
        fatura_paga_id: fatura.id,
        entidade: "pessoal",
      })
      if (r.error) throw new Error(r.error.message)
      await atualizarSituacao(fatura, fatura.total_pago + valor!)
    },
    onSuccess: invalidar,
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pagar fatura</DialogTitle>
        <DialogDescription>
          {fatura.cartao_nome} · {nomeMes(fatura.competencia)} · {fatura.total_pago > 0 ? "faltam" : "valor"} {formatarMoeda(restante)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label>Pago com a conta</Label>
          <Select value={contaId} onValueChange={setContaId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha a conta" />
            </SelectTrigger>
            <SelectContent>
              {contas.data?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <BancoLogo banco={c.banco} tamanho="sm" className="size-5" /> {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="pf-valor">Valor</Label>
            <MoneyInput id="pf-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="pf-data">Data</Label>
            <Input id="pf-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          Cria uma saída na conta (“pagamento de fatura”). Ela não conta como gasto, para não somar duas vezes com as compras.
        </p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={!valido || pagar.isPending}
          onClick={() =>
            pagar
              .mutateAsync()
              .then(() => {
                toast.success(valor! >= restante - 0.005 ? "Fatura paga" : "Pagamento parcial registrado")
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível pagar", { description: e.message }))
          }
        >
          {pagar.isPending ? "Salvando..." : "Registrar pagamento"}
        </Button>
      </DialogFooter>
    </>
  )
}

function VincularDialog({
  aberto,
  fatura,
  restante,
  onFechar,
}: {
  aberto: boolean
  fatura: FaturaResumo
  restante: number
  onFechar: () => void
}) {
  const candidatos = useCandidatos(fatura, aberto)
  const contas = useContas()
  const [confirmando, setConfirmando] = useState<Transacao | null>(null)
  const invalidar = useInvalidar()
  const vincular = useMutation({
    mutationFn: async (t: Transacao) => {
      const r = await db()
        .from("transacoes")
        .update({ natureza: "pagamento_fatura", fatura_paga_id: fatura.id, categoria_id: null })
        .eq("id", t.id)
      if (r.error) throw new Error(r.error.message)
      await atualizarSituacao(fatura, fatura.total_pago + t.valor)
    },
    onSuccess: invalidar,
  })

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-tela overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Vincular pagamento</DialogTitle>
          <DialogDescription>
            Escolha a saída da conta que pagou a fatura {fatura.cartao_nome} de {nomeMes(fatura.competencia)} ({fatura.total_pago > 0 ? "faltam" : "valor"} {formatarMoeda(restante)}).
            Ela vira “pagamento de fatura” e deixa de contar como gasto.
          </DialogDescription>
        </DialogHeader>
        {candidatos.isLoading ? (
          <Skeleton className="h-32" />
        ) : (candidatos.data?.length ?? 0) === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nenhuma saída de conta entre {dataCurta(somarDias(fatura.data_fechamento, -5))} e {dataCurta(somarDias(fatura.data_vencimento, 15))}.
          </p>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-1.5">
            {candidatos.data!.map((t) => {
              const conta = contas.data?.find((c) => c.id === t.conta_id)
              const exato = Math.abs(t.valor - restante) < 0.01
              const { tipo, detalhe } = partesDaDescricao(t)
              return (
                <li key={t.id} className="min-w-0">
                  <button
                    type="button"
                    disabled={vincular.isPending}
                    onClick={() => setConfirmando(t)}
                    className={cn(
                      "grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50",
                      exato && "border-emerald-500/40",
                    )}
                  >
                    <BancoLogo banco={conta?.banco} tamanho="sm" className="size-7" />
                    {/* Linha 1: tipo (Pix enviado, Débito...); linha 2: para quem, pequeno e com reticências */}
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{tipo}</span>
                      {detalhe && <span className="block truncate text-xs text-muted-foreground">{detalhe}</span>}
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {dataCurta(t.data)} · {conta?.nome}
                        {exato && <span className="text-emerald-400"> · valor exato</span>}
                      </span>
                    </span>
                    {/* Valor sempre inteiro */}
                    <span className="text-sm font-medium whitespace-nowrap tabular-nums">{formatarMoeda(t.valor)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <AlertDialog open={!!confirmando} onOpenChange={(o) => !o && setConfirmando(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Vincular como pagamento?</AlertDialogTitle>
              <AlertDialogDescription>
                {confirmando && `${nomeDe(confirmando)} · ${formatarMoeda(confirmando.valor)} em ${dataCurta(confirmando.data)}`} vai
                pagar a fatura {fatura.cartao_nome} de {nomeMes(fatura.competencia)} e deixa de contar como gasto.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  const t = confirmando
                  setConfirmando(null)
                  if (!t) return
                  vincular
                    .mutateAsync(t)
                    .then(() => {
                      toast.success("Pagamento vinculado")
                      onFechar()
                    })
                    .catch((e: Error) => toast.error("Não foi possível vincular", { description: e.message }))
                }}
              >
                Vincular
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
