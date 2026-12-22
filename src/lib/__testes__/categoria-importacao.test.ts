import { describe, expect, it } from "vitest"

import { idDaCategoria } from "@/lib/categorias"
import { DESLIZE_PADRAO, MAX_POR_LADO, normalizarDeslize, PAGINAS_DESLIZE, type PaginaDeslize } from "@/lib/deslizar"

const lista = [
  { id: "sub", nome: "Outros", nivel: 1 },
  { id: "mae", nome: "Outros", nivel: 0 },
  { id: "feira", nome: "Feira", nivel: 1 },
]

describe("categoria da linha importada", () => {
  it("a escolhida à mão vale pelo id, mesmo com nomes repetidos", () => {
    expect(idDaCategoria({ categoriaId: "sub", categoriaNome: "Outros" }, lista)).toBe("sub")
  })
  it("a sugerida pelo nome fica com a principal", () => {
    expect(idDaCategoria({ categoriaNome: "Outros" }, lista)).toBe("mae")
    expect(idDaCategoria({ categoriaNome: "Feira" }, lista)).toBe("feira")
  })
  it("não inventa: sem escolha ou fora da lista do tipo fica sem categoria", () => {
    expect(idDaCategoria({ categoriaId: null, categoriaNome: null }, lista)).toBeNull()
    expect(idDaCategoria({ categoriaNome: "Salário" }, lista)).toBeNull()
  })
})

describe("nível e tipo no deslizar", () => {
  it("vem no padrão das três telas, com no máximo 4 por lado e sem repetir", () => {
    for (const p of Object.keys(PAGINAS_DESLIZE) as PaginaDeslize[]) {
      const { esquerda, direita } = normalizarDeslize(null).paginas[p]
      expect(direita).toContain("nivel")
      expect(Math.max(esquerda.length, direita.length)).toBeLessThanOrEqual(MAX_POR_LADO)
      expect(new Set([...esquerda, ...direita]).size).toBe(esquerda.length + direita.length)
      for (const a of [...esquerda, ...direita]) expect(PAGINAS_DESLIZE[p].acoes).toContain(a)
    }
  })
  it("quem já escolheu as próprias ações continua com elas", () => {
    const meu = { ...DESLIZE_PADRAO, paginas: { ...DESLIZE_PADRAO.paginas, extrato: { esquerda: ["excluir"], direita: ["banco"] } } }
    expect(normalizarDeslize(meu).paginas.extrato).toEqual({ esquerda: ["excluir"], direita: ["banco"] })
  })
})
