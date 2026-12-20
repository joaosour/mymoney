// Dividir com outras pessoas: nas análises conta só a minha parte; o saldo do banco, o valor inteiro.
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase", () => ({ supabase: null }))

import { gastoDe, minhaParte, parteDosOutros, partesDe, partesIguais, problemaDaDivisao, sobraParaMim, valorRecebido, nomeNoRecebimento } from "@/lib/divisao"

type T = { id: string; natureza: string; valor: number; parte_outros?: number | string | null; troca?: boolean; conta_id: string | null }
const restaurante: T = { id: "r", natureza: "despesa", valor: 180.6, conta_id: "nubank" }
const pix1: T = { id: "p1", natureza: "receita", valor: 62, conta_id: "nubank" }
const pix2: T = { id: "p2", natureza: "receita", valor: 55.4, conta_id: "nubank" }
const mercado: T = { id: "m", natureza: "despesa", valor: 100, conta_id: "nubank" }
const estorno: T = { id: "e", natureza: "estorno", valor: 10, conta_id: null }

/** Como o Início soma o mês: sem trocas; gastos pela minha parte; entradas nas contas */
function analise(lista: T[]) {
  const semTrocas = lista.filter((t) => !t.troca)
  const gastos = semTrocas.reduce((a, t) => a + gastoDe(t), 0)
  const receitas = semTrocas.filter((t) => t.natureza === "receita").reduce((a, t) => a + t.valor, 0)
  // Saldo do banco: tudo, com trocas e o valor inteiro
  const saldo = lista.filter((t) => t.conta_id).reduce((a, t) => a + (t.natureza === "receita" ? t.valor : -t.valor), 0)
  return { gastos: Math.round(gastos * 100) / 100, receitas: Math.round(receitas * 100) / 100, saldo: Math.round(saldo * 100) / 100 }
}

describe("conta do restaurante dividida", () => {
  it("antes: o valor inteiro conta nos gastos e os Pix dos amigos como receita", () => {
    expect(analise([restaurante, pix1, pix2, mercado, estorno])).toEqual({ gastos: 270.6, receitas: 117.4, saldo: -163.2 })
  })

  it("depois: só a minha parte nos gastos, os Pix fora das receitas e o saldo do banco igual", () => {
    const dividido = { ...restaurante, parte_outros: 117.4 }
    const ligados = [pix1, pix2].map((p) => ({ ...p, troca: true }))
    expect(analise([dividido, ...ligados, mercado, estorno])).toEqual({ gastos: 153.2, receitas: 0, saldo: -163.2 })
    expect(minhaParte(dividido)).toBe(63.2)
  })

  it("dividido mas os Pix ainda não chegaram: gasto já é só a minha parte", () => {
    expect(analise([{ ...restaurante, parte_outros: 117.4 }])).toEqual({ gastos: 63.2, receitas: 0, saldo: -180.6 })
  })
})

describe("minha parte", () => {
  it("vem do banco como texto ou número, e nunca fica negativa", () => {
    expect(minhaParte({ natureza: "despesa", valor: "180.60", parte_outros: "117.40" })).toBe(63.2)
    expect(minhaParte({ natureza: "despesa", valor: 50, parte_outros: 80 })).toBe(0)
    expect(minhaParte({ natureza: "despesa", valor: 50, parte_outros: null })).toBe(50)
    expect(parteDosOutros({ parte_outros: "abc" })).toBe(0)
  })

  it("só a despesa é dividida: receita e estorno ficam com o valor inteiro", () => {
    expect(minhaParte({ natureza: "receita", valor: 50, parte_outros: 20 })).toBe(50)
    expect(gastoDe({ natureza: "estorno", valor: 10, parte_outros: 5 })).toBe(-10)
    expect(gastoDe({ natureza: "transferencia_saida", valor: 10 })).toBe(0)
  })
})

describe("dividir igualmente", () => {
  it("os centavos que sobram ficam na minha parte", () => {
    expect(partesIguais(180.6, 3)).toEqual([60.2, 60.2])
    expect(partesIguais(100, 3)).toEqual([33.33, 33.33])
    expect(sobraParaMim(100, partesIguais(100, 3).map((valor) => ({ valor })))).toBe(33.34)
    expect(partesIguais(10, 1)).toEqual([])
  })
})

describe("o que impede salvar", () => {
  it("nome, valor, repetido e passar do total", () => {
    expect(problemaDaDivisao(100, [])).toMatch(/pelo menos uma/)
    expect(problemaDaDivisao(100, [{ nome: " ", valor: 10 }])).toMatch(/nome/)
    expect(problemaDaDivisao(100, [{ nome: "Ana", valor: 0 }])).toMatch(/quanto/)
    expect(problemaDaDivisao(100, [{ nome: "Ana", valor: 10 }, { nome: "ana ", valor: 10 }])).toMatch(/repetida/)
    expect(problemaDaDivisao(100, [{ nome: "Ana", valor: 60 }, { nome: "Bia", valor: 40.01 }])).toMatch(/passa/)
    expect(problemaDaDivisao(100, [{ nome: "Ana", valor: 60 }, { nome: "Bia", valor: 40 }])).toBeNull()
  })

  it("acha só as partes daquela despesa", () => {
    const emps = [{ id: "a", divisao_transacao_id: "r" }, { id: "b", divisao_transacao_id: null }, { id: "c", divisao_transacao_id: "r" }]
    expect(partesDe(emps, "r").map((e) => e.id)).toEqual(["a", "c"])
  })
})

describe("quem já pagou, escolhido junto com a divisão", () => {
  it("soma o Pix ligado ou o valor lançado", () => {
    expect(valorRecebido(null)).toBe(0)
    expect(valorRecebido({ tipo: "ligar", itens: [{ id: "p1", nome: "Pix", valor: 30.1, data: "2026-12-16" }, { id: "p2", nome: "Pix", valor: 31.9, data: "2026-12-17" }] })).toBe(62)
    expect(valorRecebido({ tipo: "lancar", valor: 55.4, data: "2026-12-17", contaId: "nubank" })).toBe(55.4)
  })

  it("lançada já dividida: antes e depois de os amigos pagarem", () => {
    // Na hora de lançar: a despesa nasce com a parte dos outros
    const nova = { ...restaurante, parte_outros: 117.4 }
    expect(gastoDe(nova)).toBe(63.2)
    // Os Pix ligados na mesma hora ficam fora das receitas; o saldo do banco não muda
    const ligados = [{ ...pix1, troca: true }, { ...pix2, troca: true }]
    const r = analise([nova, ...ligados])
    expect(r.gastos).toBe(63.2)
    expect(r.receitas).toBe(0)
    expect(r.saldo).toBe(-63.2)
  })
})

describe("nome da pessoa tirado do Pix", () => {
  it("tira o nome da despesa e deixa só a pessoa", () => {
    expect(nomeNoRecebimento("Food Park João Pedro", "Food Park")).toBe("João Pedro")
    expect(nomeNoRecebimento("Food Park Leandro", "Food Park")).toBe("Leandro")
  })
  it("ignora as palavras do banco, CPF e iniciais soltas", () => {
    expect(nomeNoRecebimento("Transferência recebida pelo Pix - FULANO DE TAL S - •••.123.456-•• - BANCO X")).toBe("Fulano de Tal")
    expect(nomeNoRecebimento("Pix recebido Bia Teste")).toBe("Bia Teste")
  })
  it("um nome já usado no Acerto ganha, escrito como antes", () => {
    expect(nomeNoRecebimento("PIX RECEBIDO ANA TESTE SILVA", "", ["Ana Teste"])).toBe("Ana Teste")
  })
  it("sem nome nenhum devolve vazio", () => {
    expect(nomeNoRecebimento("Pix recebido 123", "")).toBe("")
  })
})
