import type { ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { nomeCompetencia, somarMeses } from "@/lib/datas"

/** Cabeçalho "‹ Dezembro 2026 ›" usado em Lançamentos e Projeção. */
export function MesNavegador({
  mes,
  onChange,
  extra,
}: {
  mes: string
  onChange: (mes: string) => void
  extra?: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b px-2 py-2">
      <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => onChange(somarMeses(mes, -1))}>
        <ChevronLeftIcon />
      </Button>
      <div className="text-center">
        <span className="font-semibold">{nomeCompetencia(mes)}</span>
        {extra}
      </div>
      <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => onChange(somarMeses(mes, 1))}>
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
