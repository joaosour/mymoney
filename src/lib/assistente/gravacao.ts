// Uma gravação do microfone. No iPhone o aviso de "parou" do gravador pode não chegar: por isso o
// áudio vai sendo entregue em pedaços e, se o aviso demorar, a gravação é fechada com o que já tem.
const PEDACO = 1000
const ESPERA_PARAR = 1200

export function iniciarGravacao(som: MediaStream, aoFim: (audio: Blob | null) => void) {
  let g: MediaRecorder
  try {
    g = new MediaRecorder(som, { audioBitsPerSecond: 48_000 })
  } catch {
    g = new MediaRecorder(som)
  }
  const partes: Blob[] = []
  let descartar = false
  let fechada = false
  let pedido = false
  const fechar = () => {
    if (fechada) return
    fechada = true
    som.getTracks().forEach((t) => t.stop())
    const tipo = (g.mimeType || partes[0]?.type || "audio/mp4").replace(/^video\//, "audio/")
    aoFim(descartar || !partes.length ? null : new Blob(partes, { type: tipo }))
  }
  g.ondataavailable = (e) => {
    if (e.data.size && !fechada) partes.push(e.data)
  }
  g.onstop = fechar
  // Ligação ou outro app tomou o microfone: fica com o que foi gravado
  g.onerror = () => parar(false)
  som.getTracks().forEach((t) => t.addEventListener("ended", () => parar(false)))
  try {
    g.start(PEDACO)
  } catch (e) {
    fechada = true
    som.getTracks().forEach((t) => t.stop())
    throw e
  }

  function parar(jogarFora: boolean) {
    if (fechada) return
    if (jogarFora) descartar = true
    if (pedido && !jogarFora) return
    pedido = true
    if (jogarFora) {
      try {
        g.stop()
      } catch {
        /* já estava parado */
      }
      return fechar()
    }
    try {
      g.stop()
    } catch {
      return fechar()
    }
    setTimeout(fechar, ESPERA_PARAR)
  }
  return { parar }
}
