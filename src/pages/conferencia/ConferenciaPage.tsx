import { useState } from "react"
import { useNavigate } from "react-router"
import { AlertTriangleIcon, BadgeCheckIcon, ChevronRightIcon, PencilIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { diferenca, lerValor, useConferencia, useSalvarSaldoReal, type ItemConferencia } from "@/lib/conferencia"
import { dataCurta, hojeISO, nomeMes, primeiroDiaDoMes } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"
import { DESCRICOES } from "@/navigation"

/** Há quanto tempo o valor do banco foi informado */
function quando(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return "agora"
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? "ontem" : `há ${d} dias`
}

const ESTADO: Record<string, string> = { aberta: "em aberto", fechada: "fechada, a pagar", vencida: "vencida", paga: "paga" }

function nomeDoItem(i: ItemConferencia) {
  return i.tipo === "conta" ? i.conta.nome : (i.cartao?.nome ?? i.fatura.cartao_nome)
}

/** O que a diferença provavelmente quer dizer */
function dica(i: ItemConferencia, dif: number) {
  const v = formatarMoeda(Math.abs(dif))
  if (i.tipo === "conta")
    return dif < 0
      ? `O banco tem ${v} a menos: falta lançar uma saída (ou há uma entrada a mais no app).`
      : `O banco tem ${v} a mais: falta lançar uma entrada (ou há uma saída a mais no app).`
  return dif > 0
    ? `A fatura no banco tem ${v} a mais: falta lançar compra(s) no app.`
    : `O app tem ${v} a mais que o banco: compra a mais ou estorno faltando.`
}

export function ConferenciaPage() {
  const { contas, faturas } = useConferencia()
  const [editando, setEditando] = useState<ItemConferencia | null>(null)
  const todos = [...(contas ?? []), ...(faturas ?? [])]
  const informados = todos.filter((i) => i.real)
  const divergentes = informados.filter((i) => Math.abs(diferenca(i)!) >= 0.005)

  return (
    <>
      <PageHeader titulo="Conferir saldos" descricao={DESCRICOES.conferencia} />

      {/* Resumo */}
      {contas && faturas && informados.length > 0 && (
        <div
          className={cn(
            "mb-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm",
            divergentes.length ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
          )}
        >
          {divergentes.length ? <AlertTriangleIcon className="size-4 shrink-0" /> : <BadgeCheckIcon className="size-4 shrink-0" />}
          {divergentes.length
            ? `${divergentes.length} com diferença — confira no banco se falta lançar algo.`
            : "Tudo bate com o banco."}
          {informados.length < todos.length && <span className="ml-auto text-xs opacity-70">{todos.length - informados.length} sem valor</span>}
        </div>
      )}

      <Secao titulo="Contas" itens={contas} onEditar={setEditando} />
      <Secao titulo="Faturas de cartão" itens={faturas} onEditar={setEditando} vazio="Nenhuma fatura em aberto." />

      {editando && <EditarReal item={editando} onFechar={() => setEditando(null)} />}
    </>
  )
}

function Secao({
  titulo,
  itens,
  onEditar,
  vazio,
}: {
  titulo: string
  itens: ItemConferencia[] | null
  onEditar: (i: ItemConferencia) => void
  vazio?: string
}) {
  return (
    <section className="mb-6 grid gap-2">
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{titulo}</h2>
      {!itens ? (
        <Skeleton className="h-36 rounded-xl" />
      ) : itens.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">{vazio ?? "Nada aqui."}</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {itens.map((i) => (
            <CartaoConferencia key={i.tipo === "conta" ? i.conta.id : i.fatura.id} item={i} onEditar={() => onEditar(i)} />
          ))}
        </div>
      )}
    </section>
  )
}

function CartaoConferencia({ item, onEditar }: { item: ItemConferencia; onEditar: () => void }) {
  const navigate = useNavigate()
  const dif = diferenca(item)
  const bate = dif !== null && Math.abs(dif) < 0.005
  const banco = item.tipo === "conta" ? item.conta.banco : (item.cartao?.banco ?? null)
  const subtitulo =
    item.tipo === "conta"
      ? "saldo de hoje"
      : `fatura de ${nomeMes(item.fatura.competencia).toLowerCase()} · ${ESTADO[item.estado]} · vence ${dataCurta(item.fatura.data_vencimento)}`

  // Toque no cartão: abre o extrato da conta (mês atual) ou a fatura
  const abrir = () =>
    navigate(
      item.tipo === "conta"
        ? `/extrato?conta=${item.conta.id}&mes=${primeiroDiaDoMes(hojeISO())}`
        : `/faturas?cartao=${item.fatura.cartao_id}&competencia=${item.fatura.competencia}`,
    )

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={abrir}
      onKeyDown={(e) => e.key === "Enter" && abrir()}
      className={cn(
        "grid cursor-pointer gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-muted/30 active:bg-muted/50",
        dif !== null && !bate && "border-amber-500/40",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <BancoLogo banco={banco} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{nomeDoItem(item)}</p>
          <p className="truncate text-xs text-muted-foreground">{subtitulo}</p>
        </div>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
      </div>

      {/* App | Banco | Diferença, lado a lado */}
      <div className="grid grid-cols-3 gap-1.5">
        <div className="min-w-0 rounded-lg bg-muted/40 px-2 py-1.5">
          <p className="text-[11px] text-muted-foreground">No app</p>
          <p className={cn("truncate text-sm font-semibold tabular-nums", item.tipo === "conta" && item.app < 0 && "text-rose-400")}>
            {formatarMoeda(item.app)}
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onEditar()
          }}
          className="min-w-0 rounded-lg border border-dashed px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
        >
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            No banco <PencilIcon className="size-3" />
          </p>
          <p className={cn("truncate text-sm font-semibold tabular-nums", !item.real && "font-normal text-sky-300")}>
            {item.real ? formatarMoeda(item.real.valor) : "Informar"}
          </p>
        </button>
        <div
          className={cn(
            "min-w-0 rounded-lg px-2 py-1.5",
            dif === null ? "bg-muted/20" : bate ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-300",
          )}
        >
          <p className="text-[11px] opacity-80">Diferença</p>
          <p className="flex items-center gap-1 truncate text-sm font-semibold tabular-nums">
            {dif === null ? (
              <span className="font-normal text-muted-foreground">—</span>
            ) : bate ? (
              <>
                <BadgeCheckIcon className="size-3.5 shrink-0" /> Bate
              </>
            ) : (
              `${dif > 0 ? "+" : "−"}${formatarMoeda(Math.abs(dif))}`
            )}
          </p>
        </div>
      </div>

      {dif !== null && !bate && <p className="text-xs text-amber-200/90">{dica(item, dif)}</p>}
      {item.real && <p className="-mt-1.5 text-[11px] text-muted-foreground">Valor do banco informado {quando(item.real.em)}</p>}
    </div>
  )
}

/** Informar (ou corrigir) o valor visto no app do banco. */
export function EditarReal({ item, onFechar }: { item: ItemConferencia; onFechar: () => void }) {
  const { gravar, isPending } = useSalvarSaldoReal()
  const inicial = item.real?.valor ?? null
  const [texto, setTexto] = useState(inicial === null ? "" : Math.abs(inicial).toFixed(2).replace(".", ","))
  // O teclado numérico do iPhone não tem "−": o sinal é escolhido ao lado (só para contas)
  const [negativo, setNegativo] = useState((inicial ?? 0) < 0)
  const lido = lerValor(texto)
  const valor = lido === null ? null : item.tipo === "conta" && negativo ? -Math.abs(lido) : Math.abs(lido)
  const grupo = item.tipo === "conta" ? "contas" : "faturas"
  const id = item.tipo === "conta" ? item.conta.id : item.fatura.id

  const salvar = (v: number | null) =>
    gravar(grupo, id, v)
      .then(() => {
        toast.success(v === null ? "Valor do banco removido" : "Valor do banco salvo")
        onFechar()
      })
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{item.tipo === "conta" ? `Saldo no banco · ${nomeDoItem(item)}` : `Fatura no banco · ${nomeDoItem(item)}`}</DialogTitle>
          <DialogDescription>
            Veja no app do banco e digite o valor. No app está <strong>{formatarMoeda(item.app)}</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {item.tipo === "conta" && (
            <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border p-1">
              {[false, true].map((n) => (
                <button
                  key={String(n)}
                  type="button"
                  onClick={() => setNegativo(n)}
                  className={cn("w-9 rounded-md text-lg font-semibold text-muted-foreground", negativo === n && (n ? "bg-rose-500/20 text-rose-300" : "bg-accent text-foreground"))}
                  aria-label={n ? "Negativo" : "Positivo"}
                >
                  {n ? "−" : "+"}
                </button>
              ))}
            </div>
          )}
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">R$</span>
            <Input
              autoFocus
              value={texto}
              onChange={(e) => {
                const t = e.target.value
                if (t.trim().startsWith("-")) setNegativo(true)
                setTexto(t.replace(/-/g, ""))
              }}
              onKeyDown={(e) => e.key === "Enter" && valor !== null && void salvar(valor)}
              inputMode="decimal"
              enterKeyHint="done"
              placeholder="0,00"
              className="h-12 pl-10 text-lg tabular-nums"
            />
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => {
            setNegativo(item.app < 0)
            setTexto(Math.abs(item.app).toFixed(2).replace(".", ","))
          }}
        >
          Igual ao app ({formatarMoeda(item.app)})
        </Button>
        <DialogFooter className="flex-row flex-wrap">
          {item.real && (
            <Button type="button" variant="ghost" className="mr-auto text-destructive" disabled={isPending} onClick={() => void salvar(null)}>
              Remover
            </Button>
          )}
          <Button type="button" disabled={valor === null || isPending} onClick={() => valor !== null && void salvar(valor)}>
            {isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
