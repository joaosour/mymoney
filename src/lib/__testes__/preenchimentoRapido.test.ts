import { describe, expect, it } from "vitest"

import { comUltimas, lerUltimas, preencher, type CampoAutomatico, type LancamentoFeito } from "@/lib/preenchimentoRapido"
import type { CategoriaBase } from "@/lib/sugestaoCategoria"

const cat = (id: string, nome: string, tipo: "despesa" | "receita" = "despesa"): CategoriaBase => ({ id, nome, tipo, ativa: true, categoria_pai_id: null })
const CATS = [cat("fei", "Feira"), cat("mer", "Mercado"), cat("sal", "Salário", "receita"), cat("out", "Outros")]
const L = (texto: string, x: Partial<LancamentoFeito> = {}): LancamentoFeito => ({
  texto, categoria_id: "fei", receita: false, data: "2026-12-10", valor: 50, conta_id: "nu", cartao_id: null, entidade: "pessoal", troca: false, ...x,
})
const VAZIO = { descricao: "", tipo: "despesa" as const, categoria_id: null, conta_id: null, cartao_id: null, entidade: null }

function p(form: Partial<Parameters<typeof preencher>[0]["form"]>, historico: LancamentoFeito[] = [], outros: Partial<Parameters<typeof preencher>[0]> = {}) {
  return preencher({
    form: { ...VAZIO, ...form },
    escolhidos: [] as CampoAutomatico[],
    modo: "conta",
    historico,
    categorias: CATS,
    contas: [{ id: "inter", entidade_padrao: "empresa" }, { id: "nu", entidade_padrao: "pessoal" }],
    cartoes: [{ id: "c1" }, { id: "c2" }],
    contaInicial: "inter",
    ultimas: {},
    hoje: "2026-12-19",
    ...outros,
  })
}

describe("preencher", () => {
  it("sem histórico: despesa e as últimas opções usadas", () => {
    const r = p({}, [], { ultimas: { conta_id: "nu", entidades: { nu: "empresa" } } })
    expect(r.valores).toEqual({ tipo: "despesa", categoria_id: null, conta_id: "nu", cartao_id: "c1", entidade: "empresa" })
    expect(r.modelo).toBeNull()
  })
  it("feira: puxa tudo do último, mesmo com outra conta usada por último", () => {
    const r = p({ descricao: "feira" }, [L("Feira"), L("Feira", { conta_id: "inter", entidade: "empresa", data: "2026-11-01" })], { ultimas: { conta_id: "inter" } })
    expect(r.valores).toMatchObject({ tipo: "despesa", categoria_id: "fei", conta_id: "nu", entidade: "pessoal" })
    expect(r.mesmaDescricao).toBe(true)
  })
  it("descrição nova com categoria clara: copia o último da categoria", () => {
    const r = p({ descricao: "Feira do sábado" }, [L("Banana")], { ultimas: { conta_id: "inter" } })
    expect(r.valores).toMatchObject({ categoria_id: "fei", conta_id: "nu" })
    expect(r.mesmaDescricao).toBe(false)
  })
  it("categoria escolhida à mão puxa os outros campos", () => {
    const r = p({ descricao: "Xyz", categoria_id: "fei" }, [L("Banana")], { escolhidos: ["categoria_id"] })
    expect(r.valores).toMatchObject({ categoria_id: "fei", conta_id: "nu", entidade: "pessoal" })
  })
  it("o que foi escolhido não muda", () => {
    const r = p({ descricao: "Feira", conta_id: "inter", categoria_id: null }, [L("Feira")], { escolhidos: ["conta_id", "categoria_id"] })
    expect(r.valores).toMatchObject({ conta_id: "inter", categoria_id: null, entidade: "empresa" })
  })
  it("salário vira receita; trocando o tipo à mão a categoria sai", () => {
    const h = [L("Salário", { receita: true, categoria_id: "sal" })]
    expect(p({ descricao: "Salário" }, h).valores).toMatchObject({ tipo: "receita", categoria_id: "sal" })
    expect(p({ descricao: "Salário", tipo: "despesa" }, h, { escolhidos: ["tipo"] }).valores).toMatchObject({ tipo: "despesa", categoria_id: null })
  })
  it("palpite fraco não preenche categoria", () => expect(p({ descricao: "João" }, [L("João pintor", { categoria_id: "out" })]).valores.categoria_id).toBeNull())
  it("ignora futuros, trocas e contas que não existem mais", () => {
    const h = [L("Feira", { data: "2027-01-10", conta_id: "inter" }), L("Feira", { troca: true, conta_id: "inter" }), L("Feira", { conta_id: "velha" }), L("Feira")]
    expect(p({ descricao: "Feira" }, h).modelo).toBe(h[3])
  })
  it("cartão usa só compras de cartão e avisa quando o último foi na conta", () => {
    const h = [L("Feira"), L("Feira", { conta_id: null, cartao_id: "c2", data: "2026-12-01" })]
    const r = p({ descricao: "Feira" }, h, { modo: "cartao" })
    expect(r.valores.cartao_id).toBe("c2")
    expect(r.noOutroModo).toBe(h[0])
    expect(p({ descricao: "Feira" }, h).noOutroModo).toBeNull()
  })
})

describe("últimas opções", () => {
  it("guarda por modo e a origem por banco", () => {
    const u = comUltimas(comUltimas({}, "conta", { conta_id: "nu", cartao_id: "c1", entidade: "pessoal" }), "cartao", { conta_id: "inter", cartao_id: "c2", entidade: "empresa" })
    expect(u).toEqual({ conta_id: "nu", cartao_id: "c2", entidades: { nu: "pessoal", c2: "empresa" } })
  })
  it("aceita vazio, estragado e o cartão da chave antiga", () => {
    expect(lerUltimas(null, "c9")).toEqual({ cartao_id: "c9" })
    expect(lerUltimas("{x", null)).toEqual({ cartao_id: null })
  })
})
