// Gravação de áudio pelo microfone. No iPhone sai em mp4; nos outros, em webm. Nada fica guardado.
import { useCallback, useEffect, useRef, useState } from "react"

import { iniciarGravacao } from "@/lib/assistente/gravacao"

export const MAX_SEGUNDOS = 120

export const temMicrofone = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia

export function mensagemDoMicrofone(e: unknown) {
  const nome = (e as Error)?.name
  if (nome === "NotAllowedError" || nome === "SecurityError") return "O microfone está bloqueado para o app. Libere nos ajustes do aparelho e tente de novo."
  if (nome === "NotFoundError") return "Nenhum microfone encontrado neste aparelho."
  return "Não consegui usar o microfone. Feche outros apps que estejam gravando e tente de novo."
}

export function useGravador(aoTerminar: (audio: Blob) => void, aoFicarVazio: () => void) {
  const [segundos, setSegundos] = useState<number | null>(null)
  const gravacao = useRef<ReturnType<typeof iniciarGravacao> | null>(null)
  const abrindo = useRef(false)
  const fechada = useRef(false)
  const avisar = useRef({ aoTerminar, aoFicarVazio })
  useEffect(() => {
    avisar.current = { aoTerminar, aoFicarVazio }
  })

  const parar = useCallback((jogarFora: boolean) => {
    // A tela sai da gravação no toque; o áudio chega logo depois
    setSegundos(null)
    gravacao.current?.parar(jogarFora)
  }, [])

  const gravando = segundos !== null
  useEffect(() => {
    if (!gravando) return
    const inicio = Date.now()
    const id = setInterval(() => {
      const s = Math.floor((Date.now() - inicio) / 1000)
      if (s >= MAX_SEGUNDOS) parar(false)
      else setSegundos(s)
    }, 250)
    return () => clearInterval(id)
  }, [gravando, parar])

  // Saiu da tela no meio da gravação: solta o microfone e não manda nada
  useEffect(() => {
    fechada.current = false
    return () => {
      fechada.current = true
      gravacao.current?.parar(true)
    }
  }, [])

  const gravar = useCallback(async () => {
    if (abrindo.current || gravacao.current) return
    abrindo.current = true
    try {
      const som = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      if (fechada.current) return som.getTracks().forEach((t) => t.stop())
      let cancelada = false
      const g = iniciarGravacao(som, (audio) => {
        gravacao.current = null
        setSegundos(null)
        if (audio) avisar.current.aoTerminar(audio)
        else if (!cancelada) avisar.current.aoFicarVazio()
      })
      gravacao.current = {
        parar: (jogarFora) => {
          cancelada ||= jogarFora
          g.parar(jogarFora)
        },
      }
      setSegundos(0)
    } finally {
      abrindo.current = false
    }
  }, [])

  return { segundos, gravar, enviar: () => parar(false), cancelar: () => parar(true) }
}
