// Orçamento: busca dos gastos e da renda pessoal (a tela e a janela dos eventuais usam) e as
// reservas do orçamento que entram na projeção como previstos (só o que falta gastar de cada limite).
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO } from "@/lib/datas"
import { ehContaFlash } from "@/lib/projecao"
import { primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { minhaParte } from "@/lib/divisao"
import { ehEmpresa } from "@/lib/modo"
import { mesDoGasto, ORCAMENTO_PADRAO, reservasDoMes, type ConfigOrcamento, type GastoOrc, type NivelGasto, type ParteOrc, type ReservaDoMes, type TipoGasto } from "@/lib/orcamento"
import { supabase } from "@/lib/supabase"
import type { Conta, Transacao } from "@/lib/tipos"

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


// ---------------------------------------------------------------------------
// Reservas do orçamento na projeção

const PREFIXO_RESERVA = "reserva:"
/** Lançamento que não existe no banco: o que falta do limite de uma categoria (reserva do orçamento) */
export const ehReservaOrcamento = (t: Pick<Transacao, "id">) => t.id.startsWith(PREFIXO_RESERVA)

/** Conta padrão da reserva: a primeira pessoal que não é o Flash */
export const contaPadraoReserva = (contas: Conta[]) => (contas.find((c) => c.entidade_padrao === "pessoal" && !ehContaFlash(c)) ?? contas.find((c) => !ehContaFlash(c)) ?? contas[0])?.id ?? null

/** A reserva como um lançamento previsto (pendente), para a projeção tratar igual aos outros */
export function reservaComoLancamento(r: ReservaDoMes, contaPadrao: string | null): Transacao {
  return {
    id: `${PREFIXO_RESERVA}${r.categoriaId}:${r.mes}`,
    natureza: "despesa",
    descricao: `Reserva do orçamento · ${r.nome}`,
    apelido: `${r.nome} (reserva do orçamento)`,
    etiquetas: [],
    valor: r.falta,
    data: r.data,
    status: "pendente",
    conta_id: r.contaId ?? contaPadrao,
    cartao_id: null,
    categoria_id: r.categoriaId,
    categoria: { id: r.categoriaId, nome: r.nome },
    entidade: "pessoal",
    observacao: `Limite de ${r.limite.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} menos ${r.gasto.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} já gasto no mês`,
    hora: null,
    recorrencia_id: null,
    troca: false,
    parte_outros: 0,
  } as unknown as Transacao
}

/**
 * Reservas do orçamento do mês atual até `fim`, já como lançamentos previstos. Vazio quando
 * nenhuma categoria tem "reservar na projeção".
 */
export function useReservasOrcamento(fim: string) {
  const config = useConfiguracoes()
  const categorias = useCategorias("despesa")
  const contas = useContas()
  const cfg: ConfigOrcamento = useMemo(() => ({ ...ORCAMENTO_PADRAO, ...(config.data?.orcamento ?? {}) }), [config.data])
  const hoje = hojeISO()
  const inicio = `${hoje.slice(0, 7)}-01`
  const ativo = Object.keys(cfg.reservas ?? {}).length > 0 && fim >= inicio
  const gastos = useQuery({ queryKey: ["lancamentos", "orcamento-reservas", inicio, fim], queryFn: () => buscarGastos(inicio, fim), enabled: ativo })
  return useMemo(() => {
    if (!ativo || !gastos.data || !categorias.data) return [] as Transacao[]
    const porMes = new Map<string, Gasto[]>()
    for (const g of gastos.data) {
      const m = mesDoGasto(g.t)
      porMes.set(m, [...(porMes.get(m) ?? []), g])
    }
    const meses: string[] = []
    for (let m = inicio.slice(0, 7); m <= fim.slice(0, 7); ) {
      meses.push(m)
      const [a, b] = m.split("-").map(Number)
      m = b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, "0")}`
    }
    const padrao = contaPadraoReserva(contas.data ?? [])
    return meses
      .flatMap((m) => reservasDoMes({ gastos: porMes.get(m) ?? [], categorias: categorias.data, cfg, mes: m, hoje }))
      .filter((r) => r.data <= fim)
      .map((r) => reservaComoLancamento(r, padrao))
  }, [ativo, gastos.data, categorias.data, contas.data, cfg, inicio, fim, hoje])
}
