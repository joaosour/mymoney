// Botões de colar nos campos de texto dos formulários (Configurações → Lançar e confirmar →
// Botão de colar). Ficam no aparelho e são sincronizados com os outros.
// - Flutuante: ao tocar num campo, aparece um "Colar" logo acima dele (não mexe no layout).
// - Fixo: um ícone de colar na ponta direita de cada campo, por dentro (o campo não muda de tamanho).
// Colar num campo que já tem texto junta com um espaço; campo de número/valor é substituído.
import { useSyncExternalStore } from "react"
import { toast } from "sonner"

import { gravarPreferencia } from "@/lib/preferencias"

export type ConfigColar = { flutuante: boolean; fixo: boolean }
const PADRAO: ConfigColar = { flutuante: true, fixo: false }
const CHAVE = "mymoney:colar"
const EVENTO = "mymoney:colar"

let cache: { bruto: string | null; valor: ConfigColar } = { bruto: "\u0000", valor: PADRAO }
export function lerConfigColar(): ConfigColar {
  let bruto: string | null = null
  try {
    bruto = localStorage.getItem(CHAVE)
  } catch {
    /* sem armazenamento */
  }
  if (bruto === cache.bruto) return cache.valor
  let valor = PADRAO
  try {
    valor = { ...PADRAO, ...(bruto ? (JSON.parse(bruto) as Partial<ConfigColar>) : {}) }
  } catch {
    /* valor inválido: padrão */
  }
  cache = { bruto, valor }
  return valor
}

export function gravarConfigColar(c: ConfigColar) {
  const igual = c.flutuante === PADRAO.flutuante && c.fixo === PADRAO.fixo
  gravarPreferencia(CHAVE, igual ? null : JSON.stringify(c))
  window.dispatchEvent(new Event(EVENTO))
}

export function useConfigColar() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerConfigColar,
    () => PADRAO,
  )
}

const TIPOS_TEXTO = new Set(["", "text", "search", "url", "email", "tel", "number"])

/** Campo onde faz sentido colar (texto, valor; não data/hora, caixas de marcar etc.) */
export function campoDeColar(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly && el.getAttribute("aria-hidden") !== "true" && !el.closest("[data-sem-colar]")
  if (!(el instanceof HTMLInputElement)) return false
  if (!TIPOS_TEXTO.has(el.getAttribute("type") ?? "")) return false
  return !el.disabled && !el.readOnly && el.getAttribute("aria-hidden") !== "true" && el.tabIndex !== -1 && !el.closest("[data-sem-colar]")
}

/** Campo de número/valor: colar substitui (juntar "10 20" não faz sentido) */
const ehNumerico = (el: HTMLInputElement | HTMLTextAreaElement) =>
  el instanceof HTMLInputElement && (el.type === "number" || el.type === "tel" || el.inputMode === "decimal" || el.inputMode === "numeric")

/** Troca o valor de um campo do React (que só ouve o evento "input") */
function definirValor(el: HTMLInputElement | HTMLTextAreaElement, valor: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, valor)
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

/** Lê a área de transferência e cola no campo (juntando com um espaço ao que já tem) */
export async function colarNoCampo(el: HTMLInputElement | HTMLTextAreaElement) {
  // Foca já (dentro do toque) para o teclado/cursor ficarem no campo
  if (document.activeElement !== el) el.focus({ preventScroll: true })
  let texto: string
  try {
    texto = await navigator.clipboard.readText()
  } catch {
    toast.error("Não deu para ler o que foi copiado", { description: "Permita colar quando o aparelho perguntar, ou segure no campo → Colar." })
    return
  }
  texto = el instanceof HTMLTextAreaElement ? texto.trim() : texto.replace(/\s*\r?\n\s*/g, " ").trim()
  if (!texto) {
    toast("Nada copiado para colar")
    return
  }
  const atual = el.value
  let novo = ehNumerico(el) || !atual.trim() ? texto : `${atual.replace(/\s+$/, "")} ${texto}`
  if (el.maxLength > 0) novo = novo.slice(0, el.maxLength)
  definirValor(el, novo)
  el.focus({ preventScroll: true })
  try {
    el.setSelectionRange(el.value.length, el.value.length)
  } catch {
    /* tipo sem seleção (ex.: number) */
  }
}
