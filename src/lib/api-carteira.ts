// Carteira do Brick (dinheiro vivo) e pagamentos divididos de compra e venda.
// Cada linha da carteira entra (+) ou sai (−); o banco impede o saldo de ficar negativo.
import { useQuery } from "@tanstack/react-query"

import { comHora } from "@/lib/hora"
import { tabelaAusente, tentar } from "@/lib/api-brick"
import { hojeISO } from "@/lib/datas"
import { supabase } from "@/lib/supabase"

export type TipoCarteira = "entrada" | "venda" | "compra" | "deposito" | "ajuste"
export type MovCarteira = {
  id: number
  data: string
  valor: number
  tipo: TipoCarteira
  descricao: string | null
  produto_id: number | null
  venda_adicional_id: number | null
  transacao_id: string | null
}
export const NOMES_TIPO_CARTEIRA: Record<TipoCarteira, string> = {
  entrada: "Entrada",
  venda: "Venda em dinheiro",
  compra: "Compra em dinheiro",
  deposito: "Depositado na conta",
  ajuste: "Ajuste",
}

const n = (v: unknown) => (v == null ? 0 : Number(v))
const r2 = (v: number) => Math.round(v * 100) / 100

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T>(r: { data: T; error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

export function useCarteira() {
  return useQuery({
    queryKey: ["brick", "carteira"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_carteira").select("*").order("data", { ascending: false }).order("id", { ascending: false }).limit(5000)
      // Migração ainda não rodada: carteira vazia e aviso
      if (r.error) {
        if (tabelaAusente(r.error.message)) return { movs: [] as MovCarteira[], saldo: 0, ausente: true }
        throw new Error(r.error.message)
      }
      const movs = ((r.data ?? []) as Record<string, unknown>[]).map((m) => ({ ...m, valor: n(m.valor) }) as MovCarteira)
      return { movs, saldo: r2(movs.reduce((a, m) => a + m.valor, 0)), ausente: false }
    },
  })
}

type Dono = { produtoId: number } | { vendaAdicionalId: number }
const colunaDe = (d: Dono) => ("produtoId" in d ? { produto_id: d.produtoId } : { venda_adicional_id: d.vendaAdicionalId })

export async function lancarCarteira(m: { data: string; valor: number; tipo: TipoCarteira; descricao?: string | null; transacao_id?: string | null } & Partial<Dono>) {
  const { produtoId, vendaAdicionalId, ...resto } = m as typeof m & { produtoId?: number; vendaAdicionalId?: number }
  checar(await db().from("brick_carteira").insert({ ...resto, produto_id: produtoId ?? null, venda_adicional_id: vendaAdicionalId ?? null }))
}

/** Dinheiro que já está lançado na carteira para esse dono e tipo (positivo) */
export function valorNaCarteira(movs: MovCarteira[], dono: Dono, tipo: TipoCarteira) {
  return r2(movs.filter((m) => m.tipo === tipo && ("produtoId" in dono ? m.produto_id === dono.produtoId : m.venda_adicional_id === dono.vendaAdicionalId)).reduce((a, m) => a + Math.abs(m.valor), 0))
}

/**
 * Troca o lançamento de carteira de um aparelho/avulso por um novo valor (0 = sem dinheiro).
 * Entrada (+) entra primeiro e a antiga sai depois; saída (−) é o contrário, para o saldo nunca passar por negativo.
 */
export async function trocarMovimento(dono: Dono, tipo: "venda" | "compra", valor: number, data: string, descricao: string) {
  const col = colunaDe(dono)
  const k = Object.keys(col)[0]
  const antigosR = (await tentar(db().from("brick_carteira").select("*").eq(k, Object.values(col)[0] as number).eq("tipo", tipo))) as { data?: Record<string, unknown>[] | null }
  const antigos = antigosR.data ?? []
  const ids = antigos.map((x) => x.id as number)
  const inserir = async () => {
    if (valor > 0) checar(await db().from("brick_carteira").insert({ ...col, data, tipo, descricao, valor: tipo === "venda" ? valor : -valor }))
  }
  const apagar = async () => {
    if (ids.length) checar(await db().from("brick_carteira").delete().in("id", ids))
  }
  if (tipo === "venda") {
    // Entra o novo antes de sair o antigo (o saldo nunca passa por negativo)
    let novoId: number | null = null
    if (valor > 0) novoId = (checar(await db().from("brick_carteira").insert({ ...col, data, tipo, descricao, valor }).select("id").single()) as { id: number }).id
    try {
      await apagar()
    } catch (e) {
      // Sem a entrada antiga a carteira ficaria negativa: mantém tudo como estava
      if (novoId) await db().from("brick_carteira").delete().eq("id", novoId)
      throw e
    }
  } else {
    await apagar()
    try {
      await inserir()
    } catch (e) {
      // Saldo insuficiente: devolve o lançamento antigo como estava
      if (antigos.length) await db().from("brick_carteira").insert(antigos.map(({ id: _id, criado_em: _c, ...resto }) => (void _id, void _c, resto)))
      throw e
    }
  }
}

/** Passa dinheiro da carteira para uma conta (depósito): lança a entrada na conta e tira da carteira */
export async function depositarNaConta(p: { valor: number; data: string; hora?: string | null; contaId: string }) {
  const criada = checar(
    await db()
      .from("transacoes")
      .insert(comHora({
        natureza: "receita",
        descricao: "Depósito de dinheiro (carteira do Brick)",
        valor: p.valor,
        data: p.data,
        status: p.data <= hojeISO() ? "pago" : "pendente",
        conta_id: p.contaId,
        entidade: "empresa",
        etiquetas: ["iPhone"],
        troca: true,
      }, p.hora))
      .select("id")
      .single(),
  ) as { id: string }
  try {
    await lancarCarteira({ data: p.data, valor: -p.valor, tipo: "deposito", descricao: "Depositado na conta", transacao_id: criada.id })
  } catch (e) {
    await db().from("transacoes").delete().eq("id", criada.id)
    throw e
  }
}

export async function excluirMovCarteira(id: number) {
  checar(await db().from("brick_carteira").delete().eq("id", id))
}

// ---------------------------------------------------------------------------
// Pagamentos divididos (Pix + cartão + dinheiro...)

export type MetodoPagamento = "pix" | "cartao" | "dinheiro"
export const NOMES_METODO: Record<MetodoPagamento, string> = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro" }
/** `data`: quando o dinheiro cai (ex.: cartão no dia útil seguinte); sem ela, a data da venda */
export type LinhaPagamento = { metodo: MetodoPagamento; valor: number; data?: string }

/** O que vai para o extrato, por data de recebimento (o dinheiro fica na carteira). Sem detalhe: tudo na data da venda */
export function recebimentosPorData(linhas: LinhaPagamento[], dataVenda: string, total: number) {
  const usadas = linhas.filter((l) => l.valor > 0)
  if (!usadas.length) return total > 0.005 ? [{ data: dataVenda, valor: r2(total) }] : []
  const m = new Map<string, number>()
  for (const l of usadas) if (l.metodo !== "dinheiro") m.set(l.data || dataVenda, r2((m.get(l.data || dataVenda) ?? 0) + l.valor))
  return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([data, valor]) => ({ data, valor }))
}

export const resumoPagamentos = (l: LinhaPagamento[]) =>
  l
    .filter((x) => x.valor > 0)
    .map((x) => `${NOMES_METODO[x.metodo]} ${x.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`)
    .join(" + ")

/** Guarda como foi pago (venda ou compra); o que foi em dinheiro entra (venda) ou sai (compra) da carteira */
export async function salvarPagamentos(dono: Dono, tipo: "venda" | "compra", linhas: LinhaPagamento[], data: string, descricao: string) {
  const col = colunaDe(dono)
  const k = Object.keys(col)[0]
  const v = Object.values(col)[0] as number
  const validas = linhas.filter((l) => l.valor > 0)
  const dinheiro = r2(validas.filter((l) => l.metodo === "dinheiro").reduce((a, l) => a + l.valor, 0))
  await trocarMovimento(dono, tipo, dinheiro, data, descricao)
  // As transações ligadas (extrato/cartão) continuam: só sai o detalhe "como foi pago"
  await tentar(db().from("brick_pagamentos").delete().eq(k, v).eq("tipo", tipo).is("transacao_id", null))
  if (validas.length) await tentar(db().from("brick_pagamentos").insert(validas.map((l) => ({ ...col, tipo, metodo: l.metodo, valor: l.valor, data: l.data || data }))))
}

export async function removerPagamentos(dono: Dono, tipo: "venda" | "compra") {
  const col = colunaDe(dono)
  const k = Object.keys(col)[0]
  const v = Object.values(col)[0] as number
  await tentar(db().from("brick_carteira").delete().eq(k, v).eq("tipo", tipo))
  await tentar(db().from("brick_pagamentos").delete().eq(k, v).eq("tipo", tipo).is("transacao_id", null))
}
