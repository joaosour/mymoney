import { describe, expect, it } from "vitest"

import { classeDaCategoria, mesDoGasto, montarOrcamento, partesDoGasto, sugestaoPeloNome, type ConfigOrcamento, type GastoOrc } from "@/lib/orcamento"

// Categorias inventadas
const categorias = [
  { id: "tra", nome: "Transporte", categoria_pai_id: null },
  { id: "gas", nome: "Combustível", categoria_pai_id: "tra" },
  { id: "man", nome: "Moto Manutenção", categoria_pai_id: "tra" },
  { id: "nam", nome: "Namoro", categoria_pai_id: "tra" },
  { id: "ali", nome: "Alimentação", categoria_pai_id: null },
  { id: "del", nome: "Delivery", categoria_pai_id: "ali" },
  { id: "com", nome: "Compras", categoria_pai_id: null },
  { id: "bri", nome: "BRICK", categoria_pai_id: null },
  { id: "pec", nome: "Peças", categoria_pai_id: "bri" },
]
const cats = new Map(categorias.map((c) => [c.id, c]))
let n = 0
const g = (categoria_id: string | null, valor: number, extra: Partial<GastoOrc> = {}): GastoOrc => ({
  id: `g${++n}`,
  valor,
  estorno: false,
  pendente: false,
  categoria_id,
  ...extra,
})

describe("tipo e nível da categoria", () => {
  it("sugere pelo nome", () => {
    expect(sugestaoPeloNome("Moto Manutenção")).toEqual({ tipo: "eventual", nivel: "B" })
    expect(sugestaoPeloNome("Aluguel").tipo).toBe("fixo")
    expect(sugestaoPeloNome("BRICK").fora).toBe(true)
    expect(sugestaoPeloNome("Moto cuidados").tipo).toBe("eventual")
  })
  it("a filha sem sugestão herda da mãe; a manutenção fica eventual mesmo com a mãe comum", () => {
    const cfg = { tra: { tipo: "comum" as const, nivel: "A" as const } }
    expect(classeDaCategoria("nam", cats, cfg)).toMatchObject({ tipo: "comum", nivel: "A" })
    expect(classeDaCategoria("man", cats, cfg)).toMatchObject({ tipo: "eventual", nivel: "B" })
  })
  it("o configurado na própria categoria ganha da sugestão; o fora da mãe vale para a filha", () => {
    expect(classeDaCategoria("man", cats, { man: { tipo: "comum" } }).tipo).toBe("comum")
    expect(classeDaCategoria("pec", cats, {}).fora).toBe(true)
  })
})

describe("orçamento pessoal do mês", () => {
  const cfg: ConfigOrcamento = { padrao: { tra: 300, ali: 500 }, meses: {}, eventuais: 200, renda: 2000 }
  const gastos = [
    g("gas", 250),
    g("gas", 80), // gasolina: comum → 330 no previsível do Transporte (limite 300: passou)
    g("man", 180), // bateria: eventual, fora do limite do Transporte
    g("del", 120),
    g("del", 20, { estorno: true }), // estorno abate
    g("com", 90, { orc_nivel: "D" }), // trocado só neste gasto
    g("pec", 999), // empresa: fora
    g(null, 40),
  ]
  const r = montarOrcamento({ gastos, categorias, cfg, mes: "2026-12-01", rendaRecebida: 1500 })

  it("total sem a empresa e com o estorno abatido", () => {
    expect(r.total).toBe(250 + 80 + 180 + 120 - 20 + 90 + 40)
    expect(r.fora).toBe(999)
  })
  it("fixo/comum contra o limite da categoria; eventual na cota própria", () => {
    const tra = r.linhas.find((l) => l.id === "tra")!
    expect(tra.previsivel).toBe(330)
    expect(tra.eventual).toBe(180)
    expect(r.previsivel.passaram).toBe(1)
    // Alimentação tem limite: delivery 120 − 20 = 100; Compras e sem categoria (40) ficam fora do limite
    expect(r.previsivel.usado).toBe(330 + 100)
    expect(r.previsivel.semLimite).toBe(40)
    expect(r.eventuais).toEqual({ cota: 200, usado: 180 + 90 })
  })
  it("níveis em % da renda planejada, com o máximo de cada um", () => {
    expect(r.renda).toBe(2000)
    const d = r.niveis.find((x) => x.nivel === "D")!
    expect(d.valor).toBe(90)
    expect(d.pct).toBeCloseTo(4.5)
    expect(d.passou).toBe(false)
    const c = r.niveis.find((x) => x.nivel === "C")!
    expect(c.valor).toBe(100) // delivery 120 − 20
    expect(r.sobra).toBe(2000 - r.total)
  })
  it("sem renda planejada usa o que entrou no mês", () => {
    const s = montarOrcamento({ gastos, categorias, cfg: { ...cfg, renda: null }, mes: "2026-12-01", rendaRecebida: 1500 })
    expect(s.renda).toBe(1500)
    expect(s.rendaPlanejada).toBe(false)
  })
  it("o D passa do máximo quando pesa demais", () => {
    const s = montarOrcamento({ gastos: [g("com", 300, { orc_nivel: "D" })], categorias, cfg, mes: "2026-12-01", rendaRecebida: 0 })
    expect(s.niveis.find((x) => x.nivel === "D")!.passou).toBe(true) // 15% > 5%
  })
})

describe("repartir um gasto em níveis", () => {
  const cfg: ConfigOrcamento = { padrao: { ali: 500 }, meses: {}, renda: 2000 }
  it("compra do mês: parte desejável sai do essencial; o resto fica com o nível da categoria", () => {
    const compra = g("ali", 600, { orc_partes: [{ valor: 120, nivel: "C" }] })
    const r = montarOrcamento({ gastos: [compra], categorias, cfg, mes: "2026-12-01", rendaRecebida: 0 })
    expect(r.total).toBe(600)
    expect(r.niveis.find((x) => x.nivel === "A")!.valor).toBe(480)
    expect(r.niveis.find((x) => x.nivel === "C")!.valor).toBe(120)
    expect(r.linhas.find((l) => l.id === "ali")!.itens).toHaveLength(2)
  })
  it("parte eventual de outra categoria (ex.: uma extensão na compra) sai do limite", () => {
    const compra = g("ali", 200, { orc_partes: [{ valor: 35, nivel: "B", tipo: "eventual", categoria_id: "com" }] })
    const r = montarOrcamento({ gastos: [compra], categorias, cfg, mes: "2026-12-01", rendaRecebida: 0 })
    expect(r.linhas.find((l) => l.id === "ali")!.previsivel).toBe(165)
    expect(r.linhas.find((l) => l.id === "com")!.eventual).toBe(35)
  })
  it("partes que passam do valor são cortadas; estorno não reparte", () => {
    expect(partesDoGasto(g("ali", 50, { orc_partes: [{ valor: 40, nivel: "C" }, { valor: 40, nivel: "D" }] })).map((x) => x.valor)).toEqual([40, 10])
    expect(partesDoGasto(g("ali", 50, { estorno: true, orc_partes: [{ valor: 10, nivel: "C" }] }))).toHaveLength(1)
  })
})

describe("compra parcelada no orçamento", () => {
  it("cada parcela pesa no mês da fatura dela, não no mês da compra", () => {
    expect(mesDoGasto({ data: "2026-10-03", parcela_numero: 3, parcela_total: 10, fatura: { competencia: "2026-12-01" } })).toBe("2026-12")
    expect(mesDoGasto({ data: "2026-11-28", parcela_numero: 2, parcela_total: 2 })).toBe("2026-12")
    expect(mesDoGasto({ data: "2026-12-30", parcela_numero: 2, parcela_total: 3 })).toBe("2027-01")
    expect(mesDoGasto({ data: "2026-12-05" })).toBe("2026-12")
  })
})
