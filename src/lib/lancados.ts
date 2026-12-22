// Aviso de que algo foi lançado (conta ou cartão) ou confirmado/desconfirmado, para a conferência
// com o banco oferecer somar (ou subtrair) o valor no saldo informado.
import { gravarPreferencia } from "@/lib/preferencias"

export type Lancado =
  | { tipo: "conta"; contaId: string; delta: number; descricao: string; transacaoId?: string }
  | { tipo: "fatura"; cartaoId: string; competencia: string; delta: number; descricao: string; transacaoId?: string }

const EVENTO = "mymoney:lancado"
const EVENTO_DESCONFIRMADO = "mymoney:desconfirmado"

export function avisarLancado(l: Lancado) {
  if (Math.abs(l.delta) < 0.005) return
  window.dispatchEvent(new CustomEvent<Lancado>(EVENTO, { detail: l }))
}

export function ouvirLancados(f: (l: Lancado) => void) {
  const h = (e: Event) => f((e as CustomEvent<Lancado>).detail)
  window.addEventListener(EVENTO, h)
  return () => window.removeEventListener(EVENTO, h)
}

// Importação de arquivo de extrato: o banco já tinha esses movimentos, então o saldo informado não acompanha
let pausadoAte = 0
export function pausarAcompanhamento(ms = 8000) {
  pausadoAte = Date.now() + ms
}
export const acompanhamentoPausado = () => Date.now() < pausadoAte

/** Um registro voltou de confirmado para previsto */
export type Desconfirmado = { transacaoId: string; descricao: string }

export function ouvirDesconfirmados(f: (d: Desconfirmado) => void) {
  const h = (e: Event) => f((e as CustomEvent<Desconfirmado>).detail)
  window.addEventListener(EVENTO_DESCONFIRMADO, h)
  return () => window.removeEventListener(EVENTO_DESCONFIRMADO, h)
}

type Antes = { id: string; status: string; natureza: string; valor: number; data: string; conta_id: string | null; descricao: string; apelido?: string | null }

const entra = (n: string) => n === "receita" || n === "transferencia_entrada"

/**
 * Chamar depois de salvar uma mudança de situação de um lançamento da conta:
 * previsto → confirmado (até hoje) oferece somar no banco; confirmado → previsto oferece subtrair
 * (se antes foi somado).
 */
export function avisarMudancaDeSituacao(antes: Antes, novoStatus: string | undefined, novaData?: string, novoValor?: number) {
  if (!novoStatus || novoStatus === antes.status || !antes.conta_id) return
  const descricao = antes.apelido?.trim() || antes.descricao
  const hoje = new Date()
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`
  if (antes.status === "pendente" && novoStatus === "pago") {
    // Guarda a data que estava prevista (se mudou), para poder voltar a ela depois
    if (novaData && novaData !== antes.data) guardarDataPrevista(antes.id, antes.data)
    if ((novaData ?? antes.data) > hojeISO) return
    const valor = novoValor ?? antes.valor
    avisarLancado({ tipo: "conta", contaId: antes.conta_id, delta: entra(antes.natureza) ? valor : -valor, descricao, transacaoId: antes.id })
  } else if (antes.status === "pago" && novoStatus === "pendente") {
    window.dispatchEvent(new CustomEvent<Desconfirmado>(EVENTO_DESCONFIRMADO, { detail: { transacaoId: antes.id, descricao } }))
  }
}

// ---------- O que foi somado no banco por registro (para poder subtrair depois) ----------

export type Somado = { grupo: "contas" | "faturas"; id: string; delta: number }
const CHAVE_SOMADOS = "mymoney:somados-banco"

export function lerSomados(): Record<string, Somado> {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_SOMADOS) ?? "{}") as Record<string, Somado>
  } catch {
    return {}
  }
}

export function guardarSomado(transacaoId: string, s: Somado | null) {
  const todos = lerSomados()
  if (s) todos[transacaoId] = s
  else delete todos[transacaoId]
  gravarPreferencia(CHAVE_SOMADOS, Object.keys(todos).length ? JSON.stringify(todos) : null)
}

// ---------- Data que estava prevista antes de confirmar (para voltar a ela) ----------

const CHAVE_DATAS = "mymoney:datas-previstas"

export function lerDataPrevista(transacaoId: string): string | null {
  try {
    return (JSON.parse(localStorage.getItem(CHAVE_DATAS) ?? "{}") as Record<string, string>)[transacaoId] ?? null
  } catch {
    return null
  }
}

export function guardarDataPrevista(transacaoId: string, data: string | null) {
  let todas: Record<string, string> = {}
  try {
    todas = JSON.parse(localStorage.getItem(CHAVE_DATAS) ?? "{}") as Record<string, string>
  } catch {
    /* começa do zero */
  }
  if (data) todas[transacaoId] = data
  else delete todas[transacaoId]
  gravarPreferencia(CHAVE_DATAS, Object.keys(todas).length ? JSON.stringify(todas) : null)
}
