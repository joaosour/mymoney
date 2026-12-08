// Fileiras que deslizam para o lado (classe "trilho": filtros de banco, abas, chips):
// o item tocado vem para o centro, como uma rolagem automática.

/** Leva um item para o centro do seu trilho. */
function centralizar(trilho: Element, item: Element, suave = true) {
  const t = trilho.getBoundingClientRect()
  const i = item.getBoundingClientRect()
  // No celular o trilho vai de ponta a ponta: o centro é o da tela (a margem dele não é simétrica)
  const centro = window.innerWidth < 768 ? window.innerWidth / 2 : t.left + t.width / 2
  const desvio = i.left + i.width / 2 - centro
  if (Math.abs(desvio) > 4) trilho.scrollBy({ left: desvio, behavior: suave ? "smooth" : "instant" })
}

// Como o app marca o item escolhido num trilho (botão de alternância, aba ou a cor de destaque)
const MARCADO = "[data-state=on], [data-state=active], [aria-pressed=true], [aria-selected=true], .bg-primary, .bg-accent"
const jaVistos = new WeakSet<Element>()

/** Leva o item marcado de um trilho para o centro (ex.: a aba mudou sem toque no trilho). */
export function centralizarMarcado(trilho: Element | null, suave = true) {
  const item = trilho?.querySelector(MARCADO)
  if (trilho && item) centralizar(trilho, item, suave)
}

/** Trilhos que acabaram de aparecer: já abrem com o item marcado no centro (sem animação). */
function centralizarNovos() {
  for (const trilho of document.querySelectorAll(".trilho")) {
    if (jaVistos.has(trilho)) continue
    jaVistos.add(trilho)
    const item = trilho.querySelector(MARCADO)
    if (item) centralizar(trilho, item, false)
  }
}

/** Liga a centralização em todos os trilhos do app (uma vez, ao abrir). */
export function centralizarTrilhos() {
  document.addEventListener(
    "click",
    (e) => {
      const alvo = e.target instanceof Element ? e.target : null
      const trilho = alvo?.closest(".trilho")
      const item = alvo?.closest("button, a, [role=tab], [role=radio]")
      if (!trilho || !item || !trilho.contains(item)) return
      // Depois que a tela reagir ao toque (o item pode mudar de tamanho ao ser marcado)
      requestAnimationFrame(() => item.isConnected && centralizar(trilho, item))
    },
    { passive: true },
  )
  // Ao entrar numa tela (ou abrir uma janela) com um item já marcado
  let agendado = false
  new MutationObserver(() => {
    if (agendado) return
    agendado = true
    requestAnimationFrame(() => {
      agendado = false
      centralizarNovos()
    })
  }).observe(document.body, { childList: true, subtree: true })
}
