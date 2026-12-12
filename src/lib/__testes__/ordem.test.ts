import { describe, expect, it } from "vitest"

import { compararRecentes } from "@/lib/hora"

const t = (id: string, data: string, hora: string | null, criado_em: string, extra: object = {}) => ({ id, data, hora, criado_em, ...extra })

describe("ordem do mais recente (Extrato e Movimentações recentes)", () => {
  it("data, depois hora; sem hora fica embaixo no dia", () => {
    const lista = [
      t("a", "2026-12-10", null, "2026-12-10T23:00"),
      t("b", "2026-12-10", "08:00", "2026-12-10T08:00"),
      t("c", "2026-12-11", "07:00", "2026-12-11T07:00"),
      t("d", "2026-12-10", "18:30", "2026-12-09T10:00"),
    ]
    expect(lista.sort(compararRecentes).map((x) => x.id)).toEqual(["c", "d", "b", "a"])
  })

  it("sem hora: o último adicionado em cima", () => {
    const lista = [t("velho", "2026-12-10", null, "2026-12-10T08:00"), t("novo", "2026-12-10", null, "2026-12-10T09:00")]
    expect(lista.sort(compararRecentes).map((x) => x.id)).toEqual(["novo", "velho"])
  })

  it("transferência na mesma hora: a entrada fica em cima da saída", () => {
    const lista = [
      t("entra", "2026-12-10", "10:00", "2026-12-10T10:00", { vinculo_id: "v", natureza: "transferencia_entrada" }),
      t("sai", "2026-12-10", "10:00", "2026-12-10T10:00", { vinculo_id: "v", natureza: "transferencia_saida" }),
    ]
    expect([...lista].reverse().sort(compararRecentes).map((x) => x.id)).toEqual(["entra", "sai"])
  })
})
