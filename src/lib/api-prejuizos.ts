// Prejuízos do Brick: aparelho com defeito que o fornecedor não cobriu, ressarcimento ao cliente etc.
// Entram como redução do lucro (e da meta) na data em que aconteceram.
import { useQuery } from "@tanstack/react-query"

import { tabelaAusente } from "@/lib/api-brick"
import { supabase } from "@/lib/supabase"

export type TipoPrejuizo = "compra_defeito" | "venda_ressarcimento" | "outro"
export const NOMES_PREJUIZO: Record<TipoPrejuizo, { rotulo: string; ajuda: string }> = {
  compra_defeito: { rotulo: "Defeito na compra", ajuda: "O aparelho veio com defeito e o fornecedor não cobriu" },
  venda_ressarcimento: { rotulo: "Ressarcimento ao cliente", ajuda: "Vendi, deu defeito e devolvi parte ou todo o valor" },
  outro: { rotulo: "Outro prejuízo", ajuda: "Perda de outro tipo" },
}

export type Prejuizo = { id: number; produto_id: number | null; pedido_id: number | null; tipo: TipoPrejuizo; valor: number; data: string; motivo: string | null }

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

export function usePrejuizos() {
  return useQuery({
    queryKey: ["brick", "prejuizos"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_prejuizos").select("*").order("data", { ascending: false }).limit(5000)
      if (r.error) {
        if (tabelaAusente(r.error.message)) return [] as Prejuizo[]
        throw new Error(r.error.message)
      }
      return ((r.data ?? []) as Prejuizo[]).map((p) => ({ ...p, valor: Number(p.valor) }))
    },
  })
}

export async function salvarPrejuizo(p: Omit<Prejuizo, "id"> & { id?: number }) {
  const { id, ...dados } = p
  const r = id ? await db().from("brick_prejuizos").update(dados).eq("id", id) : await db().from("brick_prejuizos").insert(dados)
  if (r.error) throw new Error(r.error.message)
}
export async function excluirPrejuizo(id: number) {
  const r = await db().from("brick_prejuizos").delete().eq("id", id)
  if (r.error) throw new Error(r.error.message)
}
