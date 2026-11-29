import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { hojeISO, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { useCallback } from "react"

import { noModo, useModo } from "@/lib/modo"
import { supabase } from "@/lib/supabase"
import { nomeDe } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

export type Ocorrencia = { id: string; data: string; valor: number; status: "pago" | "pendente" }

export type Serie = {
  id: string
  nome: string
  descricao: string
  apelido: string | null
  natureza: "receita" | "despesa"
  entidade: "pessoal" | "empresa"
  categoria: string | null
  onde: { tipo: "cartao" | "conta"; nome: string; banco: string | null }
  ocorrencias: Ocorrencia[]
  inicio: string
  fim: string
  /** Valor da próxima ocorrência (ou da última, se já acabou) */
  valorAtual: number
  proxima: Ocorrencia | null
  futuras: number
}

type Linha = {
  id: string
  recorrencia_id: string
  descricao: string
  apelido: string | null
  valor: number
  data: string
  status: "pago" | "pendente"
  natureza: string
  entidade: "pessoal" | "empresa"
  categoria: { nome: string } | null
  cartao: { nome: string; banco: string | null } | null
  conta: { nome: string; banco: string | null } | null
}

/** Todas as séries recorrentes (assinaturas no cartão e contas fixas), agrupadas. */
export function useRecorrencias() {
  const { modo } = useModo()
  const select = useCallback(
    (l: Serie[]) =>
      modo === "tudo"
        ? l
        : l.filter((s) => noModo(modo, { entidade: s.entidade, etiquetas: [], categoria: s.categoria ? { id: "", nome: s.categoria } : null })),
    [modo],
  )
  return useQuery({
    queryKey: ["lancamentos", "recorrencias"],
    select,
    queryFn: async () => {
      const rows = (checar(
        await db()
          .from("transacoes")
          .select(
            "id, recorrencia_id, descricao, apelido, valor, data, status, natureza, entidade, categoria:categorias(nome), cartao:cartoes(nome, banco), conta:contas(nome, banco)",
          )
          .not("recorrencia_id", "is", null)
          .order("data"),
      ) ?? []) as unknown as Linha[]

      const hoje = hojeISO()
      const grupos = new Map<string, Linha[]>()
      for (const r of rows) grupos.set(r.recorrencia_id, [...(grupos.get(r.recorrencia_id) ?? []), r])

      return [...grupos.entries()].map(([id, linhas]): Serie => {
        const ocorrencias = linhas.map((l) => ({ id: l.id, data: l.data, valor: Number(l.valor), status: l.status }))
        const futuras = ocorrencias.filter((o) => o.data >= hoje)
        const proxima = futuras[0] ?? null
        // O nome/categoria mais recentes (podem ter sido alterados "daqui pra frente")
        const ref = linhas.find((l) => l.data >= hoje) ?? linhas[linhas.length - 1]
        return {
          id,
          nome: nomeDe(ref),
          descricao: ref.descricao,
          apelido: ref.apelido,
          natureza: ref.natureza === "receita" ? "receita" : "despesa",
          entidade: ref.entidade,
          categoria: ref.categoria?.nome ?? null,
          onde: ref.cartao
            ? { tipo: "cartao", nome: ref.cartao.nome, banco: ref.cartao.banco }
            : { tipo: "conta", nome: ref.conta?.nome ?? "Conta", banco: ref.conta?.banco ?? null },
          ocorrencias,
          inicio: ocorrencias[0].data,
          fim: ocorrencias[ocorrencias.length - 1].data,
          valorAtual: (proxima ?? ocorrencias[ocorrencias.length - 1]).valor,
          proxima,
          futuras: futuras.length,
        }
      })
    },
  })
}

export type ModoCancelamento =
  | { modo: "tudo" }
  | { modo: "a-partir"; mes: string }
  | { modo: "intervalo"; de: string; ate: string }

/** Período (datas, inclusive) que o cancelamento apaga. */
export function periodoDoCancelamento(c: ModoCancelamento): { de: string | null; ate: string | null } {
  if (c.modo === "tudo") return { de: null, ate: null }
  if (c.modo === "a-partir") return { de: primeiroDiaDoMes(c.mes), ate: null }
  return { de: primeiroDiaDoMes(c.de), ate: somarDias(somarMeses(primeiroDiaDoMes(c.ate), 1), -1) }
}

export function useCancelarRecorrencia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ serie, cancelamento }: { serie: Serie; cancelamento: ModoCancelamento }) => {
      const { de, ate } = periodoDoCancelamento(cancelamento)
      let consulta = db().from("transacoes").delete().eq("recorrencia_id", serie.id)
      if (de) consulta = consulta.gte("data", de)
      if (ate) consulta = consulta.lte("data", ate)
      const rows = checar(await consulta.select("id"))
      return rows?.length ?? 0
    },
    onSuccess: () =>
      Promise.all(
        ["lancamentos", "faturas-a-pagar", "fatura", "itens", "historico"].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      ),
  })
}
