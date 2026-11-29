// Mini gestão da empresa: aparelhos (iPhones) comprados e vendidos.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { supabase } from "@/lib/supabase"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

export type FormaCompra = "pix" | "cartao" | "dinheiro" | "outro"

export type Aparelho = {
  id: string
  modelo: string
  imei: string | null
  origem: "fornecedor" | "cliente"
  contraparte: string | null
  data_compra: string
  custo: number
  forma_compra: FormaCompra
  compra_transacao_id: string | null
  status: "estoque" | "vendido"
  data_venda: string | null
  valor_venda: number | null
  comprador: string | null
  venda_transacao_id: string | null
  observacao: string | null
  criado_em: string
}

export const NOMES_FORMA: Record<FormaCompra, string> = {
  pix: "Pix",
  cartao: "Cartão de crédito",
  dinheiro: "Dinheiro",
  outro: "Outro",
}

/** A tabela ainda não existe no banco (migração 20261130000100 não rodada). */
export class TabelaAusente extends Error {}

export function useAparelhos() {
  return useQuery({
    queryKey: ["aparelhos"],
    retry: (n, e) => !(e instanceof TabelaAusente) && n < 2,
    queryFn: async () => {
      const { data, error } = await db().from("aparelhos").select("*").order("data_compra", { ascending: false })
      if (error) {
        if (/aparelhos/.test(error.message) && /(does not exist|schema cache|not find)/i.test(error.message))
          throw new TabelaAusente(error.message)
        throw new Error(error.message)
      }
      return (data ?? []).map(
        (a) =>
          ({
            ...a,
            custo: Number(a.custo),
            valor_venda: a.valor_venda == null ? null : Number(a.valor_venda),
          }) as Aparelho,
      )
    },
  })
}

export type DadosAparelho = Omit<Aparelho, "id" | "criado_em">

export function useSalvarAparelho() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...dados }: Partial<DadosAparelho> & { id?: string }) => {
      const r = id
        ? await db().from("aparelhos").update(dados).eq("id", id)
        : await db().from("aparelhos").insert(dados)
      if (r.error) throw new Error(r.error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aparelhos"] }),
  })
}

export function useExcluirAparelho() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const r = await db().from("aparelhos").delete().eq("id", id)
      if (r.error) throw new Error(r.error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aparelhos"] }),
  })
}

/** Lucro de um aparelho vendido (null se ainda em estoque). */
export function lucroDe(a: Aparelho) {
  return a.status === "vendido" && a.valor_venda != null ? a.valor_venda - a.custo : null
}
