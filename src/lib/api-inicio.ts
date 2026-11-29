import { useQuery } from "@tanstack/react-query"

import { composicaoDasFaturas } from "@/lib/composicao"
import { supabase } from "@/lib/supabase"
import type { FaturaResumo } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

/** Resumo das faturas de todos os cartões com competência entre os meses informados. */
export function useFaturasPeriodo(compInicio: string, compFim: string) {
  return useQuery({
    queryKey: ["fatura", "periodo", compInicio, compFim],
    queryFn: async () => {
      const lista = ((checar(
        await db()
          .from("vw_faturas_resumo")
          .select("*")
          .gte("competencia", compInicio)
          .lte("competencia", compFim)
          .order("competencia"),
      ) ?? []) as Record<string, unknown>[]).map(
        (f) =>
          ({
            ...f,
            total_compras: Number(f.total_compras),
            total_estornos: Number(f.total_estornos),
            total_fatura: Number(f.total_fatura),
            total_empresa: Number(f.total_empresa),
            total_pago: Number(f.total_pago),
            qtd_itens: Number(f.qtd_itens),
          }) as FaturaResumo,
      )
      const composicao = await composicaoDasFaturas(lista.map((f) => f.id))
      return lista.map((f) => ({ ...f, composicao: composicao.get(f.id) ?? { pessoal: 0, empresa: 0, iphone: 0 } }))
    },
  })
}

export type Gasto = {
  natureza: "despesa" | "estorno"
  valor: number
  entidade: "pessoal" | "empresa"
  categoria: string | null
  noCartao: boolean
}

/** Despesas (da conta e do cartão) e estornos com data no período, para os indicadores de gasto. */
export function useGastosPeriodo(inicio: string, fim: string) {
  return useQuery({
    queryKey: ["lancamentos", "gastos", inicio, fim],
    queryFn: async () =>
      ((checar(
        await db()
          .from("transacoes")
          .select("natureza, valor, entidade, cartao_id, categoria:categorias(nome)")
          .in("natureza", ["despesa", "estorno"])
          // Data que vale = processamento (parcelas, compras processadas depois) ou, sem ela, a data da compra
          .or(
            `and(data_processamento.is.null,data.gte.${inicio},data.lte.${fim}),` +
              `and(data_processamento.gte.${inicio},data_processamento.lte.${fim})`,
          ),
      ) ?? []) as unknown as {
        natureza: "despesa" | "estorno"
        valor: number
        entidade: "pessoal" | "empresa"
        cartao_id: string | null
        categoria: { nome: string } | null
      }[]).map(
        (t): Gasto => ({
          natureza: t.natureza,
          valor: Number(t.valor),
          entidade: t.entidade,
          categoria: t.categoria?.nome ?? null,
          noCartao: !!t.cartao_id,
        }),
      ),
  })
}
