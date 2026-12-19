// Sugestões de categoria para a descrição digitada (com o porquê), no lançamento rápido.
import { useMemo, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { HistoryIcon, SparklesIcon } from "lucide-react"

import { limpar } from "@/components/SugestoesDescricao"
import { useCategoriasTodas } from "@/lib/api-config"
import { hojeISO, somarDias } from "@/lib/datas"
import type { LancamentoFeito } from "@/lib/preenchimentoRapido"
import { supabase } from "@/lib/supabase"
import { sugerirCategorias, type RegistroHistorico } from "@/lib/sugestaoCategoria"
import { cn } from "@/lib/utils"

/** O que já foi lançado no último ano (conta e cartão), do mais recente para o mais antigo */
export function useLancamentosFeitos<T = LancamentoFeito[]>(ativo = true, select?: (l: LancamentoFeito[]) => T) {
  return useQuery({
    queryKey: ["lancamentos", "feitos-ultimo-ano"],
    enabled: ativo && !!supabase,
    staleTime: 10 * 60 * 1000,
    select,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("descricao, apelido, categoria_id, natureza, data, valor, conta_id, cartao_id, entidade, troca")
        .in("natureza", ["despesa", "receita"])
        .gte("data", somarDias(hojeISO(), -365))
        .order("data", { ascending: false })
        .order("criado_em", { ascending: false })
        .limit(5000)
      if (error) throw new Error(error.message)
      return ((data ?? []) as (Omit<LancamentoFeito, "texto" | "receita" | "troca"> & { descricao: string; apelido: string | null; natureza: string; troca: boolean | null })[]).map(
        ({ descricao, apelido, natureza, ...t }): LancamentoFeito => ({
          ...t,
          texto: limpar({ descricao, apelido }).trim(),
          receita: natureza === "receita",
          valor: Number(t.valor),
          troca: !!t.troca,
        }),
      )
    },
  })
}

/** Só os que têm categoria (fora do componente: o resultado não é refeito a cada tela) */
const comCategoria = (l: LancamentoFeito[]) =>
  l.flatMap((t): RegistroHistorico[] => (t.categoria_id ? [{ texto: t.texto, categoria_id: t.categoria_id, receita: t.receita, data: t.data }] : []))
export const useHistoricoCategorias = (ativo = true) => useLancamentosFeitos(ativo, comCategoria)

export type CategoriaEscolhida = { id: string; tipo: "despesa" | "receita" }

/** As categorias sugeridas para a descrição, prontas para tocar */
export function SugestoesCategoria({
  descricao,
  valor,
  onEscolher,
  soDespesa,
  soTipo,
  tipo,
  semSugestao,
  className,
}: {
  descricao: string
  valor: string | null
  onEscolher: (c: CategoriaEscolhida) => void
  /** No cartão só entra despesa */
  soDespesa?: boolean
  /** Só categorias deste tipo (o do registro) */
  soTipo?: "despesa" | "receita"
  /** Tipo já escolhido: pesa um pouco a favor */
  tipo?: "despesa" | "receita"
  /** O que mostrar quando não há sugestão (sem isso, pede para escolher na lista abaixo) */
  semSugestao?: ReactNode
  className?: string
}) {
  const historico = useHistoricoCategorias()
  const categorias = useCategoriasTodas()
  const lista = useMemo(
    () =>
      sugerirCategorias(descricao, historico.data ?? [], (categorias.data ?? []).filter((c) => (!soDespesa || c.tipo === "despesa") && (!soTipo || c.tipo === soTipo)), { limite: 3, tipo }),
    [descricao, historico.data, categorias.data, soDespesa, soTipo, tipo],
  )
  const cats = categorias.data ?? []
  const rotulo = (id: string) => {
    const c = cats.find((x) => x.id === id)
    if (!c) return "—"
    const pai = c.categoria_pai_id ? cats.find((x) => x.id === c.categoria_pai_id) : null
    return pai ? `${pai.nome} › ${c.nome}` : c.nome
  }

  if (historico.isLoading || categorias.isLoading) return <p className={cn("text-xs text-muted-foreground", className)}>Procurando nos seus registros…</p>
  if (!lista.length && semSugestao) return semSugestao
  if (!lista.length)
    return <p className={cn("text-xs text-muted-foreground", className)}>Sem sugestão para “{descricao.trim()}”: escolha abaixo ou veja depois.</p>
  return (
    <div className={cn("grid gap-1", className)}>
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <SparklesIcon className="size-3 text-amber-300" /> Sugestões para “{descricao.trim()}”
      </p>
      <ul className="flex flex-wrap gap-1">
        {lista.map((s, k) => {
          const c = cats.find((x) => x.id === s.id)
          const marcada = valor === s.id
          return (
            <li key={s.id} className="min-w-0 max-w-full">
              <button
                type="button"
                title={s.motivo}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => c && onEscolher({ id: c.id, tipo: c.tipo })}
                className={cn(
                  "flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-left transition-colors active:bg-muted",
                  marcada ? "border-emerald-400/60 bg-emerald-500/15" : k === 0 ? "border-amber-400/40 bg-amber-500/10" : "border-border",
                )}
              >
                {s.vezes > 0 ? <HistoryIcon className="size-3 shrink-0 text-muted-foreground" /> : <SparklesIcon className="size-3 shrink-0 text-muted-foreground" />}
                <span className="min-w-0">
                  <span className="block truncate text-xs leading-tight font-medium">
                    {rotulo(s.id)}
                    {c?.tipo === "receita" && <span className="ml-1 text-[10px] font-normal text-emerald-300">receita</span>}
                  </span>
                  <span className="block truncate text-[10px] leading-tight text-muted-foreground">{s.motivo}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
