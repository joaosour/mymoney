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

/** Medição da faixa que o iPhone deixa embaixo no app instalado (para mostrar em Configurações) */
export type MedidaFaixa = { instalado: boolean; tela: number; janela: number; faixa: number }
let ultimaMedida: MedidaFaixa = { instalado: false, tela: 0, janela: 0, faixa: 0 }
export const medidaFaixa = () => ultimaMedida

/**
 * iPhone, app instalado (iOS 26): às vezes a janela informada é menor que a tela de verdade e a
 * barra de baixo fica "flutuando" acima de uma faixa vazia. Compara a altura real da tela com a
 * da janela e guarda a diferença em --faixa-auto: a área do app desce até a borda da tela.
 * No navegador (fora do app instalado) não faz nada.
 */
export function compensarFaixaDoIphone() {
  aplicarModoTelaIos()
  const instalado =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  const medir = () => {
    if (tecladoAberto()) return
    const retrato = window.innerHeight >= window.innerWidth
    const tela = retrato ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)
    const janela = window.innerHeight
    const dif = Math.round(tela - janela)
    // Só diferenças pequenas (a faixa); valores grandes seriam outra coisa (ex.: barra do navegador)
    const faixa = instalado && dif > 0 && dif <= 120 ? dif : 0
    ultimaMedida = { instalado, tela, janela, faixa }
    // Só diagnóstico (Configurações): aplicar isto empurrou a barra para fora da tela no iOS 26
  }
  medir()
  // O iPhone às vezes corrige a altura logo depois de abrir
  const t1 = setTimeout(medir, 300)
  const t2 = setTimeout(medir, 1200)
  window.addEventListener("resize", medir)
  window.addEventListener("orientationchange", medir)
  window.visualViewport?.addEventListener("resize", medir)
  return () => {
    clearTimeout(t1)
    clearTimeout(t2)
    window.removeEventListener("resize", medir)
    window.removeEventListener("orientationchange", medir)
    window.visualViewport?.removeEventListener("resize", medir)
  }
}

// ---------- Modo da tela no iPhone (correção da faixa embaixo da barra) ----------
export type ModoTelaIos = "normal" | "1" | "2" | "3"
const CHAVE_MODO_TELA = "mymoney:modo-tela-ios"
let travaRolagem: (() => void) | null = null

/** iPhone/iPad com o app instalado (tela inicial) */
export function ehIosInstalado() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  const instalado = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  return ios && instalado
}

/** Modo escolhido; sem escolha, no iPhone instalado usa a Correção 1 (testada no iOS 26) */
export function lerModoTelaIos(): ModoTelaIos {
  try {
    const v = localStorage.getItem(CHAVE_MODO_TELA)
    if (v === "1" || v === "2" || v === "3" || v === "normal") return v
  } catch {
    /* sem armazenamento */
  }
  return ehIosInstalado() ? "1" : "normal"
}

/** Aplica o modo (classe no <html>); no modo 3 trava a página no topo */
export function aplicarModoTelaIos(modo: ModoTelaIos = lerModoTelaIos()) {
  const html = document.documentElement
  html.classList.remove("tela-ios-1", "tela-ios-2", "tela-ios-3")
  if (modo !== "normal") html.classList.add(`tela-ios-${modo}`)
  travaRolagem?.()
  travaRolagem = null
  if (modo === "3") {
    const voltar = () => {
      if (window.scrollY !== 0) window.scrollTo(0, 0)
    }
    window.addEventListener("scroll", voltar, { passive: true })
    travaRolagem = () => window.removeEventListener("scroll", voltar)
  }
}
