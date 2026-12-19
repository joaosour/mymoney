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
  const html = document.documentElement
  let ultimo = ""
  const medir = () => {
    const altura = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    const topo = Math.max(0, Math.round(vv.offsetTop))
    const visivel = Math.round(vv.height)
    const chave = `${altura}:${topo}:${visivel}`
    if (chave === ultimo) return
    ultimo = chave
    html.style.setProperty("--teclado", `${altura}px`)
    // Área visível de verdade (acima do teclado): os modais são posicionados por ela, a partir
    // do TOPO dela. Não depende de window.innerHeight, que o iPhone instalado às vezes informa
    // errado (era isso que fazia a barra Cancelar/Salvar ficar ora colada, ora longe do teclado).
    html.style.setProperty("--vv-topo", `${topo}px`)
    html.style.setProperty("--vv-altura", `${visivel}px`)
    html.classList.toggle("teclado-aberto", tecladoAberto())
  }
  // O teclado abre/fecha animando: mede a cada quadro por um tempo depois de um foco mudar,
  // para a posição final não depender de qual evento o iOS mandou por último.
  let quadro = 0
  let ate = 0
  const seguir = () => {
    medir()
    if (performance.now() < ate) quadro = requestAnimationFrame(seguir)
    else quadro = 0
  }
  const acompanhar = () => {
    ate = performance.now() + 900
    if (!quadro) quadro = requestAnimationFrame(seguir)
  }
  // Teclado fechou (sem outro campo focado): o iPhone às vezes deixa a página deslocada
  const aoSairDoCampo = () => {
    acompanhar()
    setTimeout(() => {
      const foco = document.activeElement as HTMLElement | null
      if (foco?.matches?.("input, textarea, [contenteditable]")) return
      if (!tecladoAberto() && window.scrollY !== 0) window.scrollTo(0, 0)
    }, 350)
  }
  medir()
  vv.addEventListener("resize", acompanhar)
  vv.addEventListener("scroll", medir)
  window.addEventListener("resize", acompanhar)
  document.addEventListener("focusin", acompanhar)
  document.addEventListener("focusout", aoSairDoCampo)
  return () => {
    cancelAnimationFrame(quadro)
    vv.removeEventListener("resize", acompanhar)
    vv.removeEventListener("scroll", medir)
    window.removeEventListener("resize", acompanhar)
    document.removeEventListener("focusin", acompanhar)
    document.removeEventListener("focusout", aoSairDoCampo)
  }
}

/** Campos de digitação (onde o Enter leva ao próximo) */
const SELETOR_DIGITAVEL =
  'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([type=button]):not([type=submit]):not([type=range]):not([type=color]):not([aria-hidden=true]):not([tabindex="-1"]), textarea:not([aria-hidden=true])'

function visivel(el: HTMLElement) {
  if (el.closest("[hidden], [inert]")) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

export const ehDigitavel = (el: HTMLElement) => el.matches(SELETOR_DIGITAVEL)

/**
 * No celular, um campo de data já preenchido é pulado: focar nele fecha o teclado e abre a roleta.
 * (Continua a um toque de distância; vazio, entra na sequência.)
 */
const pularData = (c: HTMLElement) => c instanceof HTMLInputElement && /^(date|month|time|week|datetime-local)$/.test(c.type) && c.value !== "" && ehToque()

/** Formulário com fluxo próprio (data-fluxo="descricao,valor,..."; cada campo com data-passo) */
export const formComFluxo = (el: HTMLElement) => el.closest<HTMLElement>("[data-fluxo]")
/** Botão que leva à revisão (ou salva) no formulário com fluxo, se já dá para usar */
export function botaoDeConcluir(el: HTMLElement) {
  const b = formComFluxo(el)?.querySelector<HTMLButtonElement>("[data-concluir]")
  return b && !b.disabled ? b : null
}

/** Grupo de opções (conta, tipo...) que é a etapa atual do fluxo: não tem teclado */
let grupo: HTMLElement | null = null
let grupoDesde = 0
export const grupoAtual = () => (grupo?.isConnected ? grupo : null)
export const EVENTO_ETAPA = "mymoney:etapa-form"
function trocarGrupo(g: HTMLElement | null) {
  grupo?.classList.remove("etapa-atual")
  grupo = g
  grupoDesde = performance.now()
  retorno = null
  g?.classList.add("etapa-atual")
  document.dispatchEvent(new Event(EVENTO_ETAPA))
}

/** Veio da revisão para trocar uma coisa só: ao escolher, volta para ela */
let retorno: (() => void) | null = null
export function irEVoltar(campo: HTMLElement, voltar: () => void) {
  irParaCampo(campo)
  retorno = voltar
}

/** Segue para a etapa seguinte; na última, abre a revisão */
export function avancarDe(el: HTMLElement) {
  if (retorno) {
    const voltar = retorno
    trocarGrupo(null)
    return voltar()
  }
  const prox = campoVizinho(el, 1)
  if (prox) return irParaCampo(prox)
  trocarGrupo(null)
  botaoDeConcluir(el)?.click()
}

/** Campo de digitação depois (1) ou antes (-1) de `el`, no mesmo formulário/modal, ou null */
export function campoVizinho(el: HTMLElement, passo: 1 | -1): HTMLElement | null {
  const form = formComFluxo(el)
  if (form) {
    const passos = (form.dataset.fluxo ?? "")
      .split(",")
      .map((p) => (p ? form.querySelector<HTMLElement>(`[data-passo="${p}"]`) : null))
      .filter((c): c is HTMLElement => !!c && !(c as HTMLInputElement).disabled && visivel(c))
    const i = passos.indexOf(el)
    if (i >= 0) return passos[i + passo] ?? null
    // Campo fora do fluxo: volta para ele no ponto em que está na tela
    const depois = (c: HTMLElement) => !!(el.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)
    return (passo === 1 ? passos.find(depois) : passos.findLast((c) => !depois(c))) ?? null
  }
  const escopo = el.closest<HTMLElement>("[data-slot=dialog-content], [role=dialog], form") ?? document.body
  const campos = Array.from(escopo.querySelectorAll<HTMLElement>(SELETOR_DIGITAVEL)).filter(
    (c) => !(c as HTMLInputElement).disabled && !(c as HTMLInputElement).readOnly && visivel(c) && (c === el || !pularData(c)),
  )
  const i = campos.indexOf(el)
  return i >= 0 ? (campos[i + passo] ?? null) : null
}
const proximoCampo = (el: HTMLElement) => campoVizinho(el, 1)

/** Foca o campo com o cursor no fim do texto (dentro do toque, o teclado continua aberto) */
export function irParaCampo(campo: HTMLElement) {
  if (!ehDigitavel(campo)) {
    ;(document.activeElement as HTMLElement | null)?.blur()
    if (campo instanceof HTMLButtonElement) {
      // Abre uma escolha (categoria): ao terminar, ela chama avancarDe
      trocarGrupo(null)
      campo.dataset.emFluxo = "1"
      campo.click()
      return
    }
    trocarGrupo(campo)
    campo.scrollIntoView({ block: "center", behavior: "smooth" })
    return
  }
  trocarGrupo(null)
  campo.focus({ preventScroll: false })
  if (campo instanceof HTMLInputElement && /^(text|search|tel|url|email|password|)$/.test(campo.type)) {
    try {
      campo.setSelectionRange(campo.value.length, campo.value.length)
    } catch {
      /* alguns tipos não aceitam seleção */
    }
  }
}

/**
 * Enter num campo leva ao próximo campo do formulário (o teclado continua aberto). No último
 * campo, o Enter faz o que já fazia (ex.: "Adicionar à lista"). Campos com Enter próprio
 * (que chamam preventDefault) não são tocados. A tecla do teclado do iPhone vira "seguinte".
 */
export function enterVaiParaOProximo() {
  const aoTeclar = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.defaultPrevented || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    const el = e.target as HTMLElement | null
    if (!el || el.tagName !== "INPUT" || !el.matches(SELETOR_DIGITAVEL)) return
    // Lista de sugestões aberta (combobox): o Enter é dela
    if (el.getAttribute("aria-expanded") === "true") return
    const prox = proximoCampo(el)
    // Fim do fluxo: Enter abre a revisão (em vez de mandar para a lista)
    if (!prox && !formComFluxo(el)) return
    e.preventDefault()
    if (prox) irParaCampo(prox)
    else avancarDe(el)
  }
  const aoFocar = (e: FocusEvent) => {
    const el = e.target as HTMLElement | null
    if (!el || el.tagName !== "INPUT" || !el.matches(SELETOR_DIGITAVEL)) return
    if (el.hasAttribute("enterkeyhint") && el.dataset.enterAuto !== "1") return
    el.dataset.enterAuto = "1"
    el.setAttribute("enterkeyhint", proximoCampo(el) ? "next" : "done")
  }
  // Etapa de opções: tocar numa já segue (no mesmo toque, para o teclado poder abrir)
  const aoClicar = (e: MouseEvent) => {
    const g = grupoAtual()
    const alvo = e.target as HTMLElement | null
    // O toque que abriu a etapa não conta como escolha nem como sair dela
    if (!g || !alvo || e.timeStamp <= grupoDesde || alvo.closest("[data-barra-campos]")) return
    if (g.contains(alvo) && alvo.closest("button")) avancarDe(g)
    else if (!g.contains(alvo)) trocarGrupo(null)
  }
  document.addEventListener("click", aoClicar)
  document.addEventListener("keydown", aoTeclar)
  document.addEventListener("focusin", aoFocar)
  return () => {
    document.removeEventListener("click", aoClicar)
    document.removeEventListener("keydown", aoTeclar)
    document.removeEventListener("focusin", aoFocar)
  }
}

/**
 * Sair do app com o teclado aberto e voltar: o iPhone tira o foco do campo (e o teclado fecha).
 * Guarda o campo ao sair e devolve o foco a ele ao voltar. Onde o sistema deixa, o teclado
 * reabre sozinho; onde não deixa, o campo continua marcado e um toque nele reabre.
 */
export function manterTecladoAoVoltar() {
  let campo: HTMLElement | null = null
  let selecao: [number, number] | null = null
  const aoSair = () => {
    const el = document.activeElement as HTMLElement | null
    if (el && el.matches(SELETOR_DIGITAVEL) && tecladoAberto()) {
      campo = el
      const inp = el as HTMLInputElement
      try {
        selecao = inp.selectionStart != null && inp.selectionEnd != null ? [inp.selectionStart, inp.selectionEnd] : null
      } catch {
        selecao = null
      }
    }
  }
  const aoVoltar = () => {
    if (document.visibilityState !== "visible" || !campo) return
    const el = campo
    campo = null
    if (!el.isConnected) return
    const devolver = () => {
      if (!el.isConnected || (document.activeElement === el && tecladoAberto())) return
      el.focus({ preventScroll: true })
      if (selecao) {
        try {
          ;(el as HTMLInputElement).setSelectionRange(selecao[0], selecao[1])
        } catch {
          /* tipo sem seleção */
        }
      }
    }
    devolver()
    // O iOS às vezes só aceita o foco depois de terminar de mostrar o app
    setTimeout(devolver, 120)
    setTimeout(devolver, 450)
  }
  // "blur" da janela vem antes do iOS tirar o foco do campo: é a hora de guardar
  window.addEventListener("blur", aoSair)
  document.addEventListener("visibilitychange", aoSair, { capture: true })
  window.addEventListener("pagehide", aoSair)
  document.addEventListener("visibilitychange", aoVoltar)
  window.addEventListener("pageshow", aoVoltar)
  window.addEventListener("focus", aoVoltar)
  return () => {
    window.removeEventListener("blur", aoSair)
    document.removeEventListener("visibilitychange", aoSair, { capture: true })
    window.removeEventListener("pagehide", aoSair)
    document.removeEventListener("visibilitychange", aoVoltar)
    window.removeEventListener("pageshow", aoVoltar)
    window.removeEventListener("focus", aoVoltar)
  }
}

/** Formulários: barra Cancelar/Salvar flutuando acima do teclado (padrão) ou no fim do formulário */
export type PosicaoAcoes = "flutuante" | "no-fim"
export const CHAVE_POSICAO_ACOES = "mymoney:acoes-formulario"
export function lerPosicaoAcoes(): PosicaoAcoes {
  try {
    return localStorage.getItem(CHAVE_POSICAO_ACOES) === "no-fim" ? "no-fim" : "flutuante"
  } catch {
    return "flutuante"
  }
}
export function aplicarPosicaoAcoes(p: PosicaoAcoes = lerPosicaoAcoes(), esconder: boolean = lerEsconderComTeclado()) {
  document.documentElement.classList.toggle("acoes-no-fim", p === "no-fim")
  document.documentElement.classList.toggle("acoes-sem-teclado", esconder)
}

/** Barra Cancelar/Salvar só aparece com o teclado fechado (Configurações → Preferências) */
export const CHAVE_ACOES_TECLADO = "mymoney:acoes-teclado"
export function lerEsconderComTeclado() {
  try {
    return localStorage.getItem(CHAVE_ACOES_TECLADO) === "esconder"
  } catch {
    return false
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

/**
 * Campo com o cursor nunca fica escondido atrás do teclado (nem da barra Cancelar/Salvar que
 * flutua acima dele): ao focar, quando o teclado termina de abrir e enquanto digita (textarea
 * que cresce), rola a área do formulário só o necessário para o campo aparecer na parte livre.
 */
export function manterCampoVisivel() {
  const MARGEM = 12
  const campoAtivo = () => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el.getAttribute("aria-hidden") === "true") return null
    return el.matches("input, textarea, [contenteditable=true], [contenteditable='']") ? el : null
  }
  const rolavel = (el: HTMLElement) => {
    const s = getComputedStyle(el)
    return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1
  }
  const ajustar = () => {
    const el = campoAtivo()
    const vv = window.visualViewport
    if (!el || !vv || !tecladoAberto()) return
    let baixo = vv.offsetTop + vv.height - MARGEM
    const topo = vv.offsetTop + MARGEM
    // Barras Cancelar/Salvar acima do teclado: tapam o campo se ficam fora da área que rola com
    // ele (ou presas nela). Barra "no fim do formulário" rola junto e não conta.
    let area: HTMLElement | null = el.parentElement
    while (area && !rolavel(area)) area = area.parentElement
    document.querySelectorAll<HTMLElement>('[data-slot="dialog-footer"], footer[data-acoes]').forEach((b) => {
      if (b.contains(el)) return
      const r = b.getBoundingClientRect()
      if (!r.height || r.top >= baixo || r.top <= topo) return
      const pos = getComputedStyle(b).position
      const rolaJunto = area?.contains(b) && pos !== "sticky" && pos !== "fixed" && pos !== "absolute"
      if (!rolaJunto) baixo = Math.min(baixo, r.top - MARGEM)
    })
    const r = el.getBoundingClientRect()
    let delta = 0
    // Sugestões e atalhos embaixo do campo (data-campo): sobe até eles aparecerem, se couberem
    const ajuda = el.closest("[data-campo]")?.getBoundingClientRect().bottom ?? 0
    const fim = ajuda > r.bottom && ajuda - r.top <= baixo - topo ? ajuda : r.bottom
    if (fim > baixo) delta = fim - baixo
    // Campo mais alto que o espaço livre (ex.: observação longa): mostra o começo dele
    if (r.top - delta < topo) delta = r.top - topo
    if (Math.abs(delta) < 2) return
    for (let p = el.parentElement; p && Math.abs(delta) >= 2; p = p.parentElement) {
      if (!rolavel(p)) continue
      const antes = p.scrollTop
      p.scrollTop = antes + delta
      delta -= p.scrollTop - antes
    }
  }
  let timers: number[] = []
  const agendar = () => {
    timers.forEach(clearTimeout)
    // O teclado abre animando: confere algumas vezes até ele parar
    timers = [60, 300, 600].map((ms) => window.setTimeout(ajustar, ms))
  }
  let quadro = 0
  const aoMudarTela = () => {
    if (!quadro) quadro = requestAnimationFrame(() => ((quadro = 0), ajustar()))
  }
  const aoDigitar = (e: Event) => {
    const el = e.target as HTMLElement
    if (el !== document.activeElement) return
    if (el.tagName === "TEXTAREA") aoMudarTela()
    // As sugestões mudam de altura enquanto digita
    else if (el.closest("[data-campo]")) setTimeout(aoMudarTela, 60)
  }
  document.addEventListener("focusin", agendar)
  document.addEventListener("input", aoDigitar)
  // Teclado abrindo/fechando: a folha se ajusta à área visível depois; confere de novo em seguida
  const aoRedimensionar = () => {
    aoMudarTela()
    agendar()
  }
  window.visualViewport?.addEventListener("resize", aoRedimensionar)
  return () => {
    timers.forEach(clearTimeout)
    cancelAnimationFrame(quadro)
    document.removeEventListener("focusin", agendar)
    document.removeEventListener("input", aoDigitar)
    window.visualViewport?.removeEventListener("resize", aoRedimensionar)
  }
}
