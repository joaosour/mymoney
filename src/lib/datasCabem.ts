// Campos de data e hora (date, time, month, datetime-local) nunca quebram linha: quando o campo é
// estreito para o texto (no iPhone a data aparece por extenso, "30 de set. de 2026"), a letra
// diminui até caber. O tamanho é calculado pelo texto mais largo possível, então não muda conforme
// a data escolhida. No iPhone esses campos não dão zoom ao tocar, por isso podem ficar abaixo de 16px.

const SELETOR = 'input[type="date"], input[type="time"], input[type="month"], input[type="datetime-local"]'
const MINIMO = 10 // px
/** Ícone do calendário/relógio que o navegador desenha dentro do campo (fora do iPhone) */
const ICONE = 26

const noIphone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)

/** O texto mais largo que o campo pode mostrar, e o espaço extra do ícone */
function piorCaso(tipo: string): { texto: string; extra: number } {
  const ios = noIphone()
  const extra = ios ? 0 : ICONE
  if (tipo === "time") return { texto: "00:00", extra }
  if (tipo === "month") return { texto: "setembro de 2026", extra }
  const data = ios ? "30 de set. de 2026" : "00/00/0000"
  return { texto: tipo === "datetime-local" ? `${data} 00:00` : data, extra }
}

let tela: CanvasRenderingContext2D | null = null
function largura(texto: string, fonte: string) {
  tela ??= document.createElement("canvas").getContext("2d")
  if (!tela) return 0
  tela.font = fonte
  return tela.measureText(texto).width
}

function ajustar(el: HTMLInputElement) {
  // Volta ao tamanho normal do campo e mede
  el.style.removeProperty("font-size")
  if (el.clientWidth === 0) return
  const cs = getComputedStyle(el)
  const livre = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
  const base = parseFloat(cs.fontSize)
  const { texto, extra } = piorCaso(el.type)
  for (let px = base; px >= MINIMO; px -= 0.5) {
    // 4% de folga: a letra do campo nativo não é exatamente a medida aqui
    if (largura(texto, `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}`) * 1.04 + extra <= livre) {
      if (px < base) el.style.setProperty("font-size", `${px}px`, "important")
      return
    }
  }
  el.style.setProperty("font-size", `${MINIMO}px`, "important")
}

/** Liga o ajuste para o app todo; devolve a função que desliga */
export function ajustarCamposDeData() {
  const vistos = new WeakSet<Element>()
  let quadro = 0
  // O observador mede ao começar e sempre que o campo muda de largura (o ajuste só mexe na letra)
  const ro = new ResizeObserver((entradas) => {
    for (const e of entradas) ajustar(e.target as HTMLInputElement)
  })
  const varrer = () => {
    quadro = 0
    for (const el of document.querySelectorAll<HTMLInputElement>(SELETOR)) {
      if (vistos.has(el)) continue
      vistos.add(el)
      ro.observe(el)
    }
  }
  const agendar = () => {
    if (!quadro) quadro = requestAnimationFrame(varrer)
  }
  const mo = new MutationObserver(agendar)
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["type"] })
  // A fonte do app pode carregar depois: mede de novo com ela
  void document.fonts?.ready.then(() => document.querySelectorAll<HTMLInputElement>(SELETOR).forEach(ajustar))
  agendar()
  return () => {
    cancelAnimationFrame(quadro)
    mo.disconnect()
    ro.disconnect()
  }
}
