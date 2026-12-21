// Busca dos gastos e da renda pessoal do Orçamento (a tela e a janela dos eventuais usam)
import { primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { minhaParte } from "@/lib/divisao"
import { ehEmpresa } from "@/lib/modo"
import { mesDoGasto, type GastoOrc, type NivelGasto, type ParteOrc, type TipoGasto } from "@/lib/orcamento"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

const r2 = (v: number) => Math.round(v * 100) / 100

export type Linha = Transacao & { cartao?: { nome: string } | null; orc_tipo?: TipoGasto | null; orc_nivel?: NivelGasto | null; orc_partes?: ParteOrc[] | null }
export type Gasto = GastoOrc & { t: Linha }

/** Despesas pessoais (e estornos) de `inicio` a `fim` (parcelas pela fatura): a minha parte, sem trocas */
export async function buscarGastos(inicio: string, fim: string): Promise<Gasto[]> {
  if (!supabase) return []
  // Parcelas de compras de até 2 anos antes também podem cair aqui
  const r = await supabase
    .from("transacoes")
    .select("*, categoria:categorias(id, nome), cartao:cartoes(nome), fatura:faturas!transacoes_fatura_id_fkey(competencia)")
    .in("natureza", ["despesa", "estorno"])
    .gte("data", somarMeses(primeiroDiaDoMes(inicio), -24))
    .lte("data", fim)
    .or(`data.gte.${inicio},parcela_total.gt.1`)
    .order("data", { ascending: false })
    .limit(5000)
  if (r.error) throw new Error(r.error.message)
  const ini = inicio.slice(0, 7)
  const ate = fim.slice(0, 7)
  return (r.data as Linha[])
    .filter((t) => !t.troca && !ehEmpresa(t))
    .filter((t) => {
      const m = mesDoGasto(t)
      return m >= ini && m <= ate
    })
    .map((t) => {
      const valor = minhaParte(t)
      return {
        id: t.id,
        valor,
        estorno: t.natureza === "estorno",
        pendente: t.status === "pendente",
        categoria_id: t.categoria_id,
        orc_tipo: t.orc_tipo ?? null,
        orc_nivel: t.orc_nivel ?? null,
        orc_partes: t.orc_partes ?? null,
        etiquetas: (t.etiquetas ?? []).filter((e) => e !== "iPhone"),
        t,
      }
    })
}

/** Receitas pessoais do período (sem trocas, devoluções de empréstimo e empresa) */
export async function buscarRenda(inicio: string, fim: string) {
  if (!supabase) return { total: 0, meses: new Set<string>() }
  const r = await supabase
    .from("transacoes")
    .select("valor, data, entidade, etiquetas, troca, categoria:categorias(nome)")
    .eq("natureza", "receita")
    .gte("data", inicio)
    .lte("data", fim)
    .limit(3000)
  if (r.error) throw new Error(r.error.message)
  const lista = (r.data as unknown as Pick<Transacao, "valor" | "data" | "entidade" | "etiquetas" | "troca" | "categoria">[]).filter((t) => !t.troca && !ehEmpresa(t))
  return { total: r2(lista.reduce((s, t) => s + Number(t.valor), 0)), meses: new Set(lista.map((t) => t.data.slice(0, 7))) }
}

