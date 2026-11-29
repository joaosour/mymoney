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
  }
  medir()
  vv.addEventListener("resize", medir)
  vv.addEventListener("scroll", medir)
  return () => {
    vv.removeEventListener("resize", medir)
    vv.removeEventListener("scroll", medir)
  }
}

/**
 * App instalado no iPhone (iOS 26): o sistema às vezes entrega uma área de tela mais baixa
 * que a tela de verdade e sobra uma faixa vazia embaixo da barra de navegação. Mede quanto
 * falta (tela − janela) e guarda em --falta-tela; o app estica até a borda.
 */
export function corrigirAlturaDaTela() {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (!standalone) return () => {}
  const medir = () => {
    const vv = window.visualViewport
    // Com o teclado aberto a conta não vale
    if (vv && window.innerHeight - vv.height > 120) return
    const retrato = window.matchMedia("(orientation: portrait)").matches
    const tela = retrato ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)
    const falta = tela - window.innerHeight
    document.documentElement.style.setProperty("--falta-tela", `${falta > 0 && falta < 140 ? falta : 0}px`)
  }
  medir()
  window.addEventListener("resize", medir)
  window.addEventListener("orientationchange", medir)
  return () => {
    window.removeEventListener("resize", medir)
    window.removeEventListener("orientationchange", medir)
  }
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
