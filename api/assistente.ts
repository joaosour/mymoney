// Assistente: ponte entre o app e a IA (Groq, plano gratuito). Existe para a chave da IA não ficar no
// navegador. Só atende o dono logado: quem confere o login é o banco, com o token de quem chamou.
//   - corpo em áudio (Content-Type audio/*)        → { texto }     (transcrição)
//   - corpo JSON { mensagens, ferramentas, ultima } → { mensagem }  (resposta ou consultas pedidas)
// Não lê dados do banco e não guarda nada: as consultas são feitas no aparelho (src/lib/assistente).
//
// Variável na Vercel (Settings → Environment Variables): GROQ_API_KEY

const GROQ = "https://api.groq.com/openai/v1"
/** No plano gratuito cada modelo tem a sua cota: quando a de um acaba, tenta o seguinte */
const MODELOS = [
  { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low", include_reasoning: false } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low", include_reasoning: false } },
]
const MODELOS_AUDIO = ["whisper-large-v3-turbo", "whisper-large-v3"]
/** A Vercel aceita até 4,5 MB por chamada; 2 minutos de áudio ficam bem abaixo */
const MAX_AUDIO = 4_000_000
const MAX_TEXTO = 120_000
const EXTENSOES: [RegExp, string][] = [
  [/mp4|m4a|aac/, "m4a"],
  [/ogg/, "ogg"],
  [/mpeg|mp3/, "mp3"],
  [/wav/, "wav"],
]

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })

/** "dono" só quando o banco aceita o token (ele confere também se a sessão não foi encerrada) */
async function conferirLogin(req: Request): Promise<"dono" | "recusado" | "fora do ar"> {
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+\.\S+\.\S+)$/)?.[1]
  if (!token) return "recusado"
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const chave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_KEY
  if (!url || !chave) return "fora do ar"
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/rest/v1/configuracoes?select=chave&limit=1`, { headers: { apikey: chave, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) })
    if (r.ok) return "dono"
    return r.status === 401 || r.status === 403 ? "recusado" : "fora do ar"
  } catch {
    return "fora do ar"
  }
}

/** Tenta cada modelo até um responder */
async function comReserva(tentativas: (() => Promise<Response>)[]): Promise<{ ok: Response } | { erro: Response }> {
  let semCota = false
  for (const tentar of tentativas) {
    let r: Response
    try {
      r = await tentar()
    } catch {
      continue
    }
    if (r.ok) return { ok: r }
    if (r.status === 429 || r.status === 413) semCota = true
    const detalhe = (await r.text().catch(() => "")).slice(0, 300)
    // Só o motivo, nunca a pergunta
    console.error("Groq", r.status, detalhe.match(/"code":\s*"([^"]+)"/)?.[1] ?? "")
    if (r.status === 401) return { erro: json({ erro: "A chave da IA (GROQ_API_KEY) não é válida. Confira na Vercel." }, 500) }
  }
  return {
    erro: semCota
      ? json({ erro: "O limite gratuito da IA foi atingido. Espere um minuto e tente de novo; se continuar, o limite do dia acabou e volta amanhã." }, 429)
      : json({ erro: "A IA não respondeu agora. Tente de novo em instantes." }, 502),
  }
}

async function transcrever(req: Request, tipo: string, chave: string) {
  const audio = await req.arrayBuffer()
  if (!audio.byteLength) return json({ erro: "O áudio chegou vazio. Grave de novo." }, 400)
  if (audio.byteLength > MAX_AUDIO) return json({ erro: "Áudio longo demais. Grave até 2 minutos." }, 413)
  const r = await comReserva(
    MODELOS_AUDIO.map((modelo) => () => {
      const f = new FormData()
      f.append("file", new Blob([audio], { type: tipo }), `audio.${EXTENSOES.find(([re]) => re.test(tipo))?.[1] ?? "webm"}`)
      f.append("model", modelo)
      f.append("language", "pt")
      f.append("temperature", "0")
      f.append("prompt", "Pergunta sobre finanças: fatura, Nubank, Mercado Pago, Pix, iPhone, Brick, lucro, saldo, contas previstas.")
      return fetch(`${GROQ}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${chave}` }, body: f, signal: AbortSignal.timeout(20_000) })
    }),
  )
  if ("erro" in r) return r.erro
  const d = (await r.ok.json()) as { text?: string }
  return json({ texto: d.text ?? "" })
}

async function conversar(req: Request, chave: string) {
  const corpo = await req.text()
  if (corpo.length > MAX_TEXTO) return json({ erro: "Conversa longa demais. Toque em Limpar e pergunte de novo." }, 413)
  let d: { mensagens?: unknown; ferramentas?: unknown; ultima?: boolean }
  try {
    d = JSON.parse(corpo) as typeof d
  } catch {
    return json({ erro: "Pedido inválido" }, 400)
  }
  if (!Array.isArray(d?.mensagens) || !d.mensagens.length) return json({ erro: "Pedido inválido" }, 400)
  const comFerramentas = Array.isArray(d.ferramentas) && d.ferramentas.length > 0
  const r = await comReserva(
    MODELOS.map(
      (m) => () =>
        fetch(`${GROQ}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: m.id, messages: d.mensagens, ...(comFerramentas ? { tools: d.ferramentas, tool_choice: d.ultima ? "none" : "auto" } : {}), temperature: 0.2, max_completion_tokens: 1200, ...m.extra }),
          signal: AbortSignal.timeout(20_000),
        }),
    ),
  )
  if ("erro" in r) return r.erro
  const resposta = (await r.ok.json()) as { choices?: { message?: { content?: string | null; tool_calls?: unknown[] } }[] }
  const m = resposta.choices?.[0]?.message
  return json({ mensagem: { content: m?.content ?? null, tool_calls: m?.tool_calls } })
}

export async function POST(req: Request) {
  const login = await conferirLogin(req)
  if (login === "recusado") return json({ erro: "Entre no app para continuar" }, 401)
  if (login === "fora do ar") return json({ erro: "Não foi possível conferir o login agora. Tente de novo." }, 503)
  const chave = process.env.GROQ_API_KEY?.trim()
  if (!chave) return json({ erro: "Falta ligar a IA: coloque a chave GROQ_API_KEY na Vercel e publique de novo." }, 503)
  const tipo = req.headers.get("content-type") ?? ""
  return tipo.startsWith("audio/") ? transcrever(req, tipo, chave) : conversar(req, chave)
}
