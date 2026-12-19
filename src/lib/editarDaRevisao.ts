import { flushSync } from "react-dom"

import { ehDigitavel, irEVoltar, irParaCampo } from "@/lib/rolagem"

/** Da revisão para um campo do formulário; escolhas (conta, categoria...) voltam sozinhas para a revisão */
export function editarDaRevisao(passo: string, setRevisando: (v: boolean) => void) {
  // Já no mesmo toque, para o teclado poder abrir
  flushSync(() => setRevisando(false))
  const campo = document.querySelector<HTMLElement>(`[data-fluxo] [data-passo="${passo}"]`)
  if (!campo) return
  if (ehDigitavel(campo)) irParaCampo(campo)
  // Blocos com várias opções: só mostra onde estão
  else if (["emprestimo", "repetir", "parcelas", "credito", "processamento"].includes(passo)) campo.scrollIntoView({ block: "center" })
  else irEVoltar(campo, () => setRevisando(true))
}
