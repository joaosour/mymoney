// Cabeçalho de um dia nas telas de importação: a caixa marca / desmarca só os registros daquele dia.
import { CheckIcon, MinusIcon } from "lucide-react"

import { dataLonga } from "@/lib/datas"
import { cn } from "@/lib/utils"

export function SeletorDoDia({
  data,
  marcados,
  total,
  onMarcar,
}: {
  data: string
  /** Quantos registros do dia estão marcados */
  marcados: number
  /** Quantos registros do dia podem ser marcados */
  total: number
  onMarcar: (incluir: boolean) => void
}) {
  const todos = total > 0 && marcados === total
  const alguns = marcados > 0 && !todos
  return (
    <button
      type="button"
      disabled={total === 0}
      onClick={() => onMarcar(!todos)}
      aria-pressed={todos}
      title={todos ? "Desmarcar todos deste dia" : "Marcar todos deste dia"}
      className="mb-1 flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase hover:bg-muted/40 disabled:opacity-60"
    >
      <span
        aria-hidden
        className={cn(
          "flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border text-primary-foreground",
          todos ? "border-primary bg-primary" : alguns ? "border-primary bg-primary/40" : "border-muted-foreground/50",
        )}
      >
        {todos ? <CheckIcon className="size-3.5" /> : alguns ? <MinusIcon className="size-3.5" /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{dataLonga(data)}</span>
      <span className="shrink-0 font-normal tracking-normal normal-case tabular-nums">
        {marcados}/{total}
      </span>
    </button>
  )
}
