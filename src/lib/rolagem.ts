// O app rola dentro da área de conteúdo (e não na página inteira): assim a barra de
// navegação fica sempre presa na base da tela, sem "pular" no iPhone.
export const ID_ROLAGEM = "rolagem"

export function areaDeRolagem(): HTMLElement | null {
  return document.getElementById(ID_ROLAGEM)
}

export function rolarParaTopo(suave = false) {
  areaDeRolagem()?.scrollTo({ top: 0, behavior: suave ? "smooth" : "auto" })
}
