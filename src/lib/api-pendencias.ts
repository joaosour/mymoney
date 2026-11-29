// Pendências: o que estava previsto para até hoje e ainda não foi resolvido —
// lançamentos previstos (pagar/receber) e faturas vencidas sem pagamento.
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { useConfiguracoes } from "@/lib/api-extrato"
import { useFaturasAPagar, type FaturaAPagar } from "@/lib/api-lancamentos"
import { normalizar, SELECT_COM_FATURA } from "@/lib/api-movimentos"
import { hojeISO } from "@/lib/datas"
import { useFiltroDoModo } from "@/lib/modo"
import { supabase } from "@/lib/supabase"
import { ehEntrada, type Transacao } from "@/lib/tipos"

export type Pendencia =
  | { tipo: "lancamento"; chave: string; data: string; valor: number; entrada: boolean; item: Transacao }
  | { tipo: "fatura"; chave: string; data: string; valor: number; entrada: false; fatura: FaturaAPagar }

/** Dias de atraso (0 = vence hoje). */
export function diasDeAtraso(data: string, hoje = hojeISO()) {
  return Math.round((Date.parse(hoje) - Date.parse(data)) / 86400000)
}

export function usePendencias() {
  const hoje = hojeISO()
  const config = useConfiguracoes()
  const inicio = config.data?.dataInicio ?? "2026-10-01"
  const select = useFiltroDoModo<Transacao>()

  const lancamentos = useQuery({
    queryKey: ["lancamentos", "pendencias", inicio, hoje],
    select,
    queryFn: async () => {
      if (!supabase) return []
      const { data, error } = await supabase
        .from("transacoes")
        .select(SELECT_COM_FATURA)
        .not("conta_id", "is", null)
        .eq("status", "pendente")
        .gte("data", inicio)
        .lte("data", hoje)
        .order("data")
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar)
    },
  })
  const faturas = useFaturasAPagar(inicio, hoje)

  const lista = useMemo<Pendencia[]>(() => {
    const l: Pendencia[] = [
      ...(lancamentos.data ?? []).map(
        (item): Pendencia => ({ tipo: "lancamento", chave: item.id, data: item.data, valor: item.valor, entrada: ehEntrada(item.natureza), item }),
      ),
      ...(faturas.data ?? []).map(
        (fatura): Pendencia => ({ tipo: "fatura", chave: `f-${fatura.id}`, data: fatura.data_vencimento, valor: fatura.restante, entrada: false, fatura }),
      ),
    ]
    // Do mais vencido para o mais atual
    return l.sort((a, b) => a.data.localeCompare(b.data))
  }, [lancamentos.data, faturas.data])

  return {
    lista,
    carregando: lancamentos.isLoading || faturas.isLoading,
    totalSaidas: lista.filter((p) => !p.entrada).reduce((a, p) => a + p.valor, 0),
    totalEntradas: lista.filter((p) => p.entrada).reduce((a, p) => a + p.valor, 0),
  }
}

// ---------- "Lembrar mais tarde" (vale só neste aparelho) ----------

const CHAVE_ADIADO = "mymoney:pendencias-lembrar-depois"

export function lembrarDepoisAte(): number {
  try {
    return Number(localStorage.getItem(CHAVE_ADIADO) ?? 0)
  } catch {
    return 0
  }
}

export function lembrarDepois(horas: number | "amanha") {
  const ate =
    horas === "amanha"
      ? (() => {
          const d = new Date()
          d.setDate(d.getDate() + 1)
          d.setHours(6, 0, 0, 0)
          return d.getTime()
        })()
      : Date.now() + horas * 3600_000
  try {
    localStorage.setItem(CHAVE_ADIADO, String(ate))
  } catch {
    /* sem armazenamento local */
  }
}
