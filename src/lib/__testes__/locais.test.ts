import { afterEach, describe, expect, it, vi } from "vitest"

import { abrePorLocal, deveAbrir, situar, type LocalConhecido } from "@/lib/locais"

const casa: LocalConhecido = { id: "c", nome: "Casa", lat: -2.44, lon: -54.7, raio: 200 }
const loja: LocalConhecido = { id: "l", nome: "Loja", lat: -2.46, lon: -54.7, raio: 300 }
/** Ponto a tantos metros ao sul da casa */
const a = (metros: number, precisao = 20) => ({ lat: casa.lat - metros / 111_195, lon: casa.lon, precisao })

/** Responde na ordem: posição ou código de erro */
function gps(...respostas: (ReturnType<typeof a> | number)[]) {
  const pedir = vi.fn((ok: (p: unknown) => void, erro: (e: unknown) => void) => {
    const r = respostas.shift()!
    if (typeof r === "number") erro({ code: r })
    else ok({ coords: { latitude: r.lat, longitude: r.lon, accuracy: r.precisao } })
  })
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: pedir } })
  return pedir
}
afterEach(() => vi.unstubAllGlobals())

describe("situar", () => {
  it("dentro, fora e na dúvida pela margem de erro", () => {
    expect(situar(a(150), [casa])?.onde).toBe("dentro")
    expect(situar(a(400), [casa])?.onde).toBe("fora")
    expect(situar(a(400, 1000), [casa])?.onde).toBe("incerto")
  })
  it("basta estar em um dos locais", () => expect(situar({ lat: -2.4601, lon: -54.7, precisao: 10 }, [casa, loja])).toMatchObject({ onde: "dentro", local: { nome: "Loja" } }))
  it("sem locais não diz nada", () => expect(situar(a(0), [])).toBeNull())
})

describe("deveAbrir", () => {
  const cfg = { quando: "local" as const, locais: [casa] }
  it("em casa não abre; fora abre, com um pedido só", async () => {
    gps(a(10))
    expect(await deveAbrir(cfg)).toBe(false)
    const pedir = gps(a(3000, 500))
    expect(await deveAbrir(cfg)).toBe(true)
    expect(pedir).toHaveBeenCalledTimes(1)
  })
  it("posição imprecisa: confirma com o GPS", async () => {
    gps(a(500, 1500), a(500, 15))
    expect(await deveAbrir(cfg)).toBe(true)
    gps(a(500, 1500), a(30, 15))
    expect(await deveAbrir(cfg)).toBe(false)
  })
  it("continua na dúvida: não abre", async () => {
    gps(a(500, 1500), 3)
    expect(await deveAbrir(cfg)).toBe(false)
  })
  it("sem localização: vale a preferência", async () => {
    gps(1)
    expect(await deveAbrir(cfg)).toBe(false)
    gps(1)
    expect(await deveAbrir({ ...cfg, semLocal: "abrir" })).toBe(true)
  })
  it("automático sem local cadastrado fica desligado", () => {
    expect(abrePorLocal({ quando: "local", locais: [] })).toBe(false)
    expect(abrePorLocal({ quando: "manual", locais: [casa] })).toBe(false)
    expect(abrePorLocal(cfg)).toBe(true)
  })
})
