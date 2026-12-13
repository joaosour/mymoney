import { describe, expect, it } from "vitest"

import { conferirDescricao, sugerirCategorias, type CategoriaBase, type RegistroHistorico } from "@/lib/sugestaoCategoria"

const cat = (id: string, nome: string, tipo: "despesa" | "receita" = "despesa", pai: string | null = null): CategoriaBase => ({ id, nome, tipo, ativa: true, categoria_pai_id: pai })
const CATS = [
  cat("ali", "Alimentação"),
  cat("mer", "Mercado", "despesa", "ali"),
  cat("pad", "Padaria", "despesa", "ali"),
  cat("tra", "Transporte"),
  cat("far", "Farmácia"),
  cat("sal", "Salário", "receita"),
  cat("out", "Outros"),
]
const H = (texto: string, categoria_id: string, data = "2026-12-01"): RegistroHistorico => ({ texto, categoria_id, receita: false, data })
const hoje = "2026-12-13"

describe("sugerirCategorias", () => {
  it("o histórico com a mesma descrição vence a regra de palavra", () => {
    const hist = [H("Mercado do João", "out"), H("Mercado do João", "out"), H("Mercado do João", "out")]
    const r = sugerirCategorias("mercado do joão", hist, CATS, { hoje })
    expect(r[0].id).toBe("out")
    expect(r[0].vezes).toBe(3)
    expect(r.some((s) => s.id === "mer")).toBe(true)
  })
  it("sem histórico usa palavras conhecidas e o nome da categoria", () => {
    expect(sugerirCategorias("Uber pra casa", [], CATS, { hoje })[0].id).toBe("tra")
    expect(sugerirCategorias("Farmácia Pague Menos", [], CATS, { hoje })[0].id).toBe("far")
    expect(sugerirCategorias("Salário dezembro", [], CATS, { hoje })[0].id).toBe("sal")
  })
  it("descrição parecida (palavra em comum) sugere com o exemplo", () => {
    const r = sugerirCategorias("pão zé", [H("Padaria do Zé", "pad")], CATS, { hoje })
    expect(r[0].id).toBe("pad")
    expect(r[0].motivo).toContain("Padaria do Zé")
  })
  it("o mais recente pesa mais", () => {
    const r = sugerirCategorias("lanche", [H("Lanche", "out", "2026-01-10"), H("Lanche", "ali", "2026-12-10")], CATS, { hoje })
    expect(r[0].id).toBe("ali")
  })
})

describe("conferirDescricao", () => {
  it("avisa quando é só número", () => expect(conferirDescricao("50,00").aviso).toMatch(/valor/))
  it("separa descrição e valor", () => expect(conferirDescricao("Mercado 52,90").separar).toEqual({ descricao: "Mercado", valor: 52.9 }))
  it("não separa número que faz parte do nome", () => expect(conferirDescricao("iPhone 13").separar).toBeNull())
})
