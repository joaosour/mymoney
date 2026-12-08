// App aberto há tempo (ex.: no iPhone) e saiu uma versão nova: as partes que são baixadas só na
// hora (formulários, telas) mudaram de nome no servidor e o arquivo antigo não existe mais.
// Sem isto, abrir uma dessas partes derrubava o app (tela preta). Agora o app recarrega sozinho
// na versão nova (uma vez; se falhar de novo, mostra o aviso normal).

import { toast } from "sonner"

const CHAVE = "mymoney:recarregou-versao"

/** O erro é de "parte do app não encontrada" (versão antiga)? */
export function ehErroDeVersao(e: unknown) {
  const msg = String((e as Error)?.message ?? e ?? "")
  return /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch dynamically|ChunkLoadError|Unable to preload CSS/i.test(msg)
}

/** Recarrega para pegar a versão nova; devolve false se já tentou há pouco (evita ficar em ciclo) */
export function recarregarParaVersaoNova() {
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) ?? 0)
    if (Date.now() - ultima < 30_000) return false
    sessionStorage.setItem(CHAVE, String(Date.now()))
  } catch {
    /* sem armazenamento: recarrega mesmo assim */
  }
  window.location.reload()
  return true
}

const principalDe = (html: string) => html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null
let avisou = false

/**
 * O app abre do que está guardado no aparelho (rápido), então pode abrir numa versão anterior.
 * Aqui ele confere a página no servidor: se saiu versão nova, troca para ela — sozinho
 * se o app acabou de abrir e ninguém está digitando; senão, com um aviso para tocar.
 */
async function conferirVersao() {
  const atual = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.getAttribute("src")
  if (!atual) return
  try {
    const resposta = await fetch("/index.html", { cache: "no-store" })
    if (!resposta.ok) return
    const nova = principalDe(await resposta.text())
    if (!nova || atual.endsWith(nova)) return
    // A esta altura o service worker já guardou a página nova (ele confere assim que o app abre):
    // recarregar abre nela
    const ocupado = !!document.querySelector('[role="dialog"]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")
    if (performance.now() < 10_000 && !ocupado && recarregarParaVersaoNova()) return
    if (avisou) return
    avisou = true
    toast("Saiu uma versão nova do app", { duration: Infinity, action: { label: "Atualizar", onClick: () => window.location.reload() } })
  } catch {
    /* sem rede: segue na versão que abriu */
  }
}

/** Ouve as falhas de carregamento que escapam (pré-carregamento do Vite, promessas soltas) */
export function vigiarVersaoNova() {
  window.addEventListener("vite:preloadError", (e) => {
    if (recarregarParaVersaoNova()) e.preventDefault()
  })
  window.addEventListener("unhandledrejection", (e) => {
    if (ehErroDeVersao(e.reason)) recarregarParaVersaoNova()
  })
  if (!import.meta.env.PROD) return
  // Ao abrir e sempre que o app volta para a frente (no máximo uma conferência por minuto)
  let ultima = 0
  const conferir = () => {
    if (document.visibilityState !== "visible" || Date.now() - ultima < 60_000) return
    ultima = Date.now()
    void conferirVersao()
  }
  conferir()
  document.addEventListener("visibilitychange", conferir)
}
