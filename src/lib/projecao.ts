import { somarDias } from "@/lib/datas"
import type { FaturaAPagar } from "@/lib/api-lancamentos"
import { ehEntrada, type Cartao, type Conta, type Transacao } from "@/lib/tipos"

/** Contas do Flash (benefício): ficam fora do "Todas" da projeção, a não ser que você inclua */
export const ehContaFlash = (c: Pick<Conta, "banco" | "nome">) => /flash/i.test(`${c.banco ?? ""} ${c.nome}`)

/** Um movimento na projeção: lançamento da conta ou fatura de cartão a pagar. */
export type Movimento =
  | { tipo: "lancamento"; data: string; valor: number; entrada: boolean; previsto: boolean; contaId: string | null; item: Transacao }
  | { tipo: "fatura"; data: string; valor: number; entrada: false; previsto: true; contaId: string | null; fatura: FaturaAPagar }

/** Movimento que só existe na tela da projeção (venda simulada). */
export type MovimentoSimulado = { tipo: "simulacao"; data: string; valor: number; entrada: true; previsto: true; contaId: string | null; sim: Simulacao }
type MovimentoBase = { data: string; valor: number; entrada: boolean; previsto: boolean; contaId: string | null }

/**
 * Entrada simulada: só existe na tela da projeção, nada é gravado.
 * `origem`: "p-<id>" aparelho do estoque, "i-<id>" item de pedido a caminho, "avulsa" entrada sem aparelho.
 */
export type Simulacao = { id: string; origem: string; nome: string; valor: number; data: string; contaId: string }

export const movimentoDaSimulacao = (sim: Simulacao): MovimentoSimulado => ({
  tipo: "simulacao",
  data: sim.data,
  valor: sim.valor,
  entrada: true,
  previsto: true,
  contaId: sim.contaId,
  sim,
})

export type DiaProjecao<M = Movimento> = {
  data: string
  entradas: number
  saidas: number
  saldoDia: number
  saldo: number
  movimentos: M[]
}

/**
 * Junta lançamentos e faturas a pagar. Cada fatura sai da conta que paga o cartão
 * (ou da primeira conta, se o cartão não tiver conta definida).
 */
export function movimentosDe(
  lancamentos: Transacao[],
  faturas: FaturaAPagar[],
  contaDaFatura: (f: FaturaAPagar) => string | null = () => null,
): Movimento[] {
  const doLancamento = lancamentos.map(
    (item): Movimento => ({
      tipo: "lancamento",
      data: item.data,
      valor: item.valor,
      entrada: ehEntrada(item.natureza),
      previsto: item.status === "pendente",
      contaId: item.conta_id,
      item,
    }),
  )
  const dasFaturas = faturas.map(
    (fatura): Movimento => ({
      tipo: "fatura",
      data: fatura.data_vencimento,
      valor: fatura.restante,
      entrada: false,
      previsto: true,
      contaId: contaDaFatura(fatura),
      fatura,
    }),
  )
  return [...doLancamento, ...dasFaturas].sort((a, b) => a.data.localeCompare(b.data))
}

/** Função que diz de qual conta sai a fatura de cada cartão. */
export function contaPagadora(cartoes: Cartao[], contas: Conta[]) {
  const padrao = contas[0]?.id ?? null
  const porCartao = new Map(cartoes.map((c) => [c.id, c.conta_pagamento_id ?? padrao]))
  return (f: FaturaAPagar) => porCartao.get(f.cartao_id) ?? padrao
}

/**
 * Saldo dia a dia. O saldo inicial da conta é uma ÂNCORA: vale para o COMEÇO do dia
 * data_saldo_inicial. Depois dela o saldo anda para frente com os movimentos; antes dela
 * é calculado para trás (saldo da âncora menos o que entrou/saiu entre o dia e a âncora).
 * Assim dá para informar o saldo de hoje e ainda ver o histórico importado.
 * Antes da âncora só contam movimentos confirmados: o saldo informado já é real, então
 * um previsto que ficou para trás (ex.: fatura não marcada como paga) não mexe nele.
 */
export function projetar<M extends MovimentoBase = Movimento>(
  conta: Conta,
  movimentos: M[],
  inicio: string,
  fim: string,
  { somenteConfirmados = false } = {},
): DiaProjecao<M>[] {
  const validos = movimentos.filter((m) => !somenteConfirmados || !m.previsto)
  const sinal = (m: M) => (m.entrada ? m.valor : -m.valor)
  const ancora = conta.data_saldo_inicial
  const contaNoSaldo = (m: M) => m.data >= ancora || !m.previsto

  // Saldo no começo do dia `inicio`
  let saldo = conta.saldo_inicial
  for (const m of validos) {
    if (m.data >= ancora && m.data < inicio) saldo += sinal(m)
    else if (m.data >= inicio && m.data < ancora && contaNoSaldo(m)) saldo -= sinal(m)
  }

  const dias: DiaProjecao<M>[] = []
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) {
    const doDia = validos.filter((m) => m.data === d)
    const contam = doDia.filter(contaNoSaldo)
    const entradas = contam.filter((m) => m.entrada).reduce((a, m) => a + m.valor, 0)
    const saidas = contam.filter((m) => !m.entrada).reduce((a, m) => a + m.valor, 0)
    saldo += entradas - saidas
    dias.push({
      data: d,
      entradas,
      saidas,
      saldoDia: entradas - saidas,
      saldo: Math.round(saldo * 100) / 100 || 0,
      movimentos: doDia,
    })
  }
  return dias
}

/**
 * Projeção de várias contas somadas: cada conta usa o seu próprio saldo inicial e
 * só os seus movimentos; o resultado é a soma dia a dia.
 */
export function projetarContas<M extends MovimentoBase = Movimento>(
  contas: Conta[],
  movimentos: M[],
  inicio: string,
  fim: string,
  opcoes: { somenteConfirmados?: boolean } = {},
): DiaProjecao<M>[] {
  if (contas.length === 1) return projetar(contas[0], movimentos.filter((m) => m.contaId === contas[0].id), inicio, fim, opcoes)
  const porConta = contas.map((c) => projetar(c, movimentos.filter((m) => m.contaId === c.id), inicio, fim, opcoes))
  return porConta[0].map((dia, i) => {
    const dias = porConta.map((p) => p[i])
    // Antes do saldo inicial de uma conta, ela não conta na soma
    const validos = dias.filter((d) => !Number.isNaN(d.saldo))
    return {
      data: dia.data,
      entradas: dias.reduce((a, d) => a + d.entradas, 0),
      saidas: dias.reduce((a, d) => a + d.saidas, 0),
      saldoDia: dias.reduce((a, d) => a + d.saldoDia, 0),
      saldo: validos.length ? Math.round(validos.reduce((a, d) => a + d.saldo, 0) * 100) / 100 : Number.NaN,
      movimentos: dias.flatMap((d) => d.movimentos),
    }
  })
}

/** Período que precisa ser carregado para projetar [inicio, fim]: vai até a âncora de cada conta. */
export function periodoNecessario(contas: Conta[], inicio: string, fim: string) {
  let desde = inicio
  let ate = fim
  for (const c of contas) {
    if (c.data_saldo_inicial < desde) desde = c.data_saldo_inicial
    if (c.data_saldo_inicial > ate) ate = c.data_saldo_inicial
  }
  return { desde, ate }
}
