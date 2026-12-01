// Busca que também acha pelo valor: "153", "153,29", "153.29", "1.234,56", "1234,56", "R$ 153,29".
import { normalizar } from "@/lib/importacao/comum"

/** Jeitos de escrever o valor (para achar digitando qualquer um deles) */
function textosDoValor(valor: number) {
  const v = Math.abs(valor)
  const br = v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) // 1.234,56
  return `${br} ${br.replace(/\./g, "")} ${v.toFixed(2)}` // 1.234,56 1234,56 1234.56
}

/** Lê o que foi digitado como número (ou null se não for um valor) */
function numeroDigitado(q: string): { n: number; inteiro: boolean } | null {
  const t = q.replace(/r\$\s*/i, "").replace(/\s/g, "")
  if (!/^\d[\d.,]*$/.test(t)) return null
  // A última vírgula/ponto com 1-2 casas depois é a dos centavos; os outros são de milhar
  const m = t.match(/^(.*?)[.,](\d{1,2})$/)
  const inteiro = !m
  const n = m ? Number(`${m[1].replace(/[.,]/g, "")}.${m[2]}`) : Number(t.replace(/[.,]/g, ""))
  return Number.isFinite(n) ? { n, inteiro } : null
}

/** O texto (nome, categoria...) ou o valor combinam com a busca? */
export function combinaBusca(busca: string, texto: string, valor: number) {
  const q = busca.trim()
  if (!q) return true
  if (normalizar(texto).includes(normalizar(q))) return true
  const limpo = q.replace(/r\$\s*/i, "").trim()
  if (limpo && textosDoValor(valor).includes(limpo)) return true
  const num = numeroDigitado(q)
  if (!num) return false
  const v = Math.abs(valor)
  // "153" acha 153,00 e 153,29; "153,2" ou "153,29" acha o valor exato
  return num.inteiro ? Math.floor(v) === num.n : Math.abs(v - num.n) < 0.005
}
