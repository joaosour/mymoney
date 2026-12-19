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

/** Versão que está aberta (o nome do arquivo principal; o mesmo que o service worker usa) */
export const versaoAberta = () =>
  document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src.match(/assets\/index-([\w-]+)\.js/)?.[1] ?? null
let avisada: string | null = null

/** Pede ao service worker para baixar a versão do servidor agora; true = há uma nova pronta para abrir */
export async function buscarVersaoNova(): Promise<boolean> {
  const sw = navigator.serviceWorker?.controller
  // Sem service worker o app vem sempre da rede: basta recarregar
  if (!sw) return true
  const aberta = versaoAberta()
  avisada = null
  const r = await new Promise<{ versao?: string; erro?: string }>((ok) => {
    const canal = new MessageChannel()
    const limite = setTimeout(() => ok({ erro: "demorou demais" }), 90_000)
    canal.port1.onmessage = (e) => {
      clearTimeout(limite)
      ok(e.data as { versao?: string; erro?: string })
    }
    sw.postMessage({ tipo: "conferir-versao" }, [canal.port2])
  })
  if (r.erro) throw new Error(r.erro)
  return !!r.versao && r.versao !== aberta
}

/** Último recurso: esquece os arquivos guardados (não os seus dados) e abre direto do servidor */
export async function baixarTudoDeNovo() {
  const r = await fetch("/index.html", { cache: "no-store" }).catch(() => null)
  if (!r?.ok) throw new Error("Sem resposta do servidor")
  for (const nome of await caches.keys()) if (nome.startsWith("mm-")) await caches.delete(nome)
  window.location.reload()
}

/**
 * O app abre do que está guardado no aparelho (na hora), então pode abrir numa versão anterior.
 * O service worker baixa a nova inteira por trás e avisa aqui: ela entra na próxima abertura, ou
 * já, se tocar em Atualizar. Nunca recarrega sozinho: isso fazia o app abrir duas vezes.
 */
function aoFicarPronta(versao: string) {
  const aberta = versaoAberta()
  if (!aberta || aberta === versao || avisada === versao) return
  avisada = versao
  toast("Versão nova pronta", {
    id: "versao-nova",
    description: "Entra sozinha na próxima vez que abrir o app.",
    duration: 15_000,
    action: { label: "Atualizar", onClick: () => window.location.reload() },
  })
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
  if (!("serviceWorker" in navigator)) return
  navigator.serviceWorker.addEventListener("message", (e) => {
    const d = e.data as { tipo?: string; versao?: string } | null
    if (d?.tipo === "versao-pronta" && d.versao) aoFicarPronta(d.versao)
  })
  navigator.serviceWorker.startMessages()
  // Ao abrir, o service worker já confere sozinho. Aqui, quando o app volta para a frente
  let ultima = Date.now()
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - ultima < 60_000) return
    ultima = Date.now()
    navigator.serviceWorker.controller?.postMessage({ tipo: "conferir-versao" })
  })
}
