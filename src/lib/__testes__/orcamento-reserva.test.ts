import { describe, expect, it } from "vitest"

import { montarOrcamento, reservasDoMes, type ConfigOrcamento, type GastoOrc } from "@/lib/orcamento"

// Categorias e valores inventados
const categorias = [
  { id: "tra", nome: "Transporte", categoria_pai_id: null },
  { id: "gas", nome: "Combustível", categoria_pai_id: "tra" },
  { id: "uber", nome: "Corridas", categoria_pai_id: "tra" },
  { id: "ali", nome: "Alimentação", categoria_pai_id: null },
  { id: "mer", nome: "Mercado", categoria_pai_id: "ali" },
]
let n = 0
const g = (categoria_id: string, valor: number, extra: Partial<GastoOrc> = {}): GastoOrc => ({ id: `g${++n}`, valor, estorno: false, pendente: false, categoria_id, ...extra })
const cfg: ConfigOrcamento = {
  padrao: { gas: 120, ali: 600 },
  meses: {},
  reservas: { gas: { dia: 23, contaId: "nu" }, ali: { dia: 5, contaId: "nu" } },
}

describe("reserva do orçamento na projeção", () => {
  it("só o que falta: limite de 120 com 52 + 48 abastecidos reserva 20", () => {
    const r = reservasDoMes({ gastos: [g("gas", 52), g("gas", 48)], categorias, cfg, mes: "2026-12", hoje: "2026-12-20" })
    const gas = r.find((x) => x.categoriaId === "gas")!
    expect(gas).toMatchObject({ limite: 120, gasto: 100, falta: 20, data: "2026-12-23", contaId: "nu" })
  })
  it("gastou o limite ou mais: some da projeção (nunca negativo)", () => {
    const r = reservasDoMes({ gastos: [g("gas", 100), g("gas", 35)], categorias, cfg, mes: "2026-12", hoje: "2026-12-20" })
    expect(r.find((x) => x.categoriaId === "gas")).toBeUndefined()
  })
  it("um previsto (recorrência) na mesma categoria já conta: não tira duas vezes", () => {
    const r = reservasDoMes({ gastos: [g("gas", 52), g("gas", 120, { pendente: true })], categorias, cfg, mes: "2026-12", hoje: "2026-12-20" })
    expect(r.find((x) => x.categoriaId === "gas")).toBeUndefined()
  })
  it("a mãe soma as subs; estorno devolve; dia que já passou vira hoje", () => {
    const r = reservasDoMes({ gastos: [g("mer", 400), g("ali", 50), g("mer", 30, { estorno: true })], categorias, cfg, mes: "2026-12", hoje: "2026-12-20" })
    expect(r.find((x) => x.categoriaId === "ali")).toMatchObject({ gasto: 420, falta: 180, data: "2026-12-20" })
  })
  it("mês futuro: o limite inteiro no dia; mês passado: nada", () => {
    expect(reservasDoMes({ gastos: [], categorias, cfg, mes: "2027-01", hoje: "2026-12-20" }).map((x) => [x.categoriaId, x.falta, x.data])).toEqual([
      ["gas", 120, "2027-01-23"],
      ["ali", 600, "2027-01-05"],
    ])
    expect(reservasDoMes({ gastos: [], categorias, cfg, mes: "2026-11", hoje: "2026-12-20" })).toEqual([])
  })
  it("dia 31 num mês de 28 dias vai para o último dia; o ajuste do mês vale", () => {
    const c: ConfigOrcamento = { ...cfg, reservas: { gas: { dia: 31, contaId: null } }, meses: { "2027-02": { gas: 200 } } }
    expect(reservasDoMes({ gastos: [], categorias, cfg: c, mes: "2027-02", hoje: "2026-12-20" })[0]).toMatchObject({ falta: 200, data: "2027-02-28" })
  })
})

describe("limite na subcategoria", () => {
  it("a sub tem o limite dela; a mãe sem limite próprio usa a soma das subs", () => {
    const r = montarOrcamento({ gastos: [g("gas", 100)], categorias, cfg: { padrao: { gas: 120, uber: 80 }, meses: {} }, mes: "2026-12-01", rendaRecebida: 0 })
    const tra = r.linhas.find((l) => l.id === "tra")!
    expect(tra.orcado).toBe(200)
    expect(tra.subs.find((s) => s.id === "gas")).toMatchObject({ orcado: 120, total: 100 })
    // Sub com limite e sem gasto também aparece
    expect(tra.subs.find((s) => s.id === "uber")).toMatchObject({ orcado: 80, total: 0 })
    expect(r.linhas.some((l) => l.id === "gas")).toBe(false)
  })
  it("o limite próprio da mãe ganha da soma das subs", () => {
    const r = montarOrcamento({ gastos: [g("gas", 100)], categorias, cfg: { padrao: { tra: 300, gas: 120 }, meses: {} }, mes: "2026-12-01", rendaRecebida: 0 })
    expect(r.linhas.find((l) => l.id === "tra")!.orcado).toBe(300)
  })
})
