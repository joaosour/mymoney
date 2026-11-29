// Aviso de que algo foi lançado (conta ou cartão), para a conferência com o banco oferecer
// somar o valor no saldo informado.

export type Lancado =
  | { tipo: "conta"; contaId: string; delta: number; descricao: string }
  | { tipo: "fatura"; cartaoId: string; competencia: string; delta: number; descricao: string }

const EVENTO = "mymoney:lancado"

export function avisarLancado(l: Lancado) {
  if (Math.abs(l.delta) < 0.005) return
  window.dispatchEvent(new CustomEvent<Lancado>(EVENTO, { detail: l }))
}

export function ouvirLancados(f: (l: Lancado) => void) {
  const h = (e: Event) => f((e as CustomEvent<Lancado>).detail)
  window.addEventListener(EVENTO, h)
  return () => window.removeEventListener(EVENTO, h)
}

