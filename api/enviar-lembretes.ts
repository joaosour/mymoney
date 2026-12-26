// Envia as notificações (push) dos lembretes que já chegaram na hora.
// Chamada a cada minuto pelo agendador do Supabase (supabase/agendar_lembretes.sql).
// ?teste=1 manda uma notificação de teste para todos os aparelhos (botão em Configurações).
//
// Variáveis na Vercel (Settings → Environment Variables):
//   VAPID_PRIVATE_KEY  (obrigatória — está no .env.local, gerada junto com a pública)
//   VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (as mesmas do app)
//
// A função não tem acesso próprio ao banco: ela repassa a credencial de quem chamou, e é o banco que
// aceita ou recusa. O agendador manda o segredo das notificações (guardado no Supabase); o botão de
// teste manda o login. Sem uma credencial válida, responde 401 e não envia nada.
import { AsyncLocalStorage } from "node:async_hooks"

import webpush from "web-push"

// Mesma chave pública de src/lib/vapid.ts (repetida aqui: a função roda sozinha na Vercel)
const VAPID_PUBLICA = "BPWmR_cfFwucwpzoYyxRsWwAVhCY3ZpBa03o8sqr7jpMcy9RVs1Wb2QB37mS4WyO0rEEH3oEHbG6RuRvphGwfhg"

type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string }
type Lembrete = { id: string; titulo: string; corpo: string | null; url: string | null; quando: string }

/** Credencial de quem chamou (uma por pedido: a Vercel pode atender dois ao mesmo tempo) */
const credencial = new AsyncLocalStorage<Record<string, string>>()

/** Login = token JWT (três partes); senão é o segredo das notificações */
export function credencialDe(authorization: string | null): Record<string, string> | null {
  const valor = authorization?.match(/^Bearer (\S+)$/)?.[1]
  if (!valor) return null
  return valor.split(".").length === 3 ? { Authorization: `Bearer ${valor}` } : { "x-avisos": valor }
}

class NaoAutorizado extends Error {}

function supabase(caminho: string, init: RequestInit = {}) {
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const chave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_KEY
  if (!url || !chave) throw new Error("Supabase não configurado na Vercel")
  return fetch(`${url}/rest/v1/${caminho}`, {
    ...init,
    headers: { apikey: chave, "Content-Type": "application/json", ...(init.headers ?? {}), ...credencial.getStore() },
  })
}

/** Lê uma lista do Supabase (ou explica o erro, ex.: migração não rodada) */
async function lista<T>(r: Response): Promise<T[]> {
  const dados = (await r.json().catch(() => null)) as T[] | { message?: string } | null
  if (r.status === 401) throw new NaoAutorizado("não autorizado")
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
      await enviarPara(inscricoes, { titulo: l.titulo, corpo: l.corpo ?? "", url: comLembrete(l.url, l.id), tag: l.id })
      await supabase(`lembretes?id=eq.${l.id}`, { method: "PATCH", body: JSON.stringify({ enviado_em: new Date().toISOString() }) })
      enviados++
    }
    // Avisos automáticos (Mais → Notificações)
    let automaticos = 0
    try {
      automaticos = await avisosAutomaticos(inscricoes)
    } catch (e) {
      return json({ lembretes: enviados, aparelhos: inscricoes.length, erroAutomaticos: (e as Error).message })
    }
    return json({ lembretes: enviados, automaticos, aparelhos: inscricoes.length })
  } catch (e) {
    if (e instanceof NaoAutorizado) return json({ erro: "não autorizado" }, 401)
    return json({ erro: (e as Error).message }, 500)
  }
}

function atender(req: Request) {
  const c = credencialDe(req.headers.get("authorization"))
  if (!c) return json({ erro: "não autorizado" }, 401)
  return credencial.run(c, () => processar(req))
}
export function GET(req: Request) {
  return atender(req)
}
export function POST(req: Request) {
  return atender(req)
}

// ---------------------------------------------------------------------------
// Avisos automáticos

/** Aviso de todo dia: um ou mais horários (`horas`; `hora` é o formato antigo, de um só) */
type Diario = { ativo: boolean; hora: string; horas?: string[] }
type Regra = { tipo: "dias_antes"; dias: number; hora: string } | { tipo: "no_dia"; hora: string } | { tipo: "horas_antes"; horas: number }
type ConfigAuto = {
  fuso?: string
  resumoDia?: Diario
  saldos?: Diario
  atrasados?: Diario
  previstos?: { ativo: boolean; alcance: "recorrentes" | "todos"; regras: Regra[] }
  faturas?: { ativo: boolean; regras: Regra[] }
  orcamento?: { ativo: boolean; limites: number[] }
  silenciados?: string[]
}
type Orcamento = {
  padrao?: Record<string, number>
  meses?: Record<string, Record<string, number>>
  /** Tipo e "fora" de cada categoria, já resolvidos pela tela Orçamento */
  resolvidas?: Record<string, { tipo?: string; fora?: boolean }>
}
type Categoria = { id: string; nome: string; categoria_pai_id: string | null }
type Gasto = {
  valor: number | string
  natureza: string
  status: string
  categoria_id: string | null
  troca: boolean | null
  entidade?: string | null
  etiquetas?: string[] | null
  parte_outros?: number | string | null
  orc_tipo?: string | null
}

/**
 * Orçamento do mês: categorias (mãe) que passaram de algum limite (% do orçado), pela mesma conta
 * da tela Orçamento: só o pessoal, só o fixo + comum (o eventual tem cota à parte), a minha parte
 * numa conta dividida, despesas − estornos do mês, subcategorias somam na mãe, trocas fora.
 * Conta o que já foi pago; o previsto vai só no texto. Um aviso por categoria, limite e mês.
 */
export function estourosDoOrcamento(mes: string, orc: Orcamento, categorias: Categoria[], gastos: Gasto[], limites: number[]) {
  const ids = new Set(categorias.map((c) => c.id))
  const raiz = (id: string | null) => {
    const c = categorias.find((x) => x.id === id)
    return c ? (c.categoria_pai_id && ids.has(c.categoria_pai_id) ? c.categoria_pai_id : c.id) : null
  }
  const doMes = orc.meses?.[mes.slice(0, 7)]
  const orcado = (id: string) => (doMes && id in doMes ? doMes[id] : (orc.padrao?.[id] ?? 0))
  const soma = new Map<string, { pago: number; previsto: number }>()
  for (const g of gastos) {
    if (g.troca || (g.natureza !== "despesa" && g.natureza !== "estorno")) continue
    if (g.entidade === "empresa" || g.etiquetas?.includes("iPhone")) continue
    const classe = g.categoria_id ? orc.resolvidas?.[g.categoria_id] : undefined
    if (classe?.fora || (g.orc_tipo ?? classe?.tipo) === "eventual") continue
    const r = raiz(g.categoria_id)
    if (!r) continue
    const v = (g.natureza === "estorno" ? -1 : 1) * (Number(g.valor) - (g.natureza === "despesa" ? Number(g.parte_outros ?? 0) : 0))
    const s = soma.get(r) ?? { pago: 0, previsto: 0 }
    if (g.status === "pendente") s.previsto += v
    else s.pago += v
    soma.set(r, s)
  }
  const saida: { categoriaId: string; nome: string; limite: number; orcado: number; pago: number; previsto: number; pct: number }[] = []
  for (const [id, s] of soma) {
    const o = orcado(id)
    if (o <= 0) continue
    const pct = Math.round((s.pago / o) * 100)
    // Só o maior limite passado (não manda 80% e 100% juntos)
    const limite = [...limites].sort((a, b) => b - a).find((l) => pct >= l)
    if (limite === undefined) continue
    saida.push({ categoriaId: id, nome: categorias.find((c) => c.id === id)?.nome ?? "Categoria", limite, orcado: o, pago: Math.round(s.pago * 100) / 100, previsto: Math.round(s.previsto * 100) / 100, pct })
  }
  return saida
}
type Conta = { id: string; nome: string; saldo_inicial: number; data_saldo_inicial: string }
type Mov = { id: string; descricao: string; apelido: string | null; valor: number; natureza: string; data: string; hora: string | null; status: string; conta_id: string | null; cartao_id: string | null; recorrencia_id: string | null; troca: boolean | null }
type FaturaR = { id: string; cartao_id: string; cartao_nome: string; competencia: string; data_vencimento: string; status: string; total_fatura: number; total_pago: number }

/** Horários de um aviso diário */
const horasDe = (d: Diario) => (d.horas?.length ? d.horas : [d.hora])
/** Fatura com algo a pagar: MESMA regra de src/lib/regrasFatura.ts (cópia, porque a função roda
    sozinha na Vercel; o teste src/lib/regrasFatura.test.ts confere que as duas dão o mesmo).
    Diferença de até R$ 1 com pagamento feito conta como paga. */
export function faturaEmAberto(f: { status: string; total_fatura: number | string; total_pago: number | string }) {
  const total = Number(f.total_fatura)
  const pago = Number(f.total_pago)
  const resta = Math.round((total - pago) * 100) / 100
  if (f.status === "paga" || (total > 0 && resta <= 0.005) || (pago > 0 && resta <= 1)) return false
  return resta > 0.005
}
/** O aviso do banco já diz o que abrir (o formulário preenchido): sem o painel do lembrete por cima */
const comLembrete = (url: string | null, id: string) => url?.startsWith("/?aviso=") ? url : `${url || "/"}${(url || "/").includes("?") ? "&" : "?"}lembrete=${id}`
const entra = (n: string) => n === "receita" || n === "transferencia_entrada"
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** Data e hora agora no fuso do usuário */
function agoraNoFuso(fuso: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  )
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` }
}
/** Minutos "absolutos" de uma data+hora local (só para comparar) */
const minutos = (data: string, hora: string) => {
  const [y, m, d] = data.split("-").map(Number)
  const [h, mi] = hora.slice(0, 5).split(":").map(Number)
  return Date.UTC(y, m - 1, d, h, mi) / 60000
}
const somarDias = (data: string, n: number) => {
  const [y, m, d] = data.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const quandoRelativo = (data: string, hoje: string) => {
  const dif = Math.round((minutos(data, "00:00") - minutos(hoje, "00:00")) / 1440)
  return dif === 0 ? "hoje" : dif === 1 ? "amanhã" : dif < 0 ? `desde ${ddmm(data)}` : `em ${dif} dias (${ddmm(data)})`
}

/** Todas as linhas (o Supabase devolve no máximo 1000 por vez) */
async function todos<T>(caminho: string): Promise<T[]> {
  const saida: T[] = []
  for (let de = 0; de < 100000; de += 1000) {
    const r = await supabase(caminho, { headers: { Range: `${de}-${de + 999}` } })
    const parte = await lista<T>(r)
    saida.push(...parte)
    if (parte.length < 1000) break
  }
  return saida
}

/** Registra o aviso (uma vez por chave) e, se for novo, envia */
async function avisar(inscricoes: Inscricao[], chave: string, dados: { titulo: string; corpo: string; url: string; transacao_id?: string; fatura_id?: string }) {
  const agora = new Date().toISOString()
  const r = await supabase("lembretes?on_conflict=chave", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ chave, origem: "auto", titulo: dados.titulo, corpo: dados.corpo, url: dados.url, quando: agora, enviado_em: agora, transacao_id: dados.transacao_id ?? null, fatura_id: dados.fatura_id ?? null }),
  })
  const criados = await lista<{ id: string }>(r)
  if (!criados.length) return false // já tinha sido enviado
  await enviarPara(inscricoes, { titulo: dados.titulo, corpo: dados.corpo, url: comLembrete(dados.url, criados[0].id), tag: chave })
  return true
}

/** Horário diário: entre a hora marcada e 3h depois (se o agendador atrasar, ainda sai) */
const naJanela = (hora: string, agora: { data: string; hora: string }) => {
  const dif = minutos(agora.data, agora.hora) - minutos(agora.data, hora)
  return dif >= 0 && dif <= 180
}
/** Horários do aviso diário que estão na janela agora, com a chave de cada um (o 1º horário
    mantém a chave antiga, sem a hora, para não repetir um aviso já enviado hoje) */
const horariosAgora = (d: Diario | undefined, prefixo: string, agora: { data: string; hora: string }) =>
  !d?.ativo ? [] : horasDe(d).map((h, i) => ({ h, chave: i === 0 ? `${prefixo}:${agora.data}` : `${prefixo}:${agora.data}:${h}` })).filter((x) => naJanela(x.h, agora))

async function avisosAutomaticos(inscricoes: Inscricao[]) {
  const cfgs = await lista<{ valor: ConfigAuto }>(await supabase("configuracoes?select=valor&chave=eq.notificacoes_auto"))
  const cfg = cfgs[0]?.valor
  if (!cfg || !inscricoes.length) return 0
  const agora = agoraNoFuso(cfg.fuso || "America/Sao_Paulo")
  const hoje = agora.data
  const silenciados = new Set(cfg.silenciados ?? [])
  let n = 0
  const precisaContas = cfg.saldos?.ativo || cfg.previstos?.ativo || cfg.resumoDia?.ativo
  const contas = precisaContas ? await lista<Conta>(await supabase("contas?select=id,nome,saldo_inicial,data_saldo_inicial&ativa=eq.true")) : []
  const nomeConta = (id: string | null) => contas.find((c) => c.id === id)?.nome

  // Resumo do dia
  for (const { chave } of horariosAgora(cfg.resumoDia, "resumo", agora)) {
    const movs = await todos<Mov>(`transacoes?select=valor,natureza,cartao_id,troca&data=eq.${hoje}&status=eq.pago`)
    let entradas = 0
    let saidas = 0
    let cartao = 0
    for (const m of movs) {
      if (m.troca || m.natureza.startsWith("transferencia") || m.natureza === "pagamento_fatura") continue
      const v = Number(m.valor)
      if (m.cartao_id) cartao += m.natureza === "estorno" ? -v : v
      else if (entra(m.natureza)) entradas += v
      else saidas += v
    }
    const partes = [`entrou ${brl(entradas)}`, `saiu ${brl(saidas)}`, ...(cartao ? [`cartão ${brl(cartao)}`] : [])]
    if (await avisar(inscricoes, chave, { titulo: "Resumo do dia", corpo: `Hoje ${partes.join(", ")}. Toque para ver.`, url: "/extrato" })) n++
  }

  // Saldo de cada banco (para conferir com o app do banco)
  for (const { chave } of contas.length ? horariosAgora(cfg.saldos, "saldos", agora) : []) {
    const desde = contas.reduce((m, c) => (c.data_saldo_inicial < m ? c.data_saldo_inicial : m), hoje)
    const movs = await todos<Mov>(`transacoes?select=valor,natureza,data,conta_id&status=eq.pago&conta_id=not.is.null&data=gte.${desde}&data=lte.${hoje}`)
    const linhas = contas.map((c) => {
      let saldo = Number(c.saldo_inicial)
      for (const m of movs) if (m.conta_id === c.id && m.data >= c.data_saldo_inicial) saldo += entra(m.natureza) ? Number(m.valor) : -Number(m.valor)
      return `${c.nome} ${brl(Math.round(saldo * 100) / 100)}`
    })
    if (await avisar(inscricoes, chave, { titulo: "Saldos de hoje", corpo: `${linhas.join(" · ")}. Confira com o banco.`, url: "/conferencia" })) n++
  }

  // Atrasados (previstos vencidos e faturas vencidas)
  for (const { chave } of horariosAgora(cfg.atrasados, "atrasados", agora)) {
    const movs = await todos<Mov>(`transacoes?select=valor,natureza&status=eq.pendente&conta_id=not.is.null&data=lt.${hoje}`)
    const fats = (await todos<FaturaR>(`vw_faturas_resumo?select=total_fatura,total_pago,status,data_vencimento&status=neq.paga&data_vencimento=lt.${hoje}`)).filter(faturaEmAberto)
    if (movs.length || fats.length) {
      const soma = movs.filter((m) => !entra(m.natureza)).reduce((a, m) => a + Number(m.valor), 0)
      const partes = [
        ...(movs.length ? [`${movs.length} lançamento${movs.length > 1 ? "s" : ""} atrasado${movs.length > 1 ? "s" : ""}${soma ? ` (${brl(soma)} a pagar)` : ""}`] : []),
        ...(fats.length ? [`${fats.length} fatura${fats.length > 1 ? "s" : ""} vencida${fats.length > 1 ? "s" : ""}`] : []),
      ]
      if (await avisar(inscricoes, chave, { titulo: "Pendências atrasadas", corpo: `${partes.join(" e ")}. Toque para resolver.`, url: "/pendencias" })) n++
    }
  }

  const agoraMin = minutos(agora.data, agora.hora)
  /** Momento em que cada regra avisa (minutos), ou null se não se aplica */
  const momento = (r: Regra, data: string, hora: string | null) => {
    if (r.tipo === "dias_antes") return minutos(somarDias(data, -r.dias), r.hora)
    if (r.tipo === "no_dia") return minutos(data, r.hora)
    return hora ? minutos(data, hora) - r.horas * 60 : null
  }
  const maxDias = (regras: Regra[]) => Math.max(1, ...regras.map((r) => (r.tipo === "dias_antes" ? r.dias : 0))) + 1
  // Só avisa até 6h depois do momento (não manda avisos velhos de uma vez)
  const deveAvisar = (m: number | null) => m !== null && m <= agoraMin && m >= agoraMin - 360

  // Previstos / recorrentes em aberto
  if (cfg.previstos?.ativo && cfg.previstos.regras?.length) {
    const ate = somarDias(hoje, maxDias(cfg.previstos.regras))
    const filtroRec = cfg.previstos.alcance === "recorrentes" ? "&recorrencia_id=not.is.null" : ""
    const movs = await todos<Mov>(
      `transacoes?select=id,descricao,apelido,valor,natureza,data,hora,conta_id,recorrencia_id&status=eq.pendente&conta_id=not.is.null&data=gte.${hoje}&data=lte.${ate}${filtroRec}`,
    )
    for (const m of movs) {
      if (silenciados.has(m.id) || (m.recorrencia_id && silenciados.has(m.recorrencia_id))) continue
      for (const [i, r] of cfg.previstos.regras.entries()) {
        if (!deveAvisar(momento(r, m.data, m.hora))) continue
        const conta = nomeConta(m.conta_id)
        const acao = entra(m.natureza) ? "Receber" : "Pagar"
        const quando = r.tipo === "horas_antes" && m.hora ? `às ${m.hora.slice(0, 5)}` : quandoRelativo(m.data, hoje)
        const corpo = `${acao} ${brl(Number(m.valor))}${conta ? ` no ${conta}` : ""} · ${entra(m.natureza) ? "previsto" : "vence"} ${quando}`
        if (await avisar(inscricoes, `prev:${m.id}:${i}:${m.data}`, { titulo: m.apelido || m.descricao, corpo, url: "/lancamentos", transacao_id: m.id })) n++
      }
    }
  }

  // Faturas
  if (cfg.faturas?.ativo && cfg.faturas.regras?.length) {
    const ate = somarDias(hoje, maxDias(cfg.faturas.regras))
    const fats = await todos<FaturaR>(
      `vw_faturas_resumo?select=id,cartao_id,cartao_nome,competencia,data_vencimento,status,total_fatura,total_pago&status=neq.paga&data_vencimento=gte.${hoje}&data_vencimento=lte.${ate}`,
    )
    for (const f of fats) {
      const resta = Number(f.total_fatura) - Number(f.total_pago)
      if (!faturaEmAberto(f) || silenciados.has(f.id)) continue
      for (const [i, r] of cfg.faturas.regras.entries()) {
        if (!deveAvisar(momento(r, f.data_vencimento, null))) continue
        const corpo = `${brl(resta)} a pagar · vence ${quandoRelativo(f.data_vencimento, hoje)}. Toque para pagar.`
        if (await avisar(inscricoes, `fat:${f.id}:${i}`, { titulo: `Fatura ${f.cartao_nome}`, corpo, url: `/faturas?cartao=${f.cartao_id}&competencia=${f.competencia}`, fatura_id: f.id })) n++
      }
    }
  }
  // Orçamento: "Alimentação já usou 80%" (das 8h às 22h, para não acordar ninguém)
  if (cfg.orcamento?.ativo && cfg.orcamento.limites?.length && agora.hora >= "08:00" && agora.hora <= "22:00") {
    const mes = `${hoje.slice(0, 7)}-01`
    const orcs = await lista<{ valor: Orcamento }>(await supabase("configuracoes?select=valor&chave=eq.orcamento"))
    const orc = orcs[0]?.valor
    if (orc && (Object.keys(orc.padrao ?? {}).length || Object.keys(orc.meses?.[mes.slice(0, 7)] ?? {}).length)) {
      const categorias = await todos<Categoria>("categorias?select=id,nome,categoria_pai_id")
      const gastos = await todos<Gasto>(`transacoes?select=valor,natureza,status,categoria_id,troca,entidade,etiquetas,parte_outros,orc_tipo&natureza=in.(despesa,estorno)&data=gte.${mes}&data=lte.${hoje}`)
      for (const e of estourosDoOrcamento(mes, orc, categorias, gastos, cfg.orcamento.limites)) {
        const passou = e.pct >= 100
        const titulo = passou ? `${e.nome} passou do orçamento` : `${e.nome} já usou ${e.pct}% do orçamento`
        const resto = Math.round((e.orcado - e.pago) * 100) / 100
        const corpo = `${brl(e.pago)} de ${brl(e.orcado)}${passou ? ` (${brl(-resto)} a mais)` : `, sobram ${brl(resto)}`}${e.previsto > 0 ? ` · mais ${brl(e.previsto)} previsto` : ""}.`
        if (await avisar(inscricoes, `orc:${mes.slice(0, 7)}:${e.categoriaId}:${e.limite}`, { titulo, corpo, url: "/orcamento" })) n++
      }
    }
  }
  return n
}
