import { useEffect, useState } from "react"

// O app rola dentro da área de conteúdo (e não na página inteira): assim a barra de
// navegação fica sempre presa na base da tela, sem "pular" no iPhone.
export const ID_ROLAGEM = "rolagem"

export function areaDeRolagem(): HTMLElement | null {
  return document.getElementById(ID_ROLAGEM)
}

export function rolarParaTopo(suave = false) {
  areaDeRolagem()?.scrollTo({ top: 0, behavior: suave ? "smooth" : "auto" })
}

/**
 * O teclado do iPhone não empurra elementos fixos: guarda a altura dele numa variável de
 * CSS (--teclado) para os modais (folhas de baixo) subirem junto e não ficarem escondidos.
 */
export function acompanharTeclado() {
  const vv = window.visualViewport
  if (!vv) return () => {}
  const medir = () => {
    const altura = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    document.documentElement.style.setProperty("--teclado", `${altura}px`)
    // Altura da área visível: com o teclado aberto, os modais cabem inteiros acima dele
    document.documentElement.style.setProperty("--vv-altura", `${Math.round(vv.height)}px`)
  }
  medir()
  vv.addEventListener("resize", medir)
  vv.addEventListener("scroll", medir)
  return () => {
    vv.removeEventListener("resize", medir)
    vv.removeEventListener("scroll", medir)
  }
}

/** O teclado (virtual) está aberto? A área visível encolhe quando ele aparece. */
export function tecladoAberto() {
  const vv = window.visualViewport
  if (!vv) return false
  const cheia = Math.max(window.innerHeight, document.documentElement.clientHeight)
  return cheia - vv.height > 150
}

/** Hook: o teclado está aberto agora? (atualiza quando ele abre/fecha) */
export function useTecladoAberto() {
  const [aberto, setAberto] = useState(() => (typeof window !== "undefined" ? tecladoAberto() : false))
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const medir = () => setAberto(tecladoAberto())
    vv.addEventListener("resize", medir)
    return () => vv.removeEventListener("resize", medir)
  }, [])
  return aberto
}

/** É um aparelho de toque (iPhone/Android)? */
const ehToque = () => window.matchMedia("(pointer: coarse)").matches

/**
 * iPhone: um campo que ganhou o foco sem toque (ex.: ao abrir) fica com o cursor, mas sem
 * teclado — e tocar nele de novo não abre, porque ele "já está focado". Ao tocar num campo
 * assim, tira o foco antes; o próprio toque foca de novo e o teclado abre.
 */
export function destravarTeclado() {
  if (!ehToque()) return () => {}
  const aoTocar = (e: TouchEvent) => {
    const alvo = e.target as HTMLElement | null
    if (!alvo || !alvo.matches("input, textarea")) return
    if (alvo === document.activeElement && !tecladoAberto()) alvo.blur()
  }
  document.addEventListener("touchstart", aoTocar, { capture: true, passive: true })
  return () => document.removeEventListener("touchstart", aoTocar, { capture: true })
}

/**
 * Foca um campo de um jeito que, no iPhone, tem mais chance de abrir o teclado:
 * tira o foco antes (senão o iOS ignora) e dispara um clique no campo.
 */
export function focarComTeclado(el: HTMLElement | null | undefined) {
  if (!el) return
  if (document.activeElement === el && !tecladoAberto()) el.blur()
  el.focus({ preventScroll: true })
  if (ehToque()) el.click()
}

/**
 * No iPhone o teclado só abre se o foco acontecer dentro do toque. Ao abrir um formulário,
 * um campo provisório pega o foco já no toque; quando o campo de verdade aparece e recebe
 * o foco, o teclado continua aberto e o provisório some.
 */
export function prepararTeclado() {
  const el = document.createElement("input")
  el.setAttribute("aria-hidden", "true")
  el.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;"
  document.body.appendChild(el)
  el.focus()
  setTimeout(() => el.remove(), 1500)
}
