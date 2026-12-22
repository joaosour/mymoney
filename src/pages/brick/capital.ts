// Capital em Brick: quanto do dinheiro da empresa está em cada lugar (saldo, estoque, pedidos a
// caminho, devolvido ao fornecedor que ainda volta e vendas com a entrada prevista). Sempre pelo
// valor BRUTO do aparelho (sem frete, juros nem lucro). Também monta a lista de devoluções.
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { atualizarProduto, emEstoque, type ProdutoBrick, type ProdutoCompleto } from "@/lib/api-brick"
import { useCarteira } from "@/lib/api-carteira"
import { desfazerDevolucaoDoItem, devolverItem, nomeDoItem, usePagamentosBrick, usePedidos, type PagamentoBrick, type Pedido, type PedidoItem } from "@/lib/api-pedidos"
import { usePrejuizos, type Prejuizo } from "@/lib/api-prejuizos"
import { supabase } from "@/lib/supabase"

import { useSaldoCompras } from "./SaldoCompras"

const r2 = (v: number) => Math.round(v * 100) / 100
const n = (v: unknown) => (v == null ? 0 : Number(v))
const dia = (d: string | null | undefined) => (d ? d.slice(0, 10) : null)

export type Devolucao = {
  chave: string
  nome: string
  /** Valor bruto do aparelho (o que o fornecedor devolve ou repõe) */
  bruto: number
  /** troca: o fornecedor manda outro aparelho; reembolso: devolve o dinheiro */
  tipo: "troca" | "reembolso"
  devolvidoEm: string | null
  motivo: string | null
  /** Data prevista da volta (do aparelho ou do dinheiro) */
  prevista: string | null
  /** Quanto ainda vai voltar (0 = encerrada: reembolsado, prejuízo ou sem previsão de volta) */
  aVoltar: number
  /** Reembolso ligado a este aparelho (`junto`: outros aparelhos cobertos pela mesma transação;
   * `ligacoes`: todas as linhas de brick_pagamentos desses recebimentos) */
  reembolso: { valor: number; data: string; junto: number; ligacoes: number[] } | null
  item: PedidoItem | null
  pedido: Pedido | null
  produto: ProdutoBrick | null
}

/**
 * Tudo o que foi devolvido ao fornecedor. Volta prevista:
 * - troca: o valor bruto do aparelho, até o novo chegar;
 * - reembolso de pedido: o bruto devolvido menos o que o fornecedor já reembolsou e menos o prejuízo
 *   registrado na compra (o que ele não cobriu);
 * - devolvido sem pedido: só conta se tiver data prevista de volta (ou parte já reembolsada).
 * O reembolso ligado a aparelhos abate deles; o ligado só ao pedido abate dos mais antigos primeiro.
 */
export function devolucoesDe(pedidos: Pedido[], produtos: ProdutoBrick[], pagamentos: PagamentoBrick[], prejuizos: Prejuizo[]): Devolucao[] {
  const porId = new Map(produtos.map((p) => [p.id, p]))
  const lista: Devolucao[] = []
  const usados = new Set<number>()
  const reembolsos = pagamentos.filter((p) => p.tipo === "devolucao")
  // Aparelhos cobertos por cada recebimento (um Pix pode ter uma linha em cada pedido)
  const chaveRec = (p: PagamentoBrick) => p.transacao_id ?? `pag-${p.id}`
  const cobertos = new Map<string, number>()
  for (const p of reembolsos) cobertos.set(chaveRec(p), (cobertos.get(chaveRec(p)) ?? 0) + (p.produto_id ? 1 : (p.itens?.length ?? 0)))
  const doAparelho = (partes: { p: PagamentoBrick; valor: number }[]): Devolucao["reembolso"] =>
    partes.length ? { valor: r2(partes.reduce((a, x) => a + x.valor, 0)), data: partes.map((x) => x.p.data.slice(0, 10)).sort().at(-1)!, junto: Math.max(...partes.map((x) => (cobertos.get(chaveRec(x.p)) ?? 1) - 1)), ligacoes: reembolsos.filter((r) => partes.some((x) => chaveRec(x.p) === chaveRec(r))).map((r) => r.id) } : null
  for (const pedido of pedidos) {
    const doPedido: Devolucao[] = []
    for (const item of pedido.itens) {
      const produto = item.produto_id ? (porId.get(item.produto_id) ?? null) : null
      const marcado = !!item.devolvido_em || !!item.devolucao_tipo || produto?.status === "em_troca" || produto?.status === "devolvido"
      if (!marcado || produto?.status === "vendido") continue
      if (produto) usados.add(produto.id)
      const tipo = item.devolucao_tipo ?? (produto?.status === "em_troca" ? "troca" : "reembolso")
      doPedido.push({
        chave: `i-${item.id}`,
        nome: nomeDoItem(item) || produto?.produto || `Item #${item.id}`,
        bruto: r2(item.custo_bruto),
        tipo,
        devolvidoEm: dia(item.devolvido_em ?? produto?.devolvido_em),
        motivo: item.devolucao_motivo ?? produto?.devolucao_motivo ?? null,
        prevista: dia(item.troca_prevista ?? produto?.troca_prevista),
        aVoltar: tipo === "troca" ? r2(item.custo_bruto) : 0,
        reembolso: doAparelho(reembolsos.flatMap((p) => (p.pedido_id === pedido.id ? (p.itens ?? []).filter((x) => x.item_id === item.id).map((x) => ({ p, valor: n(x.valor) })) : []))),
        item,
        pedido,
        produto,
      })
    }
    // Reembolso: o que o fornecedor já devolveu (e o prejuízo assumido) abate dos mais antigos primeiro
    const existe = new Set(pedido.itens.map((i) => i.id))
    const recebido = reembolsos.filter((p) => p.pedido_id === pedido.id).reduce((a, p) => a + p.valor - (p.itens ?? []).reduce((b, x) => b + (existe.has(x.item_id) ? n(x.valor) : 0), 0), 0)
    const perdido = prejuizos.filter((p) => p.pedido_id === pedido.id && p.tipo === "compra_defeito").reduce((a, p) => a + p.valor, 0)
    let abater = r2(recebido + perdido)
    for (const d of doPedido.filter((x) => x.tipo === "reembolso").sort((a, b) => (a.devolvidoEm ?? "").localeCompare(b.devolvidoEm ?? ""))) {
      const falta = r2(Math.max(0, d.bruto - (d.reembolso?.valor ?? 0)))
      const coberto = Math.min(falta, abater)
      abater = r2(abater - coberto)
      d.aVoltar = r2(falta - coberto)
    }
    lista.push(...doPedido)
  }
  // Aparelhos devolvidos / em troca que não vieram de um pedido
  for (const p of produtos) {
    if (usados.has(p.id) || (p.status !== "em_troca" && p.status !== "devolvido")) continue
    const troca = p.status === "em_troca"
    const perdido = prejuizos.filter((x) => x.produto_id === p.id && x.tipo === "compra_defeito").reduce((a, x) => a + x.valor, 0)
    const reembolso = doAparelho(reembolsos.filter((x) => x.produto_id === p.id).map((x) => ({ p: x, valor: x.valor })))
    lista.push({
      chave: `p-${p.id}`,
      nome: p.produto ?? `Aparelho #${p.id}`,
      bruto: r2(n(p.custo)),
      tipo: troca ? "troca" : "reembolso",
      devolvidoEm: dia(p.devolvido_em),
      motivo: p.devolucao_motivo ?? null,
      prevista: dia(p.troca_prevista),
      aVoltar: troca ? r2(n(p.custo)) : p.troca_prevista || reembolso ? r2(Math.max(0, n(p.custo) - perdido - (reembolso?.valor ?? 0))) : 0,
      reembolso,
      item: null,
      pedido: null,
      produto: p,
    })
  }
  return lista
}

export const voltando = (d: Devolucao) => d.aVoltar > 0.005

/** Devoluções (todas) e o resumo do que ainda volta */
export function useDevolucoes(produtos: ProdutoBrick[]) {
  const pedidos = usePedidos()
  const pagamentos = usePagamentosBrick()
  const prejuizos = usePrejuizos()
  const lista = useMemo(() => devolucoesDe(pedidos.data ?? [], produtos, pagamentos.data ?? [], prejuizos.data ?? []), [pedidos.data, produtos, pagamentos.data, prejuizos.data])
  const pendentes = lista.filter(voltando)
  return {
    carregando: pedidos.isLoading || pagamentos.isLoading,
    lista,
    pendentes,
    total: r2(pendentes.reduce((a, d) => a + d.aVoltar, 0)),
    pedidos: pedidos.data ?? [],
  }
}

// ---------------------------------------------------------------------------
// Ações da aba Devoluções

export type DadosDevolucao = { data: string; motivo: string; tipo: "reembolso" | "troca"; trocaPrevista: string | null }

export async function registrarDevolucao(alvo: { item: PedidoItem | null; produto: ProdutoBrick | null }, d: DadosDevolucao) {
  if (alvo.item) return devolverItem(alvo.item, alvo.produto ?? undefined, d)
  if (!alvo.produto) return
  await atualizarProduto(alvo.produto.id, { status: d.tipo === "troca" ? "em_troca" : "devolvido", devolvido_em: d.data, devolucao_motivo: d.motivo, troca_prevista: d.trocaPrevista })
}

export async function mudarPrevisao(d: Devolucao, data: string | null) {
  if (d.item && supabase) {
    const r = await supabase.from("pedido_itens").update({ troca_prevista: data }).eq("id", d.item.id)
    if (r.error) throw new Error(r.error.message)
  }
  if (d.produto && (d.produto.status === "em_troca" || d.produto.status === "devolvido")) await atualizarProduto(d.produto.id, { troca_prevista: data })
}

/** Muda o tipo de uma devolução já registrada: troca (vem outro aparelho) ou reembolso (volta o dinheiro) */
export async function mudarTipo(d: Devolucao, tipo: "troca" | "reembolso") {
  if (d.item && supabase) {
    const r = await supabase.from("pedido_itens").update({ devolucao_tipo: tipo }).eq("id", d.item.id)
    if (r.error) throw new Error(r.error.message)
  }
  if (d.produto && (d.produto.status === "em_troca" || d.produto.status === "devolvido")) await atualizarProduto(d.produto.id, { status: tipo === "troca" ? "em_troca" : "devolvido" })
}

/** Volta atrás (ou: o aparelho da troca chegou): o aparelho volta para o estoque como disponível */
export async function desfazerDevolucao(d: Devolucao) {
  if (d.item) return desfazerDevolucaoDoItem(d.item, d.produto ?? undefined)
  if (d.produto) await atualizarProduto(d.produto.id, { status: "disponivel", devolvido_em: null, devolucao_motivo: null, troca_prevista: null })
}

// ---------------------------------------------------------------------------
// Vendas com a entrada ainda por vir (transação da venda lançada como prevista)

export type VendaAReceber = { id: string; nome: string; valor: number; data: string; produtoId: number | null }

export function useVendasAReceber(produtos: ProdutoBrick[]) {
  const pagamentos = usePagamentosBrick()
  const ligados = useMemo(() => (pagamentos.data ?? []).filter((p) => p.tipo === "venda" && p.transacao_id), [pagamentos.data])
  const ids = useMemo(() => [...new Set(ligados.map((p) => p.transacao_id!))].sort(), [ligados])
  const previstas = useQuery({
    // começa com "lancamentos": atualiza sozinho quando um lançamento muda (ex.: a entrada foi confirmada)
    queryKey: ["lancamentos", "brick-vendas-a-receber", ids.join(",")],
    enabled: !!supabase && ids.length > 0,
    queryFn: async () => {
      const out: { id: string; descricao: string; valor: number; data: string }[] = []
      for (let i = 0; i < ids.length; i += 100) {
        const r = await supabase!.from("transacoes").select("id, descricao, valor, data").in("id", ids.slice(i, i + 100)).eq("status", "pendente")
        if (r.error) throw new Error(r.error.message)
        out.push(...((r.data ?? []) as typeof out))
      }
      return out
    },
  })
  const lista = useMemo((): VendaAReceber[] => {
    const nomes = new Map(produtos.map((p) => [p.id, p.produto]))
    return (previstas.data ?? [])
      .map((t) => {
        const produtoId = ligados.find((p) => p.transacao_id === t.id)?.produto_id ?? null
        return { id: t.id, nome: (produtoId && nomes.get(produtoId)) || t.descricao, valor: r2(Number(t.valor)), data: t.data, produtoId }
      })
      .sort((a, b) => a.data.localeCompare(b.data))
  }, [previstas.data, ligados, produtos])
  return { carregando: pagamentos.isLoading || previstas.isLoading, lista, total: r2(lista.reduce((a, v) => a + v.valor, 0)) }
}

// ---------------------------------------------------------------------------
// Capital em Brick

/** `produtoId`: a linha é um aparelho cadastrado (tocar abre o cadastro); `venda`: abre o registro da venda */
export type LinhaCapital = { chave: string; nome: string; sub?: string; valor: number; produtoId?: number | null; venda?: boolean }
export type GrupoCapital = { id: "saldo" | "estoque" | "manutencao" | "caminho" | "voltando" | "receber"; nome: string; ajuda: string; total: number; qtd: number | null; linhas: LinhaCapital[] }

export function useCapitalBrick(produtos: ProdutoCompleto[]) {
  const saldo = useSaldoCompras()
  const carteira = useCarteira()
  const dev = useDevolucoes(produtos)
  const receber = useVendasAReceber(produtos)

  const grupos = useMemo((): GrupoCapital[] => {
    const soma = (l: LinhaCapital[]) => r2(l.reduce((a, x) => a + x.valor, 0))
    const dinheiro = carteira.data?.saldo ?? 0
    const lSaldo: LinhaCapital[] = [
      ...saldo.saldos.map((x) => ({ chave: x.conta.id, nome: x.conta.nome, sub: "saldo de hoje", valor: r2(x.saldo) })),
      ...(Math.abs(dinheiro) > 0.004 ? [{ chave: "carteira", nome: "Carteira (dinheiro)", valor: dinheiro }] : []),
    ]
    const lEstoque = produtos
      .filter((p) => emEstoque(p.status))
      .map((p) => ({ chave: `p-${p.id}`, nome: p.produto ?? `Aparelho #${p.id}`, sub: `#${p.id}`, valor: r2(n(p.custo)), produtoId: p.id }))
      .sort((a, b) => b.valor - a.valor)
    // Voltaram com defeito (devolvidos pelo cliente) e esperam conserto: parados, pelo custo total
    const lManutencao = produtos
      .filter((p) => p.status === "em_manutencao")
      .map((p) => ({
        chave: `m-${p.id}`,
        nome: p.produto ?? `Aparelho #${p.id}`,
        sub: `#${p.id}${p.devolvido_em ? ` · voltou ${p.devolvido_em.slice(0, 10).split("-").reverse().slice(0, 2).join("/")}` : ""}${n(p.custo_adicional) ? ` · inclui ${n(p.custo_adicional).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de adicionais/consertos` : ""}`,
        valor: r2(n(p.custo_total) || n(p.custo)),
        produtoId: p.id,
      }))
      .sort((a, b) => b.valor - a.valor)
    const lCaminho = dev.pedidos
      .filter((p) => p.status === "pendente" || p.status === "em_transito")
      .flatMap((p) =>
        p.itens
          .filter((i) => !i.produto_id && !i.devolvido_em && !i.devolucao_tipo)
          .map((i) => ({
            chave: `i-${i.id}`,
            nome: nomeDoItem(i),
            sub: `pedido #${p.id}${p.data_entrega_prevista ? ` · chega ${p.data_entrega_prevista.slice(0, 10).split("-").reverse().slice(0, 2).join("/")}` : ""}`,
            valor: r2(i.custo_bruto),
          })),
      )
    const lVoltando = dev.pendentes.map((d) => ({
      chave: d.chave,
      nome: d.nome,
      sub: `${d.tipo === "troca" ? "troca" : "reembolso"}${d.pedido ? ` · pedido #${d.pedido.id}` : ""}${d.prevista ? ` · volta ${d.prevista.split("-").reverse().slice(0, 2).join("/")}` : " · sem previsão"}`,
      valor: d.aVoltar,
      produtoId: d.produto?.id ?? null,
    }))
    const lReceber = receber.lista.map((v) => ({ chave: v.id, nome: v.nome, sub: `entra ${v.data.split("-").reverse().slice(0, 2).join("/")}`, valor: v.valor, produtoId: v.produtoId, venda: true }))
    return [
      { id: "saldo", nome: "Saldo na conta", ajuda: "Contas da empresa (saldo de hoje) e a carteira em dinheiro.", total: soma(lSaldo), qtd: null, linhas: lSaldo },
      { id: "estoque", nome: "Em estoque", ajuda: "Disponíveis, reservados e em consignação, pelo valor bruto de compra (sem frete, juros e custos adicionais).", total: soma(lEstoque), qtd: lEstoque.length, linhas: lEstoque },
      {
        id: "manutencao",
        nome: "Com defeito / em manutenção",
        ajuda: "Aparelhos que voltaram com problema (ex.: devolvidos pelo cliente) e esperam conserto, pelo custo total (compra + consertos lançados). Ficam parados até voltarem ao estoque.",
        total: soma(lManutencao),
        qtd: lManutencao.length,
        linhas: lManutencao,
      },
      { id: "caminho", nome: "Pedidos a caminho", ajuda: "Aparelhos de pedidos pendentes ou em trânsito que ainda não entraram no estoque, pelo valor bruto do item.", total: soma(lCaminho), qtd: lCaminho.length, linhas: lCaminho },
      { id: "voltando", nome: "Voltando do fornecedor", ajuda: "Devolvidos que ainda voltam (troca ou reembolso), pelo valor bruto. O que virou prejuízo fica fora.", total: soma(lVoltando), qtd: lVoltando.length, linhas: lVoltando },
      { id: "receber", nome: "Vendas a receber", ajuda: "Aparelhos já vendidos com a entrada lançada como prevista (ainda não caiu na conta).", total: soma(lReceber), qtd: lReceber.length, linhas: lReceber },
    ]
  }, [saldo.saldos, carteira.data, produtos, dev.pedidos, dev.pendentes, receber.lista])

  return { carregando: saldo.carregando || dev.carregando || receber.carregando, grupos, total: r2(grupos.reduce((a, g) => a + g.total, 0)), devolucoes: dev }
}
