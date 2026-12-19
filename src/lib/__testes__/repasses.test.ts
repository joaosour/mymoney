import { describe, expect, it } from "vitest"

import { alvoDoRepasse, etiquetasDoRepasse } from "@/lib/pessoalEmpresa"
import { repassesLivres, usarRepasses, type TransferenciaFeita } from "@/lib/repasses"

const t = (c: Partial<TransferenciaFeita> = {}): TransferenciaFeita => ({
  vinculo: "v1", ids: ["s1", "e1"], deContaId: "mp", valor: 5281, data: "2026-12-18", descricao: "Repasse", marcado: true, alvo: "2026-12-18", ...c,
})
const VENC = "2026-12-18"

describe("repasse já feito no pagamento da fatura", () => {
  it("cobre a parte da empresa sem passar dela", () => {
    expect(usarRepasses(repassesLivres([t()], []), 5251, VENC).map((u) => u.valor)).toEqual([5251])
  })
  it("já usado em outra fatura: a sobra não entra sozinha, só se escolher", () => {
    const livres = repassesLivres([t()], [{ repasse_id: "v1", valor: 5251, transacoes: [] }])
    expect(livres[0].livre).toBe(30)
    expect(usarRepasses(livres, 1000, "2026-12-28")).toEqual([])
    expect(usarRepasses(livres, 1000, "2026-12-28", ["v1"]).map((u) => u.valor)).toEqual([30])
  })
  it("transferência criada por outro pagamento de fatura não conta", () => {
    expect(repassesLivres([t()], [{ valor: 5281, transacoes: ["s1", "e1"] }])).toEqual([])
  })
  it("transferência comum e repasse de outro vencimento não entram sozinhos", () => {
    expect(usarRepasses(repassesLivres([t({ marcado: false })], []), 100, VENC)).toEqual([])
    expect(usarRepasses(repassesLivres([t({ alvo: "2026-12-28" })], []), 100, VENC)).toEqual([])
  })
  it("dispensado não volta", () => {
    expect(usarRepasses(repassesLivres([t()], []), 100, VENC, [], ["v1"])).toEqual([])
  })
  it("guarda o dia do gasto mesmo quando feito antes", () => {
    expect(alvoDoRepasse({ data: "2026-12-18", etiquetas: etiquetasDoRepasse("2026-12-28") })).toBe("2026-12-28")
    expect(alvoDoRepasse({ data: "2026-12-18", etiquetas: ["repasse"] })).toBe("2026-12-18")
  })
})
