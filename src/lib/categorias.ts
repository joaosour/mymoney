// Regras de categoria: nome sempre arrumado (espaços e primeira letra maiúscula) e
// comparação sem diferenciar maiúsculas/minúsculas nem acentos — evita "mercado",
// "Mercado" e "MERCADO" como categorias diferentes.
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { supabase } from "@/lib/supabase"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

/** "  feira   livre " → "Feira livre" (mantém o resto como foi digitado, ex.: siglas). */
export function arrumarNome(nome: string) {
  const limpo = nome.replace(/\s+/g, " ").trim()
  return limpo ? limpo.charAt(0).toLocaleUpperCase("pt-BR") + limpo.slice(1) : ""
}

/** Chave de comparação: minúsculas, sem acentos e sem espaços extras. */
export function chaveNome(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

export type CategoriaDaLista = { id: string; nome: string; nivel: number }

/**
 * Categoria de uma linha de importação, sempre dentro da lista do tipo dela (há nomes iguais em
 * despesas e receitas). A escolhida à mão vem pelo id; a sugerida, só pelo nome (com nomes
 * repetidos, vale a principal).
 */
export function idDaCategoria(linha: { categoriaId?: string | null; categoriaNome: string | null }, lista: CategoriaDaLista[]) {
  if (linha.categoriaId) return linha.categoriaId
  if (!linha.categoriaNome) return null
  const iguais = lista.filter((c) => c.nome === linha.categoriaNome)
  return (iguais.find((c) => c.nivel === 0) ?? iguais[0])?.id ?? null
}

type CategoriaBanco = { id: string; nome: string; tipo: "receita" | "despesa"; ativa: boolean; categoria_pai_id: string | null }

/** Procura uma categoria do tipo com o mesmo nome (sem diferenciar maiúsculas/acentos). */
export async function acharCategoria(nome: string, tipo: "receita" | "despesa") {
  const { data, error } = await db().from("categorias").select("id, nome, tipo, ativa, categoria_pai_id").eq("tipo", tipo)
  if (error) throw new Error(error.message)
  const chave = chaveNome(nome)
  return ((data ?? []) as CategoriaBanco[]).find((c) => chaveNome(c.nome) === chave) ?? null
}

/**
 * Cria a categoria (ou subcategoria) — ou devolve a que já existe com o mesmo nome,
 * reativando se estava arquivada. O nome é arrumado automaticamente.
 */
export function useCriarCategoria() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ nome, tipo, pai }: { nome: string; tipo: "receita" | "despesa"; pai: string | null }) => {
      const arrumado = arrumarNome(nome)
      if (!arrumado) throw new Error("Digite um nome")
      const existente = await acharCategoria(arrumado, tipo)
      if (existente) {
        if (!existente.ativa) await db().from("categorias").update({ ativa: true }).eq("id", existente.id)
        return { id: existente.id, nome: existente.nome, jaExistia: true }
      }
      const { data, error } = await db()
        .from("categorias")
        .insert({ nome: arrumado, tipo, ativa: true, categoria_pai_id: pai })
        .select("id, nome")
        .single()
      if (error) throw new Error(error.message)
      return { id: data.id as string, nome: data.nome as string, jaExistia: false }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categorias"] }),
  })
}

/**
 * Unifica: todos os lançamentos (e subcategorias) de `origem` passam para `destino`,
 * e `origem` é apagada.
 */
export function useUnificarCategorias() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ origem, destino }: { origem: string; destino: string }) => {
      if (origem === destino) throw new Error("Escolha outra categoria")
      const t = await db().from("transacoes").update({ categoria_id: destino }).eq("categoria_id", origem).select("id")
      if (t.error) throw new Error(t.error.message)
      // Subcategorias da origem passam a ficar embaixo do destino (se o destino for principal)
      const dest = await db().from("categorias").select("categoria_pai_id").eq("id", destino).single()
      if (dest.error) throw new Error(dest.error.message)
      const novaMae = dest.data.categoria_pai_id ?? destino
      const s = await db().from("categorias").update({ categoria_pai_id: novaMae }).eq("categoria_pai_id", origem)
      if (s.error) throw new Error(s.error.message)
      const d = await db().from("categorias").delete().eq("id", origem)
      if (d.error) throw new Error(d.error.message)
      return t.data?.length ?? 0
    },
    onSuccess: () =>
      Promise.all(["categorias", "lancamentos", "itens", "fatura"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

/** Troca o ícone da categoria (galeria). `null` volta ao sugerido pelo nome. */
export function useSalvarIconeCategoria() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, icone }: { id: string; icone: string | null }) => {
      const r = await db().from("categorias").update({ icone }).eq("id", id)
      if (r.error) throw new Error(r.error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categorias"] }),
  })
}
