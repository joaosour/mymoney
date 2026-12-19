import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { iniciarGravacao } from "@/lib/assistente/gravacao"

let avisaQueParou = true
let g: { ondataavailable?: (e: { data: Blob }) => void; onstop?: () => void; mimeType: string }
const soltar = vi.fn()
const som = { getTracks: () => [{ stop: soltar, addEventListener: () => undefined }] } as unknown as MediaStream
beforeEach(() => {
  vi.useFakeTimers()
  soltar.mockReset()
  avisaQueParou = true
  vi.stubGlobal(
    "MediaRecorder",
    class {
      mimeType = "audio/mp4"
      ondataavailable?: (e: { data: Blob }) => void
      onstop?: () => void
      constructor() {
        g = this
      }
      start() {}
      stop() {
        if (avisaQueParou) this.onstop?.()
      }
    },
  )
})
afterEach(() => vi.useRealTimers())
const falar = () => g.ondataavailable?.({ data: new Blob(["som"]) })

it("iPhone que não avisa que parou: encerra sozinho, com o áudio e o microfone solto", () => {
  avisaQueParou = false
  const fim = vi.fn()
  const { parar } = iniciarGravacao(som, fim)
  falar()
  parar(false)
  falar()
  vi.advanceTimersByTime(1300)
  expect(fim).toHaveBeenCalledTimes(1)
  expect(fim.mock.calls[0][0]).toMatchObject({ type: "audio/mp4", size: 6 })
  expect(soltar).toHaveBeenCalled()
  g.onstop?.()
  expect(fim).toHaveBeenCalledTimes(1)
})
it("parada normal entrega uma vez só; descartar encerra na hora sem áudio", () => {
  const fim = vi.fn()
  const a = iniciarGravacao(som, fim)
  falar()
  a.parar(false)
  vi.advanceTimersByTime(2000)
  expect(fim).toHaveBeenCalledTimes(1)
  avisaQueParou = false
  const descartado = vi.fn()
  const b = iniciarGravacao(som, descartado)
  falar()
  b.parar(true)
  expect(descartado.mock.calls).toEqual([[null]])
})
