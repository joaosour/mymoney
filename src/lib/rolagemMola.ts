// Rolagem suave com um leve efeito de mola (passa um pouquinho do ponto e assenta).
import { areaDeRolagem } from "@/lib/rolagem"

const FREQUENCIA = 10
const AMORTECIMENTO = 0.8
/** Depois disto a mola já está parada (segundos) */
export const DURACAO_MOLA = 0.9

/** Quanto do caminho já foi andado no instante `t` (segundos): 0 no começo, passa um pouco de 1 e termina em 1 */
export function mola(t: number) {
  if (t <= 0) return 0
  if (t >= DURACAO_MOLA) return 1
  const w = FREQUENCIA * Math.sqrt(1 - AMORTECIMENTO ** 2)
  return 1 - Math.exp(-AMORTECIMENTO * FREQUENCIA * t) * (Math.cos(w * t) + ((AMORTECIMENTO * FREQUENCIA) / w) * Math.sin(w * t))
}

/**
 * Rola até o ponto que `alvo` devolver (recalculado a cada quadro: o conteúdo pode mudar de altura
 * no caminho). Para se a pessoa tocar na tela. Devolve como cancelar.
 */
export function rolarComMola(alvo: () => number | null): () => void {
  const area = areaDeRolagem()
  if (!area) return () => {}
  const irDireto = () => {
    const y = alvo()
    if (y !== null) area.scrollTop = y
  }
  if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    irDireto()
    return () => {}
  }
  const inicio = area.scrollTop
  let t0: number | null = null
  let quadro = 0
  const eventos = ["touchstart", "wheel", "pointerdown", "keydown"] as const
  const parar = () => {
    cancelAnimationFrame(quadro)
    for (const e of eventos) area.removeEventListener(e, parar)
  }
  for (const e of eventos) area.addEventListener(e, parar, { passive: true })
  const passo = (agora: number) => {
    t0 ??= agora
    const t = (agora - t0) / 1000
    const y = alvo()
    if (y === null) return parar()
    area.scrollTop = inicio + (y - inicio) * mola(t)
    if (t < DURACAO_MOLA) quadro = requestAnimationFrame(passo)
    else parar()
  }
  quadro = requestAnimationFrame(passo)
  return parar
}

/**
 * Projeção: dia para onde rolar ao escolher um mês. Mês atual (ou passado): hoje, o primeiro da
 * lista. Mês seguinte: o primeiro dia dele com movimento; se não houver nenhum, o último da lista.
 */
export function diaParaRolar(dias: string[], mes: string, hoje: string): string | null {
  if (!dias.length) return null
  if (mes.slice(0, 7) <= hoje.slice(0, 7)) return dias[0]
  return dias.find((d) => d.slice(0, 7) >= mes.slice(0, 7)) ?? dias[dias.length - 1]
}
