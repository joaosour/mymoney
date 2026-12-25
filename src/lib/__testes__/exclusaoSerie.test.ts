import { describe, expect, it } from "vitest"

import { opcoesDeExclusao, type DaSerie } from "@/lib/exclusaoSerie"

const HOJE = "2026-12-25"
const t = (id: string, data: string, status = "pendente", cartao_id: string | null = null): DaSerie => ({ id, data, status, cartao_id })
const serie = [t("nov", "2026-11-10", "pago"), t("dez", "2026-12-23"), t("jan", "2027-01-10"), t("fev", "2027-02-10")]
const resumo = (id: string, s = serie) => opcoesDeExclusao(s.find((x) => x.id === id)!, s, HOJE).map((o) => [o.escopo, o.n, o.jaAconteceram, o.ate])

describe("excluir lançamento de recorrência", () => {
  it("no meio da série: só este, este e os próximos ou todos", () => {
    expect(resumo("dez")).toEqual([["este", 1, 0, "2026-12-23"], ["seguintes", 3, 0, "2027-02-10"], ["todos", 4, 1, "2027-02-10"]])
  })
  it("no primeiro, os próximos já são todos: não repete a escolha", () => {
    expect(resumo("nov").map((x) => x[0])).toEqual(["este", "todos"])
  })
  it("no último não há próximos", () => {
    expect(resumo("fev").map((x) => x[0])).toEqual(["este", "todos"])
  })
  it("sobrou um só na série: não há o que perguntar", () => {
    expect(resumo("dez", [serie[1]])).toEqual([])
  })
  it("no cartão, conta como já acontecida pela data", () => {
    const s = [t("a", "2026-12-20", "pago", "c"), t("b", "2027-01-20", "pago", "c")]
    expect(resumo("a", s).at(-1)).toEqual(["todos", 2, 1, "2027-01-20"])
  })
})
