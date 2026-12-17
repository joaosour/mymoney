// Fluxo venda ↔ transação, chamado de qualquer tela:
// - abrirTransacaoDaVenda: depois de registrar uma venda, lança a receita já preenchida;
// - abrirVendaDaTransacao: de uma receita (ex.: Pix recebido), registra a venda do Brick ligada a ela.
// O <VendaGlobal /> fica montado uma vez no app (AppLayout).
import { lazy, Suspense, useSyncExternalStore } from "react"

import type { Transacao } from "@/lib/tipos"
import type { VendaParaTransacao } from "@/pages/brick/TransacaoDaVenda"

const carregarTransacaoDaVenda = () => import("@/pages/brick/TransacaoDaVenda")
const TransacaoDaVendaDialog = lazy(() => carregarTransacaoDaVenda().then((m) => ({ default: m.TransacaoDaVendaDialog })))

/** Baixa o formulário da transação antes (ex.: ao abrir a venda), para abrir na hora depois */
export function prepararTransacaoDaVenda() {
  void carregarTransacaoDaVenda().catch(() => undefined)
}

// A transação da venda que está aberta fica guardada no aparelho: se o app recarregar (versão nova)
// ou o sistema fechá-lo no meio do caminho, o formulário volta aberto, já preenchido, em vez de a venda ficar sem ela.
const CHAVE_PENDENTE = "mymoney:transacao-da-venda-pendente"
function lerPendente(): VendaParaTransacao | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_PENDENTE) ?? "null") as VendaParaTransacao | null
    return v?.produto?.id ? v : null
  } catch {
    return null
  }
}
function guardarPendente(v: VendaParaTransacao | null) {
  try {
    if (v) localStorage.setItem(CHAVE_PENDENTE, JSON.stringify(v))
    else localStorage.removeItem(CHAVE_PENDENTE)
  } catch {
    /* sem armazenamento */
  }
}
const VendaDialog = lazy(() => import("@/pages/brick/VendaForm").then((m) => ({ default: m.VendaDialog })))

type Estado = { transacaoDaVenda: VendaParaTransacao | null; vendaDaTransacao: Transacao | null }
let estado: Estado = { transacaoDaVenda: lerPendente(), vendaDaTransacao: null }
const ouvintes = new Set<() => void>()
const mudar = (e: Partial<Estado>) => {
  estado = { ...estado, ...e }
  ouvintes.forEach((f) => f())
}

// O que fazer ao fechar a transação (ex.: depois da compra do aparelho, abrir a venda dele)
let depoisDaTransacao: (() => void) | null = null

/** Abre a transação da venda (ou da compra, com tipo "compra"); `depois` roda ao fechar */
export function abrirTransacaoDaVenda(v: VendaParaTransacao, depois?: () => void) {
  depoisDaTransacao = depois ?? null
  guardarPendente(v)
  mudar({ transacaoDaVenda: v })
}
/**
 * Lança o recebimento de uma venda: um formulário por data em que o dinheiro cai (ex.: Pix hoje e
 * cartão no dia útil seguinte), um depois do outro, cada um com a sua data.
 */
export function abrirRecebimentos(base: Omit<VendaParaTransacao, "valor" | "data" | "dataVenda" | "parte">, grupos: { data: string; valor: number }[], dataVenda: string) {
  const abrir = (i: number) => {
    const g = grupos[i]
    if (!g) return
    abrirTransacaoDaVenda(
      { ...base, valor: g.valor, data: g.data, dataVenda, ...(grupos.length > 1 ? { parte: `${i + 1} de ${grupos.length}` } : {}) },
      i + 1 < grupos.length ? () => abrir(i + 1) : undefined,
    )
  }
  abrir(0)
}
function fecharTransacao() {
  guardarPendente(null)
  mudar({ transacaoDaVenda: null })
  const f = depoisDaTransacao
  depoisDaTransacao = null
  if (f) setTimeout(f, 200)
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
      {e.transacaoDaVenda && <TransacaoDaVendaDialog venda={e.transacaoDaVenda} onFechar={fecharTransacao} />}
      {e.vendaDaTransacao && <VendaDialog aberto produto={null} transacao={e.vendaDaTransacao} onFechar={() => mudar({ vendaDaTransacao: null })} />}
    </Suspense>
  )
}
