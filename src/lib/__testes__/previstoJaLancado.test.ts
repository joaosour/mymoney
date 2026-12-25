import { describe, expect, it } from "vitest"

import { camposHerdados, ordenarParaEscolher, parear, semelhanca } from "@/lib/previstoJaLancado"

type T = Parameters<typeof camposHerdados>[0]
const t = (id: string, descricao: string, valor: number, data: string, x: Partial<T> = {}): T => ({
  id, descricao, valor, data, natureza: "receita", status: "pago", conta_id: "beneficio", recorrencia_id: null, ...x,
})
const prev = (id: string, descricao: string, valor: number, data: string, x: Partial<T> = {}) =>
  t(id, descricao, valor, data, { status: "pendente", conta_id: "banco", recorrencia_id: `s-${id}`, ...x })
const ids = (l: ReturnType<typeof parear<T>>) => l.map((x) => [x.real.id, x.previsto.id])

const esporte = prev("esporte", "Auxílio Esporte", 130, "2026-12-25")
const saude = prev("saude", "Auxílio Saúde", 210, "2026-12-25")

describe("previsto que já foi lançado", () => {
  it("acha pelo valor, mesmo com outro nome, outra conta e dias antes", () => {
    const reais = [t("a", "Depósito Virtual", 210, "2026-12-23"), t("b", "Depósito Virtual", 130, "2026-12-23"), t("c", "Depósito Virtual", 90, "2026-12-23")]
    expect(ids(parear(reais, [esporte, saude])).sort()).toEqual([["a", "saude"], ["b", "esporte"]])
  })
  it("não pega o mês vizinho e escolhe o mais perto", () => {
    expect(parear([t("a", "X", 130, "2026-11-25")], [esporte])).toEqual([])
    const jan = prev("jan", "Auxílio Esporte", 130, "2027-01-05")
    expect(ids(parear([t("a", "X", 130, "2026-12-23")], [jan, esporte]))).toEqual([["a", "esporte"]])
  })
  it("dois iguais: um para cada, sem repetir", () => {
    const outro = prev("outro", "Outro", 130, "2026-12-26")
    expect(parear([t("a", "X", 130, "2026-12-23")], [esporte, outro])).toHaveLength(1)
    expect(parear([t("a", "X", 130, "2026-12-23"), t("b", "Y", 130, "2026-12-24")], [esporte, outro])).toHaveLength(2)
  })
  it("mesmo nome aceita valor um pouco diferente; nome genérico não conta", () => {
    const luz = prev("luz", "Energia", 450, "2026-12-10", { natureza: "despesa" })
    expect(semelhanca(t("a", "Conta de energia", 421.8, "2026-12-10", { natureza: "despesa" }), luz)).not.toBeNull()
    expect(semelhanca(t("a", "Conta de energia", 100, "2026-12-10", { natureza: "despesa" }), luz)).toBeNull()
    expect(semelhanca(t("a", "Depósito recebido", 150, "2026-12-25"), prev("p", "Depósito mensal", 130, "2026-12-25"))).toBeNull()
  })
  it("fica fora: sentido contrário, empréstimo, transferência, já recorrente, no cartão ou ainda previsto", () => {
    const base = t("a", "X", 130, "2026-12-23")
    for (const x of [{ natureza: "despesa" }, { emprestimo_id: "e" }, { vinculo_id: "v" }, { recorrencia_id: "r" }, { conta_id: null }, { status: "pendente" }] as Partial<T>[])
      expect(semelhanca({ ...base, ...x }, esporte)).toBeNull()
    expect(semelhanca(base, { ...esporte, emprestimo_id: "e" })).toBeNull()
    expect(semelhanca(base, { ...esporte, status: "pago" })).toBeNull()
  })
  it("à mão mostra todos do mesmo sentido, o parecido primeiro", () => {
    const l = [t("longe", "X", 900, "2026-12-24"), t("perto", "Y", 140, "2026-12-24"), t("igual", "Z", 130, "2026-12-20"), t("gasto", "W", 130, "2026-12-24", { natureza: "despesa" })]
    expect(ordenarParaEscolher(esporte, l).map((x) => x.id)).toEqual(["igual", "perto", "longe"])
  })
})

describe("dinheiro antes e depois da baixa", () => {
  const real = t("a", "Depósito Virtual", 130, "2026-12-23")
  const soma = (l: T[], conta: string, soPagos: boolean) =>
    l.filter((x) => x.conta_id === conta && (!soPagos || x.status === "pago")).reduce((s, x) => s + (x.natureza === "receita" ? x.valor : -x.valor), 0)
  const antes = [real, esporte]
  const depois = [{ ...real, ...camposHerdados(real, esporte) }]

  it("o saldo das contas não muda e a previsão deixa de contar duas vezes", () => {
    for (const c of ["beneficio", "banco"]) expect(soma(depois, c, true)).toBe(soma(antes, c, true))
    expect(soma(antes, "banco", false) + soma(antes, "beneficio", false)).toBe(260)
    expect(soma(depois, "banco", false) + soma(depois, "beneficio", false)).toBe(130)
  })
  it("entra na recorrência e só recebe o que não tinha", () => {
    expect(camposHerdados(real, { ...esporte, categoria_id: "sal" })).toEqual({ recorrencia_id: "s-esporte", categoria_id: "sal" })
    expect(camposHerdados({ ...real, categoria_id: "minha" }, { ...esporte, categoria_id: "sal" })).toEqual({ recorrencia_id: "s-esporte" })
    expect(camposHerdados({ ...real, valor: 125 }, { ...esporte, orc_partes: [{}], orc_nivel: "n" })).toEqual({ recorrencia_id: "s-esporte", orc_nivel: "n" })
  })
  it("depois da baixa o mesmo lançamento não é sugerido de novo", () => {
    expect(parear(depois, [prev("jan", "Auxílio Esporte", 130, "2027-01-05")])).toEqual([])
  })
})
