import { describe, expect, it } from "vitest"

import type { ProdutoCompleto } from "@/lib/api-brick"
import type { CustoAdicional, TipoCusto } from "@/lib/api-custos-adicionais"
import type { Prejuizo } from "@/lib/api-prejuizos"
import { custosDoAparelho, perdasDe, somarPerdas } from "@/lib/perdasBrick"
import { numerosDoPeriodo } from "@/pages/brick/PainelBrick"

const custo = (id: number, produto_id: number, tipo: TipoCusto, valor: number): CustoAdicional => ({ id, produto_id, tipo, valor, data: "2026-12-15", descricao: `custo ${id}` })
const venda = (id: number, data: string, compra: number, extra: number, preco: number, desc: string | null = null) =>
  ({ id, produto: `iPhone ${id}`, status: "vendido", dtcompra: "2026-11-01", data_venda: data, custo: compra, custo_adicional: extra, desc_adicional: desc, custo_total: compra + extra, preco_venda_final: preco, lucro: preco - compra - extra, adicionais: [] }) as unknown as ProdutoCompleto
const prejuizo = (id: number, data: string, valor: number): Prejuizo => ({ id, produto_id: 1, pedido_id: null, tipo: "venda_ressarcimento", valor, data, motivo: "tela" })

const custos = new Map([[1, [custo(1, 1, "manutencao", 350), custo(2, 1, "peca", 50), custo(3, 1, "frete", 30)]]])
const produtos = [venda(1, "2026-12-16T12:00:00", 2000, 430, 3000), venda(2, "2026-12-04T12:00:00", 1000, 25, 1200, "Carregador"), venda(3, "2026-11-05T12:00:00", 1000, 60, 1200, "Cola tela")]

describe("custos extras e prejuízos do Brick", () => {
  it("discrimina cada custo; a soma fecha com o custo adicional do cadastro", () => {
    for (const p of produtos) expect(somarPerdas(custosDoAparelho(p, custos.get(p.id))).custos).toBe(p.custo_adicional)
    expect(somarPerdas(custosDoAparelho(produtos[0], custos.get(1)))).toMatchObject({ manutencao: 400, outros: 30 })
  })
  it("valor antigo sem lançamento: usa a descrição do cadastro e separa o que foi conserto", () => {
    expect(custosDoAparelho(produtos[1])).toMatchObject([{ grupo: "outros", rotulo: "Carregador", data: null, valor: 25 }])
    expect(custosDoAparelho(produtos[2])).toMatchObject([{ grupo: "manutencao", valor: 60 }])
  })
  it("parte lançada e parte não: o resto aparece como sem detalhe", () => {
    const p = { ...produtos[0], custo_adicional: 500 }
    expect(custosDoAparelho(p, custos.get(1)).at(-1)).toMatchObject({ rotulo: "Sem detalhe", valor: 70 })
  })
  it("aparelho sem custo extra não lista nada", () => {
    expect(custosDoAparelho({ id: 9, custo_adicional: null, desc_adicional: null })).toEqual([])
  })

  it("frete e juros do pedido são custo de compra: fora da lista, sem mudar o lucro", () => {
    const p = venda(4, "2026-12-06T12:00:00", 1550, 116.6, 1900, "Frete e juros do pedido #1")
    expect(custosDoAparelho(p)).toEqual([])
    expect(p.lucro).toBe(233.4)
    // Um conserto depois aparece sozinho, sem trazer os juros junto
    const comConserto = { ...p, custo_adicional: 166.6, desc_adicional: "Frete e juros do pedido #1 · Tela" }
    expect(custosDoAparelho(comConserto, [custo(9, 4, "manutencao", 50)])).toMatchObject([{ grupo: "manutencao", valor: 50 }])
  })

  it("a conta do mês fecha, antes e depois de registrar um prejuízo, sem descontar nada duas vezes", () => {
    const dezembro = { modo: "um" as const, meses: ["2026-12-01"] }
    const conferir = (prejuizos: Prejuizo[]) => {
      const m = numerosDoPeriodo(produtos, dezembro, { avulsas: [], prejuizos })
      const soma = somarPerdas(perdasDe(m.listaVendidos, custos, m.listaPrejuizos))
      // Venda − compra, sem nenhum custo extra: (3000 − 2000) + (1200 − 1000)
      expect(m.lucro + soma.total).toBe(1200)
      return { lucro: m.lucro, soma }
    }
    const antes = conferir([])
    expect(antes).toMatchObject({ lucro: 745, soma: { custos: 455, prejuizo: 0 } })
    // O de novembro fica fora de dezembro
    const depois = conferir([prejuizo(1, "2026-12-17", 100), prejuizo(2, "2026-11-17", 999)])
    expect(depois).toMatchObject({ lucro: 645, soma: { custos: 455, prejuizo: 100 } })
  })
})
