// Quanto de cada fatura é pessoal, empresa e iPhone (pelos itens), para os modos e a Projeção.
import { supabase } from "@/lib/supabase"
import { ehEmpresa, ehIphone, type Modo } from "@/lib/modo"
import type { FaturaResumo, Transacao } from "@/lib/tipos"

export type Composicao = { pessoal: number; empresa: number; iphone: number }

const r2 = (v: number) => Math.round(v * 100) / 100

/** Soma dos itens de cada fatura por grupo (compras − estornos). */
export async function composicaoDasFaturas(ids: string[]): Promise<Map<string, Composicao>> {
  const mapa = new Map<string, Composicao>()
  if (!supabase || ids.length === 0) return mapa
  const { data, error } = await supabase
    .from("transacoes")
    .select("fatura_id, natureza, valor, entidade, etiquetas, categoria:categorias(nome)")
    .in("fatura_id", ids)
  if (error) throw new Error(error.message)
  for (const t of (data ?? []) as unknown as (Pick<Transacao, "fatura_id" | "natureza" | "entidade" | "etiquetas"> & {
    valor: number
    categoria: { nome: string } | null
  })[]) {
    const v = t.natureza === "estorno" ? -Number(t.valor) : t.natureza === "despesa" ? Number(t.valor) : 0
    const alvo = { ...t, etiquetas: t.etiquetas ?? [], categoria: t.categoria ? { id: "", nome: t.categoria.nome } : null }
    const c = mapa.get(t.fatura_id!) ?? { pessoal: 0, empresa: 0, iphone: 0 }
    if (ehEmpresa(alvo)) c.empresa += v
    else c.pessoal += v
    if (ehIphone(alvo)) c.iphone += v
    mapa.set(t.fatura_id!, c)
  }
  for (const c of mapa.values()) {
    c.pessoal = r2(c.pessoal)
    c.empresa = r2(c.empresa)
    c.iphone = r2(c.iphone)
  }
  return mapa
}

/** Total da fatura no modo (Tudo = total real). */
export function totalNoModo(f: Pick<FaturaResumo, "total_fatura" | "composicao">, modo: Modo) {
  if (modo === "tudo" || !f.composicao) return f.total_fatura
  return f.composicao[modo]
}

/**
 * Quanto falta pagar da fatura no modo. Pagamentos parciais abatem primeiro
 * a parte do modo até o limite do que falta no total.
 */
export function restanteNoModo(f: Pick<FaturaResumo, "total_fatura" | "total_pago" | "composicao">, modo: Modo) {
  const restante = r2(f.total_fatura - f.total_pago)
  if (modo === "tudo" || !f.composicao) return restante
  return r2(Math.max(0, Math.min(restante, f.composicao[modo])))
}

/**
 * Diferença pequena depois de um pagamento (centavos de arredondamento, crédito que o banco
 * compensa na fatura seguinte...) não deixa a fatura "a pagar". Acima disso é pagamento parcial.
 */
export const TOLERANCIA_PAGAMENTO = 1

/** A fatura está quitada? (marcada como paga, ou paga com diferença de até R$ 1) */
export function faturaQuitada(f: Pick<FaturaResumo, "status" | "total_fatura" | "total_pago">) {
  const restante = r2(f.total_fatura - f.total_pago)
  return f.status === "paga" || (f.total_fatura > 0 && restante <= 0.005) || (f.total_pago > 0 && restante <= TOLERANCIA_PAGAMENTO)
}

export type EstadoFatura = "paga" | "aberta" | "fechada" | "vencida"

/** Situação da fatura hoje: paga, em aberto (ainda não fechou), fechada (a pagar) ou vencida. */
export function estadoDaFatura(
  f: Pick<FaturaResumo, "status" | "total_fatura" | "total_pago" | "data_fechamento" | "data_vencimento">,
  hoje: string,
): EstadoFatura {
  if (faturaQuitada(f)) return "paga"
  if (hoje < f.data_fechamento) return "aberta"
  return hoje > f.data_vencimento ? "vencida" : "fechada"
}
