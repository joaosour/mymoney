// Consultas que juntam conta e cartão: usadas pelo Início, Calendário, Projeção e Empresa.
import { compararCronologico, compararRecentes } from "@/lib/hora"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { useFiltroDoModo, useModo } from "@/lib/modo"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

/** Transação com a fatura em que caiu (quando é do cartão). */
export const SELECT_COM_FATURA =
  "*, categoria:categorias(id, nome), fatura:faturas!transacoes_fatura_id_fkey(id, competencia, data_vencimento, status)"

export const ETIQUETA_IPHONE = "iPhone"

export function normalizar(t: Record<string, unknown>) {
  return { ...t, valor: Number(t.valor), etiquetas: (t.etiquetas as string[] | undefined) ?? [] } as Transacao
}

/** Data que vale para o movimento: compras de cartão processadas depois usam o processamento. */
export function dataEfetiva(t: Transacao) {
  return t.cartao_id ? (t.data_processamento ?? t.data) : t.data
}

export { ehIphone } from "@/lib/modo"

/** Todas as transações (conta e cartão) com data efetiva no período. */
export function useTransacoesPeriodo(inicio: string, fim: string) {
  const select = useFiltroDoModo<Transacao>()
  return useQuery({
    queryKey: ["lancamentos", "periodo-tudo", inicio, fim],
    select,
    queryFn: async () => {
      const rows = checar(
        await db()
          .from("transacoes")
          .select(SELECT_COM_FATURA)
          .or(
            `and(data_processamento.is.null,data.gte.${inicio},data.lte.${fim}),` +
              `and(data_processamento.gte.${inicio},data_processamento.lte.${fim}),` +
              `and(conta_id.not.is.null,data.gte.${inicio},data.lte.${fim})`,
          )
          .order("data")
          .order("criado_em"),
      )
      // Lançamentos de conta valem pela data; de cartão, pela data efetiva
      return (rows ?? [])
        .map(normalizar)
        .filter((t) => {
          const d = dataEfetiva(t)
          return d >= inicio && d <= fim
        })
        .sort(compararCronologico)
    },
  })
}

/** Movimentos mais recentes (até hoje), paginados. */
export function useMovimentosRecentes(ate: string, pagina: number, porPagina = 10, origem: "conta" | "cartao" | "tudo" = "tudo") {
  const { modo } = useModo()
  return useQuery({
    queryKey: ["lancamentos", "recentes", ate, pagina, porPagina, modo, origem],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const de = pagina * porPagina
      let consulta = db().from("transacoes").select(SELECT_COM_FATURA, { count: "exact" }).lte("data", ate)
      if (origem === "conta") consulta = consulta.not("conta_id", "is", null)
      else if (origem === "cartao") consulta = consulta.not("cartao_id", "is", null)
      // Filtro do modo no banco (para a paginação contar certo)
      if (modo !== "tudo") {
        const ids = await idsCategoriasIphone()
        const lista = ids.length ? ids.join(",") : "00000000-0000-0000-0000-000000000000"
        consulta =
          modo === "empresa"
            ? consulta.or(`entidade.eq.empresa,etiquetas.cs.{${ETIQUETA_IPHONE}},categoria_id.in.(${lista})`)
            : consulta
                .eq("entidade", "pessoal")
                .not("etiquetas", "cs", `{${ETIQUETA_IPHONE}}`)
                .or(`categoria_id.is.null,categoria_id.not.in.(${lista})`)
      }
      const { data, error, count } = await consulta
        // Mesma ordem do Extrato: data, hora (sem hora fica embaixo no dia) e quando foi criado
        .order("data", { ascending: false })
        .order("hora", { ascending: false, nullsFirst: false })
        .order("criado_em", { ascending: false })
        .range(de, de + porPagina - 1)
      if (error) throw new Error(error.message)
      return { itens: (data ?? []).map(normalizar).sort(compararRecentes), total: count ?? 0 }
    },
  })
}

/** Ids das categorias de iPhone (nome contém "iphone"). */
export async function idsCategoriasIphone() {
  return ((checar(await db().from("categorias").select("id").ilike("nome", "%iphone%")) ?? []) as { id: string }[]).map((c) => c.id)
}

/** Todas as transações com a etiqueta iPhone (conta e cartão), de todos os tempos. */
export function useTransacoesIphone() {
  return useQuery({
    queryKey: ["lancamentos", "iphone"],
    queryFn: async () => {
      // Etiqueta iPhone ou categoria iPhone
      const categorias = await idsCategoriasIphone()
      const filtro = [`etiquetas.cs.{${ETIQUETA_IPHONE}}`]
      if (categorias.length) filtro.push(`categoria_id.in.(${categorias.join(",")})`)
      return (
        checar(await db().from("transacoes").select(SELECT_COM_FATURA).or(filtro.join(",")).order("data", { ascending: false })) ?? []
      )
        .map(normalizar)
        .sort(compararRecentes)
    },
  })
}

/** Fatura de uma transação de cartão (quando não veio junto na consulta). */
export function useFaturaDaTransacao(faturaId: string | null | undefined) {
  return useQuery({
    queryKey: ["fatura", "por-id", faturaId],
    enabled: !!faturaId,
    queryFn: async () =>
      checar(
        await db().from("faturas").select("id, competencia, data_vencimento, status").eq("id", faturaId!).maybeSingle(),
      ) as FaturaCurta | null,
  })
}

export type FaturaCurta = { id: string; competencia: string; data_vencimento: string; status: "aberta" | "fechada" | "paga" }

/** Uma compra parcelada conta uma vez só: agrupa as parcelas pelo parcelamento. */
export function compras(itens: Transacao[]) {
  const vistas = new Map<string, { principal: Transacao; parcelas: Transacao[]; total: number }>()
  for (const t of itens) {
    const chave = t.parcelamento_id ?? t.id
    const g = vistas.get(chave)
    const v = t.natureza === "estorno" ? -t.valor : t.valor
    if (g) {
      g.parcelas.push(t)
      g.total += v
      if ((t.parcela_numero ?? 0) < (g.principal.parcela_numero ?? 0)) g.principal = t
    } else vistas.set(chave, { principal: t, parcelas: [t], total: v })
  }
  return [...vistas.values()]
}
