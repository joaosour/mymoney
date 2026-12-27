import { describe, expect, it } from "vitest"

import { formularioDoAviso, pareceJaLancado, pareceMinhaConta, type AvisoBanco } from "@/lib/avisosBanco"
import type { Cartao, Conta } from "@/lib/tipos"

const contas = [
  { id: "flash", nome: "Flash Refeição", banco: "flash" },
  { id: "nu", nome: "Nubank", banco: "nubank" },
  { id: "mp", nome: "Mercado Pago", banco: "mercadopago" },
] as unknown as Conta[]
const cartoes = [
  { id: "c-nu", nome: "Nubank Teste", banco: "nubank", final_cartao: "1234" },
  { id: "c-br", nome: "Bradesco", banco: "bradesco", final_cartao: "9876" },
] as unknown as Cartao[]
const aviso = (x: Partial<AvisoBanco>): AvisoBanco => ({ id: "a", banco: "Nubank", titulo: "", texto: "", recebido_em: new Date(2026, 11, 26, 10, 22).toISOString(), situacao: "novo", motivo: null, valor: 40, nome: "Fulano Teste", entrada: false, meio: "pix", final_cartao: null, ...x })

describe("Aviso do banco no formulário", () => {
  it("Pix enviado: despesa na conta do banco, no dia e na hora do aviso", () => {
    const r = formularioDoAviso(aviso({}), contas, cartoes)
    expect(r.modo).toBe("conta")
    expect(r.form).toMatchObject({ descricao: "Pix enviado Fulano Teste", tipo: "despesa", valor: 40, data: "2026-12-26", hora: "10:22", conta_id: "nu" })
  })
  it("Pix recebido no Mercado Pago: receita na conta certa", () => {
    expect(formularioDoAviso(aviso({ banco: "mercado pago", entrada: true }), contas, cartoes).form).toMatchObject({ tipo: "receita", conta_id: "mp" })
  })
  it("compra vai para o cartão do final; no débito, para a conta", () => {
    expect(formularioDoAviso(aviso({ meio: "credito", final_cartao: "1234", nome: "Loja" }), contas, cartoes)).toMatchObject({ modo: "cartao", form: { descricao: "Loja", cartao_id: "c-nu", conta_id: "nu" } })
    expect(formularioDoAviso(aviso({ meio: "compra", banco: "Bradesco", nome: "Loja" }), contas, cartoes)).toMatchObject({ modo: "cartao", form: { cartao_id: "c-br" } })
    expect(formularioDoAviso(aviso({ meio: "debito", final_cartao: "1234", nome: "Loja" }), contas, cartoes)).toMatchObject({ modo: "conta", form: { descricao: "Compra no débito - Loja", conta_id: "nu" } })
  })
  it("Carteira: o nome do cartão diz o banco; sem cartão cadastrado, vai para a conta", () => {
    const compra = { meio: "compra", nome: "Loja" } as const
    expect(formularioDoAviso(aviso({ ...compra, banco: "Bradesco Visa Infinite" }), contas, cartoes)).toMatchObject({ modo: "cartao", form: { cartao_id: "c-br" } })
    expect(formularioDoAviso(aviso({ ...compra, banco: "Mercado Pago Visa" }), contas, cartoes)).toMatchObject({ modo: "conta", form: { conta_id: "mp", descricao: "Loja" } })
  })
  it("banco desconhecido não escolhe conta por engano", () => {
    const r = formularioDoAviso(aviso({ banco: "Banco Novo" }), contas, cartoes)
    expect(r.form.conta_id).toBeNull()
    expect(r.form.escolhidos).toEqual(["tipo"])
  })
  it("reconhece o próprio nome e o que já foi lançado", () => {
    expect(pareceMinhaConta(aviso({ nome: "Fulano Teste" }), "Fulano de Tal Teste")).toBe(true)
    expect(pareceMinhaConta(aviso({ nome: "Fulano Outro" }), "Fulano de Tal Teste")).toBe(false)
    const feito = { valor: 40, data: "2026-12-25", natureza: "despesa" }
    expect(pareceJaLancado(aviso({}), [feito])).toBe(true)
    expect(pareceJaLancado(aviso({}), [{ ...feito, natureza: "receita" }])).toBe(false)
    expect(pareceJaLancado(aviso({}), [{ ...feito, data: "2026-12-20" }])).toBe(false)
  })
})
