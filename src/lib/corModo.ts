// Efeito no botão do modo: com "Só pessoal" ou "Só empresa" ativo, uma luz corre pela borda do
// botão (o fundo do app continua o padrão). Liga/desliga em Configurações e na engrenagem do Início.
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

const CHAVE = "mymoney:borda-modo"
const EVENTO = "mymoney:borda-modo"

/** Padrão: ligado */
export function lerBordaModo() {
  try {
    return localStorage.getItem(CHAVE) !== "nao"
  } catch {
    return true
  }
}

export function gravarBordaModo(ligado: boolean) {
  gravarPreferencia(CHAVE, ligado ? null : "nao")
  window.dispatchEvent(new Event(EVENTO))
}

export function useBordaModo() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerBordaModo,
    () => true,
  )
}

/** Cor da luz de cada modo (a mesma do botão) */
export const COR_BORDA_MODO = { pessoal: "oklch(0.75 0.15 235)", empresa: "oklch(0.82 0.16 80)" } as const
