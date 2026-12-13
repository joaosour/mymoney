// Sugestões de categoria para a descrição digitada (com o porquê), no lançamento rápido.
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { HistoryIcon, SparklesIcon } from "lucide-react"

import { limpar } from "@/components/SugestoesDescricao"
import { useCategoriasTodas } from "@/lib/api-config"
import { hojeISO, somarDias } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import { sugerirCategorias, type RegistroHistorico } from "@/lib/sugestaoCategoria"
import { cn } from "@/lib/utils"

/** O que já foi lançado com categoria no último ano (conta e cartão) */
export function useHistoricoCategorias(ativo = true) {
  return useQuery({
    queryKey: ["lancamentos", "historico-categorias"],
    enabled: ativo && !!supabase,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("descricao, apelido, categoria_id, natureza, data")
        .not("categoria_id", "is", null)
        .in("natureza", ["despesa", "receita"])
        .gte("data", somarDias(hojeISO(), -365))
        .order("data", { ascending: false })
        .limit(5000)
      if (error) throw new Error(error.message)
      return ((data ?? []) as { descricao: string; apelido: string | null; categoria_id: string; natureza: string; data: string }[]).map(
        (t): RegistroHistorico => ({ texto: limpar(t).trim(), categoria_id: t.categoria_id, receita: t.natureza === "receita", data: t.data }),
      )
    },
  })
}

export type CategoriaEscolhida = { id: string; tipo: "despesa" | "receita" }

/** As categorias sugeridas para a descrição, prontas para tocar */
export function SugestoesCategoria({
  descricao,
  valor,
  onEscolher,
  soDespesa,
  tipo,
  className,
}: {
  descricao: string
  valor: string | null
  onEscolher: (c: CategoriaEscolhida) => void
  /** No cartão só entra despesa */
  soDespesa?: boolean
  /** Tipo já escolhido: pesa um pouco a favor */
  tipo?: "despesa" | "receita"
  className?: string
}) {
  const historico = useHistoricoCategorias()
  const categorias = useCategoriasTodas()
  const lista = useMemo(
    () =>
      sugerirCategorias(descricao, historico.data ?? [], (categorias.data ?? []).filter((c) => !soDespesa || c.tipo === "despesa"), { limite: 3, tipo }),
    [descricao, historico.data, categorias.data, soDespesa, tipo],
  )
  const cats = categorias.data ?? []
  const rotulo = (id: string) => {
    const c = cats.find((x) => x.id === id)
    if (!c) return "—"
    const pai = c.categoria_pai_id ? cats.find((x) => x.id === c.categoria_pai_id) : null
    return pai ? `${pai.nome} › ${c.nome}` : c.nome
  }

  if (historico.isLoading || categorias.isLoading) return <p className={cn("text-xs text-muted-foreground", className)}>Procurando nos seus registros…</p>
  if (!lista.length)
    return <p className={cn("text-xs text-muted-foreground", className)}>Sem sugestão para “{descricao.trim()}”: escolha abaixo ou veja depois.</p>
  return (
    <div className={cn("grid gap-1.5", className)}>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        <SparklesIcon className="size-3.5 text-amber-300" /> Sugestões para “{descricao.trim()}”
      </p>
      <ul className="grid gap-1.5">
        {lista.map((s, k) => {
          const c = cats.find((x) => x.id === s.id)
          const marcada = valor === s.id
          return (
            <li key={s.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => c && onEscolher({ id: c.id, tipo: c.tipo })}
                className={cn(
                  "flex w-full min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors active:bg-muted",
                  marcada ? "border-emerald-400/60 bg-emerald-500/15" : k === 0 ? "border-amber-400/40 bg-amber-500/10" : "border-border",
                )}
              >
                {s.vezes > 0 ? <HistoryIcon className="size-4 shrink-0 text-muted-foreground" /> : <SparklesIcon className="size-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{rotulo(s.id)}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{s.motivo}</span>
                </span>
                <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[10px]", c?.tipo === "receita" ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300")}>
                  {c?.tipo === "receita" ? "receita" : "despesa"}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
