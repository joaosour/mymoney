// Gravação de áudio pelo microfone. No iPhone sai em mp4; nos outros, em webm. Nada fica guardado.
import { useCallback, useEffect, useRef, useState } from "react"

export const MAX_SEGUNDOS = 120

export const temMicrofone = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia

export function mensagemDoMicrofone(e: unknown) {
  const nome = (e as Error)?.name
  if (nome === "NotAllowedError" || nome === "SecurityError") return "O microfone está bloqueado para o app. Libere nos ajustes do aparelho e tente de novo."
  if (nome === "NotFoundError") return "Nenhum microfone encontrado neste aparelho."
  return "Não consegui usar o microfone. Feche outros apps que estejam gravando e tente de novo."
}

export function useGravador(aoTerminar: (audio: Blob) => void) {
  const [segundos, setSegundos] = useState<number | null>(null)
  const gravador = useRef<MediaRecorder | null>(null)
  const descartar = useRef(false)
  const abrindo = useRef(false)
  const fechada = useRef(false)
  const terminar = useRef(aoTerminar)
  useEffect(() => {
    terminar.current = aoTerminar
  })

  const gravando = segundos !== null
  useEffect(() => {
    if (!gravando) return
    const inicio = Date.now()
    const id = setInterval(() => {
      const s = Math.floor((Date.now() - inicio) / 1000)
      setSegundos(s)
      if (s >= MAX_SEGUNDOS && gravador.current?.state === "recording") gravador.current.stop()
    }, 250)
    return () => clearInterval(id)
  }, [gravando])

  const parar = useCallback((jogarFora: boolean) => {
    descartar.current = jogarFora
    if (gravador.current && gravador.current.state !== "inactive") gravador.current.stop()
  }, [])

  // Saiu da tela no meio da gravação: solta o microfone e não manda nada
  useEffect(() => {
    fechada.current = false
    return () => {
      fechada.current = true
      parar(true)
    }
  }, [parar])

  const gravar = useCallback(async () => {
    if (abrindo.current || gravador.current) return
    abrindo.current = true
    try {
      const som = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const soltar = () => som.getTracks().forEach((t) => t.stop())
      if (fechada.current) return soltar()
      try {
        const g = new MediaRecorder(som, { audioBitsPerSecond: 48_000 })
        const partes: Blob[] = []
        descartar.current = false
        g.ondataavailable = (e) => e.data.size && partes.push(e.data)
        g.onstop = () => {
          soltar()
          gravador.current = null
          setSegundos(null)
          const tipo = (g.mimeType || partes[0]?.type || "audio/mp4").replace(/^video\//, "audio/")
          if (!descartar.current && partes.length) terminar.current(new Blob(partes, { type: tipo }))
        }
        g.start()
        gravador.current = g
        setSegundos(0)
      } catch (e) {
        soltar()
        throw e
      }
    } finally {
      abrindo.current = false
    }
  }, [])

  return { segundos, gravar, enviar: () => parar(false), cancelar: () => parar(true) }
}
