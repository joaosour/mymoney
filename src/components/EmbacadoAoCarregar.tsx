import { useEffect, useRef, useState } from "react"
import { useIsFetching } from "@tanstack/react-query"
import { useLocation } from "react-router"

import { cn } from "@/lib/utils"

/**
 * Ao trocar de tela, embaça o conteúdo enquanto os dados carregam (some sozinho quando
 * termina, ou depois de 1,5 s no máximo). A barra de navegação fica por cima, nítida.
 */
export function EmbacadoAoCarregar() {
  const { pathname } = useLocation()
  const buscando = useIsFetching()
  const [trocando, setTrocando] = useState(false)
  const primeira = useRef(true)

  useEffect(() => {
    // Ao abrir o app não embaça: a tela já entra com os dados guardados da última vez
    if (primeira.current) {
      primeira.current = false
      return
    }
    setTrocando(true)
    const limite = setTimeout(() => setTrocando(false), 1500)
    return () => clearTimeout(limite)
  }, [pathname])

  // Terminou de carregar: tira o embaçado (com uma folguinha para não piscar)
  useEffect(() => {
    if (!trocando || buscando > 0) return
    const t = setTimeout(() => setTrocando(false), 150)
    return () => clearTimeout(t)
  }, [trocando, buscando])

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-0 z-[35] bg-background/25 backdrop-blur-[3px] transition-opacity duration-200",
        trocando ? "opacity-100" : "opacity-0",
      )}
    />
  )
}
