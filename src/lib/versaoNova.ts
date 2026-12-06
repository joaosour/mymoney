// App aberto há tempo (ex.: no iPhone) e saiu uma versão nova: as partes que são baixadas só na
// hora (formulários, telas) mudaram de nome no servidor e o arquivo antigo não existe mais.
// Sem isto, abrir uma dessas partes derrubava o app (tela preta). Agora o app recarrega sozinho
// na versão nova (uma vez; se falhar de novo, mostra o aviso normal).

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

/** Ouve as falhas de carregamento que escapam (pré-carregamento do Vite, promessas soltas) */
export function vigiarVersaoNova() {
  window.addEventListener("vite:preloadError", (e) => {
    if (recarregarParaVersaoNova()) e.preventDefault()
  })
  window.addEventListener("unhandledrejection", (e) => {
    if (ehErroDeVersao(e.reason)) recarregarParaVersaoNova()
  })
}
