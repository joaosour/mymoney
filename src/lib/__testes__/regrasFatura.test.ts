import { describe, expect, it } from "vitest"

import { faturaEmAberto as doServidor } from "../../../api/enviar-lembretes"
import { faturaEmAberto, faturaQuitada } from "@/lib/regrasFatura"

const casos = [
  { nome: "marcada como paga", f: { status: "paga", total_fatura: 500, total_pago: 0 }, quitada: true },
  { nome: "paga certinho", f: { status: "fechada", total_fatura: 368.04, total_pago: 368.04 }, quitada: true },
  { nome: "sobra de centavos (Santander nov: R$ 0,05)", f: { status: "fechada", total_fatura: 368.04, total_pago: 367.99 }, quitada: true },
  { nome: "sobra de exatamente R$ 1", f: { status: "fechada", total_fatura: 101, total_pago: 100 }, quitada: true },
  { nome: "pagamento parcial (sobra R$ 1,01)", f: { status: "fechada", total_fatura: 101.01, total_pago: 100 }, quitada: false },
  { nome: "nada pago, sobra R$ 0,50", f: { status: "fechada", total_fatura: 0.5, total_pago: 0 }, quitada: false },
  { nome: "fatura zerada", f: { status: "aberta", total_fatura: 0, total_pago: 0 }, quitada: false },
  { nome: "valores vindos como texto do banco", f: { status: "fechada", total_fatura: "200.00", total_pago: "199.50" }, quitada: true },
]

describe("fatura quitada", () => {
  for (const c of casos) {
    it(c.nome, () => {
      expect(faturaQuitada(c.f)).toBe(c.quitada)
    })
  }

  it("fatura zerada não está quitada, mas também não tem nada em aberto", () => {
    expect(faturaEmAberto({ status: "aberta", total_fatura: 0, total_pago: 0 })).toBe(false)
  })
})

describe("app e servidor de notificações usam a mesma regra", () => {
  for (const c of casos) {
    it(c.nome, () => {
      expect(doServidor(c.f)).toBe(faturaEmAberto(c.f))
    })
  }
})
