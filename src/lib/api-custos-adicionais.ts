// Histórico de custos adicionais de cada aparelho (manutenção, peça, frete…). O produto guarda a
// soma em custo_adicional (e custo_total = custo + adicional); cada lançamento aqui soma, muda ou
// tira dessa soma. O que já estava no campo antes do histórico aparece como "sem detalhe".
import { useQuery } from "@tanstack/react-query"

import { atualizarProduto, tabelaAusente, type ProdutoBrick } from "@/lib/api-brick"
import { supabase } from "@/lib/supabase"

const r2 = (v: number) => Math.round(v * 100) / 100
const n = (v: unknown) => (v == null ? 0 : Number(v))
export const SQL_CUSTOS_ADICIONAIS = "20261215000100_brick_custos_adicionais.sql"

export type TipoCusto = "manutencao" | "peca" | "frete" | "acessorio" | "outro"
export const NOMES_TIPO_CUSTO: Record<TipoCusto, string> = {
  manutencao: "Manutenção",
  peca: "Peça",
  frete: "Frete / juros",
  acessorio: "Acessório",
  outro: "Outro",
}

/** transacao_id: despesa lançada no extrato (undefined: falta a migração 20261217000100) */
export type CustoAdicional = { id: number; produto_id: number; data: string; valor: number; tipo: TipoCusto; descricao: string | null; transacao_id?: string | null }
export const SQL_CUSTOS_TRANSACAO = "20261217000100_brick_custos_transacao.sql"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T>(r: { data: T; error: { message: string } | null }) {
  if (r.error) throw new Error(tabelaAusente(r.error.message) ? `Falta rodar a migração ${SQL_CUSTOS_ADICIONAIS} no Supabase` : r.error.message)
  return r.data
}

/** Todos os custos, por aparelho (null: a tabela ainda não existe) */
export function useCustosAdicionais() {
  return useQuery({
    queryKey: ["brick", "custos-adicionais"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_custos_adicionais").select("*").order("data").order("id").limit(10000)
      if (r.error) {
        if (tabelaAusente(r.error.message)) return null
        throw new Error(r.error.message)
      }
      const mapa = new Map<number, CustoAdicional[]>()
      for (const c of (r.data ?? []) as CustoAdicional[]) mapa.set(c.produto_id, [...(mapa.get(c.produto_id) ?? []), { ...c, valor: n(c.valor) }])
      return mapa
    },
  })
}

/** O que está no custo adicional do produto sem lançamento no histórico (de antes dele existir) */
export function semDetalhe(p: Pick<ProdutoBrick, "custo_adicional">, lista: CustoAdicional[]) {
  return r2(n(p.custo_adicional) - lista.reduce((a, c) => a + c.valor, 0))
}

const RE_MANUTENCAO = /consert|manuten|reparo|assist[eê]ncia|troca d[ae] (tela|bateria)|tela|bateria|face ?id/i
/** Passou por manutenção: algum lançamento de manutenção (ou a descrição antiga fala de conserto) */
export function teveManutencao(p: Pick<ProdutoBrick, "desc_adicional" | "custo_adicional" | "status">, lista: CustoAdicional[] | undefined) {
  if (p.status === "em_manutencao" || lista?.some((c) => c.tipo === "manutencao")) return true
  return semDetalhe(p, lista ?? []) > 0.004 && RE_MANUTENCAO.test(p.desc_adicional ?? "")
}

/**
 * Muda a soma do produto: custo adicional, custo total e, se já foi vendido, o lucro gravado (o custo
 * a mais sai do lucro da venda). Devolve o novo custo adicional.
 */
async function somarNoProduto(p: ProdutoBrick, delta: number, descricao?: string | null) {
  const adicional = r2(Math.max(0, n(p.custo_adicional) + delta))
  await atualizarProduto(p.id, {
    custo_adicional: adicional,
    custo_total: r2(n(p.custo) + adicional),
    ...(p.status === "vendido" && p.preco_venda_final != null ? { lucro: r2((p.lucro != null ? n(p.lucro) : n(p.preco_venda_final) - n(p.custo_total)) - delta) } : {}),
    ...(descricao !== undefined ? { desc_adicional: descricao } : {}),
  })
  return adicional
}

/** Descrição curta para o campo antigo (aparece nas telas que ainda leem desc_adicional) */
function resumo(lista: Pick<CustoAdicional, "tipo" | "descricao">[], extra?: string | null) {
  const partes = lista.map((c) => c.descricao?.trim() || NOMES_TIPO_CUSTO[c.tipo])
  return [extra?.trim(), ...partes].filter(Boolean).join(" · ") || null
}

export type NovoCusto = { data: string; valor: number; tipo: TipoCusto; descricao: string }

/** Lança um custo; devolve o novo custo adicional do produto e o id do lançamento */
export async function adicionarCusto(p: ProdutoBrick, lista: CustoAdicional[], c: NovoCusto) {
  const novo = checar(
    await db().from("brick_custos_adicionais").insert({ produto_id: p.id, data: c.data, valor: r2(c.valor), tipo: c.tipo, descricao: c.descricao.trim() || null }).select("id").single(),
  ) as { id: number }
  const antigo = semDetalhe(p, lista) > 0.004 ? p.desc_adicional : null
  const adicional = await somarNoProduto(p, r2(c.valor), resumo([...lista, { tipo: c.tipo, descricao: c.descricao }], antigo))
  return { adicional, id: novo.id }
}

export async function editarCusto(p: ProdutoBrick, lista: CustoAdicional[], antigo: CustoAdicional, c: NovoCusto) {
  checar(await db().from("brick_custos_adicionais").update({ data: c.data, valor: r2(c.valor), tipo: c.tipo, descricao: c.descricao.trim() || null }).eq("id", antigo.id))
  const nova = lista.map((x) => (x.id === antigo.id ? { ...x, ...c } : x))
  const resto = semDetalhe(p, lista) > 0.004 ? p.desc_adicional : null
  return somarNoProduto(p, r2(c.valor - antigo.valor), resumo(nova, resto))
}

export async function excluirCusto(p: ProdutoBrick, lista: CustoAdicional[], c: CustoAdicional) {
  checar(await db().from("brick_custos_adicionais").delete().eq("id", c.id))
  const resto = semDetalhe(p, lista) > 0.004 ? p.desc_adicional : null
  return somarNoProduto(p, -c.valor, resumo(lista.filter((x) => x.id !== c.id), resto))
}

/** Transforma o valor "sem detalhe" (de antes do histórico) num lançamento com data e descrição */
export async function detalharSemDetalhe(p: ProdutoBrick, lista: CustoAdicional[], c: Omit<NovoCusto, "valor">) {
  const valor = semDetalhe(p, lista)
  if (valor <= 0.004) return n(p.custo_adicional)
  checar(await db().from("brick_custos_adicionais").insert({ produto_id: p.id, data: c.data, valor, tipo: c.tipo, descricao: c.descricao.trim() || null }))
  await atualizarProduto(p.id, { desc_adicional: resumo([...lista, { tipo: c.tipo, descricao: c.descricao }]) })
  return n(p.custo_adicional)
}

/** No cadastro de um aparelho novo com custo adicional: vira o primeiro lançamento do histórico */
export async function registrarCustoInicial(produtoId: number, valor: number, data: string, descricao: string | null, tipo: TipoCusto) {
  if (valor <= 0.004) return
  const r = await db().from("brick_custos_adicionais").insert({ produto_id: produtoId, data, valor: r2(valor), tipo, descricao: descricao?.trim() || null })
  if (r.error && !tabelaAusente(r.error.message)) throw new Error(r.error.message)
}
