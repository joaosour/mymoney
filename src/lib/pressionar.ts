// Segurar um registro: um preenchimento de cor cresce no fundo da linha e, ao completar, abre as
// opções (o mesmo menu dos três pontinhos). Arrastar (rolar a lista) cancela; depois de segurar,
// o toque não abre a tela de detalhe.
import { useRef, useState } from "react"

const TEMPO = 450

export function usePressionar(onLongo: () => void) {
  const [pressionando, setPressionando] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inicio = useRef<{ x: number; y: number } | null>(null)
  const disparou = useRef(false)

  const cancelar = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    inicio.current = null
    setPressionando(false)
  }

  return {
    "data-pressionando": pressionando ? "true" : undefined,
    onPointerDown: (e: React.PointerEvent) => {
      // Botões da própria linha (selo de situação, três pontinhos) têm ação própria
      if (e.button !== 0 || (e.target as HTMLElement).closest("[data-sem-pressionar]")) return
      disparou.current = false
      inicio.current = { x: e.clientX, y: e.clientY }
      setPressionando(true)
      timer.current = setTimeout(() => {
        disparou.current = true
        setPressionando(false)
        navigator.vibrate?.(12)
        onLongo()
      }, TEMPO)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (inicio.current && Math.hypot(e.clientX - inicio.current.x, e.clientY - inicio.current.y) > 8) cancelar()
    },
    onPointerUp: cancelar,
    onPointerLeave: cancelar,
    onPointerCancel: cancelar,
    // Segurou: o toque não vale como clique (não abre o detalhe)
    onClickCapture: (e: React.MouseEvent) => {
      if (disparou.current) {
        e.preventDefault()
        e.stopPropagation()
        disparou.current = false
      }
    },
    // Segurar no iPhone/Android abre o menu do sistema: o app usa o próprio
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  }
}
