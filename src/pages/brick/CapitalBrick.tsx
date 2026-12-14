// Cartões do painel: "Capital em Brick" (toque abre os grupos) e "Voltando do fornecedor".
import { useState } from "react"
import { ChevronDownIcon, LandmarkIcon, Undo2Icon } from "lucide-react"

import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { ProdutoCompleto } from "@/lib/api-brick"
import { dataCurta, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { useCapitalBrick, type GrupoCapital, type LinhaCapital } from "./capital"

const CORES: Record<GrupoCapital["id"], string> = {
  saldo: "bg-emerald-500",
  estoque: "bg-sky-500",
  manutencao: "bg-orange-500",
  caminho: "bg-violet-500",
  voltando: "bg-amber-500",
  receber: "bg-teal-400",
}
const aoTeclar = (f: () => void) => (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), f())

export function CartoesCapital({
  produtos,
  qual,
  onAbrirDevolucoes,
  onAbrirProduto,
  onAbrirVenda,
}: {
  produtos: ProdutoCompleto[]
  qual: "capital" | "voltando"
  onAbrirDevolucoes?: () => void
  /** Tocar num aparelho do detalhe abre o cadastro dele (ou a venda, nas vendas a receber) */
  onAbrirProduto?: (p: ProdutoCompleto) => void
  onAbrirVenda?: (p: ProdutoCompleto) => void
}) {
  const c = useCapitalBrick(produtos)
  const [aberto, setAberto] = useState(false)

  if (qual === "voltando") {
    const { pendentes, total } = c.devolucoes
    const hoje = hojeISO()
    const proxima = pendentes.map((d) => d.prevista).filter((x): x is string => !!x).sort()[0]
    const semData = pendentes.filter((d) => !d.prevista).length
    const atrasadas = pendentes.filter((d) => d.prevista && d.prevista < hoje).length
    return (
      <Card role="button" tabIndex={0} onClick={onAbrirDevolucoes} onKeyDown={aoTeclar(() => onAbrirDevolucoes?.())} className="min-w-0 cursor-pointer gap-1 px-3 py-3 transition-colors hover:bg-muted/40 sm:px-4">
        <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">Voltando do fornecedor</span> <Undo2Icon className="size-4 shrink-0" />
        </p>
        {c.carregando ? (
          <Skeleton className="h-6 w-28" />
        ) : (
          <p className="truncate text-base font-semibold tracking-tight tabular-nums sm:text-lg">
            {formatarMoeda(total)}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              · {pendentes.length} ite{pendentes.length === 1 ? "m" : "ns"}
            </span>
          </p>
        )}
        <p className="text-[11px] leading-snug text-muted-foreground">
          {pendentes.length === 0
            ? "Nada devolvido aguardando volta."
            : [proxima ? `Próxima volta ${dataCurta(proxima)}` : null, semData ? `${semData} sem previsão` : null].filter(Boolean).join(" · ")}
        </p>
        {atrasadas > 0 && <p className="text-[11px] leading-snug text-amber-300">{atrasadas} com a previsão vencida</p>}
        <p className="text-[10px] text-primary/80">Valor bruto dos itens · toque para abrir Devoluções</p>
      </Card>
    )
  }

  return (
    <>
      <Card role="button" tabIndex={0} onClick={() => setAberto(true)} onKeyDown={aoTeclar(() => setAberto(true))} className="min-w-0 cursor-pointer gap-1.5 px-4 py-3 transition-colors hover:bg-muted/40">
        <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          Capital em Brick <LandmarkIcon className="size-4 shrink-0" />
        </p>
        {c.carregando ? <Skeleton className="h-7 w-36" /> : <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", c.total < 0 && "text-rose-400")}>{formatarMoeda(c.total)}</p>}
        <Barra grupos={c.grupos} />
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          {c.grupos.map((g) => (
            <div key={g.id} className="flex min-w-0 items-center justify-between gap-2">
              <dt className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <span className={cn("size-2 shrink-0 rounded-full", CORES[g.id])} />
                <span className="truncate">
                  {g.nome}
                  {g.qtd != null && ` (${g.qtd})`}
                </span>
              </dt>
              <dd className="shrink-0 tabular-nums">{formatarMoeda(g.total)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[10px] text-primary/80">Aparelhos pelo valor bruto de compra · toque para ver cada grupo</p>
      </Card>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Capital em Brick</DialogTitle>
            <DialogDescription>Onde está o dinheiro do Brick hoje. Aparelhos entram pelo valor bruto de compra: sem frete, juros, custos adicionais ou lucro.</DialogDescription>
          </DialogHeader>
          <p className="flex items-baseline justify-between gap-2 text-sm font-medium">
            Total <span className="text-xl tabular-nums">{formatarMoeda(c.total)}</span>
          </p>
          <Barra grupos={c.grupos} />
          <div className="grid gap-2">
            {c.grupos.map((g) => (
              <Grupo
                key={g.id}
                g={g}
                total={c.total}
                onAbrir={(l) => {
                  const p = l.produtoId ? produtos.find((x) => x.id === l.produtoId) : undefined
                  const abrir = l.venda ? onAbrirVenda : onAbrirProduto
                  if (!p || !abrir) return undefined
                  return () => {
                    setAberto(false)
                    abrir(p)
                  }
                }}
              />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Proporção de cada grupo no total (só os positivos) */
function Barra({ grupos }: { grupos: GrupoCapital[] }) {
  const positivos = grupos.filter((g) => g.total > 0)
  const soma = positivos.reduce((a, g) => a + g.total, 0)
  if (soma <= 0) return null
  return (
    <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
      {positivos.map((g) => (
        <div key={g.id} className={cn("h-full min-w-1", CORES[g.id])} style={{ width: `${(g.total / soma) * 100}%` }} title={`${g.nome} ${formatarMoeda(g.total)}`} />
      ))}
    </div>
  )
}

function Grupo({ g, total, onAbrir }: { g: GrupoCapital; total: number; onAbrir: (l: LinhaCapital) => (() => void) | undefined }) {
  const [aberto, setAberto] = useState(false)
  const pct = total > 0 && g.total > 0 ? Math.round((g.total / total) * 100) : 0
  return (
    <div className="rounded-lg border">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
        <span className={cn("size-2.5 shrink-0 rounded-full", CORES[g.id])} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{g.nome}</span>
          <span className="block text-[11px] text-muted-foreground">
            {g.qtd != null ? `${g.qtd} ite${g.qtd === 1 ? "m" : "ns"} · ` : ""}
            {pct}% do capital
          </span>
        </span>
        <span className={cn("shrink-0 text-sm font-semibold tabular-nums", g.total < 0 && "text-rose-400")}>{formatarMoeda(g.total)}</span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="grid gap-1 border-t px-3 py-2">
          <p className="text-[11px] leading-snug text-muted-foreground">{g.ajuda}</p>
          {g.linhas.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nada aqui agora.</p>
          ) : (
            <ul className="grid gap-1">
              {g.linhas.map((l) => {
                const abrir = onAbrir(l)
                return (
                <li
                  key={l.chave}
                  role={abrir ? "button" : undefined}
                  tabIndex={abrir ? 0 : undefined}
                  onClick={abrir}
                  onKeyDown={abrir && aoTeclar(abrir)}
                  className={cn("flex min-w-0 items-start gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs", abrir && "cursor-pointer hover:bg-muted/70 active:bg-muted")}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug break-words">{l.nome}</span>
                    {l.sub && <span className="block text-[11px] text-muted-foreground">{l.sub}</span>}
                  </span>
                  <span className={cn("shrink-0 font-medium tabular-nums", l.valor < 0 && "text-rose-400")}>{formatarMoeda(l.valor)}</span>
                </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
