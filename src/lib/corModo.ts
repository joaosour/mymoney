// Cor do app por modo: em "Só pessoal" / "Só empresa" o fundo, os cartões e as bordas ganham um
// tom leve da cor escolhida (e uma linha fina no topo), para ficar claro em qualquer tela que o
// app está filtrado. Em "Tudo", ou nas telas sem a faixa do modo, fica o preto padrão.
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

export type CorModo = "azul" | "amarelo" | "verde" | "roxo" | "rosa" | "laranja" | "ciano"
export type IntensidadeCor = "sutil" | "media" | "forte"
export type ConfigCorModo = { ativo: boolean; intensidade: IntensidadeCor; pessoal: CorModo; empresa: CorModo }

/** Matiz (oklch) de cada cor */
export const CORES_MODO: Record<CorModo, { nome: string; matiz: number }> = {
  azul: { nome: "Azul", matiz: 250 },
  ciano: { nome: "Ciano", matiz: 205 },
  verde: { nome: "Verde", matiz: 155 },
  amarelo: { nome: "Amarelo", matiz: 88 },
  laranja: { nome: "Laranja", matiz: 55 },
  rosa: { nome: "Rosa", matiz: 355 },
  roxo: { nome: "Roxo", matiz: 300 },
}
export const FATOR_INTENSIDADE: Record<IntensidadeCor, number> = { sutil: 1, media: 1.7, forte: 2.6 }
export const NOMES_INTENSIDADE: Record<IntensidadeCor, string> = { sutil: "Sutil", media: "Média", forte: "Forte" }

const CHAVE = "mymoney:cor-por-modo"
const EVENTO = "mymoney:cor-por-modo"
export const COR_MODO_PADRAO: ConfigCorModo = { ativo: true, intensidade: "sutil", pessoal: "azul", empresa: "amarelo" }

let cache: { bruto: string | null; valor: ConfigCorModo } | null = null
export function lerCorModo(): ConfigCorModo {
  let bruto: string | null = null
  try {
    bruto = localStorage.getItem(CHAVE)
  } catch {
    /* sem armazenamento */
  }
  if (cache && cache.bruto === bruto) return cache.valor
  let valor = COR_MODO_PADRAO
  try {
    const s = bruto ? (JSON.parse(bruto) as Partial<ConfigCorModo>) : {}
    valor = {
      ativo: s.ativo ?? COR_MODO_PADRAO.ativo,
      intensidade: s.intensidade && s.intensidade in FATOR_INTENSIDADE ? s.intensidade : COR_MODO_PADRAO.intensidade,
      pessoal: s.pessoal && s.pessoal in CORES_MODO ? s.pessoal : COR_MODO_PADRAO.pessoal,
      empresa: s.empresa && s.empresa in CORES_MODO ? s.empresa : COR_MODO_PADRAO.empresa,
    }
  } catch {
    /* valor inválido: padrão */
  }
  cache = { bruto, valor }
  return valor
}

export function gravarCorModo(parcial: Partial<ConfigCorModo>) {
  gravarPreferencia(CHAVE, JSON.stringify({ ...lerCorModo(), ...parcial }))
  window.dispatchEvent(new Event(EVENTO))
}

export function useCorModo() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerCorModo,
    () => COR_MODO_PADRAO,
  )
}

// ---------------------------------------------------------------------------
// Aplicar no documento (só enquanto alguma tela com a faixa do modo está aberta)

let montadas = 0
let corOriginalBarra: string | null = null

/** Converte qualquer cor CSS (ex.: oklch) para #rrggbb, para a barra do celular */
function paraHex(cor: string) {
  try {
    const c = document.createElement("canvas")
    c.width = c.height = 1
    const ctx = c.getContext("2d")!
    ctx.fillStyle = cor
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`
  } catch {
    return null
  }
}

function pintarBarra(fundo: string | null) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) return
  if (corOriginalBarra === null) corOriginalBarra = meta.content
  meta.content = (fundo && paraHex(fundo)) || corOriginalBarra
}

function aplicar(modo: string | null, cfg: ConfigCorModo) {
  const html = document.documentElement
  const cor = modo === "pessoal" ? cfg.pessoal : modo === "empresa" ? cfg.empresa : null
  if (!cfg.ativo || !cor) {
    html.removeAttribute("data-cor-modo")
    html.style.removeProperty("--modo-h")
    html.style.removeProperty("--modo-f")
    pintarBarra(null)
    return
  }
  html.setAttribute("data-cor-modo", modo!)
  html.style.setProperty("--modo-h", String(CORES_MODO[cor].matiz))
  html.style.setProperty("--modo-f", String(FATOR_INTENSIDADE[cfg.intensidade]))
  // Mesma conta do --background do index.css (o fundo ainda está na transição)
  pintarBarra(`oklch(0.135 ${0.016 * FATOR_INTENSIDADE[cfg.intensidade]} ${CORES_MODO[cor].matiz})`)
}

/** Uma tela com a faixa do modo abriu (ou mudou de modo/config). Devolve a limpeza. */
export function ligarCorModo(modo: string, cfg: ConfigCorModo) {
  montadas++
  aplicar(modo, cfg)
  return () => {
    montadas--
    // Na troca de tela a próxima faixa monta logo em seguida (às vezes depois de carregar a
    // tela): espera um pouco para não piscar; sem nenhuma, volta ao padrão
    setTimeout(() => {
      if (montadas === 0) aplicar(null, cfg)
    }, 250)
  }
}
