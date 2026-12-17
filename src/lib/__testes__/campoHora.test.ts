import { describe, expect, it } from "vitest"

import { horaDoAtalho } from "@/components/CampoHora"

/** Toca os atalhos em sequência, como o campo faz (guarda o último valor posto por atalho) */
function tocar(inicio: string, atalhos: number[], agora = "15:00") {
  let valor = inicio
  let ultimo: string | null = null
  for (const min of atalhos) {
    valor = horaDoAtalho(valor, ultimo, min, agora)
    ultimo = valor
  }
  return valor
}

describe("atalhos do campo de hora", () => {
  it("−30min várias vezes encadeia a partir de agora", () => {
    expect(tocar("", [30, 30, 30])).toBe("13:30")
  })
  it("−30min ×3, +1h e −1h: volta para a hora de antes do +1h, não para agora", () => {
    expect(tocar("", [30, 30, 30, -60])).toBe("14:30")
    expect(tocar("", [30, 30, 30, -60, 60])).toBe("13:30")
  })
  it("+1h várias vezes soma a partir do campo", () => {
    expect(tocar("10:00", [-60, -60])).toBe("12:00")
  })
  it("hora digitada: o primeiro −1h conta a partir de agora", () => {
    expect(horaDoAtalho("09:00", null, 60, "15:00")).toBe("14:00")
  })
})
