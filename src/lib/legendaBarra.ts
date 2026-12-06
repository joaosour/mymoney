// Como aparece o texto (legenda) dos botões da barra de baixo quando falta espaço
// (Configurações → Ordem e nomes dos botões). Fica no aparelho e é sincronizado com os outros.
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

export type ModoLegenda = "reticencias" | "ponto" | "pequena" | "pequena-reticencias" | "sem"

export const MODOS_LEGENDA: { id: ModoLegenda; rotulo: string; exemplo: string }[] = [
  { id: "reticencias", rotulo: "Cortar com “...”", exemplo: "Lançam..." },
  { id: "ponto", rotulo: "Cortar com “.”", exemplo: "Lançam." },
  { id: "pequena", rotulo: "Letra pequena, texto todo", exemplo: "Lançamentos" },
  { id: "pequena-reticencias", rotulo: "Letra pequena com “...”", exemplo: "Lançame..." },
  { id: "sem", rotulo: "Sem legenda (só ícone)", exemplo: "" },
]

export const CHAVE_LEGENDA = "mymoney:legenda-barra"
const EVENTO = "mymoney:legenda-barra"

export function lerModoLegenda(): ModoLegenda {
  try {
    const v = localStorage.getItem(CHAVE_LEGENDA)
    return MODOS_LEGENDA.some((m) => m.id === v) ? (v as ModoLegenda) : "reticencias"
  } catch {
    return "reticencias"
  }
}

export function gravarModoLegenda(m: ModoLegenda) {
  gravarPreferencia(CHAVE_LEGENDA, m === "reticencias" ? null : m)
  window.dispatchEvent(new Event(EVENTO))
}

export function useModoLegenda() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerModoLegenda,
    () => "reticencias" as ModoLegenda,
  )
}
