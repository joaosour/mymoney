import { describe, expect, it } from "vitest"

import { acumuladoDoMes, compararMeses, eventos, mesesDaOperacao, totalPorMes, ultimosMeses, vendasDetalhadas } from "@/lib/analiseBrick"
import type { ProdutoCompleto, VendaAvulsa } from "@/lib/api-brick"
import type { Prejuizo } from "@/lib/api-prejuizos"

const aparelho = (id: number, compra: string, venda: string, custo: number, valor: number, adicionais: ProdutoCompleto["adicionais"] = []) =>
  ({ id, produto: `iPhone ${id}`, status: "vendido", dtcompra: compra, data_venda: venda, custo_total: custo, preco_venda_final: valor, lucro: null, adicionais }) as unknown as ProdutoCompleto
const prejuizo = (produto_id: number | null, data: string, valor: number) => ({ id: 1, produto_id, pedido_id: null, tipo: "defeito", valor, data, motivo: null }) as unknown as Prejuizo

const produtos = [
  aparelho(1, "2026-11-01", "2026-11-05T14:00:00", 3000, 3600),
  aparelho(2, "2026-11-20", "2026-12-03", 2000, 2500, [{ quantidade: 1, custo_unitario: 20, preco_venda_unitario: 60, lucro_unitario: 40 }] as ProdutoCompleto["adicionais"]),
  aparelho(3, "2026-12-01", "2026-12-10", 1000, 1300),
  { ...aparelho(4, "2026-12-01", "2026-12-11", 1, 1), status: "disponivel" } as ProdutoCompleto,
]
const prejs = [prejuizo(3, "2026-12-11", 100)]
const avulsas = [{ id: 1, item_id: 1, quantidade: 2, custo_unitario: 10, preco_venda_unitario: 30, lucro_unitario: 20, data: "2026-12-04" }] as VendaAvulsa[]

describe("Análise do Brick", () => {
  const vendas = vendasDetalhadas(produtos, prejs)

  it("tabela de vendas: dias em estoque, custo, lucro real e margem", () => {
    expect(vendas.map((v) => v.id)).toEqual([3, 2, 1])
    const [v3, v2, v1] = vendas
    expect(v1).toEqual(expect.objectContaining({ dias: 4, custo: 3000, valor: 3600, lucro: 600, lucroReal: 600, margem: 16.7 }))
    expect(v2).toEqual(expect.objectContaining({ dias: 13, custo: 2020, valor: 2560, lucro: 540, adicionais: 1 }))
    expect(v3).toEqual(expect.objectContaining({ lucro: 300, prejuizo: 100, lucroReal: 200, margem: 15.4 }))
  })

  const evs = eventos(vendas, avulsas, prejs)

  it("acumulado do mês por dia, cortado em hoje", () => {
    const lucro = acumuladoDoMes(evs, "2026-12-01", "lucro", 12)
    expect(lucro.length).toBe(31)
    expect(lucro[2]).toBe(540) // dia 3
    expect(lucro[3]).toBe(580) // dia 4: + avulsas 40
    expect(lucro[9]).toBe(880) // dia 10: + 300
    expect(lucro[10]).toBe(780) // dia 11: − prejuízo 100
    expect(lucro[11]).toBe(780)
    expect(lucro[12]).toBeNull()
    expect(acumuladoDoMes(evs, "2026-12-01", "quantidade").at(-1)).toBe(2)
  })

  it("compara dois meses até o mesmo dia, ou inteiros", () => {
    const c = compararMeses(evs, "2026-12-01", "2026-11-01", "lucro", 6)
    expect(c).toEqual(expect.objectContaining({ ateDia: 6, atual: 580, anterior: 600, diferenca: -20 }))
    expect(compararMeses(evs, "2026-12-01", "2026-11-01", "lucro", 4).anterior).toBe(0) // venda de nov foi no dia 5
    const inteiros = compararMeses(evs, "2026-11-01", "2026-12-01", "quantidade")
    expect(inteiros).toEqual(expect.objectContaining({ ateDia: null, atual: 1, anterior: 2 }))
  })

  it("meses da operação: do primeiro movimento até o mês atual", () => {
    expect(mesesDaOperacao(evs, "2027-01-15")).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"])
  })

  it("total por mês e últimos meses", () => {
    const meses = ultimosMeses("2026-12-12", 3)
    expect(meses).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"])
    expect(totalPorMes(evs, meses, "faturamento")).toEqual([0, 3600, 2560 + 60 + 1300])
  })
})
