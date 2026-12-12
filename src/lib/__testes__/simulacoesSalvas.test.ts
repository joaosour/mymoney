import { describe, expect, it } from "vitest"

import { ajustarAoEstoque } from "@/lib/simulacoesSalvas"
import type { Simulacao } from "@/lib/projecao"

const sim = (origem: string): Simulacao => ({ id: origem, origem, nome: origem, valor: 100, data: "2026-12-20", contaId: "mp" })

describe("vendas previstas salvas", () => {
  it("aparelho vendido sai; em estoque fica; avulsa fica", () => {
    const r = ajustarAoEstoque(
      [sim("p-1"), sim("p-2"), sim("avulsa")],
      [
        { id: 1, status: "vendido" },
        { id: 2, status: "disponivel" },
      ],
      [],
    )
    expect(r?.map((s) => s.origem)).toEqual(["p-2", "avulsa"])
  })

  it("item de pedido que chegou vira o aparelho do estoque; devolvido sai", () => {
    const r = ajustarAoEstoque(
      [sim("i-10"), sim("i-11"), sim("i-12")],
      [{ id: 5, status: "disponivel" }],
      [
        {
          status: "entregue",
          itens: [
            { id: 10, produto_id: 5, devolvido_em: null },
            { id: 11, produto_id: null, devolvido_em: "2026-12-01" },
            { id: 12, produto_id: null, devolvido_em: null },
          ],
        },
      ],
    )
    expect(r?.map((s) => s.origem)).toEqual(["p-5", "i-12"])
  })

  it("nada mudou: null (não regrava)", () => {
    expect(ajustarAoEstoque([sim("p-2")], [{ id: 2, status: "disponivel" }], [])).toBeNull()
  })
})
