import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { expect, it, vi } from "vitest"

const perguntar = vi.hoisted(() => vi.fn())
vi.mock("@/components/Pergunta", () => ({ perguntar }))
import { botaoDesfazer } from "@/lib/botaoDesfazer"

it("tocar em Desfazer só pergunta; nada é desfeito sem confirmar", async () => {
  const desfazer = vi.fn()
  perguntar.mockResolvedValue(false)
  botaoDesfazer("Lançamento salvo", desfazer).onClick()
  await new Promise((ok) => setTimeout(ok))
  expect(perguntar).toHaveBeenCalledTimes(1)
  expect(perguntar.mock.calls[0][0].descricao).toBe("Lançamento salvo. Tudo volta como estava antes.")
  expect(desfazer).not.toHaveBeenCalled()
})

it("confirmando, desfaz uma vez", async () => {
  const desfazer = vi.fn()
  perguntar.mockResolvedValue(true)
  botaoDesfazer("Lançamento salvo", desfazer).onClick()
  await new Promise((ok) => setTimeout(ok))
  expect(desfazer).toHaveBeenCalledTimes(1)
})

it("nenhum aviso cria o próprio Desfazer sem confirmação", () => {
  const src = path.resolve("src")
  const soltos = (readdirSync(src, { recursive: true }) as string[])
    .map((n) => n.replaceAll("\\", "/"))
    .filter((n) => /\.tsx?$/.test(n) && !n.includes("__testes__") && n !== "lib/botaoDesfazer.ts")
    .filter((n) => /label:\s*["'`]Desfazer/.test(readFileSync(path.join(src, n), "utf8")))
  expect(soltos).toEqual([])
})
