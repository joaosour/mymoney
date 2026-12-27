// Rascunho da adição rápida: ao ir para Configurações pelo botão do formulário, o que já foi
// preenchido fica guardado e o formulário reabre igual quando você sai de Configurações.
// Também é por aqui que outra tela pede para abrir o formulário.
export type RascunhoRapida = {
  modo: "conta" | "cartao"
  form: unknown
  i: number
  /** Etapa mais adiante a que já se chegou (sem isto, vale a atual) */
  ate?: number
  confirmando: unknown
  /** Lançamentos de uma frase, na revisão */
  frase?: unknown
  pedido?: PedidoDeFrase | null
  /** Item da fila que está aberto para editar */
  editando?: unknown
  /** Aviso do banco (lib/avisosBanco) que está sendo lançado */
  aviso?: string | null
}

/** "Gastei 45 no mercado" contado em outra tela (o Assistente): abre na revisão, para conferir e salvar */
export type PedidoDeFrase = {
  texto: string
  /** O dia em que foi dito: "ontem" conta a partir dele */
  hoje: string
  /** Fala da conversa que fica marcada quando for salvo */
  fala: string
}

const EVENTO = "mymoney:abrir-rapida"
let rascunho: RascunhoRapida | null = null
let pedido: PedidoDeFrase | null = null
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

export const abrirRapida = () => void window.dispatchEvent(new Event(EVENTO))

/** Reabre o formulário (se havia rascunho guardado ao ir para Configurações) */
export function pedirReabrirRapida() {
  if (!reabrir || !rascunho) return
  reabrir = false
  abrirRapida()
}

export function abrirRapidaComFrase(p: PedidoDeFrase) {
  pedido = p
  abrirRapida()
}

/** Pega (e consome) a frase pedida por outra tela */
export function pegarPedidoDeFrase() {
  const p = pedido
  pedido = null
  return p
}

export function ouvirReabrirRapida(f: () => void) {
  window.addEventListener(EVENTO, f)
  return () => window.removeEventListener(EVENTO, f)
}
