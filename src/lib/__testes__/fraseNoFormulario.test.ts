import { describe, expect, it } from "vitest"

import { entenderFrase, type ContextoFrase } from "@/lib/frase"
import { paraFormulario } from "@/lib/fraseNoFormulario"
import { preencher, type LancamentoFeito, type UltimasOpcoes } from "@/lib/preenchimentoRapido"
import type { CategoriaBase } from "@/lib/sugestaoCategoria"

const HOJE = "2026-12-19"
const cat = (id: string, nome: string, tipo: "despesa" | "receita" = "despesa"): CategoriaBase => ({ id, nome, tipo, ativa: true, categoria_pai_id: null })
const CATS = [cat("mer", "Mercado"), cat("ass", "Assinaturas"), cat("sal", "Salário", "receita"), cat("tra", "Transporte")]
const contas = [
  { id: "nu", nome: "Nubank", banco: "nubank", entidade_padrao: "pessoal" as const },
  { id: "mp", nome: "Mercado Pago", banco: "mercadopago", entidade_padrao: "empresa" as const },
  { id: "pic1", nome: "PicPay Casa", banco: "picpay", entidade_padrao: "pessoal" as const },
  { id: "pic2", nome: "PicPay Viagem", banco: "picpay", entidade_padrao: "pessoal" as const },
]
const cartoes = [{ id: "c-nu", nome: "Nubank Ultra", banco: "nubank" }, { id: "c-san", nome: "Santander", banco: "santander" }]
const L = (texto: string, x: Partial<LancamentoFeito> = {}): LancamentoFeito => ({
  texto, categoria_id: "mer", receita: false, data: "2026-12-10", valor: 50, conta_id: "nu", cartao_id: null, entidade: "pessoal", troca: false, ...x,
})
const noCartao = (id: string) => ({ conta_id: null, cartao_id: id })

/** O caminho inteiro: frase → campos → preenchimento pelo histórico, como na tela */
function tela(frase: string, historico: LancamentoFeito[] = [], x: { modoAtual?: "conta" | "cartao"; ultimas?: UltimasOpcoes; data?: string } = {}) {
  const ctx: ContextoFrase = { hoje: HOJE, contas, cartoes, nomes: historico.map((t) => t.texto) }
  return entenderFrase(frase, ctx)!.itens.map((item) => {
    const { modo, campos } = paraFormulario(item, { modoAtual: x.modoAtual ?? "conta", data: x.data ?? HOJE, historico, ultimas: x.ultimas ?? {}, hoje: HOJE })
    const { valores } = preencher({ form: { ...campos, categoria_id: null }, escolhidos: campos.escolhidos, modo, historico, categorias: CATS, contas, cartoes, contaInicial: "nu", ultimas: x.ultimas ?? {}, hoje: HOJE })
    return { modo, ...campos, ...valores, onde: modo === "conta" ? valores.conta_id : valores.cartao_id }
  })
}

describe("frase no formulário", () => {
  it("sem histórico: hoje, despesa, na conta inicial", () => {
    expect(tela("mercado 45")[0]).toMatchObject({ modo: "conta", descricao: "Mercado", valor: 45, tipo: "despesa", data: HOJE, hora: "", onde: "nu", categoria_id: "mer", entidade: "pessoal", parcelas: 1 })
  })
  it("o que a frase não diz vem do último com o mesmo nome", () => {
    const h = [L("Loja do Bairro", { conta_id: "mp", entidade: "empresa", categoria_id: "tra" })]
    expect(tela("loja do bairro 45", h)[0]).toMatchObject({ descricao: "Loja do Bairro", onde: "mp", entidade: "empresa", categoria_id: "tra" })
  })
  it("o que a frase diz vale mais que o histórico", () => {
    const h = [L("Mercado", { conta_id: "mp", entidade: "empresa" })]
    expect(tela("mercado 45 no débito do nubank pessoal ontem", h)[0]).toMatchObject({ modo: "conta", onde: "nu", entidade: "pessoal", data: "2026-12-18" })
  })
  it("sem dizer onde, vai para o cartão se o último foi no cartão", () => {
    const h = [L("Netflix", { ...noCartao("c-san"), categoria_id: "ass" })]
    expect(tela("netflix 55,90", h)[0]).toMatchObject({ modo: "cartao", onde: "c-san", categoria_id: "ass" })
    expect(tela("netflix 55,90 no débito", h)[0]).toMatchObject({ modo: "conta", onde: "nu" })
  })
  it("nome novo fica no modo em que o formulário está", () => {
    expect(tela("papelaria 30", [], { modoAtual: "cartao" })[0]).toMatchObject({ modo: "cartao", onde: "c-nu" })
    expect(tela("papelaria 30")[0].modo).toBe("conta")
  })
  it("banco com conta e cartão: decide o último igual naquele banco", () => {
    const h = [L("Mercado", noCartao("c-san")), L("Mercado", noCartao("c-nu"))]
    expect(tela("mercado 45 no nubank", h)[0]).toMatchObject({ modo: "cartao", onde: "c-nu" })
    expect(tela("mercado 45 no nubank")[0]).toMatchObject({ modo: "conta", onde: "nu" })
    expect(tela("mercado 45 no cartão do nubank")[0]).toMatchObject({ modo: "cartao", onde: "c-nu" })
  })
  it("banco com duas contas: a do último igual, a usada por último ou a primeira", () => {
    expect(tela("jantar 80 no picpay", [L("Jantar", { conta_id: "pic2" })])[0].onde).toBe("pic2")
    expect(tela("jantar 80 no picpay", [], { ultimas: { conta_id: "pic2" } })[0].onde).toBe("pic2")
    expect(tela("jantar 80 no picpay", [L("Cinema", { conta_id: "pic2" })])[0].onde).toBe("pic2")
    expect(tela("jantar 80 no picpay")[0].onde).toBe("pic1")
    expect(tela("jantar 80 no picpay casa", [L("Jantar", { conta_id: "pic2" })])[0].onde).toBe("pic1")
  })
  it("recebimento nunca vai para o cartão", () => {
    const h = [L("João", noCartao("c-nu"))]
    expect(tela("recebi 200 do João", h)[0]).toMatchObject({ modo: "conta", tipo: "receita", onde: "nu" })
  })
  it("o tipo vem do histórico quando a frase não diz", () => {
    const h = [L("Salário", { receita: true, categoria_id: "sal" })]
    expect(tela("salário 2000", h)[0]).toMatchObject({ tipo: "receita", categoria_id: "sal" })
  })
  it("parcelado vai para o cartão com o valor total", () => {
    expect(tela("tênis em 3x de 120 no santander")[0]).toMatchObject({ modo: "cartao", onde: "c-san", valor: 360, parcelas: 3 })
  })
  it("ignora trocas e lançamentos futuros", () => {
    const h = [L("Netflix", { ...noCartao("c-san"), data: "2027-01-10" }), L("Netflix", { ...noCartao("c-san"), troca: true })]
    expect(tela("netflix 55,90", h)[0].modo).toBe("conta")
  })
  it("sem data na frase, fica a do formulário", () => {
    expect(tela("mercado 45", [], { data: "2026-12-15" })[0].data).toBe("2026-12-15")
    expect(tela("mercado 45 hoje", [], { data: "2026-12-15" })[0].data).toBe(HOJE)
  })
  it("vários de uma vez, cada um com o seu histórico", () => {
    const h = [L("Uber", { ...noCartao("c-san"), categoria_id: "tra" }), L("Almoço", { conta_id: "mp", entidade: "empresa" })]
    const r = tela("ontem uber 23,50, almoço 38 e papelaria 12", h)
    expect(r.map((x) => [x.descricao, x.valor, x.modo, x.onde, x.data])).toEqual([
      ["Uber", 23.5, "cartao", "c-san", "2026-12-18"],
      ["Almoço", 38, "conta", "mp", "2026-12-18"],
      ["Papelaria", 12, "conta", "nu", "2026-12-18"],
    ])
  })
})
