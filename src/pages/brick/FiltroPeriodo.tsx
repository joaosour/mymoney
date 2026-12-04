// Filtro de período do painel do Brick: um mês (padrão: o atual), vários meses ou todos os períodos.
import { useState } from "react"
import { CalendarRangeIcon, ChevronLeftIcon, ChevronRightIcon, InfinityIcon } from "lucide-react"

import { MesNavegador } from "@/components/MesNavegador"
import { Button } from "@/components/ui/button"
import { hojeISO, primeiroDiaDoMes } from "@/lib/datas"
import { cn } from "@/lib/utils"

export type Periodo = { modo: "um" | "varios" | "todos"; meses: string[] }

export const periodoAtual = (): Periodo => ({ modo: "um", meses: [primeiroDiaDoMes(hojeISO())] })

/** A data (AAAA-MM-DD…) cai no período? */
export function noPeriodo(p: Periodo, data: string | null | undefined) {
  if (!data) return false
  return p.modo === "todos" || p.meses.some((m) => m.slice(0, 7) === data.slice(0, 7))
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]

export function descricaoDoPeriodo(p: Periodo) {
  if (p.modo === "todos") return "todos os períodos"
  if (p.meses.length === 1) return `${MESES[Number(p.meses[0].slice(5, 7)) - 1]}/${p.meses[0].slice(0, 4)}`
  return `${p.meses.length} meses`
}

export function FiltroPeriodo({ periodo, onChange }: { periodo: Periodo; onChange: (p: Periodo) => void }) {
  const [ano, setAno] = useState(Number((periodo.meses.at(-1) ?? hojeISO()).slice(0, 4)))

  if (periodo.modo === "um")
    return (
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 sm:gap-2">
        <MesNavegador mes={periodo.meses[0]} onChange={(m) => onChange({ modo: "um", meses: [m] })} solto />
        <div className="flex shrink-0 gap-1.5">
          <Button variant="outline" size="sm" className="h-9" aria-label="Escolher vários meses" title="Escolher vários meses" onClick={() => onChange({ modo: "varios", meses: periodo.meses })}>
            <CalendarRangeIcon /> <span className="hidden min-[400px]:inline">Vários</span>
          </Button>
          <Button variant="outline" size="sm" className="h-9" aria-label="Todos os períodos" title="Todos os períodos" onClick={() => onChange({ modo: "todos", meses: [] })}>
            <InfinityIcon /> <span className="hidden min-[400px]:inline">Todos</span>
          </Button>
        </div>
      </div>
    )

  if (periodo.modo === "todos")
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/60 px-3 py-1.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <InfinityIcon className="size-4 text-muted-foreground" /> Todos os períodos
        </span>
        <Button variant="outline" size="sm" className="h-8" onClick={() => onChange(periodoAtual())}>
          Voltar ao mês atual
        </Button>
      </div>
    )

  const marcado = (m: string) => periodo.meses.some((x) => x.slice(0, 7) === m.slice(0, 7))
  function alternar(m: string) {
    if (marcado(m)) {
      if (periodo.meses.length === 1) return
      onChange({ modo: "varios", meses: periodo.meses.filter((x) => x.slice(0, 7) !== m.slice(0, 7)) })
    } else onChange({ modo: "varios", meses: [...periodo.meses, m].sort() })
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border bg-card/60 p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center">
          <Button variant="ghost" size="icon-sm" aria-label="Ano anterior" onClick={() => setAno((a) => a - 1)}>
            <ChevronLeftIcon />
          </Button>
          <span className="w-12 text-center text-sm font-semibold tabular-nums">{ano}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Próximo ano" onClick={() => setAno((a) => a + 1)}>
            <ChevronRightIcon />
          </Button>
        </div>
        <span className="text-xs text-muted-foreground">{periodo.meses.length} {periodo.meses.length === 1 ? "mês selecionado" : "meses selecionados"}</span>
      </div>
      <div className="grid grid-cols-6 gap-1">
        {MESES.map((nome, i) => {
          const m = `${ano}-${String(i + 1).padStart(2, "0")}-01`
          return (
            <button
              key={m}
              type="button"
              aria-pressed={marcado(m)}
              onClick={() => alternar(m)}
              className={cn(
                "rounded-lg border border-dashed py-1.5 text-xs font-medium text-muted-foreground capitalize",
                marcado(m) && "border-solid border-primary bg-primary text-primary-foreground",
              )}
            >
              {nome}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" className="h-8" onClick={() => onChange({ modo: "todos", meses: [] })}>
          <InfinityIcon /> Todos os períodos
        </Button>
        <Button variant="ghost" size="sm" className="h-8" onClick={() => onChange(periodoAtual())}>
          Um mês só
        </Button>
      </div>
    </div>
  )
}
