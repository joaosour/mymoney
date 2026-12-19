// Dinheiro que a outra entidade (empresa/pessoal) JÁ mandou para a conta que vai pagar a fatura:
// o "Pagar fatura" usa isso em vez de perguntar de onde veio e criar outra transferência.
import { useQuery } from "@tanstack/react-query"

import { ehDataValida, somarDias } from "@/lib/datas"
import type { FontePagamento } from "@/lib/emprestimos"
import { alvoDoRepasse, ETIQUETA_REPASSE } from "@/lib/pessoalEmpresa"
import { supabase } from "@/lib/supabase"

const r2 = (v: number) => Math.round(v * 100) / 100
/** Até quantos dias antes do pagamento a transferência ainda é procurada */
const DIAS = 45

/** Transferência paga de uma conta da outra entidade para a conta que paga */
export type TransferenciaFeita = {
  vinculo: string
  /** Os dois lados (saída e entrada) */
  ids: string[]
  deContaId: string
  valor: number
  data: string
  descricao: string
  /** Veio do "Registrar repasse" */
  marcado: boolean
  /** Dia do gasto que o repasse cobre */
  alvo: string
}
export type RepasseLivre = TransferenciaFeita & { livre: number; usado: number }
export type UsoRepasse = { repasse: RepasseLivre; valor: number }

/** O que ainda sobra de cada transferência, tirando o que já foi usado em outros pagamentos de fatura */
export function repassesLivres(lista: TransferenciaFeita[], fontes: Pick<FontePagamento, "repasse_id" | "transacoes" | "valor">[]): RepasseLivre[] {
  const criadasPorPagamento = new Set(fontes.flatMap((f) => f.transacoes ?? []))
  return lista
    .filter((t) => !t.ids.some((id) => criadasPorPagamento.has(id)))
    .map((t) => {
      const usado = r2(fontes.filter((f) => f.repasse_id === t.vinculo).reduce((a, f) => a + Number(f.valor), 0))
      return { ...t, usado, livre: r2(t.valor - usado) }
    })
    .filter((t) => t.livre > 0.005)
}

/**
 * Quais transferências pagam a `parte` da outra entidade nesta fatura. Sozinhos entram só os
 * repasses registrados e ainda não usados (o de outra fatura, mais para a frente, não); os outros
 * só se a pessoa escolher. Nunca passa do valor da parte: o resto continua livre.
 */
export function usarRepasses(livres: RepasseLivre[], parte: number, vencimento: string, escolhidos: string[] = [], dispensados: string[] = []): UsoRepasse[] {
  const peso = (r: RepasseLivre) => (escolhidos.includes(r.vinculo) ? 0 : r.alvo === vencimento ? 1 : 2)
  const candidatos = livres
    .filter((r) => !dispensados.includes(r.vinculo) && (escolhidos.includes(r.vinculo) || (r.marcado && r.usado <= 0.005 && r.alvo <= vencimento)))
    .sort((a, b) => peso(a) - peso(b) || b.data.localeCompare(a.data))
  const usos: UsoRepasse[] = []
  let resta = parte
  for (const repasse of candidatos) {
    const valor = r2(Math.min(resta, repasse.livre))
    if (valor <= 0.005) break
    usos.push({ repasse, valor })
    resta = r2(resta - valor)
  }
  return usos
}

type Linha = {
  id: string
  conta_id: string
  valor: number
  data: string
  descricao: string
  etiquetas: string[] | null
  vinculo_id: string
  emprestimo_id?: string | null
}

async function buscar(paraContaId: string, deContas: string[], data: string): Promise<RepasseLivre[]> {
  const db = supabase!
  const saidas = await db
    .from("transacoes")
    .select("*")
    .eq("natureza", "transferencia_saida")
    .eq("status", "pago")
    .in("conta_id", deContas)
    .not("vinculo_id", "is", null)
    .gte("data", somarDias(data, -DIAS))
    .lte("data", data)
  if (saidas.error) throw new Error(saidas.error.message)
  // Transferência de empréstimo (ou devolução) não é a outra entidade pagando a parte dela
  const linhas = ((saidas.data ?? []) as Linha[]).filter((t) => !t.emprestimo_id)
  if (!linhas.length) return []
  const [entradas, faturas] = await Promise.all([
    db.from("transacoes").select("id, vinculo_id").eq("natureza", "transferencia_entrada").eq("status", "pago").eq("conta_id", paraContaId).in("vinculo_id", linhas.map((t) => t.vinculo_id)),
    db.from("faturas").select("fontes_pagamento").gte("data_vencimento", somarDias(data, -DIAS * 3)).limit(5000),
  ])
  if (entradas.error) throw new Error(entradas.error.message)
  if (faturas.error) throw new Error(faturas.error.message)
  const entrada = new Map((entradas.data ?? []).map((e) => [e.vinculo_id as string, e.id as string]))
  const anotadas = (faturas.data ?? []).flatMap((f) => (f.fontes_pagamento as FontePagamento[] | null) ?? [])
  // Pagamento excluído (só ele): o repasse volta a ficar livre
  const idsPag = [...new Set(anotadas.filter((f) => f.repasse_id && f.pagamento_id).map((f) => f.pagamento_id!))]
  const pags = idsPag.length ? await db.from("transacoes").select("id").in("id", idsPag).not("fatura_paga_id", "is", null) : null
  if (pags?.error) throw new Error(pags.error.message)
  const vivos = new Set((pags?.data ?? []).map((p) => p.id as string))
  const fontes = anotadas.filter((f) => !f.repasse_id || !f.pagamento_id || vivos.has(f.pagamento_id))
  return repassesLivres(
    linhas
      .filter((t) => entrada.has(t.vinculo_id))
      .map((t) => ({
        vinculo: t.vinculo_id,
        ids: [t.id, entrada.get(t.vinculo_id)!],
        deContaId: t.conta_id,
        valor: Number(t.valor),
        data: t.data,
        descricao: t.descricao,
        marcado: (t.etiquetas ?? []).includes(ETIQUETA_REPASSE),
        alvo: alvoDoRepasse(t),
      })),
    fontes,
  )
}

/** Transferências já feitas das `deContas` para a conta que paga, com o que ainda não foi usado */
export function useRepassesLivres(paraContaId: string, deContas: string[], data: string, ativo: boolean) {
  return useQuery({
    queryKey: ["lancamentos", "repasses-livres", paraContaId, [...deContas].sort().join(), data],
    enabled: ativo && !!supabase && !!paraContaId && deContas.length > 0 && ehDataValida(data),
    queryFn: () => buscar(paraContaId, deContas, data),
  })
}
