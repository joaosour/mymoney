// Rascunho da adição rápida: ao ir para Configurações pelo botão do formulário, o que já foi
// preenchido fica guardado e o formulário reabre igual quando você sai de Configurações.
export type RascunhoRapida = { modo: "conta" | "cartao"; form: unknown; i: number; confirmando: unknown }

const EVENTO = "mymoney:abrir-rapida"
let rascunho: RascunhoRapida | null = null
let reabrir = false

export function guardarRascunhoRapida(r: RascunhoRapida) {
  rascunho = r
  reabrir = true
}

/** Pega (e consome) o rascunho guardado */
export function pegarRascunhoRapida() {
  const r = rascunho
  rascunho = null
  return r
}

export const temRascunhoParaReabrir = () => reabrir && !!rascunho

/** Reabre o formulário (se havia rascunho guardado ao ir para Configurações) */
export function pedirReabrirRapida() {
  if (!reabrir || !rascunho) return
  reabrir = false
  window.dispatchEvent(new Event(EVENTO))
}

export function ouvirReabrirRapida(f: () => void) {
  window.addEventListener(EVENTO, f)
  return () => window.removeEventListener(EVENTO, f)
}
