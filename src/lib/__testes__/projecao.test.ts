import { describe, expect, it } from "vitest"

import { movimentosDe, projetar } from "@/lib/projecao"
import type { FaturaAPagar } from "@/lib/api-lancamentos"
import type { Conta, Transacao } from "@/lib/tipos"

const conta = (id: string, saldo: number, ancora: string) => ({ id, nome: id, saldo_inicial: saldo, data_saldo_inicial: ancora, banco: null }) as unknown as Conta
let n = 0
const lanc = (contaId: string, data: string, valor: number, natureza: string, status = "pago") =>
  ({ id: `t${n++}`, conta_id: contaId, data, valor, natureza, status, descricao: "x", entidade: "pessoal", etiquetas: [] }) as unknown as Transacao
const fatura = (vencimento: string, restante: number) =>
  ({ id: `f${n++}`, cartao_id: "c1", cartao_nome: "Cartão", data_vencimento: vencimento, restante, composicao: { pessoal: restante, empresa: 0, iphone: 0 } }) as unknown as FaturaAPagar

describe("projeção de saldo", () => {
  it("anda para frente a partir da âncora", () => {
    const c = conta("nu", 1000, "2026-12-01")
    const movs = movimentosDe([lanc("nu", "2026-12-02", 200, "despesa"), lanc("nu", "2026-12-03", 50, "receita", "pendente")], [])
    const dias = projetar(c, movs, "2026-12-01", "2026-12-03")
    expect(dias.map((d) => d.saldo)).toEqual([1000, 800, 850])
  })

  it("antes da âncora calcula para trás e ignora previstos esquecidos", () => {
    const c = conta("nu", 1000, "2026-12-10")
    const movs = movimentosDe([lanc("nu", "2026-12-05", 300, "despesa"), lanc("nu", "2026-12-06", 999, "despesa", "pendente")], [])
    const [dia5] = projetar(c, movs, "2026-12-05", "2026-12-05")
    // Começo do dia 5 = 1000 + 300 (a saída do dia 5 ainda não tinha acontecido); fim do dia 5 = 1000
    expect(dia5.saldo).toBe(1000)
    expect(projetar(c, movs, "2026-12-04", "2026-12-04")[0].saldo).toBe(1300)
  })

  it("só confirmados ignora previstos", () => {
    const c = conta("nu", 100, "2026-12-01")
    const movs = movimentosDe([lanc("nu", "2026-12-02", 40, "despesa", "pendente")], [])
    expect(projetar(c, movs, "2026-12-02", "2026-12-02", { somenteConfirmados: true })[0].saldo).toBe(100)
    expect(projetar(c, movs, "2026-12-02", "2026-12-02")[0].saldo).toBe(60)
  })

  it("fatura entra como saída no vencimento, na conta que paga", () => {
    const c = conta("nu", 500, "2026-12-01")
    const movs = movimentosDe([], [fatura("2026-12-18", 320.5)], () => "nu")
    const dias = projetar(c, movs, "2026-12-17", "2026-12-18")
    expect(dias.map((d) => d.saldo)).toEqual([500, 179.5])
  })
})
