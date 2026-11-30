// Trocas/empréstimos em aberto: o que saiu e ainda não voltou (a receber) e o que entrou e
// ainda não foi devolvido (a devolver). Saída e volta ligadas pelo mesmo vinculo_id.
import { useQuery } from "@tanstack/react-query"

import { temColunaTroca } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { ehEntrada } from "@/lib/tipos"

type Linha = { id: string; valor: number; natureza: string; vinculo_id: string | null }

export function useTrocasEmAberto() {
  return useQuery({
    queryKey: ["lancamentos", "trocas-em-aberto"],
    enabled: !!supabase && temColunaTroca(),
    queryFn: async () => {
      const { data, error } = await supabase!.from("transacoes").select("id, valor, natureza, vinculo_id").eq("troca", true).limit(2000)
      if (error) throw new Error(error.message)
      const grupos = new Map<string, number>()
      for (const t of (data ?? []) as Linha[]) {
        const k = t.vinculo_id ?? t.id
        const v = Number(t.valor) * (ehEntrada(t.natureza) || t.natureza === "estorno" ? -1 : 1)
        grupos.set(k, (grupos.get(k) ?? 0) + v)
      }
      let aReceber = 0
      let aDevolver = 0
      let abertas = 0
      for (const saldo of grupos.values()) {
        if (saldo > 0.005) {
          aReceber += saldo
          abertas++
        } else if (saldo < -0.005) {
          aDevolver += -saldo
          abertas++
        }
      }
      return { aReceber, aDevolver, abertas, total: data?.length ?? 0 }
    },
  })
}
