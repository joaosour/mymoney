// A hora informada no formulário chega ao registro (e, sem ela, vale a de agora só se for hoje).
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const gravados = vi.hoisted(() => ({ linhas: [] as Record<string, unknown>[] }))
vi.mock("@/lib/supabase", () => {
  const ok = { data: [], error: null }
  const consulta: Record<string, unknown> = { then: (f: (v: unknown) => unknown) => Promise.resolve(ok).then(f) }
  for (const m of ["select", "limit", "eq", "in", "update", "single", "order"]) consulta[m] = () => consulta
  consulta.insert = (l: Record<string, unknown> | Record<string, unknown>[]) => {
    gravados.linhas.push(...(Array.isArray(l) ? l : [l]))
    return consulta
  }
  return { supabase: { from: () => consulta }, supabaseConfigurado: true }
})

import { horaAceita, horaDoForm, horaMenosDe, SEM_HORA } from "@/components/CampoHora"
import { hojeISO, somarDias } from "@/lib/datas"
import { moverDinheiro } from "@/lib/emprestimos"
import { verificarColunaHora } from "@/lib/hora"

const hoje = hojeISO()
const mover = (data: string, hora?: string | null) => moverDinheiro({ deContaId: "a", paraContaId: "b", valor: 10, data, hora, descricao: "x" })

beforeAll(() => verificarColunaHora())
beforeEach(() => void (gravados.linhas.length = 0))

describe("hora nos formulários", () => {
  it("a hora da manhã informada à noite vale para os dois lados da transferência", async () => {
    await mover(hoje, horaDoForm("08:15", hoje))
    expect(gravados.linhas.map((l) => l.hora)).toEqual(["08:15", "08:15"])
  })
  it("informar a hora não muda valor, data, situação nem o que altera no saldo", async () => {
    const antes = await mover(hoje, null)
    const semHora = gravados.linhas.map(({ vinculo_id: _v, ...l }) => (void _v, l))
    gravados.linhas.length = 0
    const depois = await mover(hoje, "08:15")
    expect(gravados.linhas.map(({ vinculo_id: _v, hora: _h, ...l }) => (void _v, void _h, l))).toEqual(semHora)
    expect(depois.deltas).toEqual(antes.deltas)
  })
  it("não é obrigatória: vazio é agora só se for hoje; Nenhum fica sem hora", () => {
    expect(horaDoForm("", hoje)).toMatch(/^\d{2}:\d{2}$/)
    expect(horaDoForm("", somarDias(hoje, -1))).toBeNull()
    expect(horaDoForm(SEM_HORA, hoje)).toBeNull()
    expect([horaAceita(""), horaAceita(SEM_HORA), horaAceita("8:1"), horaAceita("25:00")]).toEqual([true, true, false, false])
  })
  it("pagar pelo Flash: passos anteriores ficam minutos antes da hora da conta", () => {
    expect([2, 1, 0].map((n) => horaMenosDe("08:15", n))).toEqual(["08:13", "08:14", "08:15"])
  })
})
