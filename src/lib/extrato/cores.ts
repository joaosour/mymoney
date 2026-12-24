// A cor do valor diz se o dinheiro entrou (no Nubank, só a entrada é verde). A IA erra isso quando o
// print não tem nenhum verde para comparar, então a cor é medida aqui, nos pixels da imagem.
import type { ItemLido } from "./imagem"

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }
export type CorDoValor = "verde" | "neutro" | "outra"

/** Faixa na direita da tela onde terminam os valores, depois do fim dos nomes */
const DE = 0.8
const ATE = 0.96

/** A cor de cada valor da coluna da direita, de cima para baixo */
export function coresDosValores({ data, width, height }: Pixels): CorDoValor[] {
  const x0 = Math.floor(width * DE)
  const x1 = Math.ceil(width * ATE)
  // O fundo é o tom mais comum da faixa (preto no tema escuro, claro no outro)
  const tons = new Array<number>(16).fill(0)
  const tom = (p: number) => (data[p] + data[p + 1] + data[p + 2]) / 3
  for (let y = 0; y < height; y += 2) for (let x = x0; x < x1; x += 2) tons[tom((y * width + x) * 4) >> 4]++
  const fundo = tons.indexOf(Math.max(...tons)) * 16 + 8

  const cores: CorDoValor[] = []
  let inicio = -1
  let [tinta, vermelho, verde, azul] = [0, 0, 0, 0]
  let partes = new Set<number>()
  for (let y = 0; y <= height; y++) {
    let temTinta = false
    if (y < height)
      for (let x = x0; x < x1; x++) {
        const p = (y * width + x) * 4
        // Linha divisória e fundo de botão são quase da cor do fundo
        if (Math.abs(tom(p) - fundo) < 60) continue
        temTinta = true
        tinta++
        vermelho += data[p]
        verde += data[p + 1]
        azul += data[p + 2]
        partes.add(Math.floor((x / width) * 50))
      }
    if (temTinta) {
      if (inicio < 0) inicio = y
    } else if (inicio >= 0) {
      const alto = (y - inicio) / width
      // Bateria e sinal, no topo do print da tela inteira
      const barraDoCelular = height > width * 1.9 && y < height * 0.045
      const cheio = tinta / ((y - inicio) * (x1 - x0))
      // Só o que tem altura e desenho de texto, sem buracos: ícones soltos do topo ficam de fora
      const seguido = [42, 43, 44, 45].every((k) => partes.has(k))
      if (alto > 0.015 && alto < 0.07 && cheio < 0.6 && seguido && !barraDoCelular) cores.push(corMedia(vermelho / tinta, verde / tinta, azul / tinta))
      inicio = -1
      tinta = vermelho = verde = azul = 0
      partes = new Set()
    }
  }
  return cores
}

/** Pela média, porque a compressão da imagem espalha a cor. "outra" também é o verde fraco demais para ter certeza */
function corMedia(r: number, g: number, b: number): CorDoValor {
  if (g - Math.max(r, b) > 20) return "verde"
  return Math.max(r, g, b) - Math.min(r, g, b) < 12 ? "neutro" : "outra"
}

/** Corrige entrou/saiu pela cor. Quando a tela não segue esse desenho, fica o que a IA viu */
export function corrigirPelaCor(itens: ItemLido[], cores: CorDoValor[]): ItemLido[] {
  if (!itens.length || itens.some((i) => i.notificacao) || cores.length < itens.length || cores.includes("outra")) return itens
  if (!cores.includes("verde")) return itens.map((i) => ({ ...i, entrada: false }))
  return cores.length === itens.length ? itens.map((i, k) => ({ ...i, entrada: cores[k] === "verde" })) : itens
}
