// Transações da empresa no Brick: as compras (parceladas contam uma vez), para ligar a aparelhos e
// pedidos, e o uso pessoal do dinheiro da empresa.
import { useQuery } from "@tanstack/react-query"

import { comHora } from "@/lib/hora"
import { useProdutosBrick } from "@/lib/api-brick"
import { usePagamentosBrick } from "@/lib/api-pedidos"
import { SELECT_COM_FATURA, idsCategoriasIphone, normalizar } from "@/lib/api-movimentos"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

const r2 = (v: number) => Math.round(v * 100) / 100

/** Compra parcelada conta uma vez só: as parcelas formam um grupo */
export const chaveDaCompra = (t: Pick<Transacao, "id" | "parcelamento_id">) => t.parcelamento_id ?? t.id

export type Compra = { chave: string; principal: Transacao; parcelas: Transacao[]; total: number }

export const ehSaida = (t: Transacao) => (t.cartao_id ? t.natureza === "despesa" : t.natureza === "despesa" || t.natureza === "transferencia_saida")
export const ehEntradaDeDinheiro = (t: Transacao) => (t.cartao_id ? t.natureza === "estorno" : t.natureza === "receita" || t.natureza === "transferencia_entrada")

export function agruparCompras(itens: Transacao[]): Compra[] {
  const mapa = new Map<string, Compra>()
  for (const t of itens) {
    const k = chaveDaCompra(t)
    const g = mapa.get(k)
    if (g) {
      g.parcelas.push(t)
      g.total = r2(g.total + t.valor)
      if ((t.parcela_numero ?? 0) < (g.principal.parcela_numero ?? 0)) g.principal = t
    } else mapa.set(k, { chave: k, principal: t, parcelas: [t], total: r2(t.valor) })
  }
  return [...mapa.values()].sort((a, b) => b.principal.data.localeCompare(a.principal.data))
}

// ---------------------------------------------------------------------------
// Transações da empresa

/**
 * Transações da empresa (marcadas como Empresa, com etiqueta ou categoria iPhone) mais as que já
 * estão ligadas a algum aparelho ou pedido, mesmo que não sejam da empresa.
 */
export function useTransacoesEmpresa() {
  const produtos = useProdutosBrick()
  const pagamentos = usePagamentosBrick()
  const ligadas = [
    ...new Set([
      ...(produtos.data ?? []).map((p) => p.compra_transacao_id).filter((x): x is string => !!x),
      ...(pagamentos.data ?? []).map((p) => p.transacao_id).filter((x): x is string => !!x),
    ]),
  ].sort()
  return useQuery({
    queryKey: ["lancamentos", "brick-empresa", ligadas.join(",")],
    enabled: !!supabase && !produtos.isLoading && !pagamentos.isLoading,
    queryFn: async () => {
      const categorias = await idsCategoriasIphone()
      const filtro = ["entidade.eq.empresa", "etiquetas.cs.{iPhone}"]
      if (categorias.length) filtro.push(`categoria_id.in.(${categorias.join(",")})`)
      if (ligadas.length) filtro.push(`id.in.(${ligadas.join(",")})`)
      const { data, error } = await supabase!.from("transacoes").select(SELECT_COM_FATURA).or(filtro.join(",")).order("data", { ascending: false }).limit(5000)
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar)
    },
  })
}

/** Todas as transações recentes (para ligar algo que não está marcado como empresa) */
export function useTodasTransacoes(ativo: boolean) {
  return useQuery({
    queryKey: ["lancamentos", "brick-todas"],
    enabled: !!supabase && ativo,
    queryFn: async () => {
      const { data, error } = await supabase!.from("transacoes").select(SELECT_COM_FATURA).order("data", { ascending: false }).limit(1500)
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar).filter((t) => t.natureza !== "pagamento_fatura" && t.natureza !== "ajuste")
    },
  })
}

// ---------------------------------------------------------------------------
// Uso pessoal via empresa

function dbx() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

export async function marcarUsoPessoal(ids: string[], status: Transacao["uso_pessoal"]) {
  const { error } = await dbx()
    .from("transacoes")
    .update({ uso_pessoal: status, ...(status === "corrigido" ? {} : { uso_pessoal_correcao_id: null }) })
    .in("id", ids)
  if (error) throw new Error(/uso_pessoal/.test(error.message) ? "Falta rodar a migração 20261204000300 no Supabase" : error.message)
}

/**
 * Devolve o que foi usado para pessoal: lança uma transferência da conta pessoal para a da empresa e
 * marca os registros como corrigidos (ligados à entrada na empresa).
 */
export async function lancarCorrecaoUsoPessoal(ids: string[], total: number, p: { contaOrigemId: string; contaEmpresaId: string; data: string; hora?: string | null }) {
  const vinculo = crypto.randomUUID()
  const base = comHora({ valor: total, data: p.data, status: "pago", vinculo_id: vinculo }, p.hora)
  const { data: saida, error: e1 } = await dbx()
    .from("transacoes")
    .insert({ ...base, natureza: "transferencia_saida", descricao: "Correção: uso pessoal do dinheiro da empresa", conta_id: p.contaOrigemId, entidade: "pessoal" })
    .select("id")
    .single()
  if (e1) throw new Error(e1.message)
  const { data: entrada, error: e2 } = await dbx()
    .from("transacoes")
    .insert({ ...base, natureza: "transferencia_entrada", descricao: "Correção: uso pessoal do dinheiro da empresa", conta_id: p.contaEmpresaId, entidade: "empresa" })
    .select("id")
    .single()
  if (e2) {
    await dbx().from("transacoes").delete().eq("id", (saida as { id: string }).id)
    throw new Error(e2.message)
  }
  const { error } = await dbx().from("transacoes").update({ uso_pessoal: "corrigido", uso_pessoal_correcao_id: (entrada as { id: string }).id }).in("id", ids)
  if (error) throw new Error(error.message)
}
