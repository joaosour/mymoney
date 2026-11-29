import { useMemo } from "react"

import { useCategorias } from "@/lib/api"
import type { Categoria } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/**
 * Escolha rápida de categoria por chips: primeiro as categorias principais; ao tocar numa
 * que tem subcategorias, aparece a segunda fileira (ex.: Alimentação → Feira, Padaria...).
 * `ordem` permite trazer as mais usadas para a frente.
 */
export function ChipsCategoria({
  tipo = "despesa",
  valor,
  onChange,
  ordem,
}: {
  tipo?: "despesa" | "receita"
  valor: string | null
  onChange: (id: string | null) => void
  ordem?: (a: Categoria, b: Categoria) => number
}) {
  const categorias = useCategorias(tipo)
  const lista = useMemo(() => categorias.data ?? [], [categorias.data])
  const atual = lista.find((c) => c.id === valor)
  const maeAtual = atual?.categoria_pai_id ?? atual?.id ?? null
  const maes = useMemo(() => {
    const m = lista.filter((c) => c.nivel === 0)
    return ordem ? [...m].sort(ordem) : m
  }, [lista, ordem])
  const filhas = lista.filter((c) => c.categoria_pai_id === maeAtual)

  const chip = (ativo: boolean, sub?: boolean) =>
    cn(
      "rounded-full border px-3 py-1.5 text-sm transition-colors",
      ativo
        ? sub
          ? "border-primary/60 bg-primary/20 text-foreground"
          : "border-primary bg-primary text-primary-foreground"
        : "text-muted-foreground hover:bg-muted/50",
    )

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        {maes.map((c) => {
          const temFilhas = lista.some((f) => f.categoria_pai_id === c.id)
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onChange(maeAtual === c.id && valor === c.id ? null : c.id)}
              className={chip(maeAtual === c.id)}
            >
              {c.nome}
              {temFilhas && <span className="ml-1 opacity-60">›</span>}
            </button>
          )
        })}
      </div>
      {filhas.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-lg border border-dashed p-2">
          <span className="self-center px-1 text-xs text-muted-foreground">{lista.find((c) => c.id === maeAtual)?.nome}:</span>
          {filhas.map((c) => (
            <button key={c.id} type="button" onClick={() => onChange(valor === c.id ? maeAtual : c.id)} className={chip(valor === c.id, true)}>
              {c.nome}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
