// Envia as notificações (push) dos lembretes que já chegaram na hora.
// Chamada a cada minuto pelo agendador do Supabase (supabase/agendar_lembretes.sql).
// ?teste=1 manda uma notificação de teste para todos os aparelhos (botão em Configurações).
//
// Variáveis na Vercel (Settings → Environment Variables):
//   VAPID_PRIVATE_KEY  (obrigatória — está no .env.local, gerada junto com a pública)
//   CRON_SECRET        (opcional — se definida, o agendador precisa mandar "Authorization: Bearer <segredo>")
//   VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (as mesmas do app)
import webpush from "web-push"

// Mesma chave pública de src/lib/vapid.ts (repetida aqui: a função roda sozinha na Vercel)
const VAPID_PUBLICA = "BPWmR_cfFwucwpzoYyxRsWwAVhCY3ZpBa03o8sqr7jpMcy9RVs1Wb2QB37mS4WyO0rEEH3oEHbG6RuRvphGwfhg"

type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string }
type Lembrete = { id: string; titulo: string; corpo: string | null; url: string | null; quando: string }

function supabase(caminho: string, init: RequestInit = {}) {
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const chave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_KEY
  if (!url || !chave) throw new Error("Supabase não configurado na Vercel")
  return fetch(`${url}/rest/v1/${caminho}`, {
    ...init,
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  })
}

/** Lê uma lista do Supabase (ou explica o erro, ex.: migração não rodada) */
async function lista<T>(r: Response): Promise<T[]> {
  const dados = (await r.json().catch(() => null)) as T[] | { message?: string } | null
  if (!r.ok || !Array.isArray(dados)) {
    const msg = (dados as { message?: string } | null)?.message ?? `Erro ${r.status}`
    throw new Error(/does not exist|schema cache/i.test(msg) ? "Rode no Supabase a migração 20261202000100_lembretes.sql" : msg)
  }
  return dados
}

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } })

async function enviarPara(inscricoes: Inscricao[], dados: { titulo: string; corpo: string; url: string; tag?: string }) {
  let ok = 0
  const mortas: string[] = []
  await Promise.all(
    inscricoes.map(async (i) => {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, JSON.stringify(dados), { TTL: 60 * 60 * 24 })
        ok++
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        // Aparelho que desinstalou ou tirou a permissão: inscrição não vale mais
        if (status === 404 || status === 410) mortas.push(i.id)
      }
    }),
  )
  if (mortas.length) await supabase(`push_inscricoes?id=in.(${mortas.join(",")})`, { method: "DELETE" })
  return { ok, mortas: mortas.length }
}

async function processar(req: Request) {
  const privada = process.env.VAPID_PRIVATE_KEY
  if (!privada) return json({ erro: "Falta a variável VAPID_PRIVATE_KEY na Vercel" }, 500)
  const endereco = new URL(req.url)
  // Identificação de quem envia: o endereço do app (https) ou um contato genérico
  const assunto = endereco.protocol === "https:" ? endereco.origin : "mailto:avisos@mymoney.app"
  try {
    webpush.setVapidDetails(assunto, process.env.VAPID_PUBLIC_KEY ?? VAPID_PUBLICA, privada)
  } catch (e) {
    return json({ erro: `Chaves VAPID inválidas: ${(e as Error).message}` }, 500)
  }
  const teste = endereco.searchParams.get("teste") === "1"
  if (!teste) {
    const segredo = process.env.CRON_SECRET
    if (segredo && req.headers.get("authorization") !== `Bearer ${segredo}`) return json({ erro: "não autorizado" }, 401)
  }
  try {
    const inscricoes = await lista<Inscricao>(await supabase("push_inscricoes?select=id,endpoint,p256dh,auth"))
    if (teste) {
      const r = await enviarPara(inscricoes, { titulo: "MyMoney", corpo: "Notificações funcionando ✓", url: "/", tag: "teste" })
      return json({ aparelhos: inscricoes.length, ...r })
    }
    const agora = new Date().toISOString()
    const lembretes = await lista<Lembrete>(
      await supabase(`lembretes?select=id,titulo,corpo,url,quando&enviado_em=is.null&quando=lte.${encodeURIComponent(agora)}&order=quando&limit=50`),
    )
    let enviados = 0
    for (const l of lembretes) {
      await enviarPara(inscricoes, { titulo: l.titulo, corpo: l.corpo ?? "", url: l.url ?? "/", tag: l.id })
      await supabase(`lembretes?id=eq.${l.id}`, { method: "PATCH", body: JSON.stringify({ enviado_em: new Date().toISOString() }) })
      enviados++
    }
    return json({ lembretes: enviados, aparelhos: inscricoes.length })
  } catch (e) {
    return json({ erro: (e as Error).message }, 500)
  }
}

export function GET(req: Request) {
  return processar(req)
}
export function POST(req: Request) {
  return processar(req)
}
