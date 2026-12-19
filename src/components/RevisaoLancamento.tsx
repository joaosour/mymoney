// Revisão antes de salvar (novo lançamento e compra no cartão): tudo o que vai ser gravado, com
// cada linha levando de volta ao campo.
import { ChevronLeftIcon, ChevronRightIcon, CheckIcon, PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export type LinhaRevisao = { passo: string; rotulo: string; valor: string; /** Falta escolher (ex.: sem categoria) */ falta?: boolean }
export type ItemRevisao = { chave: string; nome: string; detalhe: string; valor: number; entrada: boolean }

export function RevisaoLancamento({
  atual,
  linhas,
  lista,
  salvando,
  onEditar,
  onVoltar,
  onOutro,
  onSalvar,
}: {
  /** O que está no formulário (null: só há a lista) */
  atual: { tipo: string; nome: string; valor: number; entrada: boolean } | null
  linhas: LinhaRevisao[]
  /** Os que já estavam na lista */
  lista: ItemRevisao[]
  salvando: boolean
  onEditar: (passo: string) => void
  onVoltar: () => void
  /** Guarda este na lista e começa outro */
  onOutro: () => void
  onSalvar: () => void
}) {
  const todos = [...lista, ...(atual ? [atual] : [])]
  const total = todos.reduce((a, x) => a + (x.entrada ? x.valor : -x.valor), 0)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{todos.length > 1 ? `Revisar ${todos.length} lançamentos` : "Revisar lançamento"}</DialogTitle>
        <DialogDescription>{atual ? "Confira antes de salvar. Toque numa linha para mudar." : "Confira antes de salvar."}</DialogDescription>
      </DialogHeader>
      {atual && (
        <div className="grid min-w-0 gap-2 rounded-2xl border bg-card p-3">
          <button type="button" onClick={() => onEditar("descricao")} className="min-w-0 rounded-lg px-1 text-left active:bg-muted/60">
            <span className="block text-xs text-muted-foreground">{atual.tipo}</span>
            <span className="block text-lg leading-snug font-medium break-words">{atual.nome}</span>
          </button>
          <button type="button" onClick={() => onEditar("valor")} className={cn("w-fit rounded-lg px-1 text-left text-3xl font-semibold tabular-nums active:bg-muted/60", atual.entrada ? "text-emerald-400" : "text-rose-400")}>
            {formatarMoeda(atual.valor)}
          </button>
          <ul className="divide-y border-t">
            {linhas.map((l) => (
              <li key={l.rotulo}>
                <button type="button" onClick={() => onEditar(l.passo)} className="flex min-h-10 w-full min-w-0 items-center gap-2 px-1 py-1.5 text-left text-sm active:bg-muted/60">
                  <span className="shrink-0 text-muted-foreground">{l.rotulo}</span>
                  <span className={cn("min-w-0 flex-1 text-right break-words", l.falta && "text-amber-300")}>{l.valor}</span>
                  <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {lista.length > 0 && (
        <div className="grid min-w-0 gap-1.5">
          <p className="text-xs text-muted-foreground">{atual ? `Também na lista (${lista.length})` : `Na lista (${lista.length})`}</p>
          <ul className="divide-y rounded-xl border">
            {lista.map((x) => (
              <li key={x.chave} className="flex min-w-0 items-start gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{x.nome}</span>
                  <span className="block text-xs text-muted-foreground">{x.detalhe}</span>
                </span>
                <span className={cn("shrink-0 font-medium tabular-nums", x.entrada ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(x.valor)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {todos.length > 1 && (
        <p className="flex justify-between gap-2 text-sm font-medium">
          <span>{total < 0 ? "Total que sai" : "Total que entra"}</span>
          <span className={cn("tabular-nums", total < 0 ? "text-rose-400" : "text-emerald-400")}>{formatarMoeda(Math.abs(total))}</span>
        </p>
      )}
      {atual && (
        <Button type="button" variant="secondary" disabled={salvando} onClick={onOutro}>
          <PlusIcon /> Guardar na lista e lançar outro
        </Button>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={salvando} onClick={onVoltar}>
          <ChevronLeftIcon /> Voltar
        </Button>
        <Button type="button" disabled={salvando} onClick={onSalvar}>
          <CheckIcon /> {salvando ? "Salvando..." : todos.length > 1 ? `Salvar todos (${todos.length})` : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}
