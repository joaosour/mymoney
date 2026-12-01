// Situação da fatura (aberta / fechada / paga) a partir dos pagamentos confirmados.
// Chamado sempre que um pagamento de fatura é excluído, volta para previsto ou muda de valor:
// assim a fatura não fica "paga" sem pagamento.
import { TOLERANCIA_PAGAMENTO } from "@/lib/composicao"
import { hojeISO } from "@/lib/datas"
import { supabase } from "@/lib/supabase"

export type SituacaoFatura = "aberta" | "fechada" | "paga"

export async function recalcularSituacaoFatura(faturaId: string | null | undefined) {
  if (!faturaId || !supabase) return
  const [{ data: f }, { data: pagos }] = await Promise.all([
    supabase.from("vw_faturas_resumo").select("total_fatura, data_fechamento").eq("id", faturaId).maybeSingle(),
    supabase.from("transacoes").select("valor").eq("natureza", "pagamento_fatura").eq("fatura_paga_id", faturaId).eq("status", "pago"),
  ])
  if (!f) return
  const total = Number(f.total_fatura)
  const pago = (pagos ?? []).reduce((a, p) => a + Number(p.valor), 0)
  const status: SituacaoFatura =
    total > 0 && pago > 0 && pago >= total - TOLERANCIA_PAGAMENTO ? "paga" : hojeISO() >= (f.data_fechamento as string) ? "fechada" : "aberta"
  await supabase.from("faturas").update({ status }).eq("id", faturaId)
}

/** Para vários registros: recalcula as faturas que eles pagam (sem repetir) */
export async function recalcularFaturasDe(itens: { fatura_paga_id?: string | null }[]) {
  const ids = [...new Set(itens.map((t) => t.fatura_paga_id).filter(Boolean))] as string[]
  for (const id of ids) await recalcularSituacaoFatura(id)
}
