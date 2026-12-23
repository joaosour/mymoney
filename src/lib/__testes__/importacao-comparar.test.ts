import { describe, expect, it } from "vitest"

import { analisar, marcarDuplicadas, secaoDaLinha, sobrasDoApp, totalDepois, vaiTrazer, type ExistenteDoCartao, type LeituraArquivo } from "@/lib/importacao"

// Tudo inventado. Cartão fecha dia 18; a fatura de junho (F6) é a do arquivo.
const cartao = { dia_fechamento: 18, dia_vencimento: 28 }
type Bruta = [data: string, descricao: string, valor: number, parcela?: [number, number]]
const linhas = (brutas: Bruta[]) =>
  analisar(
    {
      meta: { banco: "bradesco", formato: "pdf", arquivo: "a.pdf", finais: [], vencimento: "2026-06-28", diaFechamentoSugerido: null, limite: null, totalDeclarado: null, futurasDeclaradas: null, nomeProduto: null },
      linhas: brutas.map(([data, descricao, valor, p]) => ({ origem: "pág. 1", data, descricaoOriginal: descricao, descricao, valor, parcela: p ? { numero: p[0], total: p[1] } : null, finalCartao: null })),
      erros: [],
      totalCandidatas: brutas.length,
    } satisfies LeituraArquivo,
    cartao,
  ).linhas
const reg = (id: string, data: string, descricao: string, valor: number, extra: Partial<ExistenteDoCartao> = {}): ExistenteDoCartao => ({
  id, data, descricao, valor, apelido: null, estorno: false, faturaId: "F6", competencia: "2026-06-01", importado: false, parcela: null, ...extra,
})
const julho = { faturaId: "F7", competencia: "2026-07-01" }

describe("fatura do banco x o que está no app", () => {
  const app = [reg("a", "2026-05-28", "Passagem", 190), reg("b", "2026-06-17", "Peça", 200)]
  const arquivo: Bruta[] = [["2026-05-28", "COMPANHIA AEREA", 190], ["2026-06-14", "LOJA", 9.99]]

  it("sinaliza o que não veio no arquivo; antes de passar sobra, depois bate com o banco", () => {
    const l = marcarDuplicadas(linhas(arquivo), app, "F6", true)
    const s = sobrasDoApp(l, app, "F6")
    expect(s.map((x) => x.registro.id)).toEqual(["b"])
    expect(s[0]).toMatchObject({ talvez: null, depoisDoArquivo: true })
    expect(totalDepois(l, app, "F6", [])).toBe(399.99)
    expect(totalDepois(l, app, "F6", ["b"])).toBe(199.99)
  })

  it("tudo no arquivo, ou fatura ainda sem nada no app: não sinaliza", () => {
    const l = marcarDuplicadas(linhas([...arquivo, ["2026-06-17", "AUTO PECAS", 200]]), app, "F6", true)
    expect(sobrasDoApp(l, app, "F6")).toEqual([])
    expect(totalDepois(l, app, "F6", [])).toBe(399.99)
    expect(sobrasDoApp(linhas(arquivo), app, null)).toEqual([])
  })

  it("mesmo valor em outro dia: pergunta se é a mesma; dizendo que sim, não duplica nem sobra", () => {
    const l = marcarDuplicadas(linhas([["2026-06-10", "AUTO PECAS", 200]]), [app[1]], "F6", true)
    const [s] = sobrasDoApp(l, [app[1]], "F6")
    expect(s.talvez?.chave).toBe(l[0].chave)
    expect(totalDepois(l, [app[1]], "F6", [])).toBe(400)
    const depois = [{ ...l[0], incluir: false, parecido: { id: "b", descricao: "Peça", data: "2026-06-17", dias: 7 } }]
    expect(sobrasDoApp(depois, [app[1]], "F6")).toEqual([])
    expect(totalDepois(depois, [app[1]], "F6", [])).toBe(200)
  })

  it("compra do arquivo lançada em outra fatura vem para esta, sem entrar de novo", () => {
    const e = [reg("c", "2026-06-14", "Lanche", 9.99, julho)]
    const [, l] = marcarDuplicadas(linhas(arquivo), e, "F6", true)
    expect(l).toMatchObject({ incluir: false, trazer: true, parecido: { id: "c", outraFatura: "2026-07-01" } })
    expect(vaiTrazer(l)).toBe(true)
    expect(totalDepois([l], e, "F6", [])).toBe(9.99)
  })

  it("o que já veio de outro arquivo do banco não é confundido com uma compra igual deste", () => {
    const e = [reg("c", "2026-06-14", "LOJA", 9.99, { ...julho, importado: true })]
    const [, l] = marcarDuplicadas(linhas(arquivo), e, "F6", true)
    expect(l.incluir).toBe(true)
    expect(l.parecido).toBeUndefined()
  })

  it("parcela: em outra fatura só casa com a mesma parcela", () => {
    const p = (n: number) => reg(`p${n}`, "2026-05-30", "Curso", 50, { faturaId: `F${6 + n}`, competencia: `2026-0${6 + n}-01`, parcela: { numero: n, total: 3 } })
    const [l] = marcarDuplicadas(linhas([["2026-05-30", "ESCOLA", 50, [1, 3]]]), [p(3), p(2), p(1)], "F6", true)
    expect(l.parecido?.id).toBe("p1")
    const [m] = marcarDuplicadas(linhas([["2026-05-30", "ESCOLA", 50, [1, 3]]]), [p(3), p(2)], "F6", true)
    expect(m.parecido).toBeUndefined()
  })

  it("crédito que não veio no arquivo também é sinalizado e conta com o sinal certo", () => {
    const e = [reg("d", "2026-06-02", "Ajuste", 5, { estorno: true })]
    const l = marcarDuplicadas(linhas(arquivo), e, "F6", true)
    expect(sobrasDoApp(l, e, "F6")).toHaveLength(1)
    expect(totalDepois(l, e, "F6", [])).toBe(194.99)
    expect(totalDepois(l, e, "F6", ["d"])).toBe(199.99)
  })

  it("cada item na sua seção, sem pular de lugar ao marcar ou desmarcar", () => {
    const e = [reg("a", "2026-05-28", "Passagem", 190), reg("c", "2026-06-14", "Lanche", 9.99, julho), reg("d", "2026-06-01", "MERCADO", 30)]
    const l = marcarDuplicadas(linhas([...arquivo, ["2026-06-01", "MERCADO", 30], ["2026-06-02", "PADARIA", 12]]), e, "F6", true)
    const secoes = ["lancados", "outra", "lancados", "importar"]
    expect(l.map(secaoDaLinha)).toEqual(secoes)
    expect(l.map((x) => secaoDaLinha({ ...x, incluir: !x.incluir }))).toEqual(secoes)
    expect(secaoDaLinha({ ...l[3], incluir: false, mesma: true })).toBe("lancados")
    expect(secaoDaLinha({ ...l[3], tipo: "pagamento" })).toBe("pagamento")
  })
})
