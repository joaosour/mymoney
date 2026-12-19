// A lista do que está salvando: nada some se o app fechar, e só sai de lá o que foi salvo.
import { beforeEach, describe, expect, it, vi } from "vitest"

const guardado = new Map<string, string>()
vi.stubGlobal("localStorage", {
  getItem: (k: string) => guardado.get(k) ?? null,
  setItem: (k: string, v: string) => void guardado.set(k, v),
  removeItem: (k: string) => void guardado.delete(k),
})
vi.mock("@/lib/login", () => ({ logado: () => true }))

const CHAVE = "mymoney:rapida-fila"
const dados = { descricao: "Mercado", tipo: "despesa" as const, valor: 45, data: "2026-12-18", hora: "", categoria_id: null, conta_id: "c", cartao_id: null, entidade: null, observacao: "", parcelas: 1 }
/** Como se o app tivesse sido aberto agora */
async function abrirApp() {
  vi.resetModules()
  return await import("@/lib/filaRapida")
}

beforeEach(() => guardado.clear())

describe("fila da adição rápida", () => {
  it("guarda o que não salvou para quando o app abrir de novo", async () => {
    const antes = await abrirApp()
    antes.mudarFila((l) => [...l, { id: "a", modo: "conta", dados, estado: "erro", erro: "sem conexão" }])
    const depois = await abrirApp()
    expect(depois.lerFila()).toEqual([{ id: "a", modo: "conta", dados, estado: "erro", erro: "sem conexão" }])
  })

  it("app fechado no meio do salvamento: continua na lista, com o mesmo id, para tentar de novo", async () => {
    const antes = await abrirApp()
    antes.mudarFila(() => [{ id: "a", modo: "conta", dados, estado: "salvando" }])
    const [item] = (await abrirApp()).lerFila()
    expect(item).toMatchObject({ id: "a", dados, estado: "erro" })
    expect(item.erro).toBeTruthy()
  })

  it("salvou: não sobra nada guardado", async () => {
    const { mudarFila } = await abrirApp()
    mudarFila(() => [{ id: "a", modo: "conta", dados, estado: "salvando" }])
    mudarFila((l) => l.filter((x) => x.id !== "a"))
    expect(guardado.has(CHAVE)).toBe(false)
    expect((await abrirApp()).lerFila()).toEqual([])
  })

  it("avisa quem está mostrando a lista", async () => {
    const { mudarFila, ouvirFila } = await abrirApp()
    const avisado = vi.fn()
    const parar = ouvirFila(avisado)
    mudarFila(() => [])
    parar()
    mudarFila(() => [])
    expect(avisado).toHaveBeenCalledTimes(1)
  })

  it("guardado estragado não impede o app de abrir", async () => {
    for (const v of ["{", "null", "5", '[null,{"id":1},{"id":"x"}]']) {
      guardado.set(CHAVE, v)
      expect((await abrirApp()).lerFila()).toEqual([])
    }
  })
})
