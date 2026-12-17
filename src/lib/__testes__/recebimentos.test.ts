import { describe, expect, it } from "vitest"

import { recebimentosPorData } from "@/lib/api-carteira"
import { proximoDiaUtil } from "@/lib/datas"

describe("recebimentos por data", () => {
  it("sem detalhe: tudo na data da venda", () => {
    expect(recebimentosPorData([], "2026-12-17", 1850)).toEqual([{ data: "2026-12-17", valor: 1850 }])
  })
  it("Pix hoje, cartão no dia seguinte, dinheiro fora", () => {
    const g = recebimentosPorData(
      [
        { metodo: "cartao", valor: 1000, data: "2026-12-18" },
        { metodo: "pix", valor: 500 },
        { metodo: "dinheiro", valor: 350 },
      ],
      "2026-12-17",
      1850,
    )
    expect(g).toEqual([
      { data: "2026-12-17", valor: 500 },
      { data: "2026-12-18", valor: 1000 },
    ])
  })
  it("só dinheiro: nada no extrato", () => {
    expect(recebimentosPorData([{ metodo: "dinheiro", valor: 30 }], "2026-12-17", 30)).toEqual([])
  })
  it("cartão de sexta cai na segunda", () => {
    expect(proximoDiaUtil("2026-12-18")).toBe("2026-12-21")
  })
})
