// O atalho "Mais usadas": a categoria usada ou criada por último aparece no próximo registro.
import { beforeEach, describe, expect, it, vi } from "vitest"

const guardado = new Map<string, string>()
const localStorage = {
  getItem: (k: string) => guardado.get(k) ?? null,
  setItem: (k: string, v: string) => void guardado.set(k, v),
  removeItem: (k: string) => void guardado.delete(k),
  clear: () => guardado.clear(),
}
vi.stubGlobal("localStorage", localStorage)
// Sem enviar a preferência para o banco: só guarda no aparelho
vi.mock("@/lib/preferencias", () => ({ gravarPreferencia: (k: string, v: string | null) => (v === null ? guardado.delete(k) : guardado.set(k, v)) }))

import { lerCategoriasRecentes, maisUsadasDe, registrarCategoriaRecente } from "@/lib/categoriasRecentes"

const cat = (id: string) => ({ id })
const lista = ["mae", "sub-antiga", "sub-nova", "outra"].map(cat)

describe("Mais usadas", () => {
  beforeEach(() => localStorage.clear())

  it("a subcategoria recém-criada (sem uso ainda) aparece primeiro no próximo registro", () => {
    const usos = new Map([
      ["sub-antiga", 10],
      ["outra", 3],
    ])
    expect(maisUsadasDe(lista, usos, []).map((c) => c.id)).toEqual(["sub-antiga", "outra"])
    registrarCategoriaRecente("sub-nova")
    expect(maisUsadasDe(lista, usos, lerCategoriasRecentes()).map((c) => c.id)).toEqual(["sub-nova", "sub-antiga", "outra"])
  })

  it("sem repetir, a última usada vai para a frente e guarda só as 6 últimas", () => {
    for (const id of ["a", "b", "c", "d", "e", "f", "g", "b"]) registrarCategoriaRecente(id)
    expect(lerCategoriasRecentes()).toEqual(["b", "g", "f", "e", "d", "c"])
    registrarCategoriaRecente(null)
    expect(lerCategoriasRecentes()).toHaveLength(6)
  })

  it("ignora recentes que não são do tipo aberto (ou foram apagadas) e respeita o limite", () => {
    const usos = new Map(lista.map((c, i) => [c.id, i + 1]))
    expect(maisUsadasDe(lista, usos, ["apagada", "outra"], 3).map((c) => c.id)).toEqual(["outra", "sub-nova", "sub-antiga"])
  })

  it("lista guardada estragada não quebra a tela", () => {
    localStorage.setItem("mymoney:categorias-recentes", "{quebrado")
    expect(lerCategoriasRecentes()).toEqual([])
    localStorage.setItem("mymoney:categorias-recentes", '{"x":1}')
    expect(lerCategoriasRecentes()).toEqual([])
  })
})
