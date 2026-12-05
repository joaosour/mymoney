// Fluxo venda ↔ transação, chamado de qualquer tela:
// - abrirTransacaoDaVenda: depois de registrar uma venda, lança a receita já preenchida;
// - abrirVendaDaTransacao: de uma receita (ex.: Pix recebido), registra a venda do Brick ligada a ela.
// O <VendaGlobal /> fica montado uma vez no app (AppLayout).
import { lazy, Suspense, useSyncExternalStore } from "react"

import type { Transacao } from "@/lib/tipos"
import type { VendaParaTransacao } from "@/pages/brick/TransacaoDaVenda"

const TransacaoDaVendaDialog = lazy(() => import("@/pages/brick/TransacaoDaVenda").then((m) => ({ default: m.TransacaoDaVendaDialog })))
const VendaDialog = lazy(() => import("@/pages/brick/VendaForm").then((m) => ({ default: m.VendaDialog })))

type Estado = { transacaoDaVenda: VendaParaTransacao | null; vendaDaTransacao: Transacao | null }
let estado: Estado = { transacaoDaVenda: null, vendaDaTransacao: null }
const ouvintes = new Set<() => void>()
const mudar = (e: Partial<Estado>) => {
  estado = { ...estado, ...e }
  ouvintes.forEach((f) => f())
}

export function abrirTransacaoDaVenda(v: VendaParaTransacao) {
  mudar({ transacaoDaVenda: v })
}
export function abrirVendaDaTransacao(t: Transacao) {
  mudar({ vendaDaTransacao: t })
}

export function VendaGlobal() {
  const e = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => estado,
  )
  if (!e.transacaoDaVenda && !e.vendaDaTransacao) return null
  return (
    <Suspense fallback={null}>
      {e.transacaoDaVenda && <TransacaoDaVendaDialog venda={e.transacaoDaVenda} onFechar={() => mudar({ transacaoDaVenda: null })} />}
      {e.vendaDaTransacao && <VendaDialog aberto produto={null} transacao={e.vendaDaTransacao} onFechar={() => mudar({ vendaDaTransacao: null })} />}
    </Suspense>
  )
}
