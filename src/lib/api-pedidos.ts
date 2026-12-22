// Pedidos de fornecedor do Brick: pedidos (public.pedidos), aparelhos pedidos (public.pedido_itens)
// e os pagamentos/recebimentos ligados às transações do extrato/cartão (public.brick_pagamentos).
// Um pedido pode ter vários aparelhos, várias transações (compra, frete, adicional) e reembolsos.
import { useQuery } from "@tanstack/react-query"

import { comHora } from "@/lib/hora"
import { atualizarProduto, criarProduto, custoGravavel, emEstoque, type ProdutoBrick } from "@/lib/api-brick"
import { hojeISO } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

export type StatusPedido = "pendente" | "em_transito" | "recebido" | "cancelado"
export const STATUS_PEDIDO: Record<StatusPedido, { rotulo: string; classe: string }> = {
  pendente: { rotulo: "Pendente", classe: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  em_transito: { rotulo: "A caminho", classe: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  recebido: { rotulo: "Recebido", classe: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  cancelado: { rotulo: "Cancelado", classe: "border-border bg-muted text-muted-foreground" },
}

export type TipoPagamento = "compra" | "frete" | "adicional" | "devolucao" | "venda"
/** Como cada tipo de transação aparece num pedido */
export const TIPOS_NO_PEDIDO: { tipo: TipoPagamento; rotulo: string; entrada: boolean; ajuda: string }[] = [
  { tipo: "compra", rotulo: "Compra", entrada: false, ajuda: "Pagamento dos aparelhos (Pix, cartão, parcelado)" },
  { tipo: "frete", rotulo: "Frete", entrada: false, ajuda: "Frete pago por você" },
  { tipo: "adicional", rotulo: "Outro custo", entrada: false, ajuda: "Taxa, seguro, juros pagos à parte" },
  { tipo: "devolucao", rotulo: "Reembolso", entrada: true, ajuda: "Dinheiro que o fornecedor devolveu" },
]

export type PedidoItem = {
  id: number
  pedido_id: number
  modelo: string
  giga: string | null
  cor: string | null
  bateria_percentual: number | null
  custo_bruto: number
  frete_diluido: number
  juros_diluido: number
  custo_final: number
  preco_venda_previsto: number
  lucro_previsto: number
  produto_id: number | null
  devolvido_em: string | null
  devolucao_motivo: string | null
  devolucao_tipo: "reembolso" | "troca" | null
  troca_prevista: string | null
  /** Transação (extrato/cartão) em que este aparelho foi pago */
  compra_transacao_id: string | null
}

export type PagamentoBrick = {
  id: number
  produto_id: number | null
  pedido_id: number | null
  venda_adicional_id?: number | null
  tipo: TipoPagamento
  metodo: string | null
  valor: number
  data: string
  transacao_id: string | null
  observacao: string | null
  /** Reembolso: quanto do valor é de cada aparelho do pedido (sem isto, vale para o pedido todo) */
  itens?: { item_id: number; valor: number }[] | null
}

export type Pedido = {
  id: number
  data_pedido: string
  data_envio: string | null
  data_entrega_prevista: string | null
  data_entrega_real: string | null
  fornecedor_nome: string | null
  fornecedor_contato: string | null
  frete_valor: number
  juros_tipo: "percentual" | "valor"
  juros_valor: number
  juros_aplicado_sobre: "total" | "itens" | "frete" | "nenhum"
  status: StatusPedido
  observacao: string | null
  codigo_rastreio: string | null
  itens: PedidoItem[]
}

const n = (v: unknown) => (v == null ? 0 : Number(v))
const r2 = (v: number) => Math.round(v * 100) / 100

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T>(r: { data: T; error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

// ---------------------------------------------------------------------------
// Leitura

export function usePedidos() {
  return useQuery({
    queryKey: ["brick", "pedidos"],
    enabled: !!supabase,
    queryFn: async () => {
      const [ped, itens] = await Promise.all([
        db().from("pedidos").select("*").order("data_pedido", { ascending: false }).order("id", { ascending: false }).limit(2000),
        db().from("pedido_itens").select("*").order("id").limit(10000),
      ])
      const porPedido = new Map<number, PedidoItem[]>()
      for (const i of checar(itens) as Record<string, unknown>[]) {
        const item: PedidoItem = {
          id: i.id as number,
          pedido_id: i.pedido_id as number,
          modelo: (i.modelo as string) ?? "",
          giga: (i.giga as string | null) ?? null,
          cor: (i.cor as string | null) ?? null,
          bateria_percentual: i.bateria_percentual == null ? null : n(i.bateria_percentual),
          custo_bruto: n(i.custo_bruto),
          frete_diluido: n(i.frete_diluido),
          juros_diluido: n(i.juros_diluido),
          custo_final: n(i.custo_final),
          preco_venda_previsto: n(i.preco_venda_previsto),
          lucro_previsto: n(i.lucro_previsto),
          produto_id: (i.produto_id as number | null) ?? null,
          devolvido_em: (i.devolvido_em as string | null) ?? null,
          devolucao_motivo: (i.devolucao_motivo as string | null) ?? null,
          devolucao_tipo: (i.devolucao_tipo as PedidoItem["devolucao_tipo"]) ?? null,
          troca_prevista: (i.troca_prevista as string | null) ?? null,
          compra_transacao_id: (i.compra_transacao_id as string | null) ?? null,
        }
        porPedido.set(item.pedido_id, [...(porPedido.get(item.pedido_id) ?? []), item])
      }
      return (checar(ped) as Record<string, unknown>[]).map(
        (p): Pedido => ({
          ...(p as unknown as Pedido),
          frete_valor: n(p.frete_valor),
          juros_valor: n(p.juros_valor),
          itens: porPedido.get(p.id as number) ?? [],
        }),
      )
    },
  })
}

export function usePagamentosBrick() {
  return useQuery({
    queryKey: ["brick", "pagamentos"],
    enabled: !!supabase,
    queryFn: async () =>
      (checar(await db().from("brick_pagamentos").select("*").order("data", { ascending: false }).limit(10000)) as PagamentoBrick[]).map((p) => ({
        ...p,
        valor: n(p.valor),
      })),
  })
}

/** O aparelho do pedido já tem reembolso ligado a ele? */
export const temReembolsoLigado = (itemId: number, pagamentos: PagamentoBrick[]) => pagamentos.some((p) => p.tipo === "devolucao" && p.itens?.some((x) => x.item_id === itemId))

// ---------------------------------------------------------------------------
// Resumo financeiro do pedido

export type SituacaoItem = "devolvido" | "troca" | "vendido" | "estoque" | "sem_produto"

export function situacaoDoItem(item: PedidoItem, produto: ProdutoBrick | undefined): SituacaoItem {
  if (produto?.status === "vendido") return "vendido"
  if (item.devolucao_tipo === "troca" || produto?.status === "em_troca") return "troca"
  if (item.devolvido_em || produto?.status === "devolvido") return "devolvido"
  if (!produto) return "sem_produto"
  return "estoque"
}

export function resumoDoPedido(pedido: Pedido, pagamentos: PagamentoBrick[], produtos: Map<number, ProdutoBrick>, prejuizos: { pedido_id: number | null; valor: number }[] = []) {
  const prejuizo = r2(prejuizos.filter((x) => x.pedido_id === pedido.id).reduce((a, x) => a + x.valor, 0))
  const meus = pagamentos.filter((p) => p.pedido_id === pedido.id)
  const soma = (t: TipoPagamento) => r2(meus.filter((p) => p.tipo === t).reduce((a, p) => a + p.valor, 0))
  const pagoCompra = soma("compra")
  const pagoFrete = soma("frete")
  const pagoOutros = soma("adicional")
  const reembolso = soma("devolucao")
  const pago = r2(pagoCompra + pagoFrete + pagoOutros)
  // Frete previsto no pedido ainda sem transação ligada (o fornecedor costuma cobrar só no envio).
  // Se as transações já cobrem o total do pedido, o frete veio junto na compra: nada a ligar.
  const custos = totaisDoRateio(pedido.itens)
  const freteALigar = custos.frete > 0 && pagoFrete + 0.05 < custos.frete && pago + 0.05 < custos.total ? r2(Math.min(custos.frete - pagoFrete, custos.total - pago)) : 0

  const linhas = pedido.itens.map((item) => {
    const produto = item.produto_id ? produtos.get(item.produto_id) : undefined
    return { item, produto, situacao: situacaoDoItem(item, produto) }
  })
  const de = (s: SituacaoItem) => linhas.filter((l) => l.situacao === s)
  const bruto = r2(pedido.itens.reduce((a, i) => a + i.custo_bruto, 0))
  const brutoDevolvido = r2(de("devolvido").reduce((a, l) => a + l.item.custo_bruto, 0))
  // O que passou do valor dos aparelhos no pagamento da compra é juros/taxa do cartão
  const juros = bruto > 0 && pagoCompra > 0 ? r2(Math.max(0, pagoCompra - bruto)) : 0
  const vendas = r2(de("vendido").reduce((a, l) => a + n(l.produto?.preco_venda_final), 0))
  const restantes = [...de("estoque"), ...de("troca"), ...de("sem_produto")]
  const previstoRestante = r2(restantes.reduce((a, l) => a + (l.produto ? n(l.produto.preco_venda) : l.item.preco_venda_previsto), 0))
  // O fornecedor devolve o valor bruto dos aparelhos devolvidos (sem juros nem frete)
  const aReceber = r2(Math.max(0, brutoDevolvido - reembolso))
  // Prejuízo registrado (ex.: devolvido e o fornecedor não cobriu) fica como perda SEPARADA:
  // não abate do que ainda se espera receber nem do resultado do pedido
  const resultadoAtual = r2(reembolso + vendas - pago)
  const resultadoPrevisto = r2(resultadoAtual + aReceber + previstoRestante)
  const resultadoSemEstoque = r2(resultadoAtual + aReceber)
  return {
    prejuizo,
    linhas,
    pagoCompra,
    pagoFrete,
    pagoOutros,
    pago,
    reembolso,
    freteALigar,
    aReceber,
    bruto,
    brutoDevolvido,
    juros,
    vendas,
    restantes: restantes.length,
    devolvidos: de("devolvido").length,
    trocas: de("troca").length,
    vendidos: de("vendido").length,
    emEstoque: de("estoque").length,
    semProduto: de("sem_produto").length,
    previstoRestante,
    resultadoAtual,
    resultadoSemEstoque,
    resultadoPrevisto,
    custosExtras: r2(juros + pagoFrete + pagoOutros),
    /** Tudo vendido ou devolvido: o resultado já é o final */
    encerrado: pedido.itens.length > 0 && restantes.length === 0,
  }
}
export type ResumoPedido = ReturnType<typeof resumoDoPedido>

// ---------------------------------------------------------------------------
// Pedido e itens

export type CamposPedido = Omit<Pedido, "id" | "itens">
export type CamposItem = Pick<PedidoItem, "modelo" | "giga" | "cor" | "bateria_percentual" | "custo_bruto" | "preco_venda_previsto"> & {
  /** Aparelho já cadastrado no estoque (em qualquer status) que é este item: só vale ao incluir o item */
  produto_id?: number | null
}

/** Reparte um total em partes proporcionais aos pesos; os centavos que sobram vão para a última parte */
function repartir(total: number, pesos: number[]) {
  const soma = pesos.reduce((a, p) => a + p, 0)
  const partes = pesos.map((p) => r2(soma > 0 ? (total * p) / soma : total / (pesos.length || 1)))
  if (partes.length) partes[partes.length - 1] = r2(partes[partes.length - 1] + total - partes.reduce((a, p) => a + p, 0))
  return partes
}

/**
 * Frete e juros rateados entre os aparelhos:
 * - frete: em partes iguais (vêm na mesma caixa);
 * - juros em %: sobre a base de cada aparelho (mesma regra do Brick original);
 * - juros em R$: proporcional ao valor de cada aparelho (com valores iguais, dá partes iguais).
 */
export function ratearCustos(pedido: Pick<CamposPedido, "frete_valor" | "juros_tipo" | "juros_valor" | "juros_aplicado_sobre">, itens: CamposItem[]) {
  const fretes = repartir(
    pedido.frete_valor,
    itens.map(() => 1),
  )
  const semJuros = pedido.juros_aplicado_sobre === "nenhum"
  const jurosEmValor =
    !semJuros && pedido.juros_tipo === "valor"
      ? repartir(
          pedido.juros_valor,
          itens.map((i) => i.custo_bruto),
        )
      : null
  return itens.map((i, k) => {
    const frete = fretes[k]
    const base = pedido.juros_aplicado_sobre === "itens" ? i.custo_bruto : pedido.juros_aplicado_sobre === "frete" ? frete : pedido.juros_aplicado_sobre === "total" ? i.custo_bruto + frete : 0
    const juros = semJuros ? 0 : jurosEmValor ? jurosEmValor[k] : r2((base * pedido.juros_valor) / 100)
    const final = r2(i.custo_bruto + frete + juros)
    return { frete_diluido: frete, juros_diluido: juros, custo_final: final, lucro_previsto: r2(i.preco_venda_previsto - final) }
  })
}

/** Soma do pedido: aparelhos + frete + juros (o que deve bater com as transações ligadas) */
export function totaisDoRateio(itens: { custo_bruto: number; frete_diluido: number; juros_diluido: number }[]) {
  const bruto = r2(itens.reduce((a, i) => a + i.custo_bruto, 0))
  const frete = r2(itens.reduce((a, i) => a + i.frete_diluido, 0))
  const juros = r2(itens.reduce((a, i) => a + i.juros_diluido, 0))
  return { bruto, frete, juros, total: r2(bruto + frete + juros) }
}

const emAndamentoPedido = (s: StatusPedido) => s === "pendente" || s === "em_transito"

/** Muda só o andamento do pedido; "recebido" grava a data da entrega (hoje, se ainda não tinha) */
export async function mudarStatusPedido(pedido: Pedido, status: StatusPedido) {
  checar(
    await db()
      .from("pedidos")
      .update({ status, data_entrega_real: status === "recebido" ? (pedido.data_entrega_real ?? hojeISO()) : emAndamentoPedido(status) ? null : pedido.data_entrega_real })
      .eq("id", pedido.id),
  )
}

/**
 * Passa o custo detalhado do pedido para os aparelhos ligados (em qualquer status): custo = valor
 * do aparelho, custo adicional = frete + juros rateados. Em aparelho vendido, o lucro é refeito.
 * Devolve quantos aparelhos mudaram.
 */
export async function passarCustosParaEstoque(pedido: Pedido, produtos: Map<number, ProdutoBrick>) {
  let mudados = 0
  const gravavel = await custoGravavel()
  for (const item of pedido.itens) {
    const p = item.produto_id ? produtos.get(item.produto_id) : undefined
    if (!p) continue
    const total = gravavel(item.custo_final)
    const custo = gravavel(item.custo_bruto)
    const extra = r2(total - custo)
    if (n(p.custo) === custo && n(p.custo_adicional) === extra && n(p.custo_total) === total) continue
    await atualizarProduto(p.id, {
      custo,
      custo_adicional: extra,
      desc_adicional: extra ? `Frete e juros do pedido #${pedido.id}` : p.desc_adicional,
      custo_total: total,
      ...(p.status === "vendido" && p.preco_venda_final != null ? { lucro: r2(n(p.preco_venda_final) - total) } : {}),
    })
    mudados++
  }
  return mudados
}

export async function salvarPedido(id: number | null, campos: CamposPedido, itens: (CamposItem & { id?: number })[]) {
  let pedidoId = id
  if (id) checar(await db().from("pedidos").update(campos).eq("id", id))
  else pedidoId = (checar(await db().from("pedidos").insert(campos).select("id").single()) as { id: number }).id

  const rateio = ratearCustos(campos, itens)
  const existentes = id ? (checar(await db().from("pedido_itens").select("id").eq("pedido_id", id)) as { id: number }[]).map((x) => x.id) : []
  const mantidos = new Set(itens.filter((i) => i.id).map((i) => i.id!))
  const removidos = existentes.filter((x) => !mantidos.has(x))
  if (removidos.length) checar(await db().from("pedido_itens").delete().in("id", removidos))
  for (const [k, i] of itens.entries()) {
    const dados = {
      modelo: i.modelo.trim(),
      giga: i.giga?.trim() || null,
      cor: i.cor?.trim() || null,
      bateria_percentual: i.bateria_percentual,
      custo_bruto: i.custo_bruto,
      preco_venda_previsto: i.preco_venda_previsto,
      ...rateio[k],
    }
    if (i.id) checar(await db().from("pedido_itens").update(dados).eq("id", i.id))
    else checar(await db().from("pedido_itens").insert({ ...dados, pedido_id: pedidoId, produto_id: i.produto_id ?? null }))
  }
  return pedidoId!
}

/** Exclui o pedido, os aparelhos pedidos e os vínculos; transações e produtos continuam */
export async function excluirPedido(id: number) {
  checar(await db().from("brick_pagamentos").delete().eq("pedido_id", id))
  checar(await db().from("pedido_itens").delete().eq("pedido_id", id))
  checar(await db().from("pedidos").delete().eq("id", id))
}

export const nomeDoItem = (i: Pick<PedidoItem, "modelo" | "giga" | "cor" | "bateria_percentual">) =>
  [i.modelo, i.giga, i.cor, i.bateria_percentual ? `${i.bateria_percentual}%` : null].filter(Boolean).join(" ")

/** Cadastra no estoque o aparelho de um item do pedido (custo = bruto + frete e juros rateados) */
export async function cadastrarProdutoDoItem(pedido: Pedido, item: PedidoItem) {
  const gravavel = await custoGravavel()
  const custo = gravavel(item.custo_bruto)
  const extra = r2(gravavel(item.custo_final || item.custo_bruto) - custo)
  const produto = await criarProduto({
    produto: nomeDoItem(item),
    categoria: "Celular",
    custo,
    custo_adicional: extra,
    desc_adicional: extra ? "Frete e juros do pedido" : null,
    custo_total: r2(custo + extra),
    preco_venda: r2(item.preco_venda_previsto),
    dtcompra: pedido.data_entrega_real ?? pedido.data_pedido,
    status: "disponivel",
    negociante: pedido.fornecedor_nome,
    negociante_contato: pedido.fornecedor_contato,
  })
  checar(await db().from("pedido_itens").update({ produto_id: produto.id }).eq("id", item.id))
  return produto
}

export async function ligarProdutoAoItem(itemId: number, produtoId: number | null) {
  checar(await db().from("pedido_itens").update({ produto_id: produtoId }).eq("id", itemId))
}

const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "")

/**
 * Aparelhos do estoque que parecem ser os itens do pedido (mesmo custo com frete e juros, mesma
 * bateria, memória e número do modelo). Serve para ligar pedidos antigos sem digitar nada.
 */
export function sugerirLigacoes(pedido: Pedido, produtos: ProdutoBrick[], jaLigados: Set<number>) {
  const usados = new Set<number>()
  const sugestoes: { item: PedidoItem; produto: ProdutoBrick }[] = []
  for (const item of pedido.itens) {
    if (item.produto_id) continue
    const custo = Math.round(item.custo_final || item.custo_bruto)
    const produto = produtos.find((p) => {
      if (jaLigados.has(p.id) || usados.has(p.id)) return false
      const nome = p.produto ?? ""
      return (
        Math.abs(n(p.custo_total) - custo) <= 1 &&
        (!item.bateria_percentual || new RegExp(`(^|\\D)${item.bateria_percentual}%`).test(nome)) &&
        (!soDigitos(item.modelo) || new RegExp(`(^|\\D)${soDigitos(item.modelo)}(\\D|$)`).test(nome)) &&
        (!soDigitos(item.giga) || nome.includes(soDigitos(item.giga)))
      )
    })
    if (produto) {
      usados.add(produto.id)
      sugestoes.push({ item, produto })
    }
  }
  return sugestoes
}

/**
 * Devolve o aparelho ao fornecedor. "reembolso": o fornecedor devolve o dinheiro. "troca": ele vai
 * mandar outro (data prevista). Se já estiver no estoque, o produto muda de status junto.
 */
export async function devolverItem(item: PedidoItem, produto: ProdutoBrick | undefined, d: { data: string; motivo: string; tipo: "reembolso" | "troca"; trocaPrevista: string | null }) {
  checar(await db().from("pedido_itens").update({ devolvido_em: d.data, devolucao_motivo: d.motivo, devolucao_tipo: d.tipo, troca_prevista: d.trocaPrevista }).eq("id", item.id))
  if (produto && emEstoque(produto.status))
    await atualizarProduto(produto.id, {
      status: d.tipo === "troca" ? "em_troca" : "devolvido",
      devolvido_em: d.data,
      devolucao_motivo: d.motivo,
      // previsão de volta: do aparelho (troca) ou do dinheiro (reembolso)
      troca_prevista: d.trocaPrevista,
    })
}

/** Volta atrás na devolução ou troca (o aparelho volta para o estoque) */
export async function desfazerDevolucaoDoItem(item: PedidoItem, produto: ProdutoBrick | undefined) {
  checar(await db().from("pedido_itens").update({ devolvido_em: null, devolucao_motivo: null, devolucao_tipo: null, troca_prevista: null }).eq("id", item.id))
  if (produto && (produto.status === "devolvido" || produto.status === "em_troca"))
    await atualizarProduto(produto.id, { status: "disponivel", devolvido_em: null, devolucao_motivo: null, troca_prevista: null })
}

/** O aparelho da troca chegou: volta para o estoque como disponível */
export const trocaChegou = desfazerDevolucaoDoItem

/** Liga (ou tira) a transação em que um aparelho do pedido foi pago; também entra nas transações do pedido */
export async function ligarTransacaoAoItem(pedido: Pedido, item: PedidoItem, compra: { principal: Transacao; total: number } | null) {
  if (!compra) {
    checar(await db().from("pedido_itens").update({ compra_transacao_id: null }).eq("id", item.id))
    return
  }
  const existe = checar(await db().from("brick_pagamentos").select("id").eq("pedido_id", pedido.id).eq("transacao_id", compra.principal.id).limit(1)) as { id: number }[]
  if (!existe.length) await ligarTransacao({ pedidoId: pedido.id }, "compra", compra.principal, compra.total)
  checar(await db().from("pedido_itens").update({ compra_transacao_id: compra.principal.id }).eq("id", item.id))
}

/**
 * Liga uma transação de compra aos aparelhos do pedido que ela pagou (um ou vários). Os aparelhos
 * do pedido que estavam nesta transação e não vieram na lista são desligados dela.
 */
export async function ligarTransacaoAosItens(pedido: Pedido, itensIds: number[], compra: { principal: Transacao; total: number }) {
  const existe = checar(await db().from("brick_pagamentos").select("id").eq("pedido_id", pedido.id).eq("transacao_id", compra.principal.id).limit(1)) as { id: number }[]
  if (!existe.length) await ligarTransacao({ pedidoId: pedido.id }, "compra", compra.principal, compra.total)
  const fora = pedido.itens.filter((i) => i.compra_transacao_id === compra.principal.id && !itensIds.includes(i.id)).map((i) => i.id)
  if (fora.length) checar(await db().from("pedido_itens").update({ compra_transacao_id: null }).in("id", fora))
  if (itensIds.length) checar(await db().from("pedido_itens").update({ compra_transacao_id: compra.principal.id }).in("id", itensIds))
}

// ---------------------------------------------------------------------------
// Transações ligadas

export type Dono = { pedidoId: number } | { produtoId: number }

/**
 * Liga uma transação (ou, no parcelado, a compra inteira) a um pedido ou produto.
 * O valor é o total da compra; só a 1ª parcela fica ligada.
 */
export async function ligarTransacao(dono: Dono, tipo: TipoPagamento, principal: Transacao, total: number) {
  checar(
    await db()
      .from("brick_pagamentos")
      .insert({
        pedido_id: "pedidoId" in dono ? dono.pedidoId : null,
        produto_id: "produtoId" in dono ? dono.produtoId : null,
        tipo,
        metodo: principal.cartao_id ? "cartao" : "pix",
        valor: r2(Math.abs(total)),
        data: principal.data,
        transacao_id: principal.id,
      }),
  )
}

export async function desligarPagamento(id: number) {
  checar(await db().from("brick_pagamentos").delete().eq("id", id))
}

/** Cria um lançamento na conta (frete, reembolso...) já ligado ao pedido */
export async function criarTransacaoNoPedido(
  pedido: Pedido,
  dados: { tipo: TipoPagamento; valor: number; data: string; hora?: string | null; contaId: string; descricao: string },
) {
  const entrada = TIPOS_NO_PEDIDO.find((t) => t.tipo === dados.tipo)?.entrada ?? false
  const linha = {
    natureza: entrada ? "receita" : "despesa",
    descricao: dados.descricao,
    valor: dados.valor,
    data: dados.data,
    status: dados.data <= hojeISO() ? "pago" : "pendente",
    conta_id: dados.contaId,
    entidade: "empresa",
    etiquetas: ["iPhone"],
    observacao: `Pedido #${pedido.id}${pedido.fornecedor_nome ? ` · ${pedido.fornecedor_nome}` : ""}`,
  }
  const criada = checar(await db().from("transacoes").insert(comHora(linha, dados.hora)).select("*").single()) as unknown as Transacao
  await ligarTransacao({ pedidoId: pedido.id }, dados.tipo, { ...criada, valor: Number(criada.valor) }, dados.valor)
  return criada
}
