import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { supabase } from "@/lib/supabase"
import type { Conta } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

export function useSalvarConta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      ...dados
    }: Pick<Conta, "id" | "nome" | "banco" | "saldo_inicial" | "data_saldo_inicial" | "entidade_padrao">) => {
      checar(await db().from("contas").update(dados).eq("id", id))
    },
    // O saldo inicial muda a projeção e os indicadores
    onSuccess: () => Promise.all(["contas", "lancamentos", "faturas-a-pagar"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

export type CategoriaCompleta = {
  id: string
  nome: string
  tipo: "receita" | "despesa"
  ativa: boolean
  usos: number
  categoria_pai_id: string | null
  icone?: string | null
}

/** Todas as categorias (inclusive arquivadas), com quantos lançamentos usam cada uma. */
export function useCategoriasTodas() {
  return useQuery({
    queryKey: ["categorias", "todas"],
    // Conta o uso de cada categoria em todas as transações: não precisa refazer a todo momento
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const cats = (checar(await db().from("categorias").select("id, nome, tipo, ativa, categoria_pai_id, icone").order("nome")) ?? []) as Omit<
        CategoriaCompleta,
        "usos"
      >[]
      const usos = (checar(await db().from("transacoes").select("categoria_id").not("categoria_id", "is", null)) ?? []) as {
        categoria_id: string
      }[]
      const contagem = new Map<string, number>()
      for (const u of usos) contagem.set(u.categoria_id, (contagem.get(u.categoria_id) ?? 0) + 1)
      return cats.map((c) => ({ ...c, usos: contagem.get(c.id) ?? 0 })) as CategoriaCompleta[]
    },
  })
}

export function useSalvarCategoria() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (c: {
      id?: string
      nome: string
      tipo: "receita" | "despesa"
      ativa: boolean
      categoria_pai_id?: string | null
    }) => {
      const pai = c.categoria_pai_id ?? null
      if (c.id) checar(await db().from("categorias").update({ nome: c.nome, ativa: c.ativa, categoria_pai_id: pai }).eq("id", c.id))
      else checar(await db().from("categorias").insert({ nome: c.nome, tipo: c.tipo, ativa: true, categoria_pai_id: pai }))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categorias"] }),
  })
}

export function useSalvarBanco() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (b: { id: string; nome: string; sigla: string; cor: string; cor_texto: string }) => {
      checar(await db().from("bancos").upsert(b))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bancos"] }),
  })
}

export function useExcluirBanco() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      checar(await db().from("bancos").delete().eq("id", id))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bancos"] }),
  })
}
