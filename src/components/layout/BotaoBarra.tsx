// Conteúdo de um botão da barra de baixo: ícone + legenda no modo escolhido em Configurações.
// Com mais botões, cada um fica mais estreito; a legenda se ajusta (corta, diminui ou some).
import { useLayoutEffect, useRef, useState } from "react"
import type { LucideIcon } from "lucide-react"

import type { ModoLegenda } from "@/lib/legendaBarra"
import { cn } from "@/lib/utils"

/** Classes do botão (link ou botão) conforme a quantidade de botões na barra */
export function classeBotaoBarra(total: number, ativo: boolean, modo: ModoLegenda) {
  return cn(
    "flex min-w-0 flex-1 basis-0 flex-col items-center justify-center rounded-xl font-medium text-muted-foreground transition-colors active:scale-95",
    modo === "sem" ? "min-h-12 py-2" : "min-h-14 gap-1 py-1.5",
    total > 5 ? "px-0" : "px-0.5",
    ativo && "bg-accent text-foreground",
  )
}

export function ConteudoBotaoBarra({ icon: Icon, label, modo, total }: { icon: LucideIcon; label: string; modo: ModoLegenda; total: number }) {
  const iconeGrande = modo === "sem" || total <= 5
  return (
    <>
      <Icon className={cn("shrink-0", iconeGrande ? "size-6" : "size-[22px]")} aria-hidden />
      {modo === "sem" ? <span className="sr-only">{label}</span> : <Legenda texto={label} modo={modo} />}
    </>
  )
}

function Legenda({ texto, modo }: { texto: string; modo: Exclude<ModoLegenda, "sem"> }) {
  if (modo === "ponto") return <LegendaPonto texto={texto} />
  return (
    <span
      className={cn(
        "block w-full max-w-full text-center",
        modo === "reticencias" && "truncate text-[11px] leading-tight",
        modo === "pequena-reticencias" && "truncate text-[9px] leading-tight",
        // Texto todo: letra pequena e, se precisar, quebra em duas linhas (palavra longa quebra também)
        modo === "pequena" && "line-clamp-2 text-[9px] leading-[1.1] [overflow-wrap:anywhere]",
      )}
    >
      {texto}
    </span>
  )
}

/** Corta na última letra que cabe e põe um ponto (ex.: "Lançam.") */
function LegendaPonto({ texto }: { texto: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [mostrado, setMostrado] = useState(texto)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      const largura = el.clientWidth
      if (!largura) return
      const estilo = getComputedStyle(el)
      const ctx = document.createElement("canvas").getContext("2d")
      if (!ctx) return
      ctx.font = `${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`
      if (ctx.measureText(texto).width <= largura) return setMostrado(texto)
      let n = texto.length - 1
      while (n > 1 && ctx.measureText(`${texto.slice(0, n).trimEnd()}.`).width > largura) n--
      setMostrado(`${texto.slice(0, n).trimEnd()}.`)
    }
    medir()
    const obs = new ResizeObserver(medir)
    obs.observe(el)
    return () => obs.disconnect()
  }, [texto])
  return (
    <span ref={ref} className="block w-full max-w-full overflow-hidden text-center text-[11px] leading-tight whitespace-nowrap" title={texto}>
      {mostrado}
    </span>
  )
}
