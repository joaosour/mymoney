// Service worker do MyMoney: só cuida das notificações (não guarda páginas em cache, para nunca
// mostrar uma versão velha do app).
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()))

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
