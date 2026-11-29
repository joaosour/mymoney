import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { competenciaDaData, dataDentroDaFatura, somarMeses } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import type { Cartao, Categoria, Entidade, FaturaResumo, Transacao } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

const numero = (v: unknown) => (v == null ? 0 : Number(v))

// ---------- Consultas ----------

export function useCartoes() {
  return useQuery({
    queryKey: ["cartoes"],
    queryFn: async () => {
      const rows = checar(
        await db().from("cartoes").select("*").eq("ativo", true).order("criado_em"),
      )
      return (rows ?? []).map((c) => ({ ...c, limite: c.limite == null ? null : Number(c.limite) })) as Cartao[]
    },
  })
}

export function useCategorias(tipo: "receita" | "despesa") {
  return useQuery({
    queryKey: ["categorias", tipo],
    queryFn: async () =>
      checar(
        await db()
          .from("categorias")
          .select("id, nome, tipo")
          .eq("tipo", tipo)
          .eq("ativa", true)
          .order("nome"),
      ) as Categoria[],
    staleTime: 30 * 60 * 1000,
  })
}

export function useFatura(cartaoId: string | undefined, competencia: string) {
  return useQuery({
    queryKey: ["fatura", cartaoId, competencia],
    enabled: !!cartaoId,
    queryFn: async () => {
      const row = checar(
        await db()
          .from("vw_faturas_resumo")
          .select("*")
          .eq("cartao_id", cartaoId!)
          .eq("competencia", competencia)
          .maybeSingle(),
      )
      if (!row) return null
      return {
        ...row,
        total_compras: numero(row.total_compras),
        total_estornos: numero(row.total_estornos),
        total_fatura: numero(row.total_fatura),
        total_empresa: numero(row.total_empresa),
        total_pago: numero(row.total_pago),
        qtd_itens: numero(row.qtd_itens),
      } as FaturaResumo
    },
  })
}

export function useItensFatura(faturaId: string | undefined) {
  return useQuery({
    queryKey: ["itens", faturaId],
    enabled: !!faturaId,
    queryFn: async () => {
      const rows = checar(
        await db()
          .from("transacoes")
          .select("*, categoria:categorias(id, nome)")
          .eq("fatura_id", faturaId!)
          .order("data", { ascending: false })
          .order("criado_em", { ascending: false }),
      )
      return (rows ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as Transacao[]
    },
  })
}

// ---------- Alterações ----------

function useInvalidarFaturas() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["fatura"] }),
      qc.invalidateQueries({ queryKey: ["itens"] }),
    ])
}

export type NovaCompra = {
  cartao: Cartao
  descricao: string
  valor: number
  data: string
  data_processamento: string | null
  categoria_id: string | null
  entidade: Entidade
  parcelamento: null | {
    atual: number
    total: number
    lancarSeguintes: boolean
    /** Fatura onde a parcela `atual` deve entrar (quando atual > 1, ex.: 7/12 de uma compra antiga). */
    competenciaParcelaAtual: string | null
  }
}

export function useCriarCompra() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async (c: NovaCompra) => {
      const base = {
        natureza: "despesa" as const,
        descricao: c.descricao,
        valor: c.valor,
        data: c.data,
        cartao_id: c.cartao.id,
        categoria_id: c.categoria_id,
        entidade: c.entidade,
        status: "pago" as const,
      }

      if (!c.parcelamento) {
        checar(await db().from("transacoes").insert({ ...base, data_processamento: c.data_processamento }))
        return 1
      }

      const { atual, total, lancarSeguintes, competenciaParcelaAtual } = c.parcelamento
      const parcelamento = checar(
        await db()
          .from("parcelamentos")
          .insert({
            descricao: c.descricao,
            cartao_id: c.cartao.id,
            data_compra: c.data,
            valor_total: Math.round(c.valor * total * 100) / 100,
            qtd_parcelas: total,
          })
          .select("id")
          .single(),
      )

      // A parcela atual entra na fatura indicada (ou na da data); cada parcela seguinte, um mês depois.
      const fech = c.cartao.dia_fechamento
      const processamentoAtual = competenciaParcelaAtual
        ? dataDentroDaFatura(competenciaParcelaAtual, fech)
        : c.data_processamento
      const competenciaAtual =
        competenciaParcelaAtual ?? competenciaDaData(c.data_processamento ?? c.data, fech)
      const ultima = lancarSeguintes ? total : atual
      const linhas = []
      for (let n = atual; n <= ultima; n++) {
        linhas.push({
          ...base,
          data_processamento:
            n === atual
              ? processamentoAtual
              : dataDentroDaFatura(somarMeses(competenciaAtual, n - atual), fech),
          parcelamento_id: parcelamento!.id,
          parcela_numero: n,
          parcela_total: total,
        })
      }
      checar(await db().from("transacoes").insert(linhas))
      return linhas.length
    },
    onSuccess: invalidar,
  })
}

export type EdicaoCompra = Pick<
  Transacao,
  "descricao" | "valor" | "data" | "data_processamento" | "categoria_id" | "entidade"
>

export function useAtualizarTransacao() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async ({ id, ...campos }: Partial<Transacao> & { id: string }) => {
      checar(await db().from("transacoes").update(campos).eq("id", id))
    },
    onSuccess: invalidar,
  })
}

export function useMoverParaFatura() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async ({ item, cartao, competencia }: { item: Transacao; cartao: Cartao; competencia: string }) => {
      const faturaId = checar(
        await db().rpc("fn_obter_fatura", {
          p_cartao_id: cartao.id,
          p_data: dataDentroDaFatura(competencia, cartao.dia_fechamento),
        }),
      ) as string
      checar(
        await db().from("transacoes").update({ fatura_id: faturaId, fatura_manual: true }).eq("id", item.id),
      )
    },
    onSuccess: invalidar,
  })
}

export function useRegistrarEstorno() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async ({ origem, valor, data }: { origem: Transacao; valor: number; data: string }) => {
      checar(
        await db().from("transacoes").insert({
          natureza: "estorno",
          descricao: `Estorno: ${origem.descricao}`,
          valor,
          data,
          cartao_id: origem.cartao_id,
          categoria_id: origem.categoria_id,
          entidade: origem.entidade,
          transacao_origem_id: origem.id,
          status: "pago",
        }),
      )
    },
    onSuccess: invalidar,
  })
}

export function useExcluirTransacao() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async (id: string) => {
      checar(await db().from("transacoes").delete().eq("id", id))
    },
    onSuccess: invalidar,
  })
}
