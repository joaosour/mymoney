import { lerValor, RE_VALOR } from "./comum"
import type { LinhaPdf } from "./pdf-linhas"

/**
 * Em cabeçalhos do tipo
 *   "Total a Pagar ‖ Vencimento ‖ Seu limite é"
 *   "R$ 368,04     ‖ 10/11/2026 ‖ R$7.330,00"
 * devolve o segmento logo abaixo do rótulo (mesma coluna, linha seguinte).
 */
export function valorAbaixo(linhas: LinhaPdf[], rotulo: RegExp): string | null {
  for (let i = 0; i < linhas.length; i++) {
    const idx = linhas[i].segmentos.findIndex((s) => rotulo.test(s))
    if (idx < 0) continue
    const proxima = linhas[i + 1]
    if (proxima && proxima.pagina === linhas[i].pagina && proxima.segmentos[idx]) return proxima.segmentos[idx]
  }
  return null
}

/** Primeiro valor em reais na mesma linha do rótulo. */
export function valorNaLinha(linhas: LinhaPdf[], rotulo: RegExp): number | null {
  for (const l of linhas) {
    const idx = l.segmentos.findIndex((s) => rotulo.test(s))
    if (idx < 0) continue
    for (const s of l.segmentos.slice(idx)) {
      const limpo = s.replace(rotulo, "").trim()
      if (RE_VALOR.test(limpo) || RE_VALOR.test(s)) return lerValor(RE_VALOR.test(limpo) ? limpo : s)
    }
  }
  return null
}

/** Valor monetário sem "R$" na frente (colunas de valores da tabela de lançamentos). */
export const RE_VALOR_COLUNA = /^-?\s?\d{1,3}(?:\.\d{3})*,\d{2}(?:\s?-)?$/

export const RE_DDMM = /^\d{2}\/\d{2}$/
