// Investimentos do Brick: cada compra da empresa (transação do extrato ou cartão) e o quanto dela
// já voltou. Vários aparelhos podem ter sido comprados na mesma transação.
// - Barra: parte vendida (verde), em estoque (azul), em troca (âmbar), devolvida (vermelho) e sem aparelho ligado (cinza).
// - Quitado: o que voltou (vendas + reembolsos) já cobre o valor investido.
import { useQuery } from "@tanstack/react-query"

import { comHora } from "@/lib/hora"
import { emEstoque, useProdutosBrick, type ProdutoCompleto } from "@/lib/api-brick"
import { usePagamentosBrick, usePedidos, type PagamentoBrick, type Pedido } from "@/lib/api-pedidos"
import { SELECT_COM_FATURA, idsCategoriasIphone, normalizar } from "@/lib/api-movimentos"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

const r2 = (v: number) => Math.round(v * 100) / 100
const n = (v: unknown) => (v == null ? 0 : Number(v))

/** Compra parcelada conta uma vez só: as parcelas formam um grupo */
export const chaveDaCompra = (t: Pick<Transacao, "id" | "parcelamento_id">) => t.parcelamento_id ?? t.id

export type Compra = { chave: string; principal: Transacao; parcelas: Transacao[]; total: number }

export const ehSaida = (t: Transacao) => (t.cartao_id ? t.natureza === "despesa" : t.natureza === "despesa" || t.natureza === "transferencia_saida")
export const ehEntradaDeDinheiro = (t: Transacao) => (t.cartao_id ? t.natureza === "estorno" : t.natureza === "receita" || t.natureza === "transferencia_entrada")

export function agruparCompras(itens: Transacao[]): Compra[] {
  const mapa = new Map<string, Compra>()
  for (const t of itens) {
    const k = chaveDaCompra(t)
    const g = mapa.get(k)
    if (g) {
      g.parcelas.push(t)
      g.total = r2(g.total + t.valor)
      if ((t.parcela_numero ?? 0) < (g.principal.parcela_numero ?? 0)) g.principal = t
    } else mapa.set(k, { chave: k, principal: t, parcelas: [t], total: r2(t.valor) })
  }
  return [...mapa.values()].sort((a, b) => b.principal.data.localeCompare(a.principal.data))
}

// ---------------------------------------------------------------------------
// Transações da empresa

/**
 * Transações da empresa (marcadas como Empresa, com etiqueta ou categoria iPhone) mais as que já
 * estão ligadas a algum aparelho ou pedido, mesmo que não sejam da empresa.
 */
export function useTransacoesEmpresa() {
  const produtos = useProdutosBrick()
  const pagamentos = usePagamentosBrick()
  const ligadas = [
    ...new Set([
      ...(produtos.data ?? []).map((p) => p.compra_transacao_id).filter((x): x is string => !!x),
      ...(pagamentos.data ?? []).map((p) => p.transacao_id).filter((x): x is string => !!x),
    ]),
  ].sort()
  return useQuery({
    queryKey: ["lancamentos", "brick-empresa", ligadas.join(",")],
    enabled: !!supabase && !produtos.isLoading && !pagamentos.isLoading,
    queryFn: async () => {
      const categorias = await idsCategoriasIphone()
      const filtro = ["entidade.eq.empresa", "etiquetas.cs.{iPhone}"]
      if (categorias.length) filtro.push(`categoria_id.in.(${categorias.join(",")})`)
      if (ligadas.length) filtro.push(`id.in.(${ligadas.join(",")})`)
      const { data, error } = await supabase!.from("transacoes").select(SELECT_COM_FATURA).or(filtro.join(",")).order("data", { ascending: false }).limit(5000)
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar)
    },
  })
}

/** Todas as transações recentes (para ligar algo que não está marcado como empresa) */
export function useTodasTransacoes(ativo: boolean) {
  return useQuery({
    queryKey: ["lancamentos", "brick-todas"],
    enabled: !!supabase && ativo,
    queryFn: async () => {
      const { data, error } = await supabase!.from("transacoes").select(SELECT_COM_FATURA).order("data", { ascending: false }).limit(1500)
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar).filter((t) => t.natureza !== "pagamento_fatura" && t.natureza !== "ajuste")
    },
  })
}

// ---------------------------------------------------------------------------
// Cálculo

/**
 * Quanto o aparelho custou NA COMPRA, que é o que casa com a transação:
 * - aparelho de pedido: valor do aparelho + juros (o frete é pago em outra transação);
 * - os demais: o custo, sem o custo adicional (carregador do estoque, conserto... não saem na compra).
 */
export function valoresNaCompra(pedidos: Pedido[]) {
  const doItem = new Map<number, { valor: number; pedidoId: number }>()
  for (const pd of pedidos) for (const i of pd.itens) if (i.produto_id) doItem.set(i.produto_id, { valor: r2(n(i.custo_bruto) + n(i.juros_diluido)), pedidoId: pd.id })
  return (p: Pick<ProdutoCompleto, "id" | "custo" | "custo_adicional" | "custo_total">): { valor: number; nota?: string } => {
    const item = doItem.get(p.id)
    if (item) return { valor: item.valor, nota: `aparelho + juros · pedido #${item.pedidoId}` }
    const custo = n(p.custo) > 0 ? n(p.custo) : n(p.custo_total)
    return { valor: custo, nota: n(p.custo_adicional) > 0 && n(p.custo) > 0 ? "sem o custo adicional" : undefined }
  }
}

export type Investimento = {
  compra: Compra
  produtos: ProdutoCompleto[]
  pedidoId: number | null
  /** Total investido: o que saiu na transação + o que foi pago por fora dela */
  valor: number
  /** Valor da transação (extrato ou fatura) */
  naTransacao: number
  /** Parte dos aparelhos paga fora desta transação (ex.: dinheiro na mão), sem lançamento nem carteira */
  porFora: number
  vendido: number
  estoque: number
  troca: number
  devolvido: number
  /** Aparelhos de pedido pendente ou a caminho, ainda sem cadastro (valor na compra: aparelho + juros) */
  aCaminho: number
  semAparelho: number
  retornado: number
  falta: number
  quitado: boolean
  qtd: { vendidos: number; estoque: number; trocas: number; devolvidos: number; aCaminho: number }
}

export function calcularInvestimentos(todas: Transacao[], produtos: ProdutoCompleto[], pedidos: Pedido[], pagamentos: PagamentoBrick[]): Investimento[] {
  // Troca/empréstimo não é investimento, a menos que o aparelho ou pedido já esteja ligado a ela
  const referenciadas = new Set([...produtos.map((p) => p.compra_transacao_id), ...pagamentos.map((p) => p.transacao_id), ...pedidos.flatMap((p) => p.itens.map((i) => i.compra_transacao_id))])
  const transacoes = todas.filter((t) => (!t.troca || referenciadas.has(t.id)) && ((!t.uso_pessoal && !t.brick_ignorar) || referenciadas.has(t.id)))
  const chaveDaTransacao = new Map<string, string>()
  for (const t of transacoes) chaveDaTransacao.set(t.id, chaveDaCompra(t))
  // Frete e outros custos de um pedido não são investimento à parte: contam no pedido
  const custosDePedido = new Set(pagamentos.filter((x) => x.transacao_id && (x.tipo === "frete" || x.tipo === "adicional")).map((x) => chaveDaTransacao.get(x.transacao_id!)))
  const compras = agruparCompras(transacoes.filter(ehSaida)).filter((c) => !custosDePedido.has(c.chave))

  // Pedidos com uma única compra paga: os aparelhos do pedido sem transação própria entram nela
  const compraDoPedido = new Map<number, string>()
  for (const p of pedidos) {
    const chaves = new Set(pagamentos.filter((x) => x.pedido_id === p.id && x.tipo === "compra" && x.transacao_id).map((x) => chaveDaTransacao.get(x.transacao_id!)))
    chaves.delete(undefined)
    if (chaves.size === 1) compraDoPedido.set(p.id, [...chaves][0]!)
  }
  const pedidoDoProduto = new Map<number, number>()
  const transacaoDoItem = new Map<number, string>()
  for (const p of pedidos)
    for (const i of p.itens)
      if (i.produto_id) {
        pedidoDoProduto.set(i.produto_id, p.id)
        if (i.compra_transacao_id) transacaoDoItem.set(i.produto_id, i.compra_transacao_id)
      }

  // A caminho: itens de pedido pendente ou em trânsito que ainda não viraram aparelho cadastrado.
  // Entram na compra ligada ao item ou, sem ela, na única compra paga do pedido.
  const aCaminhoDoGrupo = new Map<string, { valor: number; qtd: number }>()
  for (const p of pedidos) {
    if (p.status !== "pendente" && p.status !== "em_transito") continue
    for (const i of p.itens) {
      if (i.produto_id || i.devolvido_em) continue
      const chave = i.compra_transacao_id ? chaveDaTransacao.get(i.compra_transacao_id) : compraDoPedido.get(p.id)
      if (!chave) continue
      const a = aCaminhoDoGrupo.get(chave) ?? { valor: 0, qtd: 0 }
      aCaminhoDoGrupo.set(chave, { valor: a.valor + n(i.custo_bruto) + n(i.juros_diluido), qtd: a.qtd + 1 })
    }
  }

  const doGrupo = new Map<string, ProdutoCompleto[]>()
  for (const p of produtos) {
    const ref = p.compra_transacao_id ?? transacaoDoItem.get(p.id)
    let chave = ref ? chaveDaTransacao.get(ref) : undefined
    if (!chave && !ref) {
      const ped = pedidoDoProduto.get(p.id)
      if (ped) chave = compraDoPedido.get(ped)
    }
    if (chave) doGrupo.set(chave, [...(doGrupo.get(chave) ?? []), p])
  }

  const naCompra = valoresNaCompra(pedidos)
  return compras.map((compra) => {
    const lista = doGrupo.get(compra.chave) ?? []
    const custo = (p: ProdutoCompleto) => naCompra(p).valor
    const soma = (f: (p: ProdutoCompleto) => boolean) => r2(lista.filter(f).reduce((a, p) => a + custo(p), 0))
    const caminho = aCaminhoDoGrupo.get(compra.chave) ?? { valor: 0, qtd: 0 }
    const aCaminho = r2(caminho.valor)
    // Aparelhos que custaram mais que a transação: a diferença foi paga por fora (dinheiro) e também é investimento
    const base = r2(Math.max(compra.total, lista.reduce((a, p) => a + custo(p), 0) + aCaminho))
    const porFora = r2(Math.max(0, base - compra.total))
    const pedidoId = [...compraDoPedido].find(([, k]) => k === compra.chave)?.[0] ?? null
    const reembolsos = pagamentos
      .filter((x) => x.tipo === "devolucao" && ((x.produto_id && lista.some((p) => p.id === x.produto_id)) || (pedidoId !== null && x.pedido_id === pedidoId)))
      .reduce((a, x) => a + x.valor, 0)
    const vendas = lista.filter((p) => p.status === "vendido").reduce((a, p) => a + n(p.preco_venda_final), 0)
    const retornado = r2(vendas + reembolsos)
    const vendido = soma((p) => p.status === "vendido")
    const estoque = soma((p) => emEstoque(p.status))
    const troca = soma((p) => p.status === "em_troca")
    const devolvido = soma((p) => p.status === "devolvido")
    return {
      compra,
      produtos: lista,
      pedidoId,
      valor: base,
      naTransacao: compra.total,
      porFora: porFora > 0.5 ? porFora : 0,
      vendido,
      estoque,
      troca,
      devolvido,
      aCaminho,
      semAparelho: r2(Math.max(0, base - vendido - estoque - troca - devolvido - aCaminho)),
      retornado,
      falta: r2(Math.max(0, base - retornado)),
      quitado: base > 0 && retornado >= base - 0.5,
      qtd: {
        vendidos: lista.filter((p) => p.status === "vendido").length,
        estoque: lista.filter((p) => emEstoque(p.status)).length,
        trocas: lista.filter((p) => p.status === "em_troca").length,
        devolvidos: lista.filter((p) => p.status === "devolvido").length,
        aCaminho: caminho.qtd,
      },
    }
  })
}

// ---------------------------------------------------------------------------
// Uso pessoal via empresa e transações fora dos investimentos

function dbx() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

export async function marcarUsoPessoal(ids: string[], status: Transacao["uso_pessoal"]) {
  const { error } = await dbx()
    .from("transacoes")
    .update({ uso_pessoal: status, ...(status === "corrigido" ? {} : { uso_pessoal_correcao_id: null }) })
    .in("id", ids)
  if (error) throw new Error(/uso_pessoal/.test(error.message) ? "Falta rodar a migração 20261204000300 no Supabase" : error.message)
}

export async function ocultarDosInvestimentos(ids: string[], ocultar: boolean) {
  const { error } = await dbx().from("transacoes").update({ brick_ignorar: ocultar }).in("id", ids)
  if (error) throw new Error(/brick_ignorar/.test(error.message) ? "Falta rodar a migração 20261204000300 no Supabase" : error.message)
}

/**
 * Devolve o que foi usado para pessoal: lança uma transferência da conta pessoal para a da empresa e
 * marca os registros como corrigidos (ligados à entrada na empresa).
 */
export async function lancarCorrecaoUsoPessoal(ids: string[], total: number, p: { contaOrigemId: string; contaEmpresaId: string; data: string; hora?: string | null }) {
  const vinculo = crypto.randomUUID()
  const base = comHora({ valor: total, data: p.data, status: "pago", vinculo_id: vinculo }, p.hora)
  const { data: saida, error: e1 } = await dbx()
    .from("transacoes")
    .insert({ ...base, natureza: "transferencia_saida", descricao: "Correção: uso pessoal do dinheiro da empresa", conta_id: p.contaOrigemId, entidade: "pessoal" })
    .select("id")
    .single()
  if (e1) throw new Error(e1.message)
  const { data: entrada, error: e2 } = await dbx()
    .from("transacoes")
    .insert({ ...base, natureza: "transferencia_entrada", descricao: "Correção: uso pessoal do dinheiro da empresa", conta_id: p.contaEmpresaId, entidade: "empresa" })
    .select("id")
    .single()
  if (e2) {
    await dbx().from("transacoes").delete().eq("id", (saida as { id: string }).id)
    throw new Error(e2.message)
  }
  const { error } = await dbx().from("transacoes").update({ uso_pessoal: "corrigido", uso_pessoal_correcao_id: (entrada as { id: string }).id }).in("id", ids)
  if (error) throw new Error(error.message)
}

export function useInvestimentos() {
  const transacoes = useTransacoesEmpresa()
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  const pagamentos = usePagamentosBrick()
  const carregando = transacoes.isLoading || produtos.isLoading || pedidos.isLoading || pagamentos.isLoading
  const erro = transacoes.error ?? produtos.error ?? pedidos.error ?? pagamentos.error
  const dados = transacoes.data && produtos.data && pedidos.data && pagamentos.data ? { transacoes: transacoes.data, produtos: produtos.data, pedidos: pedidos.data, pagamentos: pagamentos.data } : null
  return { carregando, erro, dados }
}
