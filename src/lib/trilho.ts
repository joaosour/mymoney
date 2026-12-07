// Fileiras que deslizam para o lado (classe "trilho": filtros de banco, abas, chips):
// o item tocado vem para o centro, como uma rolagem automática.

/** Leva um item para o centro do seu trilho. */
function centralizar(trilho: Element, item: Element) {
  const t = trilho.getBoundingClientRect()
  const i = item.getBoundingClientRect()
  // No celular o trilho vai de ponta a ponta: o centro é o da tela (a margem dele não é simétrica)
  const centro = window.innerWidth < 768 ? window.innerWidth / 2 : t.left + t.width / 2
  const desvio = i.left + i.width / 2 - centro
  if (Math.abs(desvio) > 4) trilho.scrollBy({ left: desvio, behavior: "smooth" })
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
}
