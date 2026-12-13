import { describe, expect, it } from "vitest"

import { calcularTroca, calcularVenda, compararCompras, historicoDoModelo, identificarModelo, nomeCompleto } from "@/lib/calculadoraBrick"

describe("identificar o modelo pelo nome do produto", () => {
  it("lê linha, variante e armazenamento", () => {
    expect(identificarModelo("Iphone 13 128GB 87% RS - CarvaL1")).toEqual({ linha: 13, variante: "normal", armazenamento: 128 })
    expect(identificarModelo("iPhone 14 Pro Max 256 GB Roxo")).toEqual({ linha: 14, variante: "pro_max", armazenamento: 256 })
    expect(identificarModelo("IPHONE 12 PRO 128gb")).toEqual({ linha: 12, variante: "pro", armazenamento: 128 })
    expect(identificarModelo("iPhone 13 128 GB Rose 100%")).toEqual({ linha: 13, variante: "normal", armazenamento: 128 })
    expect(identificarModelo("Capinha")).toBeNull()
  })
  it("nome completo", () => {
    expect(nomeCompleto({ linha: 15, variante: "pro_max", armazenamento: 256 })).toBe("iPhone 15 Pro Max 256GB")
  })
})

describe("venda", () => {
  it("lucro com adicionais e taxa", () => {
    const r = calcularVenda({ custo: 1500, gastos: 50, preco: 1900, taxaPct: 0, adicionais: [{ nome: "Capa", preco: 40, custo: 10 }] })
    expect(r.lucro).toBe(380)
    expect(r.lucroAparelho).toBe(350)
    expect(r.lucroAdicionais).toBe(30)
    const t = calcularVenda({ custo: 1500, gastos: 0, preco: 2000, taxaPct: 5, adicionais: [] })
    expect(t.taxa).toBe(100)
    expect(t.lucro).toBe(400)
  })
})

describe("troca", () => {
  // Vendo um 13 de R$ 1.900 (custou 1.600) e pego um 11 por R$ 700, que pretendo vender por 1.000
  const base = { meuCusto: 1600, meuPreco: 1900, precoSemTroca: 1900, entradaValor: 700, entradaGastos: 0, entradaRevenda: 1000 }
  it("cenários otimista e conservador contra vender sem troca", () => {
    const r = calcularTroca(base)
    expect(r.semTroca).toBe(300)
    expect(r.volta).toBe(1200)
    expect(r.caixaNaHora).toBe(-400)
    expect(r.otimista).toEqual({ lucro: 600, diferenca: 300 })
    expect(r.conservador).toEqual({ lucro: 300, diferenca: 0 })
    expect(r.empate).toBe(700)
    expect(r.veredito).toBe("vale")
  })
  it("desconto no meu aparelho só compensa se revender bem", () => {
    const r = calcularTroca({ ...base, meuPreco: 1800, entradaGastos: 50 })
    expect(r.conservador.diferenca).toBe(-150)
    expect(r.otimista.diferenca).toBe(150)
    expect(r.empate).toBe(850)
    expect(r.veredito).toBe("so-otimista")
  })
  it("não vale quando nem revendendo bem compensa", () => {
    expect(calcularTroca({ ...base, meuPreco: 1700, entradaRevenda: 750 }).veredito).toBe("nao-vale")
  })
})

describe("comparar compras", () => {
  it("dois aparelhos que giram rápido contra um caro e lento", () => {
    const r = compararCompras({ nome: "2× iPhone 12", qtd: 2, custo: 1100, venda: 1400, giro: 7 }, { nome: "iPhone 14 Pro", qtd: 1, custo: 2600, venda: 3100, giro: 20 })
    expect(r.a.capital).toBe(2200)
    expect(r.a.lucro).toBe(600)
    expect(r.b.lucro).toBe(500)
    expect(r.a.lucroMes).toBeCloseTo(2571.43, 1)
    expect(r.b.lucroMes).toBe(750)
    expect(r.melhor).toBe("a")
    expect(r.difCapital).toBe(-400)
  })
})

describe("histórico do modelo", () => {
  it("médias de venda, custo e giro só do modelo", () => {
    const p = (produto: string, status: string, custo: number, venda: number | null, compra: string, dataVenda: string | null) => ({ produto, status, custo_total: custo, preco_venda_final: venda, dtcompra: compra, data_venda: dataVenda })
    const h = historicoDoModelo(
      [
        p("Iphone 13 128GB A", "vendido", 1600, 1900, "2026-11-01", "2026-11-05"),
        p("Iphone 13 128GB B", "vendido", 1700, 2000, "2026-11-10", "2026-11-12"),
        p("Iphone 13 128GB C", "disponivel", 1650, null, "2026-12-10", null),
        p("Iphone 13 Pro 128GB", "vendido", 2500, 2900, "2026-11-01", "2026-11-03"),
      ],
      { linha: 13, variante: "normal", armazenamento: 128 },
    )
    expect(h).toMatchObject({ vendidos: 2, vendaMedia: 1950, custoMedio: 1650, lucroMedio: 300, diasMedios: 3, emEstoque: 1, ultimaVenda: "2026-11-12" })
  })
})
