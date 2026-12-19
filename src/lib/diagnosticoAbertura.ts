// Contas do diagnóstico de abertura (sem tela nem servidor, para poder testar): divide o tempo em
// etapas e diz qual mais pesou.
export type Etapas = {
  /** Pedir a página e receber o HTML (rede + servidor) */
  pagina: number
  /** Baixar e ler os arquivos do app até o código começar a rodar */
  arquivos: number
  /** Código inicial e dados guardados no aparelho */
  preparar: number
  /** Desenhar a primeira tela */
  desenhar: number
  /** Da tela à vista até a última busca no servidor chegar */
  dados: number | null
}
export type Marcos = { html: number; codigo: number; desenho: number; tela: number; dados: number | null }
export type Busca = { nome: string; inicio: number; ms: number }

const NOMES: Record<keyof Etapas, string> = {
  pagina: "rede/servidor da página",
  arquivos: "arquivos do app",
  preparar: "dados guardados no aparelho",
  desenhar: "desenhar a tela",
  dados: "dados do servidor",
}

/** Marcos em ms desde o início da abertura → quanto durou cada etapa */
export function etapasDe(m: Marcos): Etapas {
  const passo = (de: number, ate: number) => Math.max(0, Math.round(ate - de))
  return {
    pagina: passo(0, m.html),
    arquivos: passo(m.html, m.codigo),
    preparar: passo(m.codigo, m.desenho),
    desenhar: passo(m.desenho, m.tela),
    dados: m.dados === null ? null : passo(m.tela, m.dados),
  }
}

/** A etapa que mais demorou, com a busca mais lenta quando foram os dados */
export function motivoDe(e: Etapas, buscas: Busca[], segundoPlano: boolean): string {
  if (segundoPlano) return "app ficou em segundo plano (tempo não confiável)"
  const [nome, ms] = (Object.entries(e) as [keyof Etapas, number | null][]).reduce((a, b) => ((b[1] ?? 0) > (a[1] ?? 0) ? b : a))
  const lenta = nome === "dados" ? [...buscas].sort((a, b) => b.ms - a.ms)[0] : undefined
  return `${NOMES[nome]}: ${ms ?? 0} ms${lenta ? ` (mais lenta: ${lenta.nome}, ${lenta.ms} ms)` : ""}`
}

/** Só o nome da tabela: os filtros da busca (que podem ter textos seus) ficam de fora */
export function nomeDaBusca(url: string): string | null {
  return url.match(/\/rest\/v1\/([^?#]+)/)?.[1] ?? null
}

/** Só a parte da tela, sem identificadores nem filtros: "/faturas/123?x=1" → "/faturas" */
export const telaDe = (caminho: string) => `/${caminho.split(/[?#]/)[0].split("/").filter(Boolean)[0] ?? ""}`

export function aparelhoDe(ua: string): string {
  if (/iPhone/i.test(ua)) return "iPhone"
  if (/iPad/i.test(ua)) return "iPad"
  if (/Android/i.test(ua)) return "Android"
  if (/Windows/i.test(ua)) return "Windows"
  if (/Macintosh/i.test(ua)) return "Mac"
  return "outro"
}
