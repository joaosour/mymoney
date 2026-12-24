import { describe, expect, it } from "vitest"

import { coresDosValores, corrigirPelaCor, type Pixels } from "@/lib/extrato/cores"
import { juntarPrints, type ItemLido } from "@/lib/extrato/imagem"

type Cor = [number, number, number]
const VERDE: Cor = [95, 174, 106]
const BRANCO: Cor = [232, 232, 232]
const VERMELHO: Cor = [220, 50, 50]

/** Desenha uma tela inventada: um "valor" listrado (como letras) por linha, com divisória embaixo */
function tela(valores: Cor[], { fundo = [0, 0, 0] as Cor, bateria = false, largura = 400 } = {}): Pixels {
  const alto = Math.max(bateria ? largura * 2.1 : 0, 100 + valores.length * 100)
  const data = new Uint8ClampedArray(largura * alto * 4)
  const pintar = (x: number, y: number, c: Cor) => data.set([...c, 255], (y * largura + x) * 4)
  for (let y = 0; y < alto; y++) for (let x = 0; x < largura; x++) pintar(x, y, fundo)
  const texto = (y0: number, c: Cor, de = 0.76) => {
    for (let y = y0; y < y0 + 14; y++) for (let x = Math.floor(largura * de); x < largura * 0.94; x++) if (x % 5 < 2) pintar(x, y, c)
  }
  if (bateria) texto(18, VERDE, 0.86)
  valores.forEach((c, k) => {
    texto(100 + k * 100, c)
    for (let x = 0; x < largura; x++) pintar(x, 150 + k * 100, fundo[0] ? [225, 225, 225] : [30, 30, 30])
  })
  return { data, width: largura, height: alto }
}
const item = (nome: string, entrada: boolean, x: Partial<ItemLido> = {}): ItemLido => ({ dia: "Hoje", hora: "10:00", nome, meio: "Pix", valor: "R$ 10,00", entrada, ...x })
const entradas = (itens: ItemLido[], p: Pixels) => corrigirPelaCor(itens, coresDosValores(p)).map((i) => i.entrada)

describe("entrou ou saiu pela cor do valor", () => {
  it("print sem nenhum verde: nada é entrada, mesmo que a IA diga que é", () => {
    expect(entradas([item("A", true), item("B", true), item("C", false)], tela([BRANCO, BRANCO, BRANCO]))).toEqual([false, false, false])
  })
  it("só a linha verde é entrada", () => {
    expect(entradas([item("A", true), item("B", false), item("C", true)], tela([BRANCO, VERDE, BRANCO]))).toEqual([false, true, false])
  })
  it("tema claro", () => {
    expect(entradas([item("A", true), item("B", false)], tela([[30, 30, 30], [0, 140, 70]], { fundo: [255, 255, 255] }))).toEqual([false, true])
  })
  it("a bateria verde no topo não conta como valor", () => {
    expect(coresDosValores(tela([BRANCO, BRANCO], { bateria: true }))).toEqual(["neutro", "neutro"])
  })
  it("na dúvida, fica o que a IA viu: outra cor, menos valores que linhas, ou verde sem saber de quem", () => {
    expect(entradas([item("A", true), item("B", false)], tela([BRANCO, VERMELHO]))).toEqual([true, false])
    expect(entradas([item("A", true), item("B", false)], tela([BRANCO]))).toEqual([true, false])
    expect(entradas([item("A", true), item("B", false)], tela([BRANCO, VERDE, BRANCO]))).toEqual([true, false])
  })
  it("notificação não tem valor colorido: não mexe", () => {
    expect(entradas([item("A", true, { notificacao: true })], tela([BRANCO]))).toEqual([true])
  })
  it("o sinal de + e o \"recebida\" escritos valem mais que a cor", () => {
    const itens = corrigirPelaCor([item("A", true, { valor: "+ R$ 10,00" }), item("B", true, { meio: "Transferência recebida" }), item("C", true)], coresDosValores(tela([BRANCO, BRANCO, BRANCO])))
    expect(juntarPrints([{ id: "p", em: "2026-12-22", itens }]).movimentos.map((m) => m.valor)).toEqual([10, 10, -10])
  })
  it("o Pix que saiu vira despesa com o nome certo", () => {
    const itens = corrigirPelaCor([item("Fulana Teste", true)], coresDosValores(tela([BRANCO])))
    expect(juntarPrints([{ id: "p", em: "2026-12-22", itens }]).movimentos[0]).toMatchObject({ valor: -10, descricao: "Pix enviado Fulana Teste" })
  })
})
