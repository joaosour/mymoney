// "Pagar pelo Flash": quando abrir e o canal para abrir de qualquer tela. A janela em si fica em
// components/PagarPeloFlash (carregada só quando precisa).
import { FLASH_PADRAO, type ConfigFlash } from "@/lib/api-extrato"
import { lerCache } from "@/lib/cacheLocal"
import { chaveNome } from "@/lib/categorias"
import type { Transacao } from "@/lib/tipos"

const CONSUMO = /energia|\bluz\b|[áa]gua|saneamento|internet|\bg[áa]s\b|telefone|celular|condom[íi]nio/i

/** Chave que identifica a conta entre os meses: a recorrência ou o nome */
export const chaveDaConta = (t: Pick<Transacao, "recorrencia_id" | "descricao">) => t.recorrencia_id ?? `nome:${chaveNome(t.descricao)}`

function cfgFlash(): ConfigFlash {
  return { ...FLASH_PADRAO, ...(lerCache<{ flash?: ConfigFlash }>("configuracoes")?.flash ?? {}) }
}

/** O Flash Home office está configurado? */
export const temFlashHomeOffice = () => !!cfgFlash().contas.homeoffice

/** Esta conta prevista costuma ser paga pelo Flash? (lembrada, ou conta de consumo com Home office configurado) */
export function ehPagaPeloFlash(t: Transacao) {
  if (t.natureza !== "despesa" || t.status !== "pendente" || t.cartao_id) return false
  const cfg = cfgFlash()
  const ho = cfg.contas.homeoffice
  if (!ho || t.conta_id === ho) return false
  const chave = chaveDaConta(t)
  if (cfg.pagarPeloFlash?.includes(chave)) return true
  if (cfg.naoPerguntar?.includes(chave)) return false
  return CONSUMO.test(`${t.descricao} ${t.apelido ?? ""} ${t.categoria?.nome ?? ""}`)
}

export type ResultadoFlash = "pago" | "normal" | "cancelado"
export type PedidoFlash = { item: Transacao; aoConfirmar: boolean; resolver: (r: ResultadoFlash) => void }
let pedido: PedidoFlash | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

export const pedidoFlash = () => pedido
export function ouvirPedidoFlash(f: () => void) {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}

/** Abre o fluxo. `aoConfirmar`: veio do "confirmar" (mostra "Paguei de outro jeito") */
export function abrirPagarPeloFlash(item: Transacao, aoConfirmar = false): Promise<ResultadoFlash> {
  pedido?.resolver("cancelado")
  return new Promise((resolver) => {
    pedido = { item, aoConfirmar, resolver }
    avisar()
  })
}

/**
 * Antes de confirmar um previsto: se for uma conta paga pelo Flash, abre o fluxo.
 * Devolve true quando o fluxo cuidou de tudo (pagou ou cancelou) e o confirmar normal não deve seguir.
 */
export async function confirmarPeloFlashSeFor(item: Transacao): Promise<boolean> {
  if (!ehPagaPeloFlash(item)) return false
  const r = await abrirPagarPeloFlash(item, true)
  return r !== "normal"
}

export function fecharPagarPeloFlash(r: ResultadoFlash) {
  const p = pedido
  pedido = null
  avisar()
  p?.resolver(r)
}
