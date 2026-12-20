// Acerto de contas: empréstimos entre as próprias contas (ou com pessoas) e o pagamento de
// fatura "com dinheiro de outro lugar". Tabela "emprestimos" + transacoes.emprestimo_id.
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { hojeISO } from "@/lib/datas"
import { comHora, horaAgora, temColunaTroca, temEmprestimos } from "@/lib/hora"
import { recalcularSituacaoFatura } from "@/lib/situacaoFatura"
import { toast } from "sonner"

import { antesDeReverter } from "@/lib/desfazer"
import { supabase } from "@/lib/supabase"
import { ehEntrada, type Conta, type Entidade } from "@/lib/tipos"

export type SituacaoEmprestimo = "pendente" | "quitado" | "ignorado"

export type Emprestimo = {
  id: string
  descricao: string
  credor: string
  devedor: string
  credor_conta_id: string | null
  devedor_conta_id: string | null
  valor: number
  data: string
  status: SituacaoEmprestimo
  observacao: string | null
  fatura_id: string | null
  /** Parte de outra pessoa numa despesa dividida ("Dividir com outras pessoas") */
  divisao_transacao_id?: string | null
  criado_em: string
}

/** Registro ligado a um empréstimo (o que originou ou uma devolução) */
export type MovimentoEmprestimo = {
  id: string
  descricao: string
  apelido: string | null
  valor: number
  data: string
  hora: string | null
  natureza: string
  status: "pago" | "pendente"
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade
  emprestimo_id: string
  emprestimo_papel: "origem" | "devolucao" | null
  categoria: { id: string; nome: string } | null
}

export type EmprestimoCompleto = Emprestimo & {
  /** A (certeza), B (talvez), C (sem pressa), D (ignorado = status "ignorado") */
  nivel: NivelAcerto
  /** Previsão de pagamento (só a data, sem lançar nada) */
  previsao: string | null
  movimentos: MovimentoEmprestimo[]
  /** Quanto já voltou (devoluções confirmadas) */
  devolvido: number
  /** Quanto falta (0 quando quitado) */
  falta: number
}

/** De onde veio parte do dinheiro que pagou a fatura */
export type FontePagamento = {
  de_conta_id: string
  para_conta_id: string
  valor: number
  /** true: a conta de destino vai devolver (vira empréstimo no Acerto de contas) */
  emprestimo: boolean
  transacoes?: string[]
  /** "cobertura": anotação do empréstimo de uma conta cobrindo a parte da outra (não é dinheiro que entrou) */
  tipo?: "transferencia" | "cobertura"
  id?: string
  /** Pagamento que trouxe esta fonte (para desfazer junto) */
  pagamento_id?: string
  emprestimo_id?: string | null
  /** vinculo_id da transferência que já existia (repasse): não é excluída junto com o pagamento */
  repasse_id?: string
}

const r2 = (v: number) => Math.round(v * 100) / 100
export const TOLERANCIA = 0.005

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new Error(r.error.message)
  return r
}

/** Entra dinheiro? (receita, transferência recebida) */
const entra = (natureza: string) => ehEntrada(natureza)

/**
 * Quanto já foi devolvido: soma das devoluções confirmadas. Numa transferência entre contas
 * os dois lados ficam ligados (saída e entrada), então conta só um lado (o maior).
 */
function calcularDevolvido(movs: MovimentoEmprestimo[]) {
  const dev = movs.filter((m) => m.emprestimo_papel === "devolucao" && m.status === "pago")
  const entradas = dev.filter((m) => entra(m.natureza)).reduce((a, m) => a + m.valor, 0)
  const saidas = dev.filter((m) => !entra(m.natureza)).reduce((a, m) => a + m.valor, 0)
  return r2(Math.max(entradas, saidas))
}

function completar(e: Emprestimo, movs: MovimentoEmprestimo[], meta: MetaAcerto = {}): EmprestimoCompleto {
  const devolvido = calcularDevolvido(movs)
  const falta = e.status === "quitado" ? 0 : Math.max(0, r2(e.valor - devolvido))
  const nivel: NivelAcerto = e.status === "ignorado" ? "D" : (meta.nivel ?? "A")
  return { ...e, nivel, previsao: meta.previsao ?? null, movimentos: movs, devolvido, falta }
}

// ---------------------------------------------------------------------------
// Níveis do acerto e previsão de pagamento
// Ficam na configuração "acerto_niveis" ({ [id do empréstimo]: { nivel, previsao } }), sem precisar
// de migração. O nível D é o próprio status "ignorado" (não é guardado aqui).

export type NivelAcerto = "A" | "B" | "C" | "D"
export type MetaAcerto = { nivel?: "A" | "B" | "C"; previsao?: string | null }

export const NIVEIS: { id: NivelAcerto; rotulo: string; curto: string; cor: string }[] = [
  { id: "A", rotulo: "Certeza que vou receber", curto: "Certeza", cor: "border-emerald-500/50 bg-emerald-500/15 text-emerald-300" },
  { id: "B", rotulo: "Talvez vou receber", curto: "Talvez", cor: "border-amber-500/50 bg-amber-500/15 text-amber-300" },
  { id: "C", rotulo: "Sem pressa para receber", curto: "Sem pressa", cor: "border-sky-500/50 bg-sky-500/15 text-sky-300" },
  { id: "D", rotulo: "Ignorado (provavelmente não vou receber)", curto: "Ignorado", cor: "border-border bg-muted text-muted-foreground" },
]

const CHAVE_META = "acerto_niveis"

async function lerMetas(): Promise<Record<string, MetaAcerto>> {
  const { data, error } = await db().from("configuracoes").select("valor").eq("chave", CHAVE_META).maybeSingle()
  if (error) return {}
  return (data?.valor as Record<string, MetaAcerto> | null) ?? {}
}

/** Grava nível/previsão de um empréstimo (lê o atual antes, para não apagar os outros) */
export async function salvarMeta(id: string, m: MetaAcerto) {
  const todas = await lerMetas()
  const nova: MetaAcerto = { ...todas[id], ...m }
  if (!nova.nivel || nova.nivel === "A") delete nova.nivel
  if (!nova.previsao) delete nova.previsao
  if (Object.keys(nova).length) todas[id] = nova
  else delete todas[id]
  checar(await db().from("configuracoes").upsert({ chave: CHAVE_META, valor: todas, atualizado_em: new Date().toISOString() }))
}

/** Quem deve sou eu (uma conta minha deve a alguém de fora)? Senão, é dinheiro a receber. */
export const euDevo = (e: Pick<Emprestimo, "credor_conta_id" | "devedor_conta_id">) => !e.credor_conta_id && !!e.devedor_conta_id

/**
 * Muda o nível: D vira "ignorado"; A/B/C voltam a pendente (e recalcula a quitação).
 * Devolve como desfazer.
 */
export async function definirNivel(emp: EmprestimoCompleto, nivel: NivelAcerto) {
  const antes = { status: emp.status, nivel: emp.nivel === "D" ? undefined : emp.nivel }
  if (nivel === "D") {
    await atualizarEmprestimo(emp.id, { status: "ignorado" })
  } else {
    if (emp.status === "ignorado") {
      await atualizarEmprestimo(emp.id, { status: "pendente" })
      await atualizarQuitacao(emp.id)
    }
    await salvarMeta(emp.id, { nivel })
  }
  return async () => {
    await atualizarEmprestimo(emp.id, { status: antes.status })
    await salvarMeta(emp.id, { nivel: antes.nivel as MetaAcerto["nivel"] })
  }
}

const SELECT_MOV =
  "id, descricao, apelido, valor, data, hora, natureza, status, conta_id, cartao_id, entidade, emprestimo_id, emprestimo_papel, categoria:categorias(id, nome)"

function normalizarEmp(e: Record<string, unknown>): Emprestimo {
  return { ...(e as Emprestimo), valor: Number(e.valor) }
}
function normalizarMov(t: Record<string, unknown>): MovimentoEmprestimo {
  return { ...(t as MovimentoEmprestimo), valor: Number(t.valor) }
}

/** Todos os empréstimos com os registros ligados */
export function useEmprestimos() {
  return useQuery({
    queryKey: ["emprestimos"],
    enabled: !!supabase && temEmprestimos(),
    queryFn: async () => {
      const [{ data: emps, error }, { data: movs, error: e2 }, metas] = await Promise.all([
        db().from("emprestimos").select("*").order("data", { ascending: false }).order("criado_em", { ascending: false }),
        db().from("transacoes").select(SELECT_MOV).not("emprestimo_id", "is", null).order("data").order("hora", { nullsFirst: false }).limit(5000),
        lerMetas(),
      ])
      if (error) throw new Error(error.message)
      if (e2) throw new Error(e2.message)
      const porEmp = new Map<string, MovimentoEmprestimo[]>()
      for (const t of (movs ?? []).map((x) => normalizarMov(x as unknown as Record<string, unknown>)))
        porEmp.set(t.emprestimo_id, [...(porEmp.get(t.emprestimo_id) ?? []), t])
      return (emps ?? []).map((e) => completar(normalizarEmp(e), porEmp.get(e.id as string) ?? [], metas[e.id as string]))
    },
  })
}

/** Empréstimos ligados a uma fatura (parte de uma entidade paga pela outra) */
export function useEmprestimosDaFatura(faturaId: string | undefined) {
  const todos = useEmprestimos()
  return { ...todos, data: todos.data?.filter((e) => e.fatura_id === faturaId) }
}

/** Fontes do pagamento gravadas na fatura */
export function useFontesDaFatura(faturaId: string | undefined) {
  return useQuery({
    queryKey: ["fatura", "fontes", faturaId],
    enabled: !!faturaId && !!supabase && temEmprestimos(),
    queryFn: async () => {
      const { data, error } = await db().from("faturas").select("fontes_pagamento").eq("id", faturaId!).maybeSingle()
      if (error) throw new Error(error.message)
      return ((data?.fontes_pagamento as FontePagamento[] | null) ?? []).map((f) => ({ ...f, valor: Number(f.valor) }))
    },
  })
}

export function useInvalidarAcerto() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ["emprestimos", "lancamentos", "fatura", "faturas", "faturas-a-pagar", "pagamentos", "itens", "historico"].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

// ---------------------------------------------------------------------------
// Saldo

/**
 * Saldo da conta no fim do dia `ate`, só com o que é dinheiro de verdade: confirmados
 * (e, para uma data futura, os previstos de hoje até lá). Mesma âncora do saldo inicial
 * usada no resto do app. `ignorar`: registros que não contam (ex.: o próprio pagamento editado).
 */
export async function saldoDaConta(conta: Conta, ate: string, ignorar: string[] = []): Promise<number> {
  const ancora = conta.data_saldo_inicial
  const hoje = hojeISO()
  let q = db().from("transacoes").select("id, valor, natureza, data, status").eq("conta_id", conta.id)
  // Depois da âncora: soma até `ate`. Antes dela: desfaz o que houve entre `ate` e a âncora.
  q = ate >= ancora ? q.gte("data", ancora).lte("data", ate) : q.gt("data", ate).lt("data", ancora)
  const { data, error } = await q.limit(20000)
  if (error) throw new Error(error.message)
  let saldo = conta.saldo_inicial
  for (const t of data ?? []) {
    if (ignorar.includes(t.id as string)) continue
    const conta_ = t.status === "pago" || (ate > hoje && (t.data as string) > hoje && ate >= ancora)
    if (!conta_) continue
    const v = Number(t.valor) * (entra(t.natureza as string) ? 1 : -1)
    saldo += ate >= ancora ? v : -v
  }
  return r2(saldo)
}

// ---------------------------------------------------------------------------
// Empréstimos

export type NovoEmprestimo = Pick<Emprestimo, "descricao" | "credor" | "devedor" | "valor" | "data"> &
  Partial<Pick<Emprestimo, "credor_conta_id" | "devedor_conta_id" | "observacao" | "fatura_id" | "status" | "divisao_transacao_id">>

export async function criarEmprestimo(
  novo: NovoEmprestimo,
  ligar: { ids: string[]; papel: "origem" | "devolucao" } | null = null,
): Promise<Emprestimo> {
  const { data } = checar(await db().from("emprestimos").insert(novo).select("*").single())
  const emp = normalizarEmp(data as Record<string, unknown>)
  if (ligar && ligar.ids.length) await vincularRegistros(emp.id, ligar.ids, ligar.papel)
  return emp
}

export async function atualizarEmprestimo(id: string, campos: Partial<Omit<Emprestimo, "id" | "criado_em">>) {
  checar(await db().from("emprestimos").update(campos).eq("id", id))
}

// Empréstimos apagados porque o lançamento de origem foi excluído: guardados para o "Desfazer"
// (a tabela de empréstimos não entra no histórico). Ao desfazer, o empréstimo volta antes dos
// registros que apontam para ele.
const apagadosJunto = new Map<string, Record<string, unknown>>()
antesDeReverter(async (antes) => {
  const id = antes.emprestimo_id as string | undefined
  const linha = id ? apagadosJunto.get(id) : undefined
  if (!id || !linha) return
  apagadosJunto.delete(id)
  const { error } = await db().from("emprestimos").insert(linha)
  if (error && !/duplicate/i.test(error.message)) throw new Error(error.message)
})

/**
 * Depois de excluir lançamentos: o empréstimo que ficou sem nenhum registro de origem não tem
 * mais motivo (não houve empréstimo). Apaga o empréstimo e a volta prevista (ainda não confirmada).
 * Devolve quantos foram apagados.
 */
export async function apagarEmprestimosSemOrigem(ids: (string | null | undefined)[]) {
  if (!temEmprestimos()) return 0
  let n = 0
  for (const id of new Set(ids.filter(Boolean) as string[])) {
    const { data: origens } = checar(await db().from("transacoes").select("id").eq("emprestimo_id", id).eq("emprestimo_papel", "origem").limit(1))
    if (origens?.length) continue
    const { data: linha } = checar(await db().from("emprestimos").select("*").eq("id", id).maybeSingle())
    if (!linha) continue
    // Volta prevista (pendente) sai junto; devolução já confirmada continua, só sem a ligação
    checar(await db().from("transacoes").delete().eq("emprestimo_id", id).eq("emprestimo_papel", "devolucao").eq("status", "pendente"))
    apagadosJunto.set(id, linha as Record<string, unknown>)
    checar(await db().from("emprestimos").delete().eq("id", id))
    n++
  }
  return n
}

/** Aviso de que o empréstimo saiu junto (o "Desfazer" da exclusão traz os dois de volta) */
export function avisarEmprestimosApagados(n: number) {
  if (!n) return
  toast.info(n > 1 ? `${n} empréstimos saíram do Acerto de contas` : "O empréstimo saiu do Acerto de contas", {
    description: "O lançamento que o originou foi excluído. O “Desfazer” da exclusão traz os dois de volta.",
  })
}

/** Exclui o empréstimo; os registros continuam, só deixam de estar ligados */
export async function excluirEmprestimo(id: string) {
  checar(await db().from("transacoes").update({ emprestimo_id: null, emprestimo_papel: null }).eq("emprestimo_id", id))
  checar(await db().from("emprestimos").delete().eq("id", id))
}

export async function vincularRegistros(emprestimoId: string, ids: string[], papel: "origem" | "devolucao") {
  checar(await db().from("transacoes").update({ emprestimo_id: emprestimoId, emprestimo_papel: papel }).in("id", ids))
}

export async function desvincularRegistro(id: string) {
  checar(await db().from("transacoes").update({ emprestimo_id: null, emprestimo_papel: null }).eq("id", id))
}

/**
 * Marca os registros como "não conta nos gastos" (troca) ou volta a contar.
 * Empréstimo a uma pessoa normalmente não é gasto; a compra da empresa paga com conta pessoal é.
 */
export async function marcarForaDosGastos(ids: string[], fora: boolean) {
  if (!ids.length || !temColunaTroca()) return
  checar(await db().from("transacoes").update({ troca: fora }).in("id", ids))
}

/**
 * Lança a volta prevista do empréstimo (ligada a ele como devolução, ainda prevista):
 * - eu emprestei (credor é conta minha): receita prevista na conta escolhida;
 * - eu devo a alguém de fora: despesa prevista na minha conta;
 * - entre duas contas minhas: transferência prevista.
 * Quando for confirmada, o empréstimo é quitado sozinho (se cobrir o que falta).
 */
export async function preverDevolucao(
  emp: Pick<Emprestimo, "id" | "credor" | "devedor" | "credor_conta_id" | "devedor_conta_id">,
  { valor, data, contaId, entidade = "pessoal" }: { valor: number; data: string; contaId: string; entidade?: Entidade },
): Promise<string[]> {
  const doisLados = !!emp.credor_conta_id && !!emp.devedor_conta_id
  const euDevo = !emp.credor_conta_id && !!emp.devedor_conta_id
  const base = {
    valor,
    data,
    status: "pendente",
    entidade,
    etiquetas: [],
    emprestimo_id: emp.id,
    emprestimo_papel: "devolucao",
    ...(temColunaTroca() ? { troca: true } : {}),
  }
  let linhas: Record<string, unknown>[]
  if (doisLados) {
    const vinculo = crypto.randomUUID()
    const descricao = `Devolução prevista: ${emp.devedor} → ${emp.credor}`
    linhas = [
      { ...base, descricao, natureza: "transferencia_saida", conta_id: emp.devedor_conta_id, vinculo_id: vinculo },
      { ...base, descricao, natureza: "transferencia_entrada", conta_id: emp.credor_conta_id, vinculo_id: vinculo },
    ]
  } else if (euDevo) {
    linhas = [{ ...base, descricao: `Pagar ${emp.credor} (empréstimo)`, natureza: "despesa", conta_id: contaId }]
  } else {
    linhas = [{ ...base, descricao: `${emp.devedor} vai pagar (empréstimo)`, natureza: "receita", conta_id: contaId }]
  }
  const { data: criados } = checar(await db().from("transacoes").insert(linhas).select("id"))
  return (criados ?? []).map((c) => c.id as string)
}

/** Registros que mudaram (confirmados, voltaram para previsto, excluídos): atualiza os empréstimos deles */
export async function atualizarQuitacaoDe(itens: { emprestimo_id?: string | null }[]) {
  if (!temEmprestimos()) return
  const ids = [...new Set(itens.map((t) => t.emprestimo_id).filter(Boolean))] as string[]
  for (const id of ids) await atualizarQuitacao(id)
}

/** Depois de uma devolução: quitado quando já voltou tudo (e volta a pendente se não) */
export async function atualizarQuitacao(emprestimoId: string) {
  const [{ data: e }, { data: movs }] = await Promise.all([
    db().from("emprestimos").select("*").eq("id", emprestimoId).maybeSingle(),
    db().from("transacoes").select(SELECT_MOV).eq("emprestimo_id", emprestimoId),
  ])
  if (!e || e.status === "ignorado") return
  const devolvido = calcularDevolvido((movs ?? []).map((x) => normalizarMov(x as unknown as Record<string, unknown>)))
  const status: SituacaoEmprestimo = devolvido >= Number(e.valor) - TOLERANCIA ? "quitado" : "pendente"
  if (status !== e.status) await atualizarEmprestimo(emprestimoId, { status })
}

/** Mudança no saldo de uma conta (para oferecer atualizar o saldo informado do banco) */
export type Delta = { contaId: string; delta: number }

/**
 * Movimento de dinheiro entre contas (ou com alguém de fora do app):
 * - duas contas: transferência (saída numa, entrada na outra), ligadas pelo mesmo vinculo_id;
 * - só a de origem: despesa; só a de destino: receita.
 * Devolve os ids criados e o que mudou no saldo de cada conta (só confirmados).
 */
export async function moverDinheiro({
  deContaId,
  paraContaId,
  valor,
  data,
  descricao,
  hora: horaDada,
  entidade = "pessoal",
  emprestimo,
}: {
  deContaId: string | null
  paraContaId: string | null
  valor: number
  data: string
  descricao: string
  /** "HH:MM" ou null (sem hora); sem o campo: agora, se a data for hoje */
  hora?: string | null
  entidade?: Entidade
  emprestimo?: { id: string; papel: "origem" | "devolucao" }
}): Promise<{ ids: string[]; deltas: Delta[] }> {
  const status = data > hojeISO() ? "pendente" : "pago"
  const hora = horaDada !== undefined ? horaDada : data === hojeISO() ? horaAgora() : null
  const vinculo = deContaId && paraContaId ? crypto.randomUUID() : null
  const extra = emprestimo ? { emprestimo_id: emprestimo.id, emprestimo_papel: emprestimo.papel } : {}
  const linhas: Record<string, unknown>[] = []
  const deltas: Delta[] = []
  const base = { descricao, valor, data, status, entidade, etiquetas: [], ...(vinculo ? { vinculo_id: vinculo } : {}), ...extra }
  if (deContaId) {
    linhas.push(comHora({ ...base, natureza: paraContaId ? "transferencia_saida" : "despesa", conta_id: deContaId }, hora))
    if (status === "pago") deltas.push({ contaId: deContaId, delta: -valor })
  }
  if (paraContaId) {
    linhas.push(comHora({ ...base, natureza: deContaId ? "transferencia_entrada" : "receita", conta_id: paraContaId }, hora))
    if (status === "pago") deltas.push({ contaId: paraContaId, delta: valor })
  }
  if (!linhas.length) return { ids: [], deltas: [] }
  const { data: criados } = checar(await db().from("transacoes").insert(linhas).select("id"))
  return { ids: (criados ?? []).map((c) => c.id as string), deltas }
}

/** Registra uma devolução (cria os registros ligados ao empréstimo e atualiza a quitação) */
export async function registrarDevolucao(
  emp: Emprestimo,
  { valor, data, hora, deContaId, paraContaId, forma }: { valor: number; data: string; hora?: string | null; deContaId: string | null; paraContaId: string | null; forma?: string | null },
) {
  const r = await moverDinheiro({
    deContaId,
    paraContaId,
    valor,
    data,
    hora,
    descricao: forma ? `Devolução (${forma}): ${emp.descricao}` : `Devolução: ${emp.descricao}`,
    emprestimo: { id: emp.id, papel: "devolucao" },
  })
  // Parte de alguém numa conta dividida: o dinheiro que volta não é receita minha
  if (emp.divisao_transacao_id) await marcarForaDosGastos(r.ids, true)
  await atualizarQuitacao(emp.id)
  return r
}

// ---------------------------------------------------------------------------
// Pagamento de fatura com dinheiro de outro lugar

/** Fonte ainda não gravada: de onde veio, quanto, se é empréstimo e se precisa entrar na carteira antes */
export type FonteNova = {
  deContaId: string
  valor: number
  emprestimo: boolean
  /** Já está registrada no app? (então só anota na fatura, sem criar a transferência) */
  jaRegistrada: boolean
  /** Transferência já registrada que pagou esta parte (vinculo_id), para não contar em outra fatura */
  repasseId?: string
  /** Carteira sem dinheiro suficiente: registra antes uma entrada na carteira */
  entradaCarteira?: { valor: number; descricao: string } | null
}

/** Uma conta cobrindo a parte da outra entidade na fatura (vira empréstimo, ou fica em Ignorados) */
export type CoberturaFatura = {
  credorContaId: string
  devedorContaId: string
  valor: number
  status: "pendente" | "ignorado"
  descricao: string
  observacao: string | null
}

/** O que um pagamento criou (para desfazer tudo junto e avisar os saldos) */
export type RegistroPagamento = {
  faturaId: string
  pagamentoId: string
  transacoes: string[]
  emprestimos: string[]
  deltas: Delta[]
  /** Frases do que foi feito (para o aviso) */
  resumo: string[]
}

export async function pagarFaturaComFontes({
  faturaId,
  descricao,
  contaId,
  valor,
  data,
  hora,
  fontes,
  contas,
  cobertura,
}: {
  faturaId: string
  descricao: string
  contaId: string
  valor: number
  data: string
  /** Hora do pagamento (e das transferências criadas para ele); sem o campo: agora, se a data for hoje */
  hora?: string | null
  fontes: FonteNova[]
  contas: Conta[]
  cobertura?: CoberturaFatura | null
}): Promise<RegistroPagamento> {
  const nome = (id: string) => contas.find((c) => c.id === id)?.nome ?? "conta"
  // O id do pagamento já nasce aqui: as fontes e os empréstimos ficam ligados a ele
  const pagamentoId = crypto.randomUUID()
  const reg: RegistroPagamento = { faturaId, pagamentoId, transacoes: [], emprestimos: [], deltas: [], resumo: [] }
  const gravadas: FontePagamento[] = []
  try {
    for (const f of fontes) {
      if (!f.valor || f.valor <= 0 || f.deContaId === contaId) continue
      // Carteira sem o dinheiro todo: de onde veio o dinheiro que estava na mão
      if (f.entradaCarteira && f.entradaCarteira.valor > 0) {
        const r = await moverDinheiro({ deContaId: null, paraContaId: f.deContaId, valor: f.entradaCarteira.valor, data, hora, descricao: f.entradaCarteira.descricao || "Dinheiro na carteira" })
        reg.transacoes.push(...r.ids)
        reg.deltas.push(...r.deltas)
        reg.resumo.push(`Entrada de ${fmt(f.entradaCarteira.valor)} na carteira`)
      }
      let emprestimoId: string | null = null
      if (f.emprestimo && temEmprestimos()) {
        const emp = await criarEmprestimo({
          descricao: `${nome(f.deContaId)} emprestou para ${descricao}`,
          credor: nome(f.deContaId),
          devedor: nome(contaId),
          credor_conta_id: f.deContaId,
          devedor_conta_id: contaId,
          valor: f.valor,
          data,
          fatura_id: faturaId,
        })
        emprestimoId = emp.id
        reg.emprestimos.push(emp.id)
        reg.resumo.push(`Empréstimo: ${nome(contaId)} deve ${fmt(f.valor)} ao ${nome(f.deContaId)}`)
      }
      let ids: string[] = []
      if (!f.jaRegistrada) {
        const r = await moverDinheiro({
          deContaId: f.deContaId,
          paraContaId: contaId,
          valor: f.valor,
          data,
          hora,
          descricao: `Para pagar ${descricao}`,
          emprestimo: emprestimoId ? { id: emprestimoId, papel: "origem" } : undefined,
        })
        ids = r.ids
        reg.transacoes.push(...r.ids)
        reg.deltas.push(...r.deltas)
        reg.resumo.push(`Transferência ${nome(f.deContaId)} → ${nome(contaId)}: ${fmt(f.valor)}`)
      } else if (f.repasseId) {
        reg.resumo.push(`${fmt(f.valor)} já tinham vindo do ${nome(f.deContaId)}`)
      }
      gravadas.push({
        id: crypto.randomUUID(),
        tipo: "transferencia",
        de_conta_id: f.deContaId,
        para_conta_id: contaId,
        valor: f.valor,
        emprestimo: f.emprestimo,
        transacoes: ids,
        pagamento_id: pagamentoId,
        emprestimo_id: emprestimoId,
        ...(f.repasseId ? { repasse_id: f.repasseId } : {}),
      })
    }
    checar(
      await db()
        .from("transacoes")
        .insert(
          comHora(
            { id: pagamentoId, natureza: "pagamento_fatura", descricao, valor, data, status: "pago", conta_id: contaId, fatura_paga_id: faturaId, entidade: "pessoal" },
            hora !== undefined ? hora : data === hojeISO() ? horaAgora() : null,
          ),
        ),
    )
    if (data <= hojeISO()) reg.deltas.push({ contaId, delta: -valor })
    reg.resumo.unshift(`Pagamento de ${fmt(valor)} no ${nome(contaId)}`)
    if (cobertura && cobertura.valor > TOLERANCIA && temEmprestimos()) {
      const emp = await criarEmprestimo({
        descricao: cobertura.descricao,
        credor: nome(cobertura.credorContaId),
        devedor: nome(cobertura.devedorContaId),
        credor_conta_id: cobertura.credorContaId,
        devedor_conta_id: cobertura.devedorContaId,
        valor: cobertura.valor,
        data,
        fatura_id: faturaId,
        status: cobertura.status,
        observacao: cobertura.observacao,
      })
      reg.emprestimos.push(emp.id)
      reg.resumo.push(
        cobertura.status === "pendente"
          ? `Empréstimo: ${nome(cobertura.devedorContaId)} deve ${fmt(cobertura.valor)} ao ${nome(cobertura.credorContaId)}`
          : `${fmt(cobertura.valor)} coberto pelo ${nome(cobertura.credorContaId)} (em Ignorados)`,
      )
      gravadas.push({
        id: crypto.randomUUID(),
        tipo: "cobertura",
        de_conta_id: cobertura.credorContaId,
        para_conta_id: cobertura.devedorContaId,
        valor: cobertura.valor,
        emprestimo: true,
        transacoes: [],
        pagamento_id: pagamentoId,
        emprestimo_id: emp.id,
      })
    }
    if (gravadas.length) await adicionarFontes(faturaId, gravadas)
    await recalcularSituacaoFatura(faturaId)
    return reg
  } catch (e) {
    // Deu erro no meio: não deixa pedaços soltos
    await desfazerPagamentoCriado(reg).catch(() => undefined)
    throw e
  }
}

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Desfaz um pagamento recém-criado: apaga o pagamento, as transferências, os empréstimos e as anotações */
export async function desfazerPagamentoCriado(reg: RegistroPagamento) {
  const ids = [reg.pagamentoId, ...reg.transacoes]
  checar(await db().from("transacoes").delete().in("id", ids))
  if (reg.emprestimos.length) checar(await db().from("emprestimos").delete().in("id", reg.emprestimos))
  if (temEmprestimos()) {
    const { data } = checar(await db().from("faturas").select("fontes_pagamento").eq("id", reg.faturaId).maybeSingle())
    const atuais = (data?.fontes_pagamento as FontePagamento[] | null) ?? []
    checar(await db().from("faturas").update({ fontes_pagamento: atuais.filter((f) => f.pagamento_id !== reg.pagamentoId) }).eq("id", reg.faturaId))
  }
  await recalcularSituacaoFatura(reg.faturaId)
}

/** Acrescenta fontes às já anotadas na fatura */
/** Tira uma anotação de fonte (pelo id) — usado só ao desfazer */
export async function tirarFonte(faturaId: string, fonteId: string) {
  const { data } = checar(await db().from("faturas").select("fontes_pagamento").eq("id", faturaId).maybeSingle())
  const atuais = (data?.fontes_pagamento as FontePagamento[] | null) ?? []
  checar(await db().from("faturas").update({ fontes_pagamento: atuais.filter((f) => f.id !== fonteId) }).eq("id", faturaId))
}

export async function adicionarFontes(faturaId: string, novas: FontePagamento[]) {
  if (!temEmprestimos()) return
  const { data } = checar(await db().from("faturas").select("fontes_pagamento").eq("id", faturaId).maybeSingle())
  const atuais = (data?.fontes_pagamento as FontePagamento[] | null) ?? []
  checar(await db().from("faturas").update({ fontes_pagamento: [...atuais, ...novas] }).eq("id", faturaId))
}

// ---------------------------------------------------------------------------
// Desfazer / excluir um pagamento que já existe, levando junto o que ele criou

type MovSimples = { id: string; descricao: string; valor: number; natureza: string; conta_id: string | null; status: string; data: string }

export type Relacionados = {
  fontes: FontePagamento[]
  /** Anotações da fatura que não são deste pagamento (ficam) */
  manter: FontePagamento[]
  transacoes: MovSimples[]
  emprestimos: Emprestimo[]
}

/** O que foi criado junto com este pagamento (transferências, empréstimos, anotações na fatura) */
export async function relacionadosDoPagamento(faturaId: string, pagamentoId: string): Promise<Relacionados> {
  if (!temEmprestimos()) return { fontes: [], manter: [], transacoes: [], emprestimos: [] }
  const [{ data: f }, { data: pags }] = await Promise.all([
    db().from("faturas").select("fontes_pagamento").eq("id", faturaId).maybeSingle(),
    db().from("transacoes").select("id").eq("fatura_paga_id", faturaId),
  ])
  const todas = ((f?.fontes_pagamento as FontePagamento[] | null) ?? []).map((x) => ({ ...x, valor: Number(x.valor) }))
  const unico = (pags ?? []).length <= 1
  // Anotações antigas (sem o id do pagamento) contam quando a fatura só tem este pagamento
  const deste = (x: FontePagamento) => x.pagamento_id === pagamentoId || (!x.pagamento_id && unico)
  const fontes = todas.filter(deste)
  const manter = todas.filter((x) => !deste(x))
  const idsTx = [...new Set(fontes.flatMap((x) => x.transacoes ?? []))]
  const idsEmp = new Set(fontes.map((x) => x.emprestimo_id).filter(Boolean) as string[])
  const [{ data: txs }, { data: emps }] = await Promise.all([
    idsTx.length ? db().from("transacoes").select("id, descricao, valor, natureza, conta_id, status, data").in("id", idsTx) : Promise.resolve({ data: [] }),
    db().from("emprestimos").select("*").eq("fatura_id", faturaId),
  ])
  const emprestimos = ((emps ?? []) as Record<string, unknown>[])
    .map(normalizarEmp)
    // Empréstimos antigos (sem ligação guardada) da fatura de um pagamento só também vão junto
    .filter((e) => idsEmp.has(e.id) || (unico && !todas.some((x) => x.emprestimo_id === e.id)))
  return { fontes, manter, transacoes: ((txs ?? []) as MovSimples[]).map((t) => ({ ...t, valor: Number(t.valor) })), emprestimos }
}

/**
 * Tira o pagamento da fatura:
 * - "tudo": exclui o pagamento e o que veio junto (transferências, empréstimos, anotações);
 * - "pagamento": exclui só o pagamento;
 * - "desvincular": o pagamento continua na conta como despesa comum.
 * Devolve os saldos que mudaram, o que foi feito e como desfazer.
 */
export async function tirarPagamento(
  faturaId: string,
  pagamento: { id: string; valor: number; conta_id: string | null; status: string; data: string; descricao: string },
  modo: "tudo" | "pagamento" | "desvincular",
  contas: Conta[],
  marco: number | null,
  desfazerDesde: (marco: number) => Promise<unknown>,
) {
  const nome = (id: string | null) => contas.find((c) => c.id === id)?.nome ?? "conta"
  const rel: Relacionados = modo === "tudo" ? await relacionadosDoPagamento(faturaId, pagamento.id) : { fontes: [], manter: [], transacoes: [], emprestimos: [] }
  const { data: f } = temEmprestimos() ? checar(await db().from("faturas").select("fontes_pagamento").eq("id", faturaId).maybeSingle()) : { data: null }
  const fontesAntes = (f?.fontes_pagamento as FontePagamento[] | null) ?? []
  const deltas: Delta[] = []
  const resumo: string[] = []
  const conta = (t: { status: string; data: string }) => t.status === "pago" && t.data <= hojeISO()

  if (modo === "desvincular") {
    checar(await db().from("transacoes").update({ natureza: "despesa", fatura_paga_id: null }).eq("id", pagamento.id))
    resumo.push(`${fmt(pagamento.valor)} continua no ${nome(pagamento.conta_id)} como despesa`)
  } else {
    checar(await db().from("transacoes").delete().eq("id", pagamento.id))
    if (pagamento.conta_id && conta(pagamento)) deltas.push({ contaId: pagamento.conta_id, delta: pagamento.valor })
    resumo.push(`Pagamento de ${fmt(pagamento.valor)} excluído do ${nome(pagamento.conta_id)}`)
  }
  if (modo === "tudo") {
    if (rel.transacoes.length) {
      checar(await db().from("transacoes").delete().in("id", rel.transacoes.map((t) => t.id)))
      for (const t of rel.transacoes) if (t.conta_id && conta(t)) deltas.push({ contaId: t.conta_id, delta: ehEntrada(t.natureza) ? -t.valor : t.valor })
      // Transferência: os dois lados contam como uma só frase
      const vistos = new Set<string>()
      for (const t of rel.transacoes) {
        const k = `${t.descricao}|${t.valor}`
        if (vistos.has(k)) continue
        vistos.add(k)
        resumo.push(`${t.descricao} (${fmt(t.valor)}) excluída`)
      }
    }
    if (rel.emprestimos.length) {
      checar(await db().from("emprestimos").delete().in("id", rel.emprestimos.map((e) => e.id)))
      for (const e of rel.emprestimos) resumo.push(`Empréstimo excluído: ${e.devedor} devia ${fmt(e.valor)} ao ${e.credor}`)
    }
    if (rel.fontes.length) checar(await db().from("faturas").update({ fontes_pagamento: rel.manter }).eq("id", faturaId))
  }
  await recalcularSituacaoFatura(faturaId)

  const desfazer = async () => {
    // Primeiro os empréstimos (os registros apontam para eles), depois os registros, depois as anotações
    if (rel.emprestimos.length) checar(await db().from("emprestimos").insert(rel.emprestimos.map(({ ...e }) => e)))
    if (marco !== null) await desfazerDesde(marco)
    if (temEmprestimos()) checar(await db().from("faturas").update({ fontes_pagamento: fontesAntes }).eq("id", faturaId))
    await recalcularSituacaoFatura(faturaId)
  }
  return { deltas, resumo, desfazer }
}

// ---------------------------------------------------------------------------
// Resumo do pagamento da fatura: quem colocou quanto x de quem era a despesa

/** Uma linha de "de onde saiu o dinheiro": a conta, quanto e para que parte foi */
export type LinhaResumo = {
  contaId: string
  conta: Conta | undefined
  valor: number
  /** "propria": pagou a parte da própria entidade; "emprestado": cobriu a parte da outra */
  tipo: "propria" | "emprestado"
  /** Para qual parte o dinheiro foi */
  para: Entidade
  /** Mandado por transferência para esta conta (que pagou a fatura) */
  via: string | null
}

export type ResumoPagamento = {
  linhas: LinhaResumo[]
  colocado: Record<Entidade, number>
  parte: Record<Entidade, number>
  /** > 0: a empresa colocou a menos (deve ao pessoal); < 0: o pessoal deve à empresa */
  empresaDeve: number
  pagoTotal: number
}

export function resumoDoPagamento(
  parteEmpresa: number,
  totalFatura: number,
  pagamentos: { conta_id: string | null; valor: number }[],
  fontes: FontePagamento[],
  contas: Conta[],
): ResumoPagamento {
  const porConta = new Map<string, number>()
  const via = new Map<string, string>()
  const somar = (id: string, v: number) => porConta.set(id, r2((porConta.get(id) ?? 0) + v))
  for (const p of pagamentos) if (p.conta_id) somar(p.conta_id, p.valor)
  // Transferência que não é empréstimo: o dinheiro foi colocado por quem mandou
  for (const f of fontes)
    if (!f.emprestimo && f.tipo !== "cobertura") {
      somar(f.de_conta_id, f.valor)
      somar(f.para_conta_id, -f.valor)
      via.set(f.de_conta_id, f.para_conta_id)
    }
  const contaDe = (id: string) => contas.find((c) => c.id === id)
  const entidadeDe = (id: string) => contaDe(id)?.entidade_padrao ?? "pessoal"
  const colocado: Record<Entidade, number> = { pessoal: 0, empresa: 0 }
  for (const [id, v] of porConta) colocado[entidadeDe(id)] = r2(colocado[entidadeDe(id)] + v)
  const pagoTotal = r2(colocado.pessoal + colocado.empresa)
  const base = Math.min(pagoTotal, totalFatura)
  const empresa = Math.min(parteEmpresa, base)
  const parte: Record<Entidade, number> = { empresa: r2(empresa), pessoal: r2(base - empresa) }

  // Cada conta paga primeiro a parte da própria entidade; o que passar disso cobriu a outra
  const linhas: LinhaResumo[] = []
  for (const ent of ["empresa", "pessoal"] as Entidade[]) {
    let falta = parte[ent]
    const outra: Entidade = ent === "empresa" ? "pessoal" : "empresa"
    const daEnt = [...porConta.entries()].filter(([id, v]) => entidadeDe(id) === ent && v > TOLERANCIA).sort((a, b) => b[1] - a[1])
    for (const [id, v] of daEnt) {
      const propria = r2(Math.min(v, Math.max(falta, 0)))
      falta = r2(falta - propria)
      const extra = r2(v - propria)
      const viaNome = via.has(id) ? (contaDe(via.get(id)!)?.nome ?? null) : null
      if (propria > TOLERANCIA) linhas.push({ contaId: id, conta: contaDe(id), valor: propria, tipo: "propria", para: ent, via: viaNome })
      if (extra > TOLERANCIA) linhas.push({ contaId: id, conta: contaDe(id), valor: extra, tipo: "emprestado", para: outra, via: viaNome })
    }
  }
  return { linhas, colocado, parte, empresaDeve: r2(parte.empresa - colocado.empresa), pagoTotal }
}

// ---------------------------------------------------------------------------
// Trocas antigas (marcadas antes de existir o Acerto de contas)

type LinhaTroca = { id: string; descricao: string; apelido: string | null; valor: number; natureza: string; vinculo_id: string | null; conta_id: string | null; data: string }

/** Trocas em aberto que ainda não estão no Acerto (o que saiu e não voltou, ou o contrário) */
export function useTrocasForaDoAcerto() {
  return useQuery({
    queryKey: ["emprestimos", "trocas-antigas"],
    enabled: !!supabase && temEmprestimos() && temColunaTroca(),
    queryFn: async () => {
      const { data, error } = await db()
        .from("transacoes")
        .select("id, descricao, apelido, valor, natureza, vinculo_id, conta_id, data")
        .eq("troca", true)
        .is("emprestimo_id", null)
        .limit(3000)
      if (error) throw new Error(error.message)
      const grupos = new Map<string, LinhaTroca[]>()
      for (const t of (data ?? []).map((x) => ({ ...x, valor: Number(x.valor) })) as LinhaTroca[]) {
        const k = t.vinculo_id ?? t.id
        grupos.set(k, [...(grupos.get(k) ?? []), t])
      }
      return [...grupos.values()].filter((g) => {
        const saiu = g.filter((t) => !entra(t.natureza)).reduce((a, t) => a + t.valor, 0)
        const voltou = g.filter((t) => entra(t.natureza)).reduce((a, t) => a + t.valor, 0)
        return Math.abs(saiu - voltou) > TOLERANCIA
      })
    },
  })
}

/** Cria um empréstimo para cada troca em aberto (quem deve fica "A definir" para você editar) */
export async function trazerTrocasParaOAcerto(grupos: LinhaTroca[][], contas: Conta[]): Promise<string[]> {
  const nome = (id: string | null) => contas.find((c) => c.id === id)?.nome ?? "Conta"
  const criados: string[] = []
  for (const g of grupos) {
    const saidas = g.filter((t) => !entra(t.natureza))
    const entradas = g.filter((t) => entra(t.natureza))
    const saiu = r2(saidas.reduce((a, t) => a + t.valor, 0))
    const voltou = r2(entradas.reduce((a, t) => a + t.valor, 0))
    const euEmprestei = saiu > voltou
    const origem = euEmprestei ? saidas : entradas
    const volta = euEmprestei ? entradas : saidas
    const primeiro = [...origem].sort((a, b) => (a.data < b.data ? -1 : 1))[0]
    const emp = await criarEmprestimo({
      descricao: primeiro.apelido || primeiro.descricao,
      credor: euEmprestei ? nome(primeiro.conta_id) : "A definir",
      devedor: euEmprestei ? "A definir" : nome(primeiro.conta_id),
      credor_conta_id: euEmprestei ? primeiro.conta_id : null,
      devedor_conta_id: euEmprestei ? null : primeiro.conta_id,
      valor: euEmprestei ? saiu : voltou,
      data: primeiro.data,
    })
    criados.push(emp.id)
    await vincularRegistros(emp.id, origem.map((t) => t.id), "origem")
    if (volta.length) await vincularRegistros(emp.id, volta.map((t) => t.id), "devolucao")
    await atualizarQuitacao(emp.id)
  }
  return criados
}
