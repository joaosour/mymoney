// Assistente: ponte entre o app e a IA (planos gratuitos). Existe para a chave da IA não ficar no
// navegador. Só atende o dono logado: quem confere o login é o banco, com o token de quem chamou.
//   - corpo em áudio (Content-Type audio/*)        → { texto }     (transcrição)
//   - corpo em imagem (Content-Type image/*)       → { itens }     (print do extrato ou de notificações do banco)
//   - corpo JSON { mensagens, ferramentas, ultima } → { mensagem }  (resposta ou consultas pedidas)
// Não lê dados do banco e não guarda nada: as consultas são feitas no aparelho (src/lib/assistente).
//
// Variáveis na Vercel (Settings → Environment Variables), um serviço basta; com os dois, um cobre o outro:
//   Cloudflare Workers AI: CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN
//   Groq: GROQ_API_KEY
// Os dois são gratuitos e não usam o conteúdo para treinar IA (o plano grátis do Gemini usa: por isso ficou de fora).

type Tentativa = { servico: string; pedir: () => Promise<Response> }
/** Tolera o que costuma vir junto ao copiar: espaços, quebras de linha, aspas e o próprio "NOME=" */
const variavel = (nome: string) => process.env[nome]?.replace(/[\s"']/g, "").replace(new RegExp(`^${nome}=`), "") || null
const naCloudflare = () => {
  const conta = variavel("CLOUDFLARE_ACCOUNT_ID")
  const token = variavel("CLOUDFLARE_API_TOKEN")
  return conta && token ? { base: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(conta)}/ai`, token } : null
}
const GROQ = "https://api.groq.com/openai/v1"

/** Cota única por dia para todos. O nível de raciocínio é opcional: se ela recusar, vai sem ele */
const MODELOS_CLOUDFLARE = [
  // No "low" ela embaralhava valores que tinham vindo certos da consulta
  { id: "@cf/openai/gpt-oss-120b", extra: { reasoning_effort: "medium" } },
  { id: "@cf/openai/gpt-oss-120b", extra: {} },
  { id: "@cf/openai/gpt-oss-20b", extra: {} },
]
/** Na Groq cada modelo tem a sua cota: quando a de um acaba, tenta o seguinte */
const MODELOS_GROQ = [
  { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low", include_reasoning: false } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low", include_reasoning: false } },
]
const AUDIO_GROQ = ["whisper-large-v3-turbo", "whisper-large-v3"]
const CONTEXTO_AUDIO = "Pergunta sobre finanças: fatura, Nubank, Mercado Pago, Pix, iPhone, Brick, lucro, saldo, contas previstas."
/** A Vercel aceita até 4,5 MB por chamada; 2 minutos de áudio ficam bem abaixo */
const MAX_AUDIO = 4_000_000
/** O app já manda a imagem reduzida (uns 200 KB) */
const MAX_IMAGEM = 4_000_000
const MAX_TEXTO = 120_000
/** Leem imagem. A primeira gasta bem menos da cota; a outra cobre quando ela falha */
const MODELOS_IMAGEM = [
  { id: "@cf/google/gemma-4-26b-a4b-it", extra: { chat_template_kwargs: { enable_thinking: false } } },
  { id: "@cf/mistralai/mistral-small-3.1-24b-instruct", extra: {} },
]
// Só copiar o que está escrito: data, sinal e repetidos são calculados no app (src/lib/extrato/imagem.ts)
const LER_EXTRATO = `Você lê prints do extrato de um banco brasileiro, ou de notificações do app do banco no celular, e devolve só JSON, sem explicação.
Formato: {"itens":[{"dia":"","hora":"","nome":"","meio":"","valor":"","entrada":false,"notificacao":false,"frase":""}]}
Um item por movimentação, na ordem da tela, de cima para baixo.
- dia: o título de data que está ACIMA do item na imagem, copiado como aparece (ex.: "Hoje", "Ontem", "19 de dezembro"). Se os primeiros itens não têm título de data acima deles, use "" neles. Nunca invente.
- hora: "HH:MM" da movimentação, ou "". Não use o relógio do topo do celular.
- nome: quem recebeu ou pagou, ou a descrição, copiado como aparece.
- meio: o texto menor do item sem a hora (ex.: "Pix", "Débito", "Transferência recebida"), ou "".
- valor: copiado como aparece, com os centavos e com o sinal + ou - se ele estiver escrito (ex.: "R$ 1.234,56", "+ R$ 50,00"). Nunca invente o sinal.
- entrada: true só se o valor tem sinal +, está em verde ou o texto diz "recebido". Valor branco, preto ou cinza sem sinal é dinheiro que saiu: false, mesmo que seja Pix.
- notificacao: true se o item é uma notificação do celular (cartão com o ícone do app, um título, uma frase e o horário no canto); false se é linha do extrato.
Nas notificações, um item por notificação, e muda só isto:
- dia: "", a não ser que o horário da própria notificação traga o dia (ex.: "Ontem, 17:00" → "Ontem"). Não use a data nem o relógio da tela de bloqueio.
- hora: o horário no canto da notificação, copiado como aparece (ex.: "17:00", "agora", "há 5 min").
- frase: o texto da notificação embaixo do título, inteiro, copiado como aparece. Nas linhas de extrato, "".
- nome: só a pessoa ou a loja que está na frase, sem CPF, CNPJ nem número de cartão.
- valor: o valor que está na frase (ex.: "R$ 45,90"). Nunca deixe vazio se a frase tem um valor.
- meio: o título da notificação (ex.: "Transferência recebida", "Compra no crédito aprovada").
- Só entram notificações de dinheiro que já entrou ou saiu. Ignore as de outros apps, propaganda, fatura, limite, cobrança, agendamento e compra recusada.
Ignore saldo, botões, busca e itens cortados sem nome ou sem valor. Se não for extrato nem notificação do banco, devolva {"itens":[]}.`
const texto = { type: "string" }
const FORMATO_EXTRATO = {
  type: "object",
  properties: {
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: { dia: texto, hora: texto, nome: texto, meio: texto, valor: texto, entrada: { type: "boolean" }, notificacao: { type: "boolean" }, frase: texto },
        required: ["dia", "hora", "nome", "meio", "valor", "entrada", "notificacao", "frase"],
      },
    },
  },
  required: ["itens"],
}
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

/** A Cloudflare responde 404 (código 7003) quando o Account ID não existe. Diz o que conferir, sem mostrar o valor */
function erroDaConta() {
  const conta = variavel("CLOUDFLARE_ACCOUNT_ID") ?? ""
  const dica = /^[0-9a-f]{32}$/i.test(conta)
    ? "o formato está certo, mas a Cloudflare não reconhece essa conta. Copie de novo"
    : /^[0-9a-f]{32}$/i.test(variavel("CLOUDFLARE_API_TOKEN") ?? "")
      ? "ele está trocado com o CLOUDFLARE_API_TOKEN. Inverta os dois"
      : `ele tem ${conta.length} caracteres, e o certo são 32, só com números e letras de A a F`
  return `O CLOUDFLARE_ACCOUNT_ID na Vercel não está certo: ${dica}. Depois de corrigir, faça o Redeploy.`
}

/** Tenta um por um até algum responder */
async function comReserva(tentativas: Tentativa[]): Promise<{ ok: Response } | { erro: Response }> {
  let semCota = false
  let contaErrada = false
  let motivo = ""
  const chaveRuim = new Set<string>()
  for (const { servico, pedir } of tentativas) {
    if (chaveRuim.has(servico)) continue
    let r: Response
    try {
      r = await pedir()
    } catch (e) {
      motivo = `${servico}: ${(e as Error).name === "TimeoutError" ? "demorou demais" : "sem conexão"}`
      console.error(motivo)
      continue
    }
    if (r.ok) return { ok: r }
    if (r.status === 429 || r.status === 413) semCota = true
    if (r.status === 401 || r.status === 403) chaveRuim.add(servico)
    const detalhe = (await r.text().catch(() => "")).slice(0, 300)
    // Só o motivo, nunca a pergunta
    const codigo = detalhe.match(/"code":\s*"?([\w.-]+)/)?.[1] ?? ""
    motivo = `${servico}: erro ${r.status}${codigo ? `, código ${codigo}` : ""}`
    console.error(motivo)
    if (servico === "Cloudflare" && r.status === 404 && codigo === "7003") {
      contaErrada = true
      chaveRuim.add(servico)
    }
  }
  return {
    erro: semCota
      ? json({ erro: "O limite gratuito da IA foi atingido. Espere um minuto e tente de novo; se continuar, o limite do dia acabou e volta amanhã." }, 429)
      : contaErrada
        ? json({ erro: erroDaConta() }, 500)
        : chaveRuim.size
        ? json({ erro: `A chave da IA (${[...chaveRuim].join(" e ")}) não foi aceita. Confira na Vercel.` }, 500)
        : json({ erro: `A IA não respondeu agora${motivo ? ` (${motivo})` : ""}. Tente de novo em instantes.` }, 502),
  }
}

const enviar = (url: string, token: string, corpo: unknown) => () =>
  fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20_000) })

async function transcrever(req: Request, tipo: string) {
  const audio = await req.arrayBuffer()
  if (!audio.byteLength) return json({ erro: "O áudio chegou vazio. Grave de novo." }, 400)
  if (audio.byteLength > MAX_AUDIO) return json({ erro: "Áudio longo demais. Grave até 2 minutos." }, 413)
  const cf = naCloudflare()
  const groq = variavel("GROQ_API_KEY")
  const tentativas: Tentativa[] = []
  if (cf)
    tentativas.push({
      servico: "Cloudflare",
      pedir: enviar(`${cf.base}/run/@cf/openai/whisper-large-v3-turbo`, cf.token, { audio: Buffer.from(audio).toString("base64"), language: "pt", initial_prompt: CONTEXTO_AUDIO, vad_filter: true }),
    })
  if (groq)
    for (const modelo of AUDIO_GROQ)
      tentativas.push({
        servico: "Groq",
        pedir: () => {
          const f = new FormData()
          f.append("file", new Blob([audio], { type: tipo }), `audio.${EXTENSOES.find(([re]) => re.test(tipo))?.[1] ?? "webm"}`)
          f.append("model", modelo)
          f.append("language", "pt")
          f.append("temperature", "0")
          f.append("prompt", CONTEXTO_AUDIO)
          return fetch(`${GROQ}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${groq}` }, body: f, signal: AbortSignal.timeout(20_000) })
        },
      })
  const r = await comReserva(tentativas)
  if ("erro" in r) return r.erro
  const d = (await r.ok.json()) as { text?: string; result?: { text?: string } }
  return json({ texto: d.result?.text ?? d.text ?? "" })
}

function itensDaResposta(conteudo: unknown): unknown[] | null {
  try {
    const d = (typeof conteudo === "string" ? JSON.parse(conteudo.replace(/^\s*```\w*|```\s*$/g, "")) : conteudo) as { itens?: unknown } | null
    return Array.isArray(d?.itens) ? d.itens : null
  } catch {
    return null
  }
}

async function lerExtrato(req: Request, tipo: string) {
  const imagem = await req.arrayBuffer()
  if (!imagem.byteLength) return json({ erro: "A imagem chegou vazia. Tente de novo." }, 400)
  if (imagem.byteLength > MAX_IMAGEM) return json({ erro: "Imagem grande demais. Mande um print de cada vez." }, 413)
  const cf = naCloudflare()
  if (!cf) return json({ erro: "Para ler imagens, coloque CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN na Vercel e publique de novo." }, 503)
  const url = `data:${tipo.split(";")[0]};base64,${Buffer.from(imagem).toString("base64")}`
  const messages = [{ role: "user", content: [{ type: "text", text: LER_EXTRATO }, { type: "image_url", image_url: { url } }] }]
  let erro = json({ erro: "Não consegui ler esta imagem. Tente um print mais nítido." }, 502)
  for (const m of MODELOS_IMAGEM) {
    const corpo = { model: m.id, messages, temperature: 0, max_tokens: 4000, response_format: { type: "json_schema", json_schema: { name: "extrato", schema: FORMATO_EXTRATO } }, ...m.extra }
    const r = await comReserva([{ servico: "Cloudflare", pedir: enviar(`${cf.base}/v1/chat/completions`, cf.token, corpo) }])
    if ("erro" in r) {
      erro = r.erro
      continue
    }
    const d = (await r.ok.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null
    const itens = itensDaResposta(d?.choices?.[0]?.message?.content)
    if (itens) return json({ itens })
  }
  return erro
}

async function conversar(req: Request) {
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
  const pedido = { messages: d.mensagens, ...(comFerramentas ? { tools: d.ferramentas, tool_choice: d.ultima ? "none" : "auto" } : {}), temperature: 0.2 }
  const cf = naCloudflare()
  const groq = variavel("GROQ_API_KEY")
  const r = await comReserva([
    ...(cf ? MODELOS_CLOUDFLARE.map((m) => ({ servico: "Cloudflare", pedir: enviar(`${cf.base}/v1/chat/completions`, cf.token, { model: m.id, ...pedido, max_tokens: 2000, ...m.extra }) })) : []),
    ...(groq ? MODELOS_GROQ.map((m) => ({ servico: "Groq", pedir: enviar(`${GROQ}/chat/completions`, groq, { model: m.id, ...pedido, max_completion_tokens: 1200, ...m.extra }) })) : []),
  ])
  if ("erro" in r) return r.erro
  const resposta = (await r.ok.json()) as { choices?: { message?: { content?: string | null; tool_calls?: unknown[] } }[] }
  const m = resposta.choices?.[0]?.message
  return json({ mensagem: { content: m?.content ?? null, tool_calls: m?.tool_calls } })
}

export async function POST(req: Request) {
  const login = await conferirLogin(req)
  if (login === "recusado") return json({ erro: "Entre no app para continuar" }, 401)
  if (login === "fora do ar") return json({ erro: "Não foi possível conferir o login agora. Tente de novo." }, 503)
  if (!naCloudflare() && !variavel("GROQ_API_KEY")) return json({ erro: "Falta ligar a IA: coloque CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN na Vercel e publique de novo." }, 503)
  const tipo = req.headers.get("content-type") ?? ""
  if (tipo.startsWith("image/")) return lerExtrato(req, tipo)
  return tipo.startsWith("audio/") ? transcrever(req, tipo) : conversar(req)
}
