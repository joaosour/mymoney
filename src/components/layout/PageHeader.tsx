import { useEffect, useRef, useState, type ReactNode } from "react"

import { SeloModo } from "@/components/Modo"
import { cn } from "@/lib/utils"

/**
 * Cabeçalho da página. Fica fixo no topo ao rolar, junto com os filtros passados em
 * `children`; quando a página rola ele encolhe (some a descrição) para ocupar menos espaço.
 */
export function PageHeader({
  titulo,
  descricao,
  acoes,
  children,
}: {
  titulo: string
  descricao?: string
  acoes?: ReactNode
  /** Filtros que também ficam fixos (abas, mês, busca...) */
  children?: ReactNode
}) {
  const sentinela = useRef<HTMLDivElement>(null)
  const [rolado, setRolado] = useState(false)

  useEffect(() => {
    const el = sentinela.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setRolado(!e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <>
      <div ref={sentinela} aria-hidden className="h-px" />
      <header
        className={cn(
          "sticky top-0 z-30 -mx-4 mb-4 border-b bg-background/85 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 backdrop-blur-xl transition-[border-color,box-shadow] md:-mx-8 md:px-8",
          rolado ? "border-border shadow-[0_10px_24px_-18px_rgb(0_0_0/0.9)]" : "border-transparent",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className={cn("truncate font-semibold tracking-tight transition-[font-size]", rolado ? "text-lg" : "text-2xl")}>
                {titulo}
              </h1>
              <SeloModo />
            </div>
            {descricao && !rolado && <p className="mt-0.5 truncate text-sm text-muted-foreground">{descricao}</p>}
          </div>
          {acoes && <div className="flex shrink-0 items-center gap-2">{acoes}</div>}
        </div>
        {children && <div className="mt-3 grid min-w-0 grid-cols-1 gap-2">{children}</div>}
      </header>
    </>
  )
}
