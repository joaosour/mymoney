// Links que abrem Configurações já no lugar certo: o grupo aberto e a tela rolada até a opção.
import type { AreaConfig } from "@/lib/configArea"

/** Cada opção de Configurações → Preferências que um botão pode abrir, e o grupo em que ela fica */
export const GRUPO_DO_ITEM = {
  "adicao-rapida": "lancar",
  "confirmar-previstos": "lancar",
  importar: "lancar",
  "fluxo-formulario": "lancar",
  recentes: "avisos",
  "filtros-extrato": "extrato",
  deslizar: "extrato",
  classificacao: "extrato",
  "botoes-formularios": "app",
  projecao: "app",
  recorrencias: "app",
  navegacao: "app",
  brick: "app",
  versao: "app",
} as const
export type ItemConfig = keyof typeof GRUPO_DO_ITEM

/** A opção principal de cada área (a engrenagem das telas) */
export const ITEM_DA_AREA: Record<AreaConfig, ItemConfig> = {
  inicio: "recentes",
  extrato: "filtros-extrato",
  lancamentos: "deslizar",
  faturas: "deslizar",
  brick: "brick",
  classificar: "classificacao",
  navegacao: "navegacao",
  formularios: "botoes-formularios",
  importar: "importar",
  recorrencias: "recorrencias",
  projecao: "projecao",
}

export const idDoItem = (i: ItemConfig) => `config-${i}`
export const linkConfig = (i: ItemConfig) => `/configuracoes?secao=preferencias&item=${i}`

export function itemDoEndereco(search: string): ItemConfig | null {
  const i = new URLSearchParams(search).get("item")
  return i && Object.hasOwn(GRUPO_DO_ITEM, i) ? (i as ItemConfig) : null
}

/**
 * Leva a tela até a opção e a destaca por um instante. As opções acima ainda podem estar carregando
 * e empurrá-la: por um momento a posição é refeita, a não ser que você já esteja mexendo na tela.
 */
export function mostrarItem(item: ItemConfig): () => void {
  const alvo = document.getElementById(idDoItem(item))
  const rolagem = document.getElementById("rolagem")
  if (!alvo || !rolagem) return () => undefined
  const ir = () => {
    const cabecalho = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--altura-cabecalho")) || 0
    rolagem.scrollTop += alvo.getBoundingClientRect().top - rolagem.getBoundingClientRect().top - cabecalho - 12
  }
  const eventos = ["touchstart", "wheel", "keydown", "pointerdown"] as const
  const ro = new ResizeObserver(ir)
  const parar = () => {
    ro.disconnect()
    eventos.forEach((e) => window.removeEventListener(e, parar))
  }
  // Depois do "tela nova abre no topo" do layout
  const quadro = requestAnimationFrame(() => {
    ir()
    if (alvo.parentElement?.parentElement?.parentElement) ro.observe(alvo.parentElement.parentElement.parentElement)
    eventos.forEach((e) => window.addEventListener(e, parar, { passive: true }))
    alvo.classList.add("config-destaque")
  })
  const fimRolagem = setTimeout(parar, 2000)
  const fimDestaque = setTimeout(() => alvo.classList.remove("config-destaque"), 2200)
  return () => {
    cancelAnimationFrame(quadro)
    clearTimeout(fimRolagem)
    clearTimeout(fimDestaque)
    parar()
    alvo.classList.remove("config-destaque")
  }
}
