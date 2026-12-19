// A conversa com a IA: manda a pergunta, faz no aparelho as consultas que ela pedir e devolve a
// resposta. A chave da IA fica no servidor (api/assistente.ts), que só atende quem está logado.
import { FERRAMENTAS, consultar, instrucoes, type Base } from "@/lib/assistente/consultas"
import { SemLogin, buscarComLogin } from "@/lib/login"

export type Fala = {
  id: string
  de: "eu" | "ia"
  texto: string
  audio?: boolean
  erro?: boolean
  /** Conta um lançamento ("gastei 45 no mercado"), em vez de perguntar. `hoje`: o dia em que foi dito. `salvos` de `total`: já lançados */
  lancar?: { hoje: string; salvos?: number; total?: number }
}

type Chamada = { id: string; type: "function"; function: { name: string; arguments: string } }
type Mensagem = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: Chamada[]; tool_call_id?: string }

/** Idas e vindas por pergunta: evita a IA ficar consultando sem parar */
const MAX_RODADAS = 6
/** Falas anteriores que vão junto, para entender "e no mês passado?" */
const MEMORIA = 8
const ESPERA = 45_000

export const NOMES_CONSULTA: Record<string, string> = {
  lancamentos: "Olhando os lançamentos",
  contas_previstas: "Vendo as contas previstas",
  saldos: "Conferindo os saldos",
  faturas: "Vendo as faturas",
  fixos_e_parcelas: "Vendo contas fixas e parcelas",
  brick_resultado: "Vendo o resultado do Brick",
  brick_aparelhos: "Procurando os aparelhos",
  brick_pedidos_e_interessados: "Vendo o Brick",
  calcular: "Fazendo a conta",
}

async function servidor<T>(init: RequestInit, sinal?: AbortSignal): Promise<T> {
  const c = new AbortController()
  const parar = () => c.abort()
  let demorou = false
  const relogio = setTimeout(() => {
    demorou = true
    c.abort()
  }, ESPERA)
  sinal?.addEventListener("abort", parar)
  let r: Response
  let d: (T & { erro?: string }) | null
  try {
    sinal?.throwIfAborted()
    r = await buscarComLogin("/api/assistente", { method: "POST", ...init, signal: c.signal })
    d = (await r.json().catch(() => null)) as typeof d
    sinal?.throwIfAborted()
  } catch (e) {
    if (sinal?.aborted) throw e
    if (e instanceof SemLogin) throw new Error("Sua sessão acabou. Entre de novo no app.", { cause: e })
    throw new Error(demorou ? "Demorou demais para responder. Tente de novo." : "Sem conexão. Confira a internet e tente de novo.", { cause: e })
  } finally {
    clearTimeout(relogio)
    sinal?.removeEventListener("abort", parar)
  }
  if (!r.ok || !d) throw new Error(d?.erro ?? `O assistente não respondeu (erro ${r.status})`)
  return d
}

export async function transcrever(audio: Blob, sinal?: AbortSignal): Promise<string> {
  const { texto } = await servidor<{ texto: string }>({ headers: { "Content-Type": audio.type || "audio/webm" }, body: audio }, sinal)
  return texto.trim()
}

export async function perguntar(p: { base: Base; nome?: string; anteriores: Fala[]; pergunta: string; aoConsultar?: (consulta: string) => void; sinal?: AbortSignal }): Promise<string> {
  const mensagens: Mensagem[] = [
    { role: "system", content: instrucoes({ ...p.base, nome: p.nome }, p.base.hoje) },
    ...p.anteriores
      .filter((f) => !f.erro && !f.lancar)
      .slice(-MEMORIA)
      .map((f): Mensagem => ({ role: f.de === "eu" ? "user" : "assistant", content: f.texto.slice(0, 1500) })),
    { role: "user", content: p.pergunta },
  ]
  for (let i = 0; i < MAX_RODADAS; i++) {
    // Na última rodada ela precisa responder com o que já tem
    const ultima = i === MAX_RODADAS - 1
    if (ultima) mensagens.push({ role: "system", content: "Não faça mais consultas. Responda agora, em texto, com o que já tem." })
    const { mensagem } = await servidor<{ mensagem: { content: string | null; tool_calls?: Chamada[] } }>(
      { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mensagens, ferramentas: FERRAMENTAS, ultima }) },
      p.sinal,
    )
    const chamadas = mensagem.tool_calls ?? []
    if (!chamadas.length || ultima) {
      const texto = mensagem.content?.trim()
      if (texto) return texto
      throw new Error("Não consegui montar a resposta. Tente perguntar de outro jeito.")
    }
    mensagens.push({ role: "assistant", content: mensagem.content ?? "", tool_calls: chamadas })
    for (const c of chamadas) {
      p.aoConsultar?.(c.function.name)
      mensagens.push({ role: "tool", tool_call_id: c.id, content: consultar(p.base, c.function.name, c.function.arguments) })
    }
  }
  throw new Error("Não consegui montar a resposta. Tente perguntar de outro jeito.")
}
