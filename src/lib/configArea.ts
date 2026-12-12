// Atalho de configurações em cada área que tem personalização (Configurações → App e aparelho →
// Atalho de configurações): um botão de engrenagem que abre, ali mesmo, as opções daquela área.
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

export type AreaConfig = "inicio" | "extrato" | "lancamentos" | "faturas" | "brick" | "classificar" | "navegacao" | "formularios" | "importar" | "recorrencias" | "projecao"

/** Telas que têm opções próprias (o cabeçalho mostra a engrenagem sozinho) */
export const AREA_POR_ROTA: Record<string, AreaConfig> = {
  "/": "inicio",
  "/extrato": "extrato",
  "/lancamentos": "lancamentos",
  "/faturas": "faturas",
  "/brick": "brick",
  "/classificar": "classificar",
  "/recorrencias": "recorrencias",
  "/projecao": "projecao",
}

const CHAVE = "mymoney:atalho-config"
const EVENTO = "mymoney:atalho-config"

export function lerAtalhoConfig() {
  try {
    return localStorage.getItem(CHAVE) !== "nao"
  } catch {
    return true
  }
}

export function gravarAtalhoConfig(mostrar: boolean) {
  gravarPreferencia(CHAVE, mostrar ? null : "nao")
  window.dispatchEvent(new Event(EVENTO))
}

export function useAtalhoConfig() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerAtalhoConfig,
    () => true,
  )
}
