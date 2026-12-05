import { useState } from "react"
import { useNavigate } from "react-router"
import { AlertTriangleIcon, BadgeCheckIcon, ChevronRightIcon, PencilIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MoneyInput } from "@/components/MoneyInput"
import { LancarDiferenca } from "./LancarDiferenca"
import { Skeleton } from "@/components/ui/skeleton"
import { diferenca, useConferencia, useSalvarSaldoReal, type ItemConferencia } from "@/lib/conferencia"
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
  const [lancando, setLancando] = useState<ItemConferencia | null>(null)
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

      <Secao titulo="Contas" itens={contas} onEditar={setEditando} onLancar={setLancando} />
      <Secao titulo="Faturas de cartão" itens={faturas} onEditar={setEditando} onLancar={setLancando} vazio="Nenhuma fatura em aberto." />

      {editando && <EditarReal item={editando} onFechar={() => setEditando(null)} />}
      {lancando && diferenca(lancando) !== null && (
        <LancarDiferenca item={lancando} diferenca={diferenca(lancando)!} onFechar={() => setLancando(null)} />
      )}
    </>
  )
}

function Secao({
  titulo,
  itens,
  onEditar,
  onLancar,
  vazio,
}: {
  titulo: string
  itens: ItemConferencia[] | null
  onEditar: (i: ItemConferencia) => void
  onLancar: (i: ItemConferencia) => void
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
            <CartaoConferencia
              key={i.tipo === "conta" ? i.conta.id : i.fatura.id}
              item={i}
              onEditar={() => onEditar(i)}
              onLancar={() => onLancar(i)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function CartaoConferencia({ item, onEditar, onLancar }: { item: ItemConferencia; onEditar: () => void; onLancar: () => void }) {
  const navigate = useNavigate()
  const { gravar, isPending: salvando } = useSalvarSaldoReal()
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

      {dif !== null && !bate && (
        <div className="grid gap-1.5">
          <p className="text-xs text-amber-200/90">{dica(item, dif)}</p>
          <div className="flex flex-wrap gap-1.5">
            {/* Esqueceu de tocar em "Somar" ao lançar? Leva o valor do banco até o do app */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={salvando}
              onClick={(e) => {
                e.stopPropagation()
                gravar(item.tipo === "conta" ? "contas" : "faturas", item.tipo === "conta" ? item.conta.id : item.fatura.id, item.app)
                  .then(() => toast.success("Valor do banco ajustado", { description: `Somado ${dif < 0 ? "+" : "−"}${formatarMoeda(Math.abs(dif))}` }))
                  .catch((er: Error) => toast.error("Não foi possível salvar", { description: er.message }))
              }}
            >
              Somar {dif < 0 ? "+" : "−"}
              {formatarMoeda(Math.abs(dif))} no banco
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation()
                onLancar()
              }}
            >
              Lançar o que falta
            </Button>
          </div>
        </div>
      )}
      {item.real && <p className="-mt-1.5 text-[11px] text-muted-foreground">Valor do banco informado {quando(item.real.em)}</p>}
    </div>
  )
}

/** Informar (ou corrigir) o valor visto no app do banco. Ao salvar com diferença, oferece lançar o que falta. */
export function EditarReal({ item, onFechar }: { item: ItemConferencia; onFechar: () => void }) {
  const { gravar, isPending } = useSalvarSaldoReal()
  const inicial = item.real?.valor ?? null
  const [valorAbs, setValorAbs] = useState<number | null>(inicial === null ? null : Math.abs(inicial))
  // O teclado numérico do iPhone não tem "−": o sinal é escolhido ao lado (só para contas)
  const [negativo, setNegativo] = useState((inicial ?? 0) < 0)
  const [extra, setExtra] = useState<number | null>(null)
  const [lancar, setLancar] = useState<number | null>(null)
  const valor = valorAbs === null ? null : item.tipo === "conta" && negativo ? -valorAbs : valorAbs
  const grupo = item.tipo === "conta" ? "contas" : "faturas"
  const id = item.tipo === "conta" ? item.conta.id : item.fatura.id

  const definir = (v: number) => {
    const r = Math.round(v * 100) / 100
    setNegativo(r < 0)
    setValorAbs(Math.abs(r))
  }

  const salvar = (v: number | null) =>
    gravar(grupo, id, v)
      .then(() => {
        toast.success(v === null ? "Valor do banco removido" : "Valor do banco salvo")
        const dif = v === null ? 0 : Math.round((v - item.app) * 100) / 100
        // Ficou diferente do app: oferece lançar os registros que faltam (opcional)
        if (Math.abs(dif) >= 0.005) setLancar(dif)
        else onFechar()
      })
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))

  if (lancar !== null) return <LancarDiferenca item={item} diferenca={lancar} onFechar={onFechar} />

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
          {item.tipo === "conta" && <Sinal negativo={negativo} onChange={setNegativo} />}
          <div className="min-w-0 flex-1">
            <MoneyInput
              autoFocus
              value={valorAbs}
              onValueChange={setValorAbs}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return
                e.preventDefault()
                if (valor !== null) void salvar(valor)
              }}
              enterKeyHint="done"
              className="h-12 text-lg"
            />
          </div>
        </div>
        <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => definir(item.app)}>
          Igual ao app ({formatarMoeda(item.app)})
        </Button>

        {/* Somar (ou tirar) um valor do saldo informado, sem refazer a conta de cabeça */}
        <div className="grid gap-1.5 rounded-lg border border-dashed p-2.5">
          <p className="text-xs text-muted-foreground">Somar ou tirar um valor do saldo do banco</p>
          <div className="flex gap-1.5">
            <div className="min-w-0 flex-1">
              <MoneyInput value={extra} onValueChange={setExtra} className="h-10" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-10 px-3"
              disabled={!extra}
              onClick={() => {
                definir((valor ?? 0) - extra!)
                setExtra(null)
              }}
            >
              − Tirar
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-10 px-3"
              disabled={!extra}
              onClick={() => {
                definir((valor ?? 0) + extra!)
                setExtra(null)
              }}
            >
              + Somar
            </Button>
          </div>
        </div>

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

function Sinal({ negativo, onChange }: { negativo: boolean; onChange: (n: boolean) => void }) {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border p-1">
      {[false, true].map((n) => (
        <button
          key={String(n)}
          type="button"
          onClick={() => onChange(n)}
          className={cn("w-9 rounded-md text-lg font-semibold text-muted-foreground", negativo === n && (n ? "bg-rose-500/20 text-rose-300" : "bg-primary text-primary-foreground"))}
          aria-label={n ? "Negativo" : "Positivo"}
        >
          {n ? "−" : "+"}
        </button>
      ))}
    </div>
  )
}
