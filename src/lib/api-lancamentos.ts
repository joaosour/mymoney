import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { hojeISO, nomeMes, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { composicaoDasFaturas, faturaQuitada, restanteNoModo } from "@/lib/composicao"
import { useFiltroDoModo, useModo } from "@/lib/modo"
import { useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { avisarLancado, avisarMudancaDeSituacao } from "@/lib/lancados"
import { recalcularSituacaoFatura } from "@/lib/situacaoFatura"
import { apagarEmprestimosSemOrigem, atualizarQuitacaoDe, avisarEmprestimosApagados, criarEmprestimo, marcarForaDosGastos, preverDevolucao, relacionadosDoPagamento, salvarMeta, tirarPagamento, type NivelAcerto } from "@/lib/emprestimos"
import { salvarDivisao, type ParteDivisao } from "@/lib/divisao"
import { camposOrc, type EscolhaOrc } from "@/lib/orcamento"
import { avisarFeito } from "@/lib/avisoAcao"
import { formatarMoeda } from "@/lib/format"
import { perguntar } from "@/components/Pergunta"
import { desfazerDesde, marcoSeguro } from "@/lib/desfazer"
import { excluirComBrick } from "@/components/ExclusaoBrick"
import { gravarCache, lerCache } from "@/lib/cacheLocal"
import { comHora, compararCronologico, horaAgora } from "@/lib/hora"
import { valorComSinal } from "@/lib/api-extrato"
import type { EscopoExclusao } from "@/lib/exclusaoSerie"
import { ehTransferencia, type Conta, type Entidade, type FaturaResumo, type Transacao } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

const SELECT_TRANSACAO = "*, categoria:categorias(id, nome)"

function normalizarTransacao(t: Record<string, unknown>) {
  return { ...t, valor: Number(t.valor), etiquetas: (t.etiquetas as string[] | undefined) ?? [] } as Transacao
}

/**
 * O outro lado de uma transferência entre contas próprias (saída ↔ entrada, mesmo vínculo).
 * Os dois lados são um movimento só: confirmar, mudar a data/valor ou excluir vale para os dois.
 */
async function outroLadoDaTransferencia(item: Transacao): Promise<Transacao | null> {
  if (!ehTransferencia(item.natureza) || !item.vinculo_id) return null
  const rows = checar(
    await db()
      .from("transacoes")
      .select(SELECT_TRANSACAO)
      .eq("vinculo_id", item.vinculo_id)
      .neq("id", item.id)
      .in("natureza", ["transferencia_entrada", "transferencia_saida"])
      .limit(1),
  )
  return rows?.[0] ? normalizarTransacao(rows[0]) : null
}

// ---------- Consultas ----------


async function buscarContas(): Promise<Conta[]> {
      const rows = checar(await db().from("contas").select("*").eq("ativa", true).order("criado_em"))
      return (rows ?? []).map((c) => ({
        ...c,
        banco: c.banco ?? null,
        entidade_padrao: c.entidade_padrao ?? "pessoal",
        saldo_inicial: Number(c.saldo_inicial),
      })) as Conta[]
}

export function useContas() {
  return useQuery({
    queryKey: ["contas"],
    placeholderData: () => lerCache<Conta[]>("contas"),
    queryFn: async () => gravarCache("contas", await buscarContas()),
  })
}

/**
 * Lançamentos das contas (receitas, despesas, transferências, pagamentos de fatura) entre duas datas.
 * Com contaId, só daquela conta.
 */
export function useLancamentos(inicio: string, fim: string, contaId?: string | null, opcoes?: { semModo?: boolean }) {
  const select = useFiltroDoModo<Transacao>()
  return useQuery({
    queryKey: ["lancamentos", inicio, fim, contaId ?? "todas"],
    // semModo: tudo, sem o filtro Pessoal/Empresa (ex.: conferir com o saldo do banco)
    select: opcoes?.semModo ? undefined : select,
    queryFn: async () => {
      let consulta = db()
        .from("transacoes")
        .select(SELECT_TRANSACAO)
        .not("conta_id", "is", null)
        .gte("data", inicio)
        .lte("data", fim)
      if (contaId) consulta = consulta.eq("conta_id", contaId)
      const rows = checar(await consulta.order("data").order("criado_em"))
      // Do mais antigo ao mais novo, com a hora no mesmo dia
      return (rows ?? []).map(normalizarTransacao).sort(compararCronologico)
    },
  })
}

export type FaturaAPagar = FaturaResumo & { restante: number }

/** Faturas de cartão com valor ainda não pago, com vencimento entre as datas. */
export function useFaturasAPagar(inicio: string, fim: string, opcoes?: { semModo?: boolean }) {
  const { modo } = useModo()
  // No modo Pessoal/Empresa, cada fatura conta só a parte do modo
  const select = useCallback(
    (lista: FaturaAPagar[]) =>
      modo === "tudo"
        ? lista
        : lista.map((f) => ({ ...f, restante: restanteNoModo(f, modo) })).filter((f) => f.restante > 0.005),
    [modo],
  )
  return useQuery({
    queryKey: ["faturas-a-pagar", inicio, fim],
    select: opcoes?.semModo ? undefined : select,
    queryFn: async () => {
      const rows = checar(
        await db()
          .from("vw_faturas_resumo")
          .select("*")
          .neq("status", "paga")
          .gte("data_vencimento", inicio)
          .lte("data_vencimento", fim)
          .order("data_vencimento"),
      )
      const composicao = await composicaoDasFaturas((rows ?? []).map((f) => f.id as string))
      return (rows ?? [])
        .map((f) => {
          const total = Number(f.total_fatura)
          const pago = Number(f.total_pago)
          return {
            ...f,
            total_compras: Number(f.total_compras),
            total_estornos: Number(f.total_estornos),
            total_fatura: total,
            total_empresa: Number(f.total_empresa),
            total_pago: pago,
            qtd_itens: Number(f.qtd_itens),
            restante: Math.round((total - pago) * 100) / 100,
            composicao: composicao.get(f.id as string) ?? { pessoal: 0, empresa: 0, iphone: 0 },
          } as FaturaAPagar
        })
        // Pago com diferença de centavos (até R$ 1) conta como pago, igual à tela de Faturas
        .filter((f) => f.restante > 0.005 && !faturaQuitada(f))
    },
  })
}

// ---------- Alterações ----------

function useInvalidar() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ["lancamentos", "emprestimos", "faturas-a-pagar", "fatura", "faturas", "itens", "historico", "pagamentos"].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

export type Rascunho = {
  chave: string
  natureza: "receita" | "despesa"
  descricao: string
  valor: number
  data: string
  /** Hora "HH:MM"; null = sem hora; sem o campo: a hora do registro, se a data for hoje */
  hora?: string | null
  status: "pendente" | "pago"
  categoria_id: string | null
  entidade: Entidade
  observacao: string
  etiquetas: string[]
  /** Conta do lançamento (quando o formulário permite escolher) */
  conta_id?: string
  /** Último mês (1º dia) da recorrência; null = não recorrente */
  recorrenteAte: string | null
  /** Empréstimo / troca: com quem (vai para o Acerto de contas); null = não é empréstimo */
  emprestimoCom?: string | null
  /** Data prevista da volta (lança a receita prevista; ou a despesa, se eu devo) */
  emprestimoPrevisao?: string | null
  /** Conta nos gastos? (padrão: não — empréstimo não é gasto) */
  emprestimoNosGastos?: boolean
  /** Tipo do acerto: A certeza, B talvez, C sem pressa, D ignorado (padrão A) */
  emprestimoNivel?: NivelAcerto
  /** Dividida com outras pessoas: a parte de cada uma (vai para o Acerto; nos gastos fica só a minha) */
  divisao?: ParteDivisao[]
  /** Orçamento: tipo, nível e partes de outro nível deste gasto (vazio = o da categoria) */
  orc?: EscolhaOrc
}

/** Datas de cada ocorrência: mesmo dia do mês, do mês da data até o mês final. */
export function datasDaRecorrencia(data: string, ate: string | null) {
  if (!ate) return [data]
  const datas: string[] = []
  const fim = primeiroDiaDoMes(ate)
  for (let k = 0; k < 240; k++) {
    const d = somarMeses(data, k)
    if (primeiroDiaDoMes(d) > fim) break
    datas.push(d)
  }
  return datas
}

/** Rascunho "valor emprestado": cria o empréstimo no Acerto de contas ligado ao registro */
async function criarEmprestimoDoRascunho(r: Rascunho, transacaoId: string, contas: Conta[]) {
  const conta = contas.find((c) => c.id === r.conta_id)
  const outro = contas.find((c) => c.nome.toLowerCase() === r.emprestimoCom!.toLowerCase())
  const daConta = { nome: conta?.nome ?? "Conta", id: conta?.id ?? null }
  const com = { nome: outro?.nome ?? r.emprestimoCom!, id: outro?.id ?? null }
  // Saiu dinheiro: a conta emprestou e "com quem" deve. Entrou: o contrário.
  const [credor, devedor] = r.natureza === "despesa" ? [daConta, com] : [com, daConta]
  const emp = await criarEmprestimo(
    {
      descricao: r.descricao,
      valor: r.valor,
      data: r.data,
      credor: credor.nome,
      devedor: devedor.nome,
      credor_conta_id: credor.id,
      devedor_conta_id: devedor.id,
      // D = ignorado (provavelmente não volta)
      ...(r.emprestimoNivel === "D" ? { status: "ignorado" as const } : {}),
    },
    { ids: [transacaoId], papel: "origem" },
  )
  // Tipo do acerto (B/C) e a previsão ficam guardados como no Acerto de contas
  const nivel = r.emprestimoNivel && r.emprestimoNivel !== "A" && r.emprestimoNivel !== "D" ? r.emprestimoNivel : undefined
  if (nivel || r.emprestimoPrevisao) await salvarMeta(emp.id, { nivel, previsao: r.emprestimoPrevisao ?? null })
  await marcarForaDosGastos([transacaoId], !r.emprestimoNosGastos)
  if (r.emprestimoPrevisao && r.conta_id)
    await preverDevolucao(emp, { valor: r.valor, data: r.emprestimoPrevisao, contaId: r.conta_id, entidade: r.entidade })
}

export function useCriarLancamentos() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: async ({ conta, rascunhos, contas = [] }: { conta: Conta; rascunhos: Rascunho[]; contas?: Conta[] }) => {
      const hoje = hojeISO()
      // Primeira ocorrência de cada rascunho "valor emprestado" (para ligar ao empréstimo)
      const primeiraDe = new Map<number, Rascunho>()
      const divididas = new Map<number, Rascunho>()
      let contador = 0
      const linhas = rascunhos.flatMap((r) => {
        const datas = datasDaRecorrencia(r.data, r.recorrenteAte)
        const recorrencia_id = datas.length > 1 ? crypto.randomUUID() : null
        if (r.emprestimoCom) primeiraDe.set(contador, r)
        else if (r.divisao?.length && r.natureza === "despesa") divididas.set(contador, r)
        contador += datas.length
        return datas.map((data, i) => comHora({
          natureza: r.natureza,
          descricao: r.descricao,
          valor: r.valor,
          data,
          // Só a primeira ocorrência herda "confirmado"; as futuras nascem previstas
          status: i === 0 ? r.status : data <= hoje && r.status === "pago" ? "pago" : "pendente",
          conta_id: r.conta_id ?? conta.id,
          categoria_id: r.categoria_id,
          entidade: r.entidade,
          observacao: r.observacao.trim() || null,
          etiquetas: r.etiquetas,
          recorrencia_id,
          ...(r.natureza === "despesa" ? camposOrc(r.orc) : {}),
        }, i !== 0 ? null : r.hora !== undefined ? r.hora : data === hoje ? horaAgora() : null))
      })
      const criados = checar(await db().from("transacoes").insert(linhas).select("id"))
      for (const [k, r] of primeiraDe) {
        const id = criados?.[k]?.id as string | undefined
        if (id) await criarEmprestimoDoRascunho(r, id, contas)
      }
      for (const [k, r] of divididas) {
        const id = criados?.[k]?.id as string | undefined
        const c = contas.find((x) => x.id === (r.conta_id ?? conta.id)) ?? conta
        if (id) await salvarDivisao({ id, descricao: r.descricao, apelido: null, data: r.data, valor: r.valor }, r.divisao!, [], { id: c.id, nome: c.nome })
      }
      // Confirmados até hoje mexem no saldo de hoje: avisa a conferência com o banco
      for (const l of linhas)
        if (l.status === "pago" && l.data <= hoje && l.conta_id)
          avisarLancado({ tipo: "conta", contaId: l.conta_id, delta: valorComSinal(l.natureza, l.valor), descricao: l.descricao })
      return { n: linhas.length, ids: (criados ?? []).map((c) => c.id as string) }
    },
    onSuccess: invalidar,
  })
}

export type Escopo = "este" | "seguintes"

export type CamposLancamento = Partial<
  Pick<
    Transacao,
    "natureza" | "descricao" | "apelido" | "valor" | "data" | "hora" | "status" | "categoria_id" | "entidade" | "observacao" | "etiquetas"
  >
>

export function useAtualizarLancamento() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: async ({ item, campos, escopo }: { item: Transacao; campos: CamposLancamento; escopo: Escopo }) => {
      if (escopo === "este" || !item.recorrencia_id) {
        checar(await db().from("transacoes").update(campos).eq("id", item.id))
        avisarMudancaDeSituacao(item, campos.status, campos.data, campos.valor)
        // Transferência: situação, data, hora e valor andam juntos nos dois lados
        const juntos = Object.fromEntries(
          (["status", "data", "hora", "valor"] as const).filter((k) => campos[k] !== undefined).map((k) => [k, campos[k]]),
        ) as CamposLancamento
        const outro = Object.keys(juntos).length ? await outroLadoDaTransferencia(item) : null
        if (outro) {
          checar(await db().from("transacoes").update(juntos).eq("id", outro.id))
          avisarMudancaDeSituacao(outro, juntos.status, juntos.data, juntos.valor)
        }
        await recalcularSituacaoFatura(item.fatura_paga_id)
        // Volta de empréstimo confirmada (ou desconfirmada): quita ou reabre
        await atualizarQuitacaoDe([item])
        return 1
      }
      // Na série: data e status mudam só neste; os demais campos valem para este e os próximos
      const { data: _data, status: _status, ...restante } = campos
      checar(await db().from("transacoes").update(campos).eq("id", item.id))
      avisarMudancaDeSituacao(item, campos.status, campos.data, campos.valor)
      const rows = checar(
        await db()
          .from("transacoes")
          .update(restante)
          .eq("recorrencia_id", item.recorrencia_id)
          .gt("data", item.data)
          .select("id"),
      )
      return 1 + (rows?.length ?? 0)
    },
    onSuccess: invalidar,
  })
}

export function useExcluirLancamento() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: async ({ item, escopo }: { item: Transacao; escopo: EscopoExclusao }) => {
      if (escopo === "este" || !item.recorrencia_id) {
        // Pagamento de fatura que trouxe transferências/empréstimos: pergunta se vão junto
        if (item.natureza === "pagamento_fatura" && item.fatura_paga_id) {
          const rel = await relacionadosDoPagamento(item.fatura_paga_id, item.id)
          if (rel.transacoes.length + rel.emprestimos.length > 0) {
            const nomes = [
              ...[...new Set(rel.transacoes.map((t) => `${t.descricao} (${formatarMoeda(t.valor)})`))],
              ...rel.emprestimos.map((e) => `empréstimo: ${e.devedor} deve ${formatarMoeda(e.valor)} ao ${e.credor}`),
            ]
            const junto = await perguntar({
              titulo: "Excluir também o que veio junto?",
              descricao: `Este pagamento criou: ${nomes.join("; ")}. Excluindo junto, os saldos voltam como antes do pagamento.`,
              sim: "Excluir junto",
              nao: "Só o pagamento",
            })
            const contas = lerCache<Conta[]>("contas") ?? []
            const marco = await marcoSeguro()
            const r = await tirarPagamento(item.fatura_paga_id, item, junto ? "tudo" : "pagamento", contas, marco, desfazerDesde)
            avisarFeito({ mensagem: "Pagamento da fatura excluído", linhas: r.resumo, deltas: r.deltas, descricaoSaldo: `Excluído: ${item.descricao}`, desfazer: r.desfazer })
            return 1
          }
        }
        // Transferência entre contas próprias: os dois lados saem juntos
        const outro = await outroLadoDaTransferencia(item)
        const itens = outro ? [item, outro] : [item]
        await excluirComBrick(itens.map((t) => t.id), async () => {
          checar(await db().from("transacoes").delete().in("id", itens.map((t) => t.id)))
        })
        // Confirmado na conta: oferece tirar do saldo informado do banco (se estava batendo)
        for (const t of itens)
          if (t.status === "pago" && t.conta_id && t.data <= hojeISO())
            avisarLancado({ tipo: "conta", contaId: t.conta_id, delta: -valorComSinal(t.natureza, t.valor), descricao: `Excluído: ${t.apelido || t.descricao}` })
        // Era pagamento de fatura: a fatura deixa de estar paga (se não houver outro pagamento)
        await recalcularSituacaoFatura(item.fatura_paga_id)
        // Era a origem de um empréstimo: sem lançamento, não há empréstimo (sai do Acerto de contas)
        avisarEmprestimosApagados(await apagarEmprestimosSemOrigem(itens.filter((t) => t.emprestimo_papel === "origem").map((t) => t.emprestimo_id)))
        // Era parte de um empréstimo (ex.: a volta prevista): atualiza quanto falta
        await atualizarQuitacaoDe([item])
        return 1
      }
      const base = db().from("transacoes").select("id, data, valor, natureza, status, conta_id, emprestimo_id, emprestimo_papel").eq("recorrencia_id", item.recorrencia_id)
      const serie = checar(await (escopo === "todos" ? base : base.gte("data", item.data))) as (Pick<Transacao, "id" | "data" | "natureza" | "status" | "conta_id"> & {
        valor: number | string
        emprestimo_id: string | null
        emprestimo_papel: string | null
      })[]
      let apagadas = 0
      await excluirComBrick(
        serie.map((t) => t.id),
        async () => {
          const apagar = db().from("transacoes").delete().eq("recorrencia_id", item.recorrencia_id!)
          const rows = checar(await (escopo === "todos" ? apagar : apagar.gte("data", item.data)).select("id"))
          apagadas = rows?.length ?? 0
        },
      )
      // Os que já estavam confirmados: oferece tirar do saldo informado do banco, uma vez por conta
      const deltas = new Map<string, number>()
      for (const t of serie)
        if (t.status === "pago" && t.conta_id && t.data <= hojeISO()) deltas.set(t.conta_id, (deltas.get(t.conta_id) ?? 0) - valorComSinal(t.natureza, Number(t.valor)))
      for (const [contaId, delta] of deltas) avisarLancado({ tipo: "conta", contaId, delta, descricao: `Excluído: ${item.apelido || item.descricao}` })
      avisarEmprestimosApagados(await apagarEmprestimosSemOrigem(serie.filter((t) => t.emprestimo_papel === "origem").map((t) => t.emprestimo_id)))
      return apagadas
    },
    onSuccess: invalidar,
  })
}

export function usePagarFatura() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: async ({
      fatura,
      conta,
      valor,
      data,
    }: {
      fatura: FaturaAPagar
      conta: Conta
      valor: number
      data: string
    }) => {
      checar(
        await db().from("transacoes").insert({
          natureza: "pagamento_fatura",
          descricao: `Fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)})`,
          valor,
          data,
          status: "pago",
          conta_id: conta.id,
          fatura_paga_id: fatura.id,
        }),
      )
      if (valor >= fatura.restante - 0.005) {
        checar(await db().from("faturas").update({ status: "paga" }).eq("id", fatura.id))
      }
      if (data <= hojeISO()) avisarLancado({ tipo: "conta", contaId: conta.id, delta: -valor, descricao: `Fatura ${fatura.cartao_nome}` })
    },
    onSuccess: invalidar,
  })
}
