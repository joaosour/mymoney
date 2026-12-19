// Botões de colar dos formulários (ver lib/colar.ts). Ficam por cima dos campos, sem mudar o
// layout: são desenhados dentro do próprio formulário (para tocar neles não fechar o modal) e
// reposicionados ao rolar, abrir o teclado ou o formulário mudar.
import { useEffect, useRef, useState, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import { ClipboardPasteIcon } from "lucide-react"

import { campoDeColar, colarNoCampo, useConfigColar } from "@/lib/colar"
import { cn } from "@/lib/utils"

type Campo = HTMLInputElement | HTMLTextAreaElement
type Botao = { el: Campo; host: HTMLElement; estilo: CSSProperties }

/** Onde valem: campos dentro de formulários e modais (compra, venda, aparelho, lançamentos...) */
const SELETOR = ":is([role=dialog], [role=alertdialog], form) :is(input, textarea):not([data-sem-colar])"
const FIXO = 28 // tamanho do ícone fixo (px)
const FLUTUANTE = { w: 76, h: 30 }

const hostDe = (el: Element) => (el.closest<HTMLElement>("[role=dialog], [role=alertdialog]") ?? document.body)

/** Posição (na tela) → estilo dentro do host (o modal pode rolar e ter transform) */
function estiloNoHost(host: HTMLElement, x: number, y: number): CSSProperties {
  if (host === document.body) return { position: "fixed", left: x, top: y }
  const h = host.getBoundingClientRect()
  return { position: "absolute", left: x - h.left - host.clientLeft + host.scrollLeft, top: y - h.top - host.clientTop + host.scrollTop }
}

/** O campo está à vista (não tapado por outra coisa nem fora da área que rola)? */
function visivel(el: Campo) {
  const r = el.getBoundingClientRect()
  if (r.width < 40 || r.height < 16) return false
  const p = document.elementFromPoint(r.left + Math.min(10, r.width / 4), r.top + r.height / 2)
  return !!p && (p === el || el.contains(p))
}

/** A ponta direita do campo está livre (sem outro botão dele ali, ex.: limpar, relógio)? */
function pontaLivre(el: Campo) {
  const r = el.getBoundingClientRect()
  const p = document.elementFromPoint(r.right - 14, r.top + Math.min(r.height / 2, 16))
  return !!p && (p === el || !!p.closest("[data-botao-colar]"))
}

export function BotoesColar() {
  const cfg = useConfigColar()
  const [fixos, setFixos] = useState<Botao[]>([])
  const [flutuante, setFlutuante] = useState<Botao | null>(null)
  const ativo = useRef<Campo | null>(null)
  const comPadding = useRef(new Set<Campo>())

  useEffect(() => {
    if (!cfg.flutuante && !cfg.fixo) {
      setFixos([])
      setFlutuante(null)
      return
    }
    const soltarPadding = (manter: Set<Campo>) => {
      for (const el of comPadding.current) {
        if (manter.has(el)) continue
        el.style.paddingRight = el.dataset.colarPr === "-" ? "" : (el.dataset.colarPr ?? "")
        delete el.dataset.colarPr
        comPadding.current.delete(el)
      }
    }

    const medir = () => {
      const vv = window.visualViewport
      const topoTela = (vv?.offsetTop ?? 0) + 4
      // Fixos: ícone na ponta direita, por dentro; o texto ganha espaço à direita (o campo não muda de tamanho)
      const lista: Botao[] = []
      if (cfg.fixo) {
        for (const el of document.querySelectorAll<Campo>(SELETOR)) {
          if (!campoDeColar(el) || el.getBoundingClientRect().width < 110 || !visivel(el) || !pontaLivre(el)) continue
          if (!el.dataset.colarPr) {
            el.dataset.colarPr = el.style.paddingRight || "-"
            const atual = parseFloat(getComputedStyle(el).paddingRight) || 0
            if (atual < FIXO + 2) el.style.paddingRight = `${FIXO + 2}px`
            comPadding.current.add(el)
          }
          const r = el.getBoundingClientRect()
          const y = el instanceof HTMLTextAreaElement ? r.top + 4 : r.top + (r.height - FIXO) / 2
          const host = hostDe(el)
          lista.push({ el, host, estilo: estiloNoHost(host, r.right - 2 - FIXO, y) })
        }
      }
      soltarPadding(new Set(lista.map((b) => b.el)))
      setFixos(lista)

      // Flutuante: só no campo que acabou de ser tocado (e se ele não tem o fixo)
      const el = ativo.current
      if (cfg.flutuante && el && el.isConnected && document.activeElement === el && visivel(el) && !lista.some((b) => b.el === el)) {
        const r = el.getBoundingClientRect()
        let y = r.top - FLUTUANTE.h - 6
        if (y < topoTela) y = r.bottom + 6
        const x = Math.max(4, r.right - FLUTUANTE.w)
        const host = hostDe(el)
        setFlutuante({ el, host, estilo: estiloNoHost(host, x, y) })
      } else setFlutuante(null)
    }

    // Mede no próximo quadro e continua um pouco (modais e teclado abrem animando)
    let quadro = 0
    let ate = 0
    const seguir = () => {
      medir()
      quadro = performance.now() < ate ? requestAnimationFrame(seguir) : 0
    }
    const agendar = (ms = 0) => {
      ate = Math.max(ate, performance.now() + ms)
      if (!quadro) quadro = requestAnimationFrame(seguir)
    }

    // Só o campo que foi tocado (não o que o app foca sozinho ao abrir um formulário). Vale também
    // tocar num campo que já estava focado; o botão aparece quando o foco está nele.
    const aoTocar = (e: PointerEvent) => {
      const alvo = e.target as Element | null
      if (alvo?.closest?.("[data-botao-colar]")) return
      ativo.current = alvo && campoDeColar(alvo) && alvo.matches(SELETOR) ? alvo : null
      agendar(700)
    }
    const aoFocar = () => agendar(700)
    const aoSair = () => {
      // Espera: tocar no "Colar" não tira o foco, mas ir para outro campo tira
      setTimeout(() => {
        if (document.activeElement !== ativo.current) ativo.current = null
        agendar()
      }, 50)
    }
    const qualquer = () => agendar()
    const mudou = () => agendar(450)

    document.addEventListener("pointerdown", aoTocar, true)
    document.addEventListener("focusin", aoFocar)
    document.addEventListener("focusout", aoSair)
    document.addEventListener("input", qualquer, true)
    document.addEventListener("scroll", qualquer, { capture: true, passive: true })
    window.addEventListener("resize", mudou)
    window.visualViewport?.addEventListener("resize", mudou)
    window.visualViewport?.addEventListener("scroll", qualquer)
    const obs = new MutationObserver(mudou)
    obs.observe(document.body, { childList: true, subtree: true })
    agendar(300)
    return () => {
      cancelAnimationFrame(quadro)
      obs.disconnect()
      document.removeEventListener("pointerdown", aoTocar, true)
      document.removeEventListener("focusin", aoFocar)
      document.removeEventListener("focusout", aoSair)
      document.removeEventListener("input", qualquer, true)
      document.removeEventListener("scroll", qualquer, { capture: true })
      window.removeEventListener("resize", mudou)
      window.visualViewport?.removeEventListener("resize", mudou)
      window.visualViewport?.removeEventListener("scroll", qualquer)
      soltarPadding(new Set())
    }
  }, [cfg.flutuante, cfg.fixo])

  const props = (el: Campo) => ({
    "data-botao-colar": "",
    type: "button" as const,
    tabIndex: -1,
    // Não tira o foco do campo (o teclado continua aberto)
    onPointerDown: (e: React.PointerEvent) => e.preventDefault(),
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation()
      void colarNoCampo(el)
    },
  })

  return (
    <>
      {fixos.map((b, i) =>
        createPortal(
          <button
            key={i}
            {...props(b.el)}
            aria-label="Colar"
            title="Colar"
            style={{ ...b.estilo, width: FIXO, height: FIXO, pointerEvents: "auto" }}
            className="z-[25] flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground active:scale-90 [&_svg]:size-4"
          >
            <ClipboardPasteIcon />
          </button>,
          b.host,
        ),
      )}
      {flutuante &&
        createPortal(
          <button
            {...props(flutuante.el)}
            style={{ ...flutuante.estilo, width: FLUTUANTE.w, height: FLUTUANTE.h, pointerEvents: "auto" }}
            className={cn(
              "z-[60] flex items-center justify-center gap-1.5 rounded-full border bg-popover text-xs font-medium text-foreground shadow-lg shadow-black/40 active:scale-95 [&_svg]:size-3.5",
              "animate-in fade-in-0 zoom-in-95 duration-100",
            )}
          >
            <ClipboardPasteIcon /> Colar
          </button>,
          flutuante.host,
        )}
    </>
  )
}
