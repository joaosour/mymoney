import { describe, expect, it } from "vitest"

import { montarOrcamento, ordenarOrcamento, subDireta, type ConfigOrcamento, type GastoOrc } from "@/lib/orcamento"

// Categorias e gastos inventados
const categorias = [
  { id: "ali", nome: "Alimentação", categoria_pai_id: null },
  { id: "mer", nome: "Mercado", categoria_pai_id: "ali" },
  { id: "del", nome: "Delivery", categoria_pai_id: "ali" },
  { id: "tra", nome: "Transporte", categoria_pai_id: null },
  { id: "gas", nome: "Combustível", categoria_pai_id: "tra" },
  { id: "man", nome: "Moto Manutenção", categoria_pai_id: "tra" },
]
type G = GastoOrc & { data: string; nome: string }
let n = 0
const g = (categoria_id: string, valor: number, data: string, nome: string, extra: Partial<G> = {}): G => ({
  id: `g${++n}`,
  valor,
  estorno: false,
  pendente: false,
  categoria_id,
  data,
  nome,
  ...extra,
})
const cfg: ConfigOrcamento = {
  padrao: { ali: 600, tra: 300 },
  meses: {},
  renda: 3000,
  categorias: { ali: { tipo: "comum", nivel: "A" }, del: { nivel: "C" }, tra: { tipo: "comum", nivel: "A" } },
}
const gastos = [
  g("mer", 400, "2026-12-10", "Mercado grande"),
  g("mer", 60, "2026-12-03", "Padaria"),
  g("del", 90, "2026-12-15", "Pizza"), // nível C
  g("ali", 30, "2026-12-01", "Lanche"), // direto na mãe
  g("gas", 200, "2026-12-12", "Gasolina"),
  g("man", 150, "2026-12-05", "Bateria"), // eventual
]
const info = (x: G) => ({ data: x.data, nome: x.nome })
const montar = (simular?: Parameters<typeof montarOrcamento>[0]["simular"]) =>
  montarOrcamento({ gastos, categorias, cfg, mes: "2026-12-01", rendaRecebida: 0, simular })

describe("subcategorias dentro da categoria", () => {
  const r = montar()
  const ali = r.linhas.find((l) => l.id === "ali")!
  it("cada sub com o seu total, do maior para o menor; o gasto direto na mãe vira 'Sem subcategoria'", () => {
    expect(ali.subs.map((s) => [s.nome, s.total])).toEqual([
      ["Mercado", 460],
      ["Delivery", 90],
      ["Sem subcategoria", 30],
    ])
    expect(ali.subs[2].id).toBe(subDireta("ali"))
    expect(ali.total).toBe(580)
  })
  it("a sub separa o previsível do eventual, como a categoria", () => {
    const tra = r.linhas.find((l) => l.id === "tra")!
    const man = tra.subs.find((s) => s.id === "man")!
    expect([man.previsivel, man.eventual]).toEqual([0, 150])
    expect(tra.previsivel).toBe(200)
  })
})

describe("simulação: e se eu cortasse...", () => {
  const antes = montar()
  it("sem o nível C: some do total, da sub e do nível, e continua na lista riscado", () => {
    const depois = montar({ niveis: ["C"] })
    expect(antes.total).toBe(930)
    expect(depois.total).toBe(930 - 90)
    expect(depois.sobra).toBe(antes.sobra + 90)
    expect(depois.niveis.find((x) => x.nivel === "C")!.valor).toBe(0)
    const ali = depois.linhas.find((l) => l.id === "ali")!
    expect(ali.subs.find((s) => s.id === "del")!.total).toBe(0)
    expect(ali.itens.find((i) => i.categoria_id === "del")!.retirado).toBe(true)
    expect(depois.simulacao).toEqual({ retirado: 90, n: 1 })
  })
  it("tirar uma compra pelo id e os eventuais", () => {
    const idMercado = gastos[0].id
    const depois = montar({ ids: [idMercado], tipos: ["eventual"] })
    expect(depois.total).toBe(930 - 400 - 150)
    expect(depois.eventuais.usado).toBe(0)
    expect(depois.linhas.find((l) => l.id === "ali")!.previsivel).toBe(180)
    expect(depois.simulacao.retirado).toBe(550)
  })
  it("sem simulação nada é retirado", () => {
    expect(antes.simulacao).toEqual({ retirado: 0, n: 0 })
  })
})

describe("ordenar a lista", () => {
  const r = montar()
  it("categorias por valor, nome, limite e % do limite", () => {
    const ord = (categorias: "valor" | "nome" | "limite" | "atingido") => ordenarOrcamento(r.linhas, { categorias, subs: "valor", itens: "valor" }, info).map((l) => l.id)
    expect(ord("valor")).toEqual(["ali", "tra"]) // 580 x 350
    expect(ord("nome")).toEqual(["ali", "tra"])
    expect(ord("limite")).toEqual(["ali", "tra"]) // 600 x 300
    expect(ord("atingido")).toEqual(["ali", "tra"]) // 580/600 x 200/300
  })
  it("subs por nome e gastos por data ou valor", () => {
    const [ali] = ordenarOrcamento(r.linhas, { categorias: "valor", subs: "nome", itens: "data" }, info).filter((l) => l.id === "ali")
    expect(ali.subs.map((s) => s.nome)).toEqual(["Delivery", "Mercado", "Sem subcategoria"])
    expect(ali.subs[1].itens.map((i) => i.nome)).toEqual(["Mercado grande", "Padaria"])
    const [ali2] = ordenarOrcamento(r.linhas, { categorias: "valor", subs: "data", itens: "nome" }, info).filter((l) => l.id === "ali")
    expect(ali2.subs[0].nome).toBe("Delivery") // a mais recente (dia 15)
    expect(ali2.itens.map((i) => i.nome)).toEqual(["Lanche", "Mercado grande", "Padaria", "Pizza"])
  })
})
