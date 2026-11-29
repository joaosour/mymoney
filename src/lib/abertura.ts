// Ordem do que aparece ao abrir o app: primeiro a adição rápida (se ligada);
// o aviso de pendências só depois que ela for fechada.
import { useSyncExternalStore } from "react"

type Estado = "aguardando" | "rapida-aberta" | "livre"

let estado: Estado = "aguardando"
const ouvintes = new Set<() => void>()

export function definirAbertura(novo: Estado) {
  if (estado === novo) return
  estado = novo
  ouvintes.forEach((f) => f())
}

export function useAbertura() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => estado,
  )
}
