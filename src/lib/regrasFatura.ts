// Regras de fatura sem dependências: usadas pelo app (lib/composicao) e pela função que manda as
// notificações (api/enviar-lembretes.ts). Uma regra só, nos dois lugares.

/**
 * Diferença pequena depois de um pagamento (centavos de arredondamento, crédito que o banco
 * compensa na fatura seguinte...) não deixa a fatura "a pagar". Acima disso é pagamento parcial.
 */
export const TOLERANCIA_PAGAMENTO = 1

const r2 = (v: number) => Math.round(v * 100) / 100

/** A fatura está quitada? (marcada como paga, ou paga com diferença de até R$ 1) */
export function faturaQuitada(f: { status: string; total_fatura: number | string; total_pago: number | string }) {
  const total = Number(f.total_fatura)
  const pago = Number(f.total_pago)
  const restante = r2(total - pago)
  return f.status === "paga" || (total > 0 && restante <= 0.005) || (pago > 0 && restante <= TOLERANCIA_PAGAMENTO)
}

/** Ainda tem algo a pagar nessa fatura? */
export const faturaEmAberto = (f: { status: string; total_fatura: number | string; total_pago: number | string }) =>
  !faturaQuitada(f) && r2(Number(f.total_fatura) - Number(f.total_pago)) > 0.005
