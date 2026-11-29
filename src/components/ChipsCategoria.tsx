import { useMemo } from "react"
import { CornerDownRightIcon } from "lucide-react"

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

  const chip = (ativo: boolean) =>
    cn(
      "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors",
      ativo ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/50",
    )
  const chipSub = (ativo: boolean) =>
    cn(
      "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[13px] transition-colors",
      ativo
        ? "border-violet-400 bg-violet-500 text-white"
        : "border-violet-500/30 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20",
    )
  const nomeMae = lista.find((c) => c.id === maeAtual)?.nome

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        {maes.map((c) => {
          const qtdFilhas = lista.filter((f) => f.categoria_pai_id === c.id).length
          const ativa = maeAtual === c.id
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onChange(ativa && valor === c.id ? null : c.id)}
              className={chip(ativa)}
            >
              {c.nome}
              {qtdFilhas > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
                    ativa ? "bg-primary-foreground/20" : "bg-violet-500/20 text-violet-300",
                  )}
                  title={`${qtdFilhas} subcategoria(s)`}
                >
                  {qtdFilhas}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {filhas.length > 0 && (
        // Subcategorias num painel próprio (fundo roxo) para não confundir com as categorias
        <div className="grid gap-2 rounded-xl border border-violet-500/30 bg-violet-500/5 p-2.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-violet-300">
            <CornerDownRightIcon className="size-3.5" /> Subcategorias de {nomeMae}
            <span className="font-normal text-muted-foreground">· opcional</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {filhas.map((c) => (
              <button key={c.id} type="button" onClick={() => onChange(valor === c.id ? maeAtual : c.id)} className={chipSub(valor === c.id)}>
                {c.nome}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
