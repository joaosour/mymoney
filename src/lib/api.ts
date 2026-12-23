import { useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { datasDaRecorrencia } from "@/lib/api-lancamentos"
import { competenciaDaData, dataDentroDaFatura, somarMeses, hojeISO } from "@/lib/datas"
import type { ExistenteDoCartao } from "@/lib/importacao/comparar"
import { useFiltroDoModo } from "@/lib/modo"
import { supabase } from "@/lib/supabase"
import { avisarLancado, pausarAcompanhamento } from "@/lib/lancados"
import { gravarCache, lerCache } from "@/lib/cacheLocal"
import { comHora, compararRecentes, horaAgora, temEmprestimos } from "@/lib/hora"
import { salvarDivisao, type ParteDivisao } from "@/lib/divisao"
import { camposOrc, type EscolhaOrc } from "@/lib/orcamento"
import { apagarEmprestimosSemOrigem, avisarEmprestimosApagados, criarEmprestimo, marcarForaDosGastos } from "@/lib/emprestimos"
import { arvoreDeCategorias, type Cartao, type Conta, type Categoria, type Entidade, type FaturaResumo, type Transacao } from "@/lib/tipos"
import { excluirComBrick } from "@/components/ExclusaoBrick"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

/** O banco recusou por já ter este registro: a primeira tentativa chegou, só a resposta se perdeu */
export const jaEstavaSalvo = (e: { code?: string; message: string } | null) => e?.code === "23505" && /(transacoes|parcelamentos)_pkey/.test(e.message)

/** Alguma destas tentativas de salvar chegou ao banco, mesmo sem a resposta ter voltado? */
export async function chegouAoBanco(ids: string[]) {
  const l = `(${ids.join(",")})`
  return (checar(await db().from("transacoes").select("id").or(`id.in.${l},parcelamento_id.in.${l}`).limit(1)) ?? []).length > 0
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
      return (rows ?? []).map((c) => ({
        ...c,
        banco: c.banco ?? null,
        limite: c.limite == null ? null : Number(c.limite),
      })) as Cartao[]
    },
  })
}

export type DadosCartao = Omit<Cartao, "id"> & { id?: string }

export function useSalvarCartao() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...dados }: DadosCartao) => {
      const row = id
        ? checar(await db().from("cartoes").update(dados).eq("id", id).select("*").single())
        : checar(await db().from("cartoes").insert(dados).select("*").single())
      return row as Cartao
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cartoes"] }),
  })
}

/** Todas as etiquetas já usadas, das mais usadas para as menos (para oferecer em qualquer registro) */
export function useEtiquetasUsadas() {
  return useQuery({
    queryKey: ["etiquetas-usadas"],
    placeholderData: () => lerCache<string[]>("etiquetas-usadas"),
    queryFn: async () => {
      const r = await db().from("transacoes").select("etiquetas").neq("etiquetas", "{}").limit(5000)
      if (r.error) throw r.error
      const conta = new Map<string, number>()
      for (const t of (r.data ?? []) as { etiquetas: string[] | null }[]) for (const e of t.etiquetas ?? []) conta.set(e, (conta.get(e) ?? 0) + 1)
      return gravarCache("etiquetas-usadas", [...conta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([e]) => e))
    },
    staleTime: 60 * 1000,
  })
}

export function useCategorias(tipo: "receita" | "despesa") {
  return useQuery({
    queryKey: ["categorias", tipo],
    placeholderData: () => lerCache<Categoria[]>(`categorias-${tipo}`),
    queryFn: async () => gravarCache(`categorias-${tipo}`, await buscarCategorias(tipo)),
    // Recarrega ao abrir uma escolha de categoria: as criadas em outra tela/aparelho aparecem na hora
    staleTime: 15 * 1000,
  })
}

async function buscarCategorias(tipo: "receita" | "despesa"): Promise<Categoria[]> {
  return (
      arvoreDeCategorias(
        (checar(
          await db().from("categorias").select("id, nome, tipo, categoria_pai_id, icone").eq("tipo", tipo).eq("ativa", true).order("nome"),
        ) ?? []) as Omit<Categoria, "rotulo" | "nivel">[],
      ) as Categoria[])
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
  const select = useFiltroDoModo<Transacao>()
  return useQuery({
    queryKey: ["itens", faturaId],
    select,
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
      // Mais recente em cima, pela data e pela hora
      return ((rows ?? []).map((t) => ({ ...t, valor: Number(t.valor), etiquetas: t.etiquetas ?? [] })) as Transacao[]).sort(compararRecentes)
    },
  })
}

export type RegistroHistorico = {
  id: number
  operacao: "UPDATE" | "DELETE"
  campos_alterados: string[] | null
  antes: Record<string, unknown> | null
  criado_em: string
}

/** Últimas alterações de um registro (gravadas pelo trigger do banco). */
export function useHistorico(registroId: string | undefined) {
  return useQuery({
    queryKey: ["historico", registroId],
    enabled: !!registroId,
    staleTime: 0,
    queryFn: async () =>
      (checar(
        await db()
          .from("historico_alteracoes")
          .select("id, operacao, campos_alterados, antes, criado_em")
          .eq("registro_id", registroId!)
          .order("criado_em", { ascending: false })
          .limit(10),
      ) ?? []) as RegistroHistorico[],
  })
}

// ---------- Alterações ----------

function useInvalidarFaturas() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ["fatura", "itens", "faturas-a-pagar", "lancamentos", "historico", "emprestimos"].map((k) => qc.invalidateQueries({ queryKey: [k] })),
    )
}

export type NovaCompra = {
  /** Id do lançamento (ou do parcelamento) no banco: com ele, tentar de novo não duplica o que já chegou lá */
  id?: string
  cartao: Cartao
  descricao: string
  /** Nome personalizado (opcional) */
  apelido?: string | null
  /** Crédito na fatura (valor negativo): grava como estorno, que reduz o total */
  credito?: boolean
  valor: number
  data: string
  data_processamento: string | null
  /** Hora "HH:MM" (sem ela: a hora do registro, se a data for hoje) */
  hora?: string | null
  categoria_id: string | null
  entidade: Entidade
  etiquetas?: string[]
  /** Orçamento: tipo, nível e partes de outro nível (vazio = o da categoria); partes só à vista */
  orc?: EscolhaOrc
  parcelamento: null | {
    atual: number
    total: number
    lancarSeguintes: boolean
    /** Fatura onde a parcela `atual` deve entrar (quando atual > 1, ex.: 7/12 de uma compra antiga). */
    competenciaParcelaAtual: string | null
    /** Valor de cada parcela (índice 0 = parcela 1). Sem ele, todas valem `valor`. */
    valores?: number[]
  }
  /** Último mês (1º dia) da recorrência mensal; só para compras não parceladas */
  recorrenteAte?: string | null
  /** Compra de outra pessoa (só à vista): vai para o Acerto de contas, fora dos gastos */
  emprestimoCom?: string | null
  /** Dividida com outras pessoas (só à vista): a parte de cada uma vai para o Acerto; nos gastos fica só a minha */
  divisao?: ParteDivisao[]
}

/** Compra nova: avisa a conferência com o banco (soma na fatura em que caiu). */
function avisarCompra(c: NovaCompra, dataNaFatura: string, valor: number, competencia?: string) {
  avisarLancado({
    tipo: "fatura",
    cartaoId: c.cartao.id,
    competencia: competencia ?? competenciaDaData(dataNaFatura, c.cartao.dia_fechamento),
    delta: c.credito ? -valor : valor,
    descricao: c.descricao,
  })
}

export function useCriarCompra() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async (c: NovaCompra) => {
      const base = {
        // Crédito (valor negativo) entra como estorno: diminui o total da fatura
        natureza: (c.credito ? "estorno" : "despesa") as "estorno" | "despesa",
        descricao: c.descricao,
        apelido: c.apelido?.trim() || null,
        valor: c.valor,
        data: c.data,
        cartao_id: c.cartao.id,
        categoria_id: c.categoria_id,
        entidade: c.entidade,
        etiquetas: c.etiquetas ?? [],
        status: "pago" as const,
        ...(c.credito ? {} : camposOrc(c.orc, !c.parcelamento)),
      }

      // Hora informada (null = sem hora); sem o campo: a hora do registro, se a data for hoje
      const hora = c.hora !== undefined ? c.hora : c.data === hojeISO() ? horaAgora() : null

      if (!c.parcelamento && c.recorrenteAte) {
        // Assinatura/compra fixa: uma por mês, cada uma cai na fatura do seu mês
        const recorrencia_id = crypto.randomUUID()
        const linhas = datasDaRecorrencia(c.data, c.recorrenteAte).map((data, i) => comHora({
          ...base,
          data,
          data_processamento: i === 0 ? c.data_processamento : null,
          recorrencia_id,
        }, i === 0 ? hora : null))
        checar(await db().from("transacoes").insert(linhas))
        avisarCompra(c, linhas[0].data_processamento ?? linhas[0].data, base.valor)
        return linhas.length
      }

      if (!c.parcelamento) {
        const linha = comHora({ ...base, data_processamento: c.data_processamento }, hora)
        const pessoa = c.emprestimoCom?.trim()
        if (pessoa && temEmprestimos()) {
          const criada = checar(await db().from("transacoes").insert(linha).select("id").single())
          // Quem recebe de volta é a conta que paga a fatura (no estorno, o contrário)
          const conta = (lerCache<Conta[]>("contas") ?? []).find((x) => x.id === c.cartao.conta_pagamento_id)
          const daqui = { nome: conta?.nome ?? c.cartao.nome, id: conta?.id ?? null }
          const fora = { nome: pessoa, id: null }
          const [credor, devedor] = c.credito ? [fora, daqui] : [daqui, fora]
          const id = (criada as { id: string }).id
          await criarEmprestimo(
            { descricao: c.descricao, valor: c.valor, data: c.data, credor: credor.nome, devedor: devedor.nome, credor_conta_id: credor.id, devedor_conta_id: devedor.id },
            { ids: [id], papel: "origem" },
          )
          await marcarForaDosGastos([id], true)
        } else {
          const id = c.id ?? crypto.randomUUID()
          const r = await db().from("transacoes").insert({ ...linha, id })
          if (!jaEstavaSalvo(r.error)) checar(r)
          if (c.divisao?.length && !c.credito && temEmprestimos()) {
            // Quem recebe de volta é a conta que paga a fatura
            const conta = (lerCache<Conta[]>("contas") ?? []).find((x) => x.id === c.cartao.conta_pagamento_id)
            await salvarDivisao({ id, descricao: c.descricao, apelido: c.apelido ?? null, data: c.data, valor: c.valor }, c.divisao, [], {
              id: conta?.id ?? null,
              nome: conta?.nome ?? c.cartao.nome,
            })
          }
        }
        avisarCompra(c, c.data_processamento ?? c.data, base.valor)
        return 1
      }

      const { atual, total, lancarSeguintes, competenciaParcelaAtual } = c.parcelamento
      const novo = await db()
        .from("parcelamentos")
        .insert({
          ...(c.id && { id: c.id }),
          descricao: c.descricao,
          cartao_id: c.cartao.id,
          data_compra: c.data,
          valor_total: Math.round((c.parcelamento.valores ? c.parcelamento.valores.reduce((a, v) => a + v, 0) : c.valor * total) * 100) / 100,
          qtd_parcelas: total,
        })
        .select("id")
        .single()
      const repetida = jaEstavaSalvo(novo.error)
      if (repetida && checar(await db().from("transacoes").select("id").eq("parcelamento_id", c.id!).limit(1))?.length) return total
      const parcelamento = repetida ? { id: c.id! } : checar(novo)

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
        // Todas as parcelas são a mesma compra: mesma data e mesma hora
        linhas.push(comHora({
          ...base,
          data_processamento:
            n === atual
              ? processamentoAtual
              : dataDentroDaFatura(somarMeses(competenciaAtual, n - atual), fech),
          valor: c.parcelamento.valores?.[n - 1] ?? c.valor,
          parcelamento_id: parcelamento!.id,
          parcela_numero: n,
          parcela_total: total,
        }, hora))
      }
      checar(await db().from("transacoes").insert(linhas))
      avisarCompra(c, linhas[0].data_processamento ?? c.data, linhas[0].valor, competenciaAtual)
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

/** Campos que fazem sentido repetir em todas as parcelas de uma compra ou nos meses seguintes de uma recorrência. */
const CAMPOS_DE_GRUPO = ["apelido", "descricao", "categoria_id", "entidade", "observacao", "etiquetas"] as const

/**
 * Atualiza um item de cartão e, se pedido, o grupo dele:
 * - parcelas: todas as parcelas da mesma compra (nome, categoria, pessoal/empresa, observação);
 * - recorrência: os meses seguintes (os mesmos campos + o valor).
 */
export function useAtualizarItemEGrupo() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async ({
      item,
      campos,
      aplicarNoGrupo,
    }: {
      item: Transacao
      campos: Partial<Transacao>
      aplicarNoGrupo: boolean
    }) => {
      checar(await db().from("transacoes").update(campos).eq("id", item.id))
      if (!aplicarNoGrupo) return 1

      const chaves: string[] = [...CAMPOS_DE_GRUPO, ...(item.recorrencia_id ? ["valor"] : [])]
      const doGrupo = Object.fromEntries(Object.entries(campos).filter(([k]) => chaves.includes(k)))
      if (Object.keys(doGrupo).length === 0) return 1

      let consulta = db().from("transacoes").update(doGrupo).neq("id", item.id)
      if (item.parcelamento_id) consulta = consulta.eq("parcelamento_id", item.parcelamento_id)
      else if (item.recorrencia_id) consulta = consulta.eq("recorrencia_id", item.recorrencia_id).gt("data", item.data)
      else return 1
      const rows = checar(await consulta.select("id"))
      return 1 + (rows?.length ?? 0)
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
    mutationFn: async ({ origem, valor, data, hora }: { origem: Transacao; valor: number; data: string; hora?: string | null }) => {
      checar(
        await db().from("transacoes").insert(comHora({
          natureza: "estorno",
          descricao: `Estorno: ${origem.descricao}`,
          valor,
          data,
          cartao_id: origem.cartao_id,
          categoria_id: origem.categoria_id,
          entidade: origem.entidade,
          transacao_origem_id: origem.id,
          status: "pago",
        }, hora)),
      )
    },
    onSuccess: invalidar,
  })
}

// ---------- Importação de fatura (CSV) ----------

/** Itens que já existem na fatura de destino e importações anteriores do mesmo arquivo. */
export async function buscarConferenciaImportacao(
  cartaoId: string,
  competencia: string,
  arquivo: string,
  /** Datas (primeira e última) dos itens do arquivo: para achar o que já foi lançado à mão no cartão */
  periodo?: { inicio: string; fim: string },
) {
  const fatura = checar(
    await db()
      .from("faturas")
      .select("id")
      .eq("cartao_id", cartaoId)
      .eq("competencia", competencia)
      .maybeSingle(),
  )
  const existentes = fatura
    ? (checar(
        await db().from("transacoes").select(COLUNAS_EXISTENTE).eq("fatura_id", fatura.id),
      ) ?? []).map(paraExistente)
    : []
  // Compras do cartão nas datas do arquivo (com 1 dia de folga), em qualquer fatura
  const doCartao = periodo
    ? (checar(
        await db()
          .from("transacoes")
          .select(COLUNAS_EXISTENTE)
          .eq("cartao_id", cartaoId)
          .gte("data", somarDias(periodo.inicio, -1))
          .lte("data", somarDias(periodo.fim, 1)),
      ) ?? []).map(paraExistente)
    : []
  const anteriores = checar(
    await db()
      .from("importacoes")
      .select("criado_em")
      .eq("cartao_id", cartaoId)
      .eq("arquivo_nome", arquivo)
      .order("criado_em", { ascending: false }),
  ) ?? []
  // Memória de apelidos: a última vez que cada descrição recebeu um nome personalizado
  const comApelido = checar(
    await db()
      .from("transacoes")
      .select("descricao, apelido")
      .not("apelido", "is", null)
      .order("atualizado_em", { ascending: false })
      .limit(2000),
  ) ?? []
  const apelidos = new Map<string, string>()
  for (const t of comApelido) {
    const chave = String(t.descricao).trim().toLowerCase()
    if (!apelidos.has(chave)) apelidos.set(chave, t.apelido as string)
  }
  const vistos = new Set(existentes.map((e) => e.id))
  return {
    existentes: [...existentes, ...doCartao.filter((e) => !vistos.has(e.id))],
    faturaId: (fatura?.id as string | undefined) ?? null,
    anteriores: anteriores.map((a) => a.criado_em as string),
    apelidos,
  }
}

const COLUNAS_EXISTENTE =
  "id, data, valor, descricao, apelido, natureza, fatura_id, importacao_id, parcela_numero, parcela_total, fatura:faturas!transacoes_fatura_id_fkey(competencia)"
const paraExistente = (t: Record<string, unknown>): ExistenteDoCartao => ({
  id: t.id as string,
  data: t.data as string,
  valor: Math.abs(Number(t.valor)),
  descricao: t.descricao as string,
  apelido: (t.apelido as string | null) ?? null,
  estorno: t.natureza === "estorno",
  faturaId: (t.fatura_id as string | null) ?? null,
  competencia: (t.fatura as { competencia: string } | null)?.competencia ?? null,
  importado: !!t.importacao_id,
  parcela: t.parcela_numero && t.parcela_total ? { numero: Number(t.parcela_numero), total: Number(t.parcela_total) } : null,
})
const somarDias = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00Z")
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type ItemParaImportar = {
  chave: string
  tipo: "compra" | "estorno" | "credito"
  descricao: string
  valor: number
  data: string
  categoria_id: string | null
  entidade: Entidade
  parcela: { numero: number; total: number } | null
  grupoParcela: string | null
  lancarFuturas: boolean
  origemChave: string | null
  finalCartao: string | null
  apelido: string | null
}

/** Registro que muda de fatura: `meses` = 1 (seguinte), -1 (anterior)... */
export type MudancaDeFatura = { id: string; meses: number }

/**
 * Muda registros do cartão de fatura. Numa compra parcelada, as parcelas seguintes andam junto
 * (senão ficariam duas no mesmo mês). Se falhar no meio, volta tudo. Devolve como desfazer.
 */
async function mudarDeFatura(cartao: Cartao, mudancas: MudancaDeFatura[]) {
  type Linha = {
    id: string
    fatura_id: string | null
    fatura_manual: boolean
    data_processamento: string | null
    parcelamento_id: string | null
    parcela_numero: number | null
    fatura: { competencia: string } | null
  }
  const colunas =
    "id, fatura_id, fatura_manual, data_processamento, parcelamento_id, parcela_numero, fatura:faturas!transacoes_fatura_id_fkey(competencia)"
  const passos: { linha: Linha; destino: string }[] = []
  for (const m of mudancas) {
    const linha = checar(await db().from("transacoes").select(colunas).eq("id", m.id).single()) as unknown as Linha
    const grupo =
      linha.parcelamento_id && linha.parcela_numero
        ? (checar(
            await db().from("transacoes").select(colunas).eq("parcelamento_id", linha.parcelamento_id).gte("parcela_numero", linha.parcela_numero),
          ) as unknown as Linha[])
        : [linha]
    for (const l of grupo) {
      if (!l.fatura || passos.some((p) => p.linha.id === l.id)) continue
      passos.push({ linha: l, destino: somarMeses(l.fatura.competencia, m.meses) })
    }
  }

  const feitos: Linha[] = []
  const desfazer = async () => {
    for (const l of feitos) {
      checar(
        await db()
          .from("transacoes")
          .update({ fatura_id: l.fatura_id, fatura_manual: l.fatura_manual, data_processamento: l.data_processamento })
          .eq("id", l.id),
      )
    }
  }
  try {
    for (const { linha, destino } of passos) {
      const p_data = dataDentroDaFatura(destino, cartao.dia_fechamento)
      const faturaId = checar(await db().rpc("fn_obter_fatura", { p_cartao_id: cartao.id, p_data })) as string
      feitos.push(linha)
      checar(
        await db()
          .from("transacoes")
          .update(
            linha.parcelamento_id
              ? { fatura_id: faturaId, fatura_manual: false, data_processamento: p_data }
              : { fatura_id: faturaId, fatura_manual: true },
          )
          .eq("id", linha.id),
      )
    }
  } catch (erro) {
    await desfazer()
    throw erro
  }
  return desfazer
}

export function useImportarFatura() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async ({ mudancas, ...dados }: DadosDaImportacao & { mudancas: MudancaDeFatura[] }) => {
      const voltar = await mudarDeFatura(dados.cartao, mudancas)
      try {
        const r = dados.itens.length > 0 ? await importarItens(dados) : { importados: 0, futuras: 0 }
        return { ...r, mudados: mudancas.length }
      } catch (erro) {
        await voltar()
        throw erro
      }
    },
    // A fatura do banco já tinha esses itens: o valor informado não acompanha
    onMutate: () => pausarAcompanhamento(120000),
    onSettled: () => pausarAcompanhamento(),
    onSuccess: invalidar,
  })
}

type DadosDaImportacao = {
  cartao: Cartao
  competencia: string
  arquivo: string
  itens: ItemParaImportar[]
  dadosBrutos: unknown
}

async function importarItens({ cartao, competencia, arquivo, itens, dadosBrutos }: DadosDaImportacao) {
  const fech = cartao.dia_fechamento
  const faturaId = checar(
    await db().rpc("fn_obter_fatura", {
      p_cartao_id: cartao.id,
      p_data: dataDentroDaFatura(competencia, fech),
    }),
  ) as string

  const importacao = checar(
    await db()
      .from("importacoes")
      .insert({
        origem: "csv",
        arquivo_nome: arquivo,
        cartao_id: cartao.id,
        fatura_id: faturaId,
        status: "processada",
        dados_brutos: dadosBrutos,
      })
      .select("id")
      .single(),
  )!

  // Se algo falhar daqui em diante, desfaz o que já foi gravado
  const parcelamentoDoGrupo = new Map<string, string>()
  try {
    // Um parcelamento por compra parcelada
    for (const item of itens) {
      if (!item.grupoParcela || !item.parcela || item.parcela.total < 2) continue
      if (parcelamentoDoGrupo.has(item.grupoParcela)) continue
      const menor = Math.min(
        ...itens.filter((i) => i.grupoParcela === item.grupoParcela).map((i) => i.parcela!.numero),
      )
      const p = checar(
        await db()
          .from("parcelamentos")
          .insert({
            descricao: item.descricao,
            cartao_id: cartao.id,
            // O CSV traz a data da cobrança; a compra foi (menor - 1) meses antes
            data_compra: somarMeses(item.data, -(menor - 1)),
            valor_total: Math.round(item.valor * item.parcela.total * 100) / 100,
            qtd_parcelas: item.parcela.total,
          })
          .select("id")
          .single(),
      )
      parcelamentoDoGrupo.set(item.grupoParcela, p!.id)
    }

    const ids = new Map(itens.map((i) => [i.chave, crypto.randomUUID()]))
    // Todas as linhas com exatamente os mesmos campos: num insert em lote, campo ausente vira null
    const linha = (item: ItemParaImportar, extra: { parcela_numero?: number; data_processamento?: string } = {}) => {
      const futura = extra.parcela_numero != null
      const foraDaFatura = competenciaDaData(item.data, fech) !== competencia
      // Parcela de compra antiga (ex.: compra de maio, parcela 6/12 nesta fatura): a data é da compra,
      // então a data de processamento aponta para esta fatura (não é uma "movida" manual)
      const parcelaAntiga = !futura && !!item.parcela && foraDaFatura
      return {
        id: futura ? crypto.randomUUID() : ids.get(item.chave)!,
        natureza: item.tipo === "compra" ? "despesa" : "estorno",
        descricao: item.descricao,
        apelido: item.apelido,
        valor: item.valor,
        data: item.data,
        data_processamento: extra.data_processamento ?? (parcelaAntiga ? dataDentroDaFatura(competencia, fech) : null),
        status: "pago",
        cartao_id: cartao.id,
        final_cartao: item.finalCartao,
        // Itens do arquivo vão para a fatura escolhida; parcelas futuras, pela data de processamento
        fatura_id: futura ? null : faturaId,
        fatura_manual: futura || parcelaAntiga ? false : foraDaFatura,
        categoria_id: item.categoria_id,
        entidade: item.entidade,
        importacao_id: importacao.id,
        parcelamento_id: item.grupoParcela ? (parcelamentoDoGrupo.get(item.grupoParcela) ?? null) : null,
        parcela_numero: extra.parcela_numero ?? item.parcela?.numero ?? null,
        parcela_total: item.parcela?.total ?? null,
        transacao_origem_id: !futura && item.origemChave ? (ids.get(item.origemChave) ?? null) : null,
      }
    }

    // Compras antes dos estornos (que apontam para elas)
    const ordenados = [...itens].sort((a, b) => Number(a.tipo !== "compra") - Number(b.tipo !== "compra"))
    const linhas = ordenados.map((item) => linha(item))

    // Parcelas que ainda virão, uma por fatura seguinte
    let futuras = 0
    for (const item of itens) {
      if (!item.lancarFuturas || !item.parcela) continue
      for (let n = item.parcela.numero + 1; n <= item.parcela.total; n++) {
        linhas.push(
          linha(item, {
            parcela_numero: n,
            data_processamento: dataDentroDaFatura(somarMeses(competencia, n - item.parcela.numero), fech),
          }),
        )
        futuras++
      }
    }

    checar(await db().from("transacoes").insert(linhas))
    return { importados: itens.length, futuras }
  } catch (erro) {
    if (parcelamentoDoGrupo.size > 0) {
      await db().from("parcelamentos").delete().in("id", [...parcelamentoDoGrupo.values()])
    }
    await db().from("importacoes").delete().eq("id", importacao.id)
    throw erro
  }
}

export function useExcluirTransacao() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async (id: string) => {
      // Origem de um empréstimo? (sem ela, o empréstimo sai do Acerto de contas)
      const antes = temEmprestimos()
        ? ((await db().from("transacoes").select("emprestimo_id, emprestimo_papel").eq("id", id).maybeSingle()).data as {
            emprestimo_id: string | null
            emprestimo_papel: string | null
          } | null)
        : null
      await excluirComBrick([id], async () => {
        checar(await db().from("transacoes").delete().eq("id", id))
      })
      if (antes?.emprestimo_papel === "origem") avisarEmprestimosApagados(await apagarEmprestimosSemOrigem([antes.emprestimo_id]))
    },
    onSuccess: invalidar,
  })
}

/**
 * Muda o vencimento de UMA fatura (só daquele mês). Ex.: venceu no sábado, dá para pagar
 * na segunda. As outras faturas continuam com o dia de vencimento do cartão.
 */
export function useAlterarVencimento() {
  const invalidar = useInvalidarFaturas()
  return useMutation({
    mutationFn: async ({ cartao, competencia, data }: { cartao: Cartao; competencia: string; data: string }) => {
      const faturaId = checar(
        await db().rpc("fn_obter_fatura", {
          p_cartao_id: cartao.id,
          p_data: dataDentroDaFatura(competencia, cartao.dia_fechamento),
        }),
      ) as string
      checar(await db().from("faturas").update({ data_vencimento: data }).eq("id", faturaId))
    },
    onSuccess: invalidar,
  })
}

/** Raiz (categoria mãe) de cada categoria: para somar subcategorias junto da mãe. */
export function useRaizesDeCategoria() {
  const d = useCategorias("despesa").data
  const r = useCategorias("receita").data
  // Função estável enquanto as categorias não mudam (não refaz os cálculos a cada render)
  return useMemo(() => {
    const porId = new Map([...(d ?? []), ...(r ?? [])].map((c) => [c.id, c]))
    return (id: string | null | undefined) => {
      if (!id) return null
      const c = porId.get(id)
      if (!c) return null
      return c.categoria_pai_id ? (porId.get(c.categoria_pai_id) ?? c) : c
    }
  }, [d, r])
}
