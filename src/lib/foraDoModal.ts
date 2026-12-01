// Tocar num aviso (sonner) com um modal aberto não conta como "clicar fora": o modal não fecha
// e o botão do aviso (ex.: Desfazer) funciona.
type EventoFora = { target: EventTarget | null; preventDefault(): void }

export function foraDoModal<E extends EventoFora>(original?: (e: E) => void) {
  return (e: E) => {
    if ((e.target as HTMLElement | null)?.closest?.("[data-sonner-toaster]")) {
      e.preventDefault()
      return
    }
    original?.(e)
  }
}
