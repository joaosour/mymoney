// Preferências da tela de Recorrências (engrenagem da tela e Configurações → Preferências).
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

const CHAVE_FIXO = "mymoney:recorrencias-calendario-fixo"
const EVENTO = "mymoney:pref-recorrencias"

/** Calendário dos dias preso no topo ao rolar (padrão: ligado) */
export function lerCalendarioFixo() {
  try {
    return localStorage.getItem(CHAVE_FIXO) !== "nao"
  } catch {
    return true
  }
}

export function gravarCalendarioFixo(fixo: boolean) {
  gravarPreferencia(CHAVE_FIXO, fixo ? null : "nao")
  window.dispatchEvent(new Event(EVENTO))
}

export function useCalendarioFixo() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerCalendarioFixo,
    () => true,
  )
}
