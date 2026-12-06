// Barras de ações dos formulários (Cancelar, Limpar, Salvar e limpar, Salvar...): no celular os
// botões dividem a largura e um texto longo vazava para fora do botão. Aqui, só quando o texto
// não cabe, ele quebra em duas linhas dentro do botão e a letra diminui até caber — o botão
// nunca muda de tamanho.

const SELETOR = [
  '[data-slot="dialog-footer"] > button',
  '[data-slot="alert-dialog-footer"] > button',
  "footer[data-acoes] button",
].join(", ")

const TAMANHOS = [13, 12, 11, 10] // px, do maior para o menor

const cabe = (b: HTMLElement) => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1

function ajustar(b: HTMLElement) {
  // O botão anima as mudanças (transition-all): sem desligar, a medida pegaria o meio da animação
  const s = b.style
  const transicao = s.transition
  s.transition = "none"
  medir(b)
  void b.offsetWidth
  s.transition = transicao
}

function medir(b: HTMLElement) {
  // Volta ao normal e mede
  const s = b.style
  s.fontSize = s.lineHeight = s.whiteSpace = s.textAlign = s.overflowWrap = s.overflow = ""
  if (b.clientWidth === 0 || cabe(b)) return
  s.whiteSpace = "normal"
  s.textAlign = "center"
  s.lineHeight = "1.05"
  s.overflow = "hidden"
  for (const px of TAMANHOS) {
    s.fontSize = `${px}px`
    if (cabe(b)) return
  }
  // Palavra que nem assim cabe: quebra dentro dela
  s.overflowWrap = "anywhere"
}

/** Liga o ajuste para o app todo; devolve a função que desliga */
export function ajustarTextoDosBotoes() {
  const vistos = new WeakSet<Element>()
  let quadro = 0
  const ro = new ResizeObserver((entradas) => {
    for (const e of entradas) ajustar(e.target as HTMLElement)
  })
  const varrer = () => {
    quadro = 0
    for (const b of document.querySelectorAll<HTMLElement>(SELETOR)) {
      if (!vistos.has(b)) {
        vistos.add(b)
        ro.observe(b) // o observador já mede ao começar
        // e mede de novo quando o formulário termina de abrir (animação, fonte carregando)
        setTimeout(() => b.isConnected && ajustar(b), 400)
      } else ajustar(b) // texto pode ter mudado (ex.: "Salvando...")
    }
  }
  const agendar = () => {
    if (!quadro) quadro = requestAnimationFrame(varrer)
  }
  const mo = new MutationObserver((lista) => {
    // Ignora as mudanças de estilo feitas aqui mesmo
    if (lista.some((m) => m.type !== "attributes")) agendar()
  })
  mo.observe(document.body, { childList: true, subtree: true, characterData: true })
  agendar()
  return () => {
    cancelAnimationFrame(quadro)
    mo.disconnect()
    ro.disconnect()
  }
}
