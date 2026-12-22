import { describe, expect, it } from "vitest"

import type { ProdutoBrick } from "@/lib/api-brick"
import { resumoDoPedido, type PagamentoBrick, type Pedido, type PedidoItem } from "@/lib/api-pedidos"
import { devolucoesDe, voltando } from "@/pages/brick/capital"
import { linhasDoReembolso, porFornecedor, repartirReembolso } from "@/pages/brick/reembolso"

// Dados inventados
const item = (id: number, pedido_id: number, custo_bruto: number, x: Partial<PedidoItem> = {}) =>
  ({ id, pedido_id, modelo: `Aparelho ${id}`, custo_bruto, frete_diluido: 0, juros_diluido: 0, custo_final: custo_bruto, preco_venda_previsto: 0, produto_id: null, devolvido_em: "2026-01-10", devolucao_tipo: "reembolso", ...x }) as PedidoItem
const pedido = (id: number, fornecedor_nome: string, itens: PedidoItem[]) => ({ id, fornecedor_nome, itens, status: "recebido" }) as Pedido
const gravar = (escolhidos: Parameters<typeof linhasDoReembolso>[0], valor: number, transacao_id = "pix-1"): PagamentoBrick[] =>
  linhasDoReembolso(escolhidos, valor).map((l, k) => ({ ...l, id: k + 1, tipo: "devolucao", metodo: "pix", data: "2026-01-20", transacao_id, observacao: null }))
const aVoltar = (l: ReturnType<typeof devolucoesDe>) => l.reduce((a, d) => a + d.aVoltar, 0)

describe("reembolso de vários aparelhos em uma transação", () => {
  const p1 = pedido(1, "Fornecedor A", [item(1, 1, 1000), item(2, 1, 1200), item(3, 1, 800)])

  it("antes: 3 aguardando; depois: nada a voltar, os 3 ligados ao mesmo Pix", () => {
    const antes = devolucoesDe([p1], [], [], [])
    expect(aVoltar(antes)).toBe(3000)
    const pags = gravar(antes, 3000)
    expect(pags).toHaveLength(1)
    expect(pags[0]).toMatchObject({ pedido_id: 1, valor: 3000 })
    expect(pags[0].itens).toHaveLength(3)
    const depois = devolucoesDe([p1], [], pags, [])
    expect(depois.filter(voltando)).toHaveLength(0)
    expect(depois.map((d) => d.reembolso)).toEqual([1000, 1200, 800].map((valor) => ({ valor, data: "2026-01-20", junto: 2, ligacoes: [1] })))
    // Resumo do pedido: antes a receber 3000, depois recebido 3000
    const resumo = (p: PagamentoBrick[]) => resumoDoPedido(p1, p, new Map())
    expect(resumo([])).toMatchObject({ aReceber: 3000, reembolso: 0 })
    expect(resumo(pags)).toMatchObject({ aReceber: 0, reembolso: 3000 })
    expect(resumo(pags).resultadoPrevisto).toBe(resumo([]).resultadoPrevisto)
  })

  it("só alguns marcados: abate deles, não do mais antigo", () => {
    const antes = devolucoesDe([p1], [], [], [])
    const depois = devolucoesDe([p1], [], gravar([antes[1]], 1200), [])
    expect(depois.map((d) => d.aVoltar)).toEqual([1000, 0, 800])
  })

  it("valor menor: o que falta continua aguardando, e o segundo Pix fecha", () => {
    const antes = devolucoesDe([p1], [], [], [])
    expect(repartirReembolso(antes, 2500)).toMatchObject({ falta: 500, sobra: 0 })
    const um = gravar(antes, 2500)
    const meio = devolucoesDe([p1], [], um, [])
    expect(meio.map((d) => d.aVoltar)).toEqual([0, 0, 500])
    const dois = gravar(meio.filter(voltando), 500, "pix-2")
    expect(aVoltar(devolucoesDe([p1], [], [...um, ...dois], []))).toBe(0)
  })

  it("pedidos diferentes e aparelho sem pedido: uma linha para cada, mesma transação, soma igual", () => {
    const p2 = pedido(2, " fornecedor a", [item(4, 2, 500, { devolucao_tipo: "troca" })])
    const solto = { id: 9, produto: "Solto", custo: 700, status: "devolvido", troca_prevista: "2026-02-01", negociante: "Fornecedor A" } as ProdutoBrick
    const antes = devolucoesDe([p1, p2], [solto], [], [])
    const grupos = porFornecedor(antes)
    expect(grupos).toHaveLength(1)
    expect(grupos[0].total).toBe(4200)
    const pags = gravar(antes, 4200)
    expect(pags.map((p) => [p.pedido_id, p.produto_id, p.valor])).toEqual([[1, null, 3000], [2, null, 500], [null, 9, 700]])
    // A troca vira reembolso ao registrar
    const p2b = { ...p2, itens: [{ ...p2.itens[0], devolucao_tipo: "reembolso" as const }] }
    const depois = devolucoesDe([p1, p2b], [solto], pags, [])
    expect(aVoltar(depois)).toBe(0)
    expect(depois.every((d) => d.reembolso?.junto === 4)).toBe(true)
    // Desligar por qualquer um solta o recebimento inteiro
    expect(depois.every((d) => d.reembolso?.ligacoes.join() === "1,2,3")).toBe(true)
  })

  it("valor a mais: a soma das linhas continua sendo o que entrou na conta", () => {
    const antes = devolucoesDe([p1], [], [], [])
    expect(repartirReembolso(antes, 3100).sobra).toBe(100)
    expect(linhasDoReembolso(antes, 3100).reduce((a, l) => a + l.valor, 0)).toBe(3100)
  })

  it("reembolso antigo, ligado só ao pedido, continua abatendo dos mais antigos", () => {
    const antigo = [{ id: 1, pedido_id: 1, produto_id: null, tipo: "devolucao", valor: 1500, data: "2026-01-15", metodo: "pix", transacao_id: "x", observacao: null }] as PagamentoBrick[]
    const l = devolucoesDe([p1], [], antigo, [])
    expect(l.map((d) => d.aVoltar)).toEqual([0, 700, 800])
    const depois = devolucoesDe([p1], [], [...antigo, ...gravar(l.filter(voltando), 1500, "y")], [])
    expect(aVoltar(depois)).toBe(0)
  })
})
