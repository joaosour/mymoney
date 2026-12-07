// O que entra na conta da projeção, conforme o filtro de iPhone (usado na tela e na prévia do simulador).
import { ehIphone } from "@/lib/modo"
import { contaPagadora, movimentosDe, type Movimento } from "@/lib/projecao"
import type { FaturaAPagar } from "@/lib/api-lancamentos"
import type { Cartao, Conta, Transacao } from "@/lib/tipos"

export type FiltroIphone = "considerar" | "ocultar" | "so"

const r2 = (v: number) => Math.round(v * 100) / 100

/** Lançamentos e faturas a pagar da visão. iPhone no cartão pode sair da conta ou ficar sozinho. */
export function movimentosDaVisao(lancamentos: Transacao[], faturas: FaturaAPagar[], iphone: FiltroIphone, cartoes: Cartao[], contas: Conta[]): Movimento[] {
  const lanc = iphone === "so" ? lancamentos.filter(ehIphone) : lancamentos
  const fats =
    iphone === "considerar"
      ? faturas
      : faturas
          .map((f) => {
            const doIphone = Math.max(0, Math.min(f.restante, f.composicao?.iphone ?? 0))
            return { ...f, restante: r2(iphone === "so" ? doIphone : f.restante - doIphone) }
          })
          .filter((f) => f.restante > 0.005)
  return movimentosDe(lanc, fats, contaPagadora(cartoes, contas))
}

/** Contas da visão: "Só iPhone" mostra o fluxo do iPhone acumulado (parte de zero). */
export const contasDaVisao = (contas: Conta[], iphone: FiltroIphone) => contas.map((c) => (iphone === "so" ? { ...c, saldo_inicial: 0 } : c))
