import { describe, expect, it } from "vitest"

import { estourosDoOrcamento } from "../../../api/enviar-lembretes"

const cats = [
  { id: "ali", nome: "Alimentação", categoria_pai_id: null },
  { id: "mer", nome: "Mercado", categoria_pai_id: "ali" },
  { id: "laz", nome: "Lazer", categoria_pai_id: null },
]
const g = (categoria_id: string, valor: number, natureza = "despesa", status = "pago", troca = false) => ({ categoria_id, valor, natureza, status, troca })

describe("aviso de orçamento", () => {
  const orc = { padrao: { ali: 1000, laz: 200 }, meses: { "2026-12": { laz: 500 } } }

  it("subcategoria soma na mãe; avisa o maior limite passado", () => {
    const r = estourosDoOrcamento("2026-12-01", orc, cats, [g("ali", 300), g("mer", 550), g("lazer-inexistente", 999)], [80, 100])
    expect(r).toEqual([expect.objectContaining({ categoriaId: "ali", nome: "Alimentação", limite: 80, pct: 85, pago: 850 })])
  })

  it("estorno abate, troca e previsto não contam para o limite", () => {
    const r = estourosDoOrcamento("2026-12-01", orc, cats, [g("ali", 900), g("ali", 200, "estorno"), g("ali", 500, "despesa", "pendente"), g("ali", 400, "despesa", "pago", true)], [80, 100])
    expect(r).toEqual([])
  })

  it("passou de 100% e o ajuste do mês vale no lugar do padrão", () => {
    const r = estourosDoOrcamento("2026-12-01", orc, cats, [g("ali", 1200), g("laz", 300)], [80, 100])
    expect(r.map((e) => [e.categoriaId, e.limite])).toEqual([["ali", 100]]) // lazer: 300 de 500 no mês = 60%
  })

  it("só o pessoal, sem os eventuais e com a minha parte numa conta dividida", () => {
    const comClasses = { ...orc, resolvidas: { ali: { tipo: "comum" }, mer: { tipo: "comum" }, laz: { tipo: "eventual" } } }
    const r = estourosDoOrcamento(
      "2026-12-01",
      comClasses,
      cats,
      [
        { ...g("mer", 900), parte_outros: 200 }, // minha parte 700
        { ...g("ali", 500), entidade: "empresa" }, // empresa: fora
        { ...g("ali", 300), orc_tipo: "eventual" }, // trocado para eventual: fora do limite
        g("laz", 999), // categoria eventual: fora do limite
      ],
      [80, 100],
    )
    expect(r).toHaveLength(0) // 700 de 1000 = 70%
  })
})
