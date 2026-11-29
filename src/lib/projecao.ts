import { somarDias } from "@/lib/datas"
import type { FaturaAPagar } from "@/lib/api-lancamentos"
import type { Conta, Transacao } from "@/lib/tipos"

/** Um movimento na projeção: lançamento da conta ou fatura de cartão a pagar. */
export type Movimento =
  | { tipo: "lancamento"; data: string; valor: number; entrada: boolean; previsto: boolean; item: Transacao }
  | { tipo: "fatura"; data: string; valor: number; entrada: false; previsto: true; fatura: FaturaAPagar }

export type DiaProjecao = {
  data: string
  entradas: number
  saidas: number
  saldoDia: number
  saldo: number
  movimentos: Movimento[]
}

export function movimentosDe(lancamentos: Transacao[], faturas: FaturaAPagar[]): Movimento[] {
  const doLancamento = lancamentos.map(
    (item): Movimento => ({
      tipo: "lancamento",
      data: item.data,
      valor: item.valor,
      entrada: item.natureza === "receita",
      previsto: item.status === "pendente",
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
      fatura,
    }),
  )
  return [...doLancamento, ...dasFaturas].sort((a, b) => a.data.localeCompare(b.data))
}

/**
 * Saldo dia a dia. O saldo inicial da conta vale para o COMEÇO do dia data_saldo_inicial;
 * movimentos a partir desse dia entram na conta.
 */
export function projetar(
  conta: Conta,
  movimentos: Movimento[],
  inicio: string,
  fim: string,
  { somenteConfirmados = false } = {},
): DiaProjecao[] {
  const validos = movimentos.filter(
    (m) => m.data >= conta.data_saldo_inicial && (!somenteConfirmados || !m.previsto),
  )
  const sinal = (m: Movimento) => (m.entrada ? m.valor : -m.valor)

  let saldo =
    conta.saldo_inicial +
    validos.filter((m) => m.data < inicio).reduce((acc, m) => acc + sinal(m), 0)

  const dias: DiaProjecao[] = []
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) {
    const doDia = validos.filter((m) => m.data === d)
    const entradas = doDia.filter((m) => m.entrada).reduce((a, m) => a + m.valor, 0)
    const saidas = doDia.filter((m) => !m.entrada).reduce((a, m) => a + m.valor, 0)
    const antesDoInicio = d < conta.data_saldo_inicial
    saldo += entradas - saidas
    dias.push({
      data: d,
      entradas,
      saidas,
      saldoDia: entradas - saidas,
      saldo: antesDoInicio ? Number.NaN : Math.round(saldo * 100) / 100,
      movimentos: doDia,
    })
  }
  return dias
}
