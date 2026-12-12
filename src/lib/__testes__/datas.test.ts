import { describe, expect, it } from "vitest"

import { competenciaDaData, datasDaFatura, somarDias, somarMeses } from "@/lib/datas"
import { diasEntre } from "@/lib/dataRecorrente"

describe("datas", () => {
  it("soma dias atravessando mês e ano", () => {
    expect(somarDias("2026-12-30", 3)).toBe("2027-01-02")
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28")
  })

  it("soma meses limitando ao fim do mês", () => {
    expect(somarMeses("2026-01-31", 1)).toBe("2026-02-28")
    expect(somarMeses("2026-12-15", 1)).toBe("2027-01-15")
  })

  it("dias entre duas datas", () => {
    expect(diasEntre("2026-12-25", "2026-12-28")).toBe(3)
    expect(diasEntre("2026-12-28", "2026-12-25")).toBe(-3)
  })

  it("competência: antes do fechamento é a do mês; no dia do fechamento, a seguinte", () => {
    expect(competenciaDaData("2026-12-04", 5)).toBe("2026-12-01")
    expect(competenciaDaData("2026-12-05", 5)).toBe("2027-01-01")
  })

  it("vencimento antes do fechamento cai no mês seguinte", () => {
    expect(datasDaFatura("2026-12-01", 25, 5)).toEqual({ fechamento: "2026-12-25", vencimento: "2027-01-05" })
    expect(datasDaFatura("2026-12-01", 5, 10)).toEqual({ fechamento: "2026-12-05", vencimento: "2026-12-10" })
  })
})
