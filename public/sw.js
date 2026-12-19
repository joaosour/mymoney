// Service worker do MyMoney.
// 1) Abrir rápido: guarda a página e os arquivos do app no aparelho. Ao abrir, entrega na hora o
//    que está guardado e confere a versão nova por trás. A versão nova só passa a valer depois de
//    baixada inteira: até lá o app abre na anterior, sem esperar a rede. Quando fica pronta, avisa
//    o app (ver src/lib/versaoNova.ts) e entra na próxima abertura.
// 2) Notificações.
const PAGINA = "mm-pagina-v1"
const PREFIXO_ARQUIVOS = "mm-arquivos-"
// No servidor de desenvolvimento (porta 5173) não guarda nada: o código muda o tempo todo
const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(self.location.hostname) && self.location.port === "5173"

self.addEventListener("install", (e) => {
  self.skipWaiting()
  // Já deixa o app guardado na primeira vez (sem rede, instala mesmo assim e tenta de novo ao abrir)
  if (!LOCAL) e.waitUntil(atualizar().catch(() => undefined))
})
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()))

/** Nome do arquivo principal dentro da página: identifica a versão */
const versaoDe = (html) => (html.match(/assets\/index-([\w-]+)\.js/) || [])[1] || "0"
const paginaGuardada = async () => (await caches.open(PAGINA)).match("/index.html")

/** O nome do arquivo já diz a versão: os cabeçalhos do pedido (Vary) não importam para achar */
const ACHAR = { ignoreVary: true }
/** Servidor que devolve a página no lugar de um arquivo que não existe mais: não serve */
const arquivoBom = (r) => r.ok && !(r.headers.get("content-type") || "").includes("text/html")

let geracao = null
/** Cada versão guarda os arquivos numa gaveta própria; a anterior fica até a próxima troca */
async function gavetaAtual() {
  if (geracao) return geracao
  const guardada = await paginaGuardada()
  geracao = PREFIXO_ARQUIVOS + versaoDe(guardada ? await guardada.text() : "")
  return geracao
}

/** Um tropeço da rede não derruba a atualização inteira: tenta o arquivo até 3 vezes */
async function buscarArquivo(url) {
  for (let vez = 1; ; vez++) {
    try {
      const r = await fetch(url)
      if (arquivoBom(r)) return r
      throw new Error(`não baixou ${url}`)
    } catch (e) {
      if (vez === 3) throw e
      await new Promise((ok) => setTimeout(ok, vez * 800))
    }
  }
}

/** Baixa para a gaveta da versão os arquivos que ainda não estão no aparelho (falha se faltar algum) */
async function baixarVersao(versao) {
  const resposta = await fetch("/arquivos.json", { cache: "no-store" })
  if (!resposta.ok) throw new Error("lista de arquivos indisponível")
  const lista = await resposta.json()
  // Saiu outra publicação entre a página e a lista: deixa para a próxima conferência
  if (lista.versao !== versao) throw new Error("lista de outra versão")
  const gaveta = await caches.open(PREFIXO_ARQUIVOS + versao)
  const fila = [...lista.arquivos]
  const baixar = async () => {
    for (let url = fila.shift(); url; url = fila.shift()) {
      if (await gaveta.match(url, ACHAR)) continue
      const arquivo = (await caches.match(url, ACHAR)) || (await buscarArquivo(url))
      await gaveta.put(url, arquivo)
    }
  }
  // Poucos por vez: não disputa a rede com os dados que o app está buscando
  await Promise.all([baixar(), baixar(), baixar()])
}

let atualizando = null
/** Confere a versão no servidor; se mudou, baixa tudo e só então troca. Avisa o app qual está pronta. */
function atualizar() {
  atualizando ??= conferirServidor().finally(() => (atualizando = null))
  return atualizando
}
async function conferirServidor() {
  const guardada = await paginaGuardada()
  const atual = guardada ? versaoDe(await guardada.text()) : null
  const resposta = await fetch("/index.html", { cache: "no-store" })
  if (!resposta.ok) throw new Error("o servidor não respondeu")
  const nova = versaoDe(await resposta.clone().text())
  await baixarVersao(nova)
  if (nova !== atual) {
    await (await caches.open(PAGINA)).put("/index.html", resposta)
    geracao = PREFIXO_ARQUIVOS + nova
    const anterior = PREFIXO_ARQUIVOS + atual
    const nomes = await caches.keys()
    await Promise.all(nomes.filter((n) => n.startsWith(PREFIXO_ARQUIVOS) && n !== geracao && n !== anterior).map((n) => caches.delete(n)))
  }
  const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
  for (const j of janelas) j.postMessage({ tipo: "versao-pronta", versao: nova })
  return nova
}

async function pagina(evento) {
  const guardada = await paginaGuardada()
  evento.waitUntil(atualizar().catch(() => undefined))
  return guardada || fetch("/index.html", { cache: "no-store" })
}

// O app voltou para a frente sem recarregar: pede para conferir
self.addEventListener("message", (e) => {
  if (LOCAL || !e.data || e.data.tipo !== "conferir-versao") return
  // Pedido pelo botão "Atualizar agora": responde se deu certo ou o que faltou
  const responder = (r) => e.ports[0] && e.ports[0].postMessage(r)
  e.waitUntil(
    atualizar().then(
      (versao) => responder({ versao }),
      (erro) => responder({ erro: String((erro && erro.message) || erro) }),
    ),
  )
})

async function arquivo(pedido) {
  const gaveta = await caches.open(await gavetaAtual())
  const aqui = await gaveta.match(pedido, ACHAR)
  if (aqui) return aqui
  // Arquivo que não mudou de uma versão para a outra: aproveita o da gaveta anterior
  const outra = await caches.match(pedido, ACHAR)
  if (outra) {
    gaveta.put(pedido, outra.clone()).catch(() => undefined)
    return outra
  }
  const resposta = await fetch(pedido)
  if (arquivoBom(resposta)) gaveta.put(pedido, resposta.clone()).catch(() => undefined)
  return resposta
}

self.addEventListener("fetch", (e) => {
  if (LOCAL || e.request.method !== "GET") return
  const url = new URL(e.request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return
  if (e.request.mode === "navigate") e.respondWith(pagina(e).catch(() => fetch(e.request)))
  else if (url.pathname.startsWith("/assets/")) e.respondWith(arquivo(e.request).catch(() => fetch(e.request)))
})

// Chegou uma notificação: mostra no aparelho
self.addEventListener("push", (e) => {
  let dados = {}
  try {
    dados = e.data ? e.data.json() : {}
  } catch {
    dados = { corpo: e.data ? e.data.text() : "" }
  }
  const titulo = dados.titulo || "MyMoney"
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.corpo || "",
      icon: "/icone-192.png",
      badge: "/icone-192.png",
      tag: dados.tag || undefined,
      data: { url: dados.url || "/" },
    }),
  )
})

// Tocou na notificação: abre o app na tela do lembrete
self.addEventListener("notificationclick", (e) => {
  e.notification.close()
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if ("focus" in j) {
          j.navigate(url)
          return j.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
