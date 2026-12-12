import { describe, expect, it } from "vitest"

import { ALERTA_BANCO_PADRAO, planejarAlertas } from "@/lib/alertaBanco"
import type { ResumoUso } from "@/lib/pessoalEmpresa"
import type { Conta } from "@/lib/tipos"

const banco = (id: string) => ({ id, nome: id === "nu" ? "Nubank" : "Mercado Pago" }) as unknown as Conta
const resumo = (alertaEmpresa: string | null): Record<"pessoal" | "empresa", ResumoUso> => ({
  pessoal: { banco: banco("nu"), menor: { data: "2026-12-18", saldo: 985.11 }, alerta: null, comVendas: null },
  empresa: {
    banco: banco("mp"),
    menor: { data: "2026-12-18", saldo: -2696.54 },
    comVendas: null,
    alerta: alertaEmpresa ? { uso: "empresa", falta: 2696.54, porque: "", dicas: [], data: alertaEmpresa } : null,
  },
})
const local = (data: string, hora: string) => {
  const [y, m, d] = data.split("-").map(Number)
  const [h, mi] = hora.split(":").map(Number)
  return new Date(y, m - 1, d, h, mi).toISOString()
}

describe("alerta de banco", () => {
  it("agenda 3 dias antes, às 09:00", () => {
    const [l] = planejarAlertas(resumo("2026-12-18"), ALERTA_BANCO_PADRAO, "2026-12-12", local("2026-12-12", "13:00"))
    expect(l.chave).toBe("alerta-banco:empresa:2026-12-18")
    expect(l.quando).toBe(local("2026-12-15", "09:00"))
    expect(l.titulo).toBe("Mercado Pago não dá conta em 18/12")
    expect(l.corpo).toContain("Nubank tem sobra")
  })

  it("se faltam menos de 3 dias, avisa agora", () => {
    const agora = local("2026-12-17", "10:00")
    const [l] = planejarAlertas(resumo("2026-12-18"), ALERTA_BANCO_PADRAO, "2026-12-17", agora)
    expect(l.quando).toBe(agora)
  })

  it("sem alerta ou desligado, nada", () => {
    expect(planejarAlertas(resumo(null), ALERTA_BANCO_PADRAO, "2026-12-12", local("2026-12-12", "10:00"))).toEqual([])
    expect(planejarAlertas(resumo("2026-12-18"), { ...ALERTA_BANCO_PADRAO, ativo: false }, "2026-12-12", local("2026-12-12", "10:00"))).toEqual([])
  })
})
