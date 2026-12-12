// Preferências da Projeção (engrenagem da tela e Configurações → Preferências).
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

export type AbaProjecao = "banco" | "pessoal-empresa"
/** Qual aba abre ao entrar na Projeção: sempre uma delas ou a última usada */
export type AbaInicialProjecao = AbaProjecao | "ultima"

const CHAVE_INICIAL = "mymoney:projecao-aba-inicial"
export const CHAVE_ULTIMA_ABA = "mymoney:projecao-aba"
const EVENTO = "mymoney:pref-projecao"

export function lerAbaInicial(): AbaInicialProjecao {
  try {
    const v = localStorage.getItem(CHAVE_INICIAL)
    return v === "banco" || v === "pessoal-empresa" ? v : "ultima"
  } catch {
    return "ultima"
  }
}

export function gravarAbaInicial(v: AbaInicialProjecao) {
  gravarPreferencia(CHAVE_INICIAL, v === "ultima" ? null : v)
  window.dispatchEvent(new Event(EVENTO))
}

export function useAbaInicial() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerAbaInicial,
    () => "ultima" as AbaInicialProjecao,
  )
}

/** Aba ao abrir a tela: a do link, a configurada ou a última usada */
export function abaAoAbrir(doLink: string | null): AbaProjecao {
  if (doLink === "pessoal-empresa" || doLink === "banco") return doLink
  const inicial = lerAbaInicial()
  if (inicial !== "ultima") return inicial
  try {
    return localStorage.getItem(CHAVE_ULTIMA_ABA) === "pessoal-empresa" ? "pessoal-empresa" : "banco"
  } catch {
    return "banco"
  }
}
