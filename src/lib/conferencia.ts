// Conferência com o banco: o saldo que você vê no app do banco (informado à mão) lado a lado
// com o que o app calcula. Nada aqui é calculado a partir do valor informado: ele só é guardado.
import { useMemo } from "react"

import { useCartoes } from "@/lib/api"
import { useConfiguracoes, useSalvarConfiguracao, type SaldoReal, type SaldosReais } from "@/lib/api-extrato"
import { useFaturasPeriodo } from "@/lib/api-inicio"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { estadoDaFatura, type EstadoFatura } from "@/lib/composicao"
import { hojeISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { contaPagadora, movimentosDe, periodoNecessario, projetarContas } from "@/lib/projecao"
import type { Cartao, Conta, FaturaResumo } from "@/lib/tipos"
export { avisarLancado, ouvirLancados, type Lancado } from "@/lib/lancados"

const NENHUM: SaldosReais = { contas: {}, faturas: {} }

/** Diferença abaixo de 1 centavo conta como igual */
export const iguais = (a: number, b: number) => Math.abs(a - b) < 0.005
const r2 = (v: number) => Math.round(v * 100) / 100

export type ItemConta = { tipo: "conta"; conta: Conta; app: number; real: SaldoReal | null }
export type ItemFatura = { tipo: "fatura"; fatura: FaturaResumo; cartao: Cartao | undefined; estado: EstadoFatura; app: number; real: SaldoReal | null }
export type ItemConferencia = ItemConta | ItemFatura

/** Diferença banco − app (null se o valor do banco não foi informado) */
export const diferenca = (i: ItemConferencia) => (i.real ? r2(i.real.valor - i.app) : null)

/**
 * O que o app calcula hoje: saldo confirmado de cada conta (sem o filtro Pessoal/Empresa,
 * porque o banco mostra tudo) e o total das faturas em aberto / a pagar de cada cartão.
 */
export function useConferencia() {
  const config = useConfiguracoes()
  const contasQ = useContas()
  const cartoesQ = useCartoes()
  const contas = useMemo(() => contasQ.data ?? [], [contasQ.data])
  const hoje = hojeISO()
  const inicioMes = primeiroDiaDoMes(hoje)
  const { desde, ate } = periodoNecessario(contas, inicioMes, hoje)
  const lancamentos = useLancamentos(desde, ate, null, { semModo: true })
  const aPagar = useFaturasAPagar(desde, ate, { semModo: true })
  const faturas = useFaturasPeriodo(somarMeses(inicioMes, -3), somarMeses(inicioMes, 3))
  const reais: SaldosReais = useMemo(() => config.data?.saldosReais ?? NENHUM, [config.data])

  const itensContas = useMemo((): ItemConta[] | null => {
    if (!lancamentos.data || !aPagar.data || !contasQ.data) return null
    const movs = movimentosDe(lancamentos.data, aPagar.data, contaPagadora(cartoesQ.data ?? [], contas))
    return contas.map((c) => ({
      tipo: "conta",
      conta: c,
      app: r2(projetarContas([c], movs, hoje, hoje, { somenteConfirmados: true })[0]?.saldo ?? 0),
      real: reais.contas[c.id] ?? null,
    }))
  }, [lancamentos.data, aPagar.data, contasQ.data, cartoesQ.data, contas, hoje, reais])

  const itensFaturas = useMemo((): ItemFatura[] | null => {
    if (!faturas.data) return null
    const lista: ItemFatura[] = []
    for (const cartao of cartoesQ.data ?? []) {
      const doCartao = faturas.data
        .filter((f) => f.cartao_id === cartao.id)
        .map((f) => ({ f, estado: estadoDaFatura(f, hoje) }))
      // A fatura atual (em aberto) e as fechadas que ainda não foram pagas — o que o banco mostra
      const aberta = doCartao.filter((x) => x.estado === "aberta").sort((a, b) => a.f.competencia.localeCompare(b.f.competencia))[0]
      const aPagarDoCartao = doCartao.filter((x) => x.estado === "fechada" || x.estado === "vencida")
      for (const x of [...aPagarDoCartao, ...(aberta ? [aberta] : [])])
        lista.push({ tipo: "fatura", fatura: x.f, cartao, estado: x.estado, app: r2(x.f.total_fatura), real: reais.faturas[x.f.id] ?? null })
    }
    return lista
  }, [faturas.data, cartoesQ.data, hoje, reais])

  return { contas: itensContas, faturas: itensFaturas, reais }
}

/** Guarda / remove o valor visto no banco. */
export function useSalvarSaldoReal() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  return {
    isPending: salvar.isPending,
    /** Várias contas/faturas numa gravação só (gravações seguidas partiriam do mesmo valor antigo) */
    gravarVarios: (alteracoes: { tipo: "contas" | "faturas"; id: string; valor: number }[]) => {
      const atual: SaldosReais = config.data?.saldosReais ?? { contas: {}, faturas: {} }
      const novo: SaldosReais = { contas: { ...atual.contas }, faturas: { ...atual.faturas } }
      const em = new Date().toISOString()
      for (const a of alteracoes) novo[a.tipo][a.id] = { valor: r2(a.valor), em }
      return salvar.mutateAsync({ chave: "saldos_reais", valor: novo })
    },
    gravar: (tipo: "contas" | "faturas", id: string, valor: number | null) => {
      const atual: SaldosReais = config.data?.saldosReais ?? { contas: {}, faturas: {} }
      const grupo = { ...atual[tipo] }
      if (valor === null) delete grupo[id]
      else grupo[id] = { valor: r2(valor), em: new Date().toISOString() }
      return salvar.mutateAsync({ chave: "saldos_reais", valor: { ...atual, [tipo]: grupo } })
    },
  }
}

/** Interpreta o que foi digitado: "1.234,56", "-50", "50,5" */
export function lerValor(texto: string): number | null {
  const t = texto.replace(/[^\d,.-]/g, "")
  if (!t || t === "-") return null
  const negativo = t.startsWith("-")
  const sem = t.replace(/-/g, "")
  // Com vírgula: pontos são milhar. Sem vírgula: um ponto com 1–2 casas no fim é decimal.
  const normal = sem.includes(",") ? sem.replace(/\./g, "").replace(",", ".") : /\.\d{1,2}$/.test(sem) ? sem.replace(/\.(?=.*\.)/g, "") : sem.replace(/\./g, "")
  const v = Number(normal)
  return Number.isFinite(v) ? (negativo ? -v : v) : null
}
