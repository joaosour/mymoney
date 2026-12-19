import { describe, expect, it } from "vitest"

import { diaParaRolar, DURACAO_MOLA, mola } from "@/lib/rolagemMola"

describe("rolagem da projeção", () => {
  const dias = ["2026-12-18", "2026-12-28", "2027-01-05", "2027-01-20", "2027-02-03"]
  it("mês seguinte: primeiro dia dele; mês atual: hoje", () => {
    expect(diaParaRolar(dias, "2027-01-01", "2026-12-18")).toBe("2027-01-05")
    expect(diaParaRolar(dias, "2027-02-01", "2026-12-18")).toBe("2027-02-03")
    expect(diaParaRolar(dias, "2026-12-01", "2026-12-18")).toBe("2026-12-18")
    expect(diaParaRolar(dias, "2026-11-01", "2026-12-18")).toBe("2026-12-18")
  })
  it("mês sem movimento: último dia da lista; lista vazia: nada", () => {
    expect(diaParaRolar(dias, "2027-03-01", "2026-12-18")).toBe("2027-02-03")
    expect(diaParaRolar([], "2027-03-01", "2026-12-18")).toBeNull()
  })
  it("mola: começa em 0, passa só um pouco do ponto e termina nele", () => {
    const pontos = Array.from({ length: 91 }, (_, i) => mola((i / 90) * DURACAO_MOLA))
    expect(pontos[0]).toBe(0)
    expect(pontos.at(-1)).toBe(1)
    expect(Math.max(...pontos)).toBeGreaterThan(1.005)
    expect(Math.max(...pontos)).toBeLessThan(1.03)
    expect(Math.abs(pontos.at(-2)! - 1)).toBeLessThan(0.002)
  })
})
