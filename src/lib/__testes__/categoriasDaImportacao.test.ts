import { describe, expect, it } from "vitest"

import { criarPreenchedor } from "@/lib/categoriasDaImportacao"
import { sugerirCategorias, type CategoriaBase, type RegistroHistorico } from "@/lib/sugestaoCategoria"

const cat = (id: string, nome: string, tipo: "despesa" | "receita" = "despesa", ativa = true): CategoriaBase => ({ id, nome, tipo, ativa, categoria_pai_id: null })
const CATS = [cat("ali", "Alimentação"), cat("tra", "Transporte"), cat("laz", "Lazer"), cat("sal", "Salário", "receita"), cat("ven", "Vendas", "receita")]
const H = (texto: string, categoria_id: string, receita = false): RegistroHistorico => ({ texto, categoria_id, receita, data: "2026-12-01" })
const HIST = [H("Quiosque Azul", "laz"), H("Loja Exemplo", "ven", true), H("Uber Viagem", "laz")]

type L = { d: string; tipo: "receita" | "despesa" | "outro"; categoriaNome: string | null; categoriaId?: string | null; categoriaSugerida?: boolean }
const alvo = (l: L) => (l.tipo === "outro" ? null : { tipo: l.tipo, descricao: l.d })
const um = (l: L) => criarPreenchedor(HIST, CATS)([l], alvo)[0]

describe("categoria já preenchida na importação", () => {
  it("vazia: entra a primeira sugestão do seletor, marcada como palpite", () => {
    const d = "Pix enviado · Quiosque Azul Centro"
    const r = um({ d, tipo: "despesa", categoriaNome: null })
    expect(r).toMatchObject({ categoriaId: "laz", categoriaNome: "Lazer", categoriaSugerida: true })
    expect(r.categoriaId).toBe(sugerirCategorias(d, HIST, CATS.filter((c) => c.tipo === "despesa"), { tipo: "despesa" })[0].id)
  })
  it("mesma descrição já usada vence a regra pelo nome e não é palpite", () => {
    expect(um({ d: "Uber Viagem", tipo: "despesa", categoriaNome: "Transporte" })).toMatchObject({ categoriaId: "laz", categoriaSugerida: false })
  })
  it("palpite não troca a regra que já serve", () => {
    const l: L = { d: "Uber Centro", tipo: "despesa", categoriaNome: "Transporte" }
    expect(um(l)).toBe(l)
  })
  it("escolhida ou tirada na revisão não muda", () => {
    for (const categoriaId of ["ali", null]) {
      const l: L = { d: "Quiosque Azul", tipo: "despesa", categoriaNome: null, categoriaId }
      expect(um(l)).toBe(l)
    }
  })
  it("só categorias do tipo da linha; transferência fica de fora", () => {
    expect(um({ d: "Loja Exemplo", tipo: "receita", categoriaNome: null }).categoriaId).toBe("ven")
    expect(um({ d: "Loja Exemplo", tipo: "despesa", categoriaNome: null }).categoriaId).toBeUndefined()
    expect(um({ d: "Quiosque Azul", tipo: "outro", categoriaNome: null }).categoriaId).toBeUndefined()
  })
  it("regra com categoria que não existe no app: vira sugestão ou fica sem categoria", () => {
    expect(um({ d: "Quiosque Azul", tipo: "despesa", categoriaNome: "Inexistente" }).categoriaId).toBe("laz")
    expect(um({ d: "Zzyx", tipo: "despesa", categoriaNome: "Inexistente" }).categoriaNome).toBeNull()
  })
})
