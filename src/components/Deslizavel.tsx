// Linha que dá para deslizar para os lados (como no app do banco): mostra um ícone atrás e,
// passando do ponto, dispara a ação daquele lado. Rolar para cima/baixo continua normal.
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

const LIMITE = 80

export type LadoDeslize = "esquerda" | "direita"

export function Deslizavel({
  children,
  esquerda,
  direita,
  onAcao,
  className,
}: {
  children: ReactNode
  /** Ao deslizar para a esquerda (←): ícone e cor (fica à direita) */
  esquerda?: { icone: ReactNode; classe: string } | null
  /** Ao deslizar para a direita (→): ícone e cor (fica à esquerda) */
  direita?: { icone: ReactNode; classe: string } | null
  onAcao: (lado: LadoDeslize) => void
  className?: string
}) {
  const [dx, setDx] = useState(0)
  const [solto, setSolto] = useState(true)
  const inicio = useRef<{ x: number; y: number; eixo: "x" | "y" | null } | null>(null)
  const ignorarClique = useRef(false)

  const permitido = (d: number) => (d < 0 ? !!esquerda : d > 0 ? !!direita : true)

  return (
    // isolate + contain:paint: no iPhone, garante que nada do deslize passe da largura da linha
    <div className={cn("relative isolate w-full max-w-full overflow-hidden [contain:paint]", className)} style={{ touchAction: "pan-y" }}>
      {/* Fundo com o ícone do lado que está aparecendo */}
      {dx !== 0 && (
        <div
          className={cn(
            "absolute inset-0 flex items-center px-5 transition-colors",
            dx > 0 ? cn("justify-start", direita?.classe) : cn("justify-end", esquerda?.classe),
            Math.abs(dx) < LIMITE && "opacity-60",
          )}
        >
          <span className={cn("transition-transform", Math.abs(dx) >= LIMITE && "scale-125")}>{dx > 0 ? direita?.icone : esquerda?.icone}</span>
        </div>
      )}
      <div
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: "pan-y" }}
        className={cn("relative w-full bg-card will-change-transform", solto && "transition-transform duration-200")}
        onTouchStart={(e) => {
          inicio.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, eixo: null }
          setSolto(false)
        }}
        onTouchMove={(e) => {
          const i = inicio.current
          if (!i) return
          const mx = e.touches[0].clientX - i.x
          const my = e.touches[0].clientY - i.y
          if (!i.eixo) {
            if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) i.eixo = "x"
            else if (Math.abs(my) > 8) i.eixo = "y"
          }
          if (i.eixo === "x" && permitido(mx)) setDx(Math.max(-120, Math.min(120, mx)))
        }}
        onTouchEnd={() => {
          const lado: LadoDeslize | null = dx <= -LIMITE ? "esquerda" : dx >= LIMITE ? "direita" : null
          if (inicio.current?.eixo === "x") ignorarClique.current = true
          inicio.current = null
          setSolto(true)
          setDx(0)
          if (lado) onAcao(lado)
        }}
        onClickCapture={(e) => {
          // O toque que terminou um deslize não abre o registro
          if (ignorarClique.current) {
            ignorarClique.current = false
            e.stopPropagation()
            e.preventDefault()
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
