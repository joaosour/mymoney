import { describe, expect, it } from "vitest"

import { compararCronologico, compararRecentes } from "@/lib/hora"

const t = (id: string, data: string, hora: string | null, criado_em: string) => ({ id, data, hora, criado_em })

describe("ordem com hora", () => {
  // Criado depois, mas aconteceu antes no mesmo dia: a hora manda
  const lista = [t("almoco", "2026-12-17", "12:10:00", "2026-12-17T20:00:00"), t("cafe", "2026-12-17", "08:00:00", "2026-12-17T21:00:00"), t("ontem", "2026-12-16", "23:00:00", "2026-12-16T23:00:00")]
  it("mais recente em cima", () => {
    expect([...lista].sort(compararRecentes).map((x) => x.id)).toEqual(["almoco", "cafe", "ontem"])
  })
  it("cronológica", () => {
    expect([...lista].sort(compararCronologico).map((x) => x.id)).toEqual(["ontem", "cafe", "almoco"])
  })
})
