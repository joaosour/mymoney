// Tentar de novo não pode duplicar: o banco recusa o mesmo id, e isso conta como já salvo.
import { describe, expect, it } from "vitest"
import { jaEstavaSalvo } from "@/lib/api"

describe("já estava salvo", () => {
  const erro = (tabela: string, code = "23505") => ({ code, message: `duplicate key value violates unique constraint "${tabela}"` })
  it("só quando é o mesmo lançamento ou a mesma compra parcelada", () => {
    expect(jaEstavaSalvo(erro("transacoes_pkey"))).toBe(true)
    expect(jaEstavaSalvo(erro("parcelamentos_pkey"))).toBe(true)
  })
  it("outro erro continua sendo erro", () => {
    expect(jaEstavaSalvo(erro("faturas_cartao_id_competencia_key"))).toBe(false)
    expect(jaEstavaSalvo(erro("transacoes_pkey", "23503"))).toBe(false)
    expect(jaEstavaSalvo({ message: "Failed to fetch" })).toBe(false)
    expect(jaEstavaSalvo(null)).toBe(false)
  })
})
