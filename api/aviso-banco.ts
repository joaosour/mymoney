// Recebe a notificação do banco, mandada pelo app Atalhos do iPhone ("Quando eu receber uma
// notificação"), lê o que aconteceu e guarda para você lançar. Nunca cria lançamento sozinho: quem
// confere e salva é você, na adição rápida.
//
// Sem login: quem libera é a chave criada em Mais → Notificações, que só serve para isto (não lê
// nem muda nada). Quem confere a chave é o banco de dados (função receber_aviso_banco).
export type AvisoLido = {
  valor: number
  /** Com quem foi, ou onde foi a compra. null: o aviso não diz */
  nome: string | null
  entrada: boolean
  meio: "pix" | "debito" | "credito" | "compra" | "outro"
  /** Final do cartão, quando o aviso diz */
  final: string | null
}
/** `segredo`: código ou senha no texto. Nem é guardado */
export type Leitura = { aviso: AvisoLido } | { motivo: string; segredo?: boolean }

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

const SEGREDO = /\b(codigos?|senha|token|verificacao|nao compartilhe)\b/
const NAO_ACONTECEU = /\b(recusad[oa]|negad[oa]|nao autorizad[oa]|nao aprovad[oa]|nao foi (?:aprovad|autorizad|concluid|realizad)[oa]|nao concluid[oa]|agendad[oa]|agendamento|cancelad[oa]|lembrete|vence|vencimento|vai vencer|em analise|falhou|solicitou|solicitacao|cobranca|pediu)\b/
const PROPAGANDA = /\b(emprestimo|oferta|ganhe|aproveite|desconto|sorteio|concorra|convide|limite|simule|contrate|disponivel para voce|promocao)\b|\bate r\$/
const ENTROU = /\b(voce recebeu|recebid[oa]|recebeste|estorno|estornad[oa]|reembolso|reembolsad[oa]|deposito|creditad[oa]|caiu na (?:sua )?conta|(?:te|lhe) (?:enviou|transferiu|mandou|pagou)|(?:enviou|transferiu|mandou) (?:um pix |uma transferencia )?(?:de r\$ ?[\d.,]+ )?(?:para|pra) voce)\b|^recebeu\b/
const SAIU = /\b(enviou|enviad[oa]|transferiu|fez (?:um|uma) (?:pix|transferencia|pagamento|compra)|transferencia (?:realizada|efetuada|concluida|feita)|pix (?:realizado|efetuado|concluido|feito)|compra|comprou|pagou|pagamento|saque|debitad[oa])\b/

/** "R$ 1.250,00" → 1250 */
export function valorDe(texto: string): number | null {
  const m = texto.match(/R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2}|\.\d{2}(?!\d))?)/i)
  if (!m) return null
  const n = m[1].includes(",") ? m[1].replace(/\./g, "").replace(",", ".") : /\.\d{3}(\.|$)/.test(m[1]) ? m[1].replace(/\./g, "") : m[1]
  const v = Number(n)
  return Number.isFinite(v) && v > 0 && v < 10_000_000 ? Math.round(v * 100) / 100 : null
}

/** Corta o nome onde ele acaba: pontuação, "no valor", "para o cartão", "às 10:22", CPF... */
function limparNome(texto: string): string | null {
  const fim = texto.search(/[,;!?\n(|]|(?<=[\p{L}\d]{2})\.(?=\s|$)|\s[-–—]\s|\s+(?:no valor|na conta|no cart[aã]o|na sua|no seu|para o|para a sua|pelo|pela|via|com (?:o |seu )?(?:cart[aã]o|final|sucesso|pix)|foi|chegou|cart[aã]o|final|cpf|cnpj|[àa]s\s+\d|em\s+\d|no dia|dia\s+\d|R\$)(?=\s|$|\d)/iu)
  const nome = (fim >= 0 ? texto.slice(0, fim) : texto).replace(/\s+/g, " ").replace(/[\s.*:-]+$/, "").trim()
  if (nome.length < 2 || !/\p{L}/u.test(nome) || /^(?:voc[eê]|sua conta|conta|pix|uma?|o|a)$/i.test(nome)) return null
  // Tudo em maiúsculas: fica mais fácil de ler e não muda o que o app reconhece
  const bonito = nome === nome.toUpperCase() ? nome.toLowerCase().replace(/(^|[\s*/.-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(D[aeo]s?|E)\b/g, (p, _g, pos: number) => (pos ? p.toLowerCase() : p)) : nome
  return bonito.slice(0, 80)
}

/** O primeiro nome que vem depois de uma destas palavras (pulando "de R$ 40,00", "em 26/12"...) */
function nomeDepois(texto: string, palavras: string): string | null {
  for (const m of texto.matchAll(new RegExp(`(?<=^|\\s)(?:${palavras})\\s+(?!R\\$|\\d{1,2}[/x:]|\\d+\\s*vezes)`, "giu"))) {
    const nome = limparNome(texto.slice(m.index + m[0].length))
    if (nome && !/^(?:uma?\s|r\$|transfer|pagamento|compra|pix\b|(?:o |seu )?cart[aã]o|cr[eé]dito|d[eé]bito|sua? )/i.test(nome)) return nome
  }
  return null
}

export function lerAvisoDoBanco(titulo: string, texto: string): Leitura {
  const junto = `${titulo.trim()}. ${texto.trim()}`.replace(/\u00a0/g, " ")
  const n = semAcento(junto).replace(/\s+/g, " ")
  if (SEGREDO.test(n)) return { motivo: "tem código ou senha", segredo: true }
  const valor = valorDe(texto) ?? valorDe(titulo)
  if (!valor) return { motivo: "não tem valor" }
  if (NAO_ACONTECEU.test(n)) return { motivo: "ainda não aconteceu ou não foi aprovado" }
  // Compra aprovada costuma vir com "limite disponível": não é propaganda
  if (PROPAGANDA.test(n) && !/\bcompra\b.*\baprovada\b/.test(n)) return { motivo: "parece propaganda" }
  if (/\bfatura\b/.test(n)) return { motivo: "é sobre fatura (pague em Faturas)" }
  const entrada = ENTROU.test(n) || ENTROU.test(semAcento(texto.trim()))
  if (!entrada && !SAIU.test(n)) return { motivo: "não diz se entrou ou saiu dinheiro" }
  const compra = /\bcompra|comprou\b/.test(n)
  const meio: AvisoLido["meio"] = /\bdebito\b/.test(n) ? "debito" : /\bcredito\b/.test(n) && !/\bpix\b/.test(n) ? "credito" : compra ? "compra" : /\b(pix|transferencia|transferiu|ted|enviou|enviado|recebeu)\b/.test(n) ? "pix" : "outro"
  if (entrada && (meio === "credito" || meio === "compra")) return { motivo: "é estorno de cartão (lance em Faturas)" }
  const final = n.match(/\b(?:final|terminado em)\s*:?\s*(\d{4})\b/)?.[1] ?? null
  const corpo = texto.trim().replace(/\u00a0/g, " ")
  let nome: string | null
  if (entrada) {
    const quem = corpo.match(/^(.{2,80}?)\s+(?:te|lhe)?\s*(?:enviou|transferiu|mandou|pagou)\b/iu)?.[1]
    nome = (quem && !/^voc[eê]$/i.test(quem) ? limparNome(quem) : null) ?? nomeDepois(corpo, "de|por")
  } else if (compra) {
    nome = nomeDepois(corpo, "em|no|na|estabelecimento:?")
    // "VALOR DE R$ 50,00 MERCADO TESTE"
    if (!nome) nome = limparNome(corpo.replace(/^.*?R\$\s*[\d.,]*\d\s*/isu, ""))
    if (nome && /^(?:aprovad|para|no|na|em)/i.test(nome)) nome = null
  } else {
    // "R$ 10,00 no débito APROVADO em Loja" (carteiras como o NuPay não dizem "compra")
    const loja = corpo.match(/\baprovad[oa]\s+(?:em|no|na)\s+(.+)/isu)?.[1]
    nome = (loja ? limparNome(loja) : null) ?? nomeDepois(corpo, "para|pra|a|ao|à")
  }
  return { aviso: { valor, nome, entrada, meio, final } }
}

/** O campo banco do atalho diz que a notificação é do app Carteira */
export const ehCarteira = (banco: string) => /^(?:app )?(?:carteira|(?:apple )?(?:wallet|pay))(?: (?:da apple|apple|do iphone))?$/.test(semAcento(banco).trim())

/**
 * Notificação da Carteira: título = cartão, subtítulo = loja, corpo = valor. Se vier em outra ordem,
 * a loja é o que sobra. Ela não costuma dizer se foi débito ou crédito.
 */
export function lerCarteira(titulo: string, subtitulo: string, texto: string): { leitura: Leitura; cartao: string } {
  const limpo = (t: string) => t.replace(/[\u00a0\u202f]/g, " ").trim()
  const cartao = limpo(titulo)
  const n = semAcento([titulo, subtitulo, texto].map(limpo).join(". "))
  const resposta = (leitura: Leitura) => ({ leitura, cartao })
  if (SEGREDO.test(n)) return resposta({ motivo: "tem código ou senha", segredo: true })
  const valor = valorDe(limpo(texto)) ?? valorDe(limpo(subtitulo)) ?? valorDe(cartao)
  if (!valor) return resposta({ motivo: "não tem valor" })
  if (NAO_ACONTECEU.test(n)) return resposta({ motivo: "ainda não aconteceu ou não foi aprovado" })
  if (/\b(estorno|estornad[oa]|reembolso|reembolsad[oa]|devolucao|devolvid[oa])\b/.test(n)) return resposta({ motivo: "é estorno de cartão (lance em Faturas)" })
  const semValor = (t: string) => limpo(t).replace(/[-–−]?\s*R\$\s*[\d.,]*\d/gi, "").replace(/^\s*(?:em|no|na)\s+/i, "").trim()
  const nome = [subtitulo, ...texto.split("\n")].map((t) => limparNome(semValor(t))).find((t) => t && !/^(?:compra|pagamento|aprovad[oa]|d[eé]bito|cr[eé]dito|com)\b/i.test(t)) ?? null
  const meio = /\bdebito\b/.test(n) ? "debito" : /\bcredito\b/.test(n) ? "credito" : "compra"
  const final = n.match(/(?:\bfinal|\bterminado em|[•·*]+|\.{2,})\s*:?\s*(\d{4})\b/)?.[1] ?? null
  return resposta({ aviso: { valor, nome, entrada: false, meio, final } })
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`

/** O que aparece na notificação do MyMoney */
export function textoDaNotificacao(a: AvisoLido, banco: string) {
  const oque = a.meio === "pix" ? `Pix de ${brl(a.valor)}` : a.meio === "debito" || a.meio === "credito" || a.meio === "compra" ? `Compra de ${brl(a.valor)}` : brl(a.valor)
  const liga = a.entrada ? "recebido de" : a.meio === "pix" || a.meio === "outro" ? "para" : "em"
  return { titulo: `Lançar no MyMoney? ${oque}`, corpo: `${a.nome ? `${liga} ${a.nome}` : a.entrada ? "Entrou" : "Saiu"}${banco ? ` · ${banco}` : ""}. Toque para conferir e salvar.`.replace(/^./, (c) => c.toUpperCase()) }
}

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })
const campo = (d: Record<string, unknown>, nome: string, max: number) => (typeof d[nome] === "string" ? (d[nome] as string).trim().slice(0, max) : "")

export async function POST(req: Request) {
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const publica = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_KEY
  if (!url || !publica) return json({ erro: "Supabase não configurado na Vercel" }, 500)
  const bruto = await req.text()
  if (bruto.length > 20_000) return json({ erro: "texto grande demais" }, 413)
  let d: Record<string, unknown>
  try {
    const lido = JSON.parse(bruto) as unknown
    if (!lido || typeof lido !== "object" || Array.isArray(lido)) throw new Error()
    d = lido as Record<string, unknown>
  } catch {
    return json({ erro: "Mande um JSON com chave, banco, titulo e texto" }, 400)
  }
  const chave = campo(d, "chave", 200)
  const deOnde = campo(d, "banco", 60)
  const carteira = ehCarteira(deOnde)
  const doTitulo = campo(d, "titulo", 200)
  const subtitulo = campo(d, "subtitulo", 200)
  const doTexto = campo(d, "texto", 1200)
  const titulo = carteira ? doTitulo : [doTitulo, subtitulo].filter(Boolean).join(". ").slice(0, 300)
  const texto = carteira ? [subtitulo, doTexto].filter(Boolean).join(" · ") : doTexto
  if (!chave) return json({ erro: "Falta a chave (Mais → Notificações)" }, 401)
  if (!titulo && !texto) return json({ erro: "O aviso chegou sem texto. Confira os campos titulo e texto do atalho" }, 400)

  const daCarteira = carteira ? lerCarteira(doTitulo, subtitulo, doTexto) : null
  const leitura = daCarteira?.leitura ?? lerAvisoDoBanco(titulo, texto)
  // Na Carteira, quem diz o banco é o nome do cartão
  const banco = (daCarteira?.cartao || deOnde).slice(0, 60)
  const segredo = "segredo" in leitura && !!leitura.segredo
  const aviso = "aviso" in leitura ? leitura.aviso : null
  const p_aviso = {
    banco: segredo ? deOnde : banco,
    origem: carteira ? "carteira" : "banco",
    titulo: segredo ? "" : titulo,
    texto: segredo ? "(não guardado)" : texto,
    ...(aviso ? { ...aviso, notificacao: textoDaNotificacao(aviso, banco) } : { motivo: "motivo" in leitura ? leitura.motivo : "" }),
  }
  const r = await fetch(`${url}/rest/v1/rpc/receber_aviso_banco`, {
    method: "POST",
    headers: { apikey: publica, "Content-Type": "application/json" },
    body: JSON.stringify({ p_chave: chave, p_aviso }),
  }).catch(() => null)
  if (!r) return json({ erro: "O banco de dados não respondeu" }, 502)
  if (r.status === 401) return json({ erro: "Chave errada ou trocada. Copie a atual em Mais → Notificações" }, 401)
  if (r.status === 429) return json({ erro: "Muitos avisos em pouco tempo" }, 429)
  if (!r.ok) return json({ erro: `Não foi possível guardar o aviso (${r.status})` }, 502)
  return json(aviso ? { ok: true, recebido: textoDaNotificacao(aviso, banco).titulo } : { ok: true, ignorado: "motivo" in leitura ? leitura.motivo : "" })
}
