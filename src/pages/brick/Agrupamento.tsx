// Agrupamento de listas do Brick (por data, via de pagamento, fornecedor...), com botão para trocar.
import { useState, type ReactNode } from "react"
import { Layers2Icon } from "lucide-react"

import { useConfiguracoes } from "@/lib/api-extrato"
import { dataLonga } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export type Grupo<T> = { id: string; rotulo: string; itens: T[]; total: number }

/** Agrupa mantendo a ordem de chegada dos itens; `descendente` ordena os grupos por id (datas, mais novas primeiro) */
export function agrupar<T>(itens: T[], chave: (t: T) => { id: string; rotulo: string }, valor: (t: T) => number, descendente = false): Grupo<T>[] {
  const mapa = new Map<string, Grupo<T>>()
  for (const t of itens) {
    const c = chave(t)
    const g = mapa.get(c.id) ?? { id: c.id, rotulo: c.rotulo, itens: [], total: 0 }
    g.itens.push(t)
    g.total += valor(t)
    mapa.set(c.id, g)
  }
  const lista = [...mapa.values()]
  return descendente ? lista.sort((a, b) => b.id.localeCompare(a.id)) : lista.sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"))
}

export const chaveData = (iso: string | null | undefined) => {
  const d = (iso ?? "").slice(0, 10)
  return d ? { id: d, rotulo: dataLonga(d) } : { id: "0000", rotulo: "Sem data" }
}

export function CabecalhoGrupo({ rotulo, total, qtd, classe }: { rotulo: string; total?: number; qtd: number; classe?: string }) {
  return (
    <div className="sticky top-0 z-10 -mx-1 flex min-w-0 items-baseline justify-between gap-2 bg-background/95 px-1 py-1.5 backdrop-blur">
      <span className="min-w-0 truncate text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {rotulo} <span className="font-normal normal-case">({qtd})</span>
      </span>
      {total != null && <span className={cn("shrink-0 text-xs font-medium tabular-nums", classe)}>{formatarMoeda(total)}</span>}
    </div>
  )
}

/** Valor atual do agrupamento: começa no padrão das Configurações e muda localmente no botão */
export function useAgrupamento(tela: "vendas" | "investimentos") {
  const padrao = useConfiguracoes().data?.agrupamentoBrick?.[tela] ?? "data"
  const [escolhido, setEscolhido] = useState<string | null>(null)
  return [escolhido ?? padrao, setEscolhido] as const
}

export function SeletorAgrupamento({ valor, opcoes, onChange }: { valor: string; opcoes: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
        <Layers2Icon className="size-3.5" /> Agrupar
      </span>
      <div className="trilho flex min-w-0 flex-1 gap-1">
        {opcoes.map(([v, r]) => (
          <button key={v} type="button" onClick={() => onChange(v)} className={cn("shrink-0 rounded-lg border border-dashed px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground", valor === v && "border-solid border-primary bg-primary text-primary-foreground")}>
            {r}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Grupos<T>({ grupos, render, mostrarTotal = true }: { grupos: Grupo<T>[]; render: (t: T) => ReactNode; mostrarTotal?: boolean }) {
  return (
    <>
      {grupos.map((g) => (
        <section key={g.id} className="grid min-w-0 grid-cols-1 gap-2">
          <CabecalhoGrupo rotulo={g.rotulo} total={mostrarTotal ? g.total : undefined} qtd={g.itens.length} />
          {g.itens.map(render)}
        </section>
      ))}
    </>
  )
}
