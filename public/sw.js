// Service worker do MyMoney.
// 1) Abrir rápido: guarda a página e os arquivos do app no aparelho. Ao abrir, entrega na hora o
//    que está guardado e confere a versão nova por trás; o app troca para ela sozinho (ver
//    src/lib/versaoNova.ts). Os arquivos têm o nome trocado a cada versão, então nunca ficam velhos.
// 2) Notificações.
const PAGINA = "mm-pagina-v1"
const PREFIXO_ARQUIVOS = "mm-arquivos-"
// No servidor de desenvolvimento (porta 5173) não guarda nada: o código muda o tempo todo
const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(self.location.hostname) && self.location.port === "5173"

self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()))

/** Nome do arquivo principal dentro da página: identifica a versão */
const versaoDe = (html) => (html.match(/assets\/index-([\w-]+)\.js/) || [])[1] || "0"

let geracao = null
/** Cada versão guarda os arquivos numa gaveta própria; a anterior fica até a próxima troca */
async function gavetaAtual() {
  if (geracao) return geracao
  const guardada = await (await caches.open(PAGINA)).match("/index.html")
  geracao = PREFIXO_ARQUIVOS + versaoDe(guardada ? await guardada.text() : "")
  return geracao
}

/** Busca a página no servidor e guarda; ao mudar de versão, joga fora as gavetas antigas */
async function atualizarPagina(velha) {
  const resposta = await fetch("/index.html", { cache: "no-store" })
  if (!resposta.ok) return resposta
  const nova = await resposta.clone().text()
  await (await caches.open(PAGINA)).put("/index.html", resposta.clone())
  if (velha !== nova) {
    const anterior = PREFIXO_ARQUIVOS + versaoDe(velha || "")
    geracao = PREFIXO_ARQUIVOS + versaoDe(nova)
    const nomes = await caches.keys()
    await Promise.all(nomes.filter((n) => n.startsWith(PREFIXO_ARQUIVOS) && n !== geracao && n !== anterior).map((n) => caches.delete(n)))
  }
  return resposta
}

async function pagina(evento) {
  const guardada = await (await caches.open(PAGINA)).match("/index.html")
  // O texto da guardada é lido antes de entregá-la (depois de entregue, não dá mais para ler)
  const atualizando = atualizarPagina(guardada ? await guardada.clone().text() : null)
  if (!guardada) return atualizando
  // Entrega a guardada agora e deixa a conferência terminar por trás
  evento.waitUntil(atualizando.catch(() => undefined))
  return guardada
}

async function arquivo(pedido) {
  const gaveta = await caches.open(await gavetaAtual())
  const aqui = await gaveta.match(pedido)
  if (aqui) return aqui
  // Arquivo que não mudou de uma versão para a outra: aproveita o da gaveta anterior
  const outra = await caches.match(pedido)
  if (outra) {
    gaveta.put(pedido, outra.clone()).catch(() => undefined)
    return outra
  }
  const resposta = await fetch(pedido)
  if (resposta.ok) gaveta.put(pedido, resposta.clone()).catch(() => undefined)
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
