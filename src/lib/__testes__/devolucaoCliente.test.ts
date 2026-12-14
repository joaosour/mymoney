import { describe, expect, it } from "vitest"

import type { ProdutoBrick } from "@/lib/api-brick"
import { contasDaDevolucao } from "@/lib/api-devolucao-cliente"

const p = (x: Partial<ProdutoBrick>) => ({ id: 1, produto: "iPhone", ...x }) as ProdutoBrick

describe("devolução do cliente", () => {
  it("13 devolvido: crédito vira o 11 do estoque + dinheiro", () => {
    const treze = p({ preco_venda_final: 1850, custo_total: 1600, lucro: 250 })
    const onze = p({ id: 2, custo_total: 850, preco_venda: 1000 })
    const c = contasDaDevolucao(treze, 1850, { produto: onze, valor: 1000 })
    expect(c.dinheiro).toBe(850)
    expect(c.lucroTroca).toBe(150)
    expect(c.lucroDesfeito).toBe(250)
    expect(c.custoParado).toBe(1600)
  })
  it("sem troca: devolve tudo; troca mais cara: o cliente paga a diferença", () => {
    const treze = p({ preco_venda_final: 1850, custo_total: 1600 })
    expect(contasDaDevolucao(treze, 1850, null).dinheiro).toBe(1850)
    expect(contasDaDevolucao(treze, 1850, { produto: p({ id: 3, custo_total: 1800 }), valor: 2100 }).dinheiro).toBe(-250)
  })
})
