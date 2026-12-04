import type { ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { nomeCompetencia, somarMeses } from "@/lib/datas"
import { cn } from "@/lib/utils"

/** Cabeçalho "‹ Dezembro 2026 ›" usado em Lançamentos e Projeção. */
export function MesNavegador({
  mes,
  onChange,
  extra,
  solto,
  curto,
}: {
  mes: string
  onChange: (mes: string) => void
  extra?: ReactNode
  /** Versão com borda própria, para usar fora de um card (no cabeçalho fixo) */
  solto?: boolean
  /** Mês com 3 letras e fonte menor (para dividir a linha com outros botões) */
  curto?: boolean
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center justify-between gap-1 sm:gap-2",
        solto ? cn("rounded-xl border bg-card/60 px-1", curto ? "h-9" : "py-0.5") : "border-b px-2 py-2",
      )}
    >
      <Button variant="ghost" size={solto ? "icon-sm" : "icon"} className="shrink-0" aria-label="Mês anterior" onClick={() => onChange(somarMeses(mes, -1))}>
        <ChevronLeftIcon />
      </Button>
      <div className="min-w-0 flex-1 text-center">
        <span className={cn("block truncate font-semibold whitespace-nowrap", curto ? "text-sm" : "text-sm sm:text-base")}>
          {curto ? `${nomeCompetencia(mes).slice(0, 3)} ${mes.slice(0, 4)}` : nomeCompetencia(mes)}
        </span>
        {extra}
      </div>
      <Button variant="ghost" size={solto ? "icon-sm" : "icon"} className="shrink-0" aria-label="Próximo mês" onClick={() => onChange(somarMeses(mes, 1))}>
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
