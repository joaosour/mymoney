// Devolução do cliente: vendi, deu defeito e o cliente devolveu. O valor da venda vira crédito do
// cliente, que sai como outro aparelho do estoque (troca) e/ou dinheiro devolvido. A venda do
// aparelho que voltou é desfeita (o lucro dela sai das contas) e ele fica "em manutenção" até ser
// consertado; os consertos somam no custo adicional e, pronto, ele volta ao estoque para vender.
import { useQuery } from "@tanstack/react-query"

import { atualizarProduto, tabelaAusente, tentar, type ProdutoBrick, type ProdutoCompleto } from "@/lib/api-brick"
import { supabase } from "@/lib/supabase"

const r2 = (v: number) => Math.round(v * 100) / 100
const n = (v: unknown) => (v == null ? 0 : Number(v))
export const SQL_DEVOLUCAO_CLIENTE = "20261214000100_brick_devolucao_cliente.sql"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T>(r: { data: T; error: { message: string } | null }) {
  if (r.error) {
    if (tabelaAusente(r.error.message) || /produtos_status_check/.test(r.error.message)) throw new Error(`Falta rodar a migração ${SQL_DEVOLUCAO_CLIENTE} no Supabase`)
    throw new Error(r.error.message)
  }
  return r.data
}

export type DevolucaoCliente = {
  id: number
  produto_id: number | null
  data: string
  credito: number
  troca_produto_id: number | null
  troca_valor: number | null
  dinheiro: number
  motivo: string | null
  venda_anterior: Partial<ProdutoBrick> | null
}

export function useDevolucoesCliente() {
  return useQuery({
    queryKey: ["brick", "devolucoes-cliente"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_devolucoes_cliente").select("*").order("data", { ascending: false }).limit(2000)
      if (r.error) {
        if (tabelaAusente(r.error.message)) return null
        throw new Error(r.error.message)
      }
      return ((r.data ?? []) as DevolucaoCliente[]).map((d) => ({ ...d, credito: n(d.credito), dinheiro: n(d.dinheiro), troca_valor: d.troca_valor == null ? null : n(d.troca_valor) }))
    },
  })
}

/** Contas da devolução (para a tela mostrar antes de salvar) */
export function contasDaDevolucao(produto: ProdutoBrick, credito: number, troca: { produto: ProdutoBrick; valor: number } | null) {
  const valorTroca = troca ? r2(troca.valor) : 0
  return {
    /** Dinheiro devolvido ao cliente (negativo: o cliente paga a diferença) */
    dinheiro: r2(credito - valorTroca),
    /** Lucro da venda que é desfeita */
    lucroDesfeito: r2(produto.lucro != null ? n(produto.lucro) : n(produto.preco_venda_final) - n(produto.custo_total)),
    /** Lucro na venda do aparelho dado na troca */
    lucroTroca: troca ? r2(valorTroca - n(troca.produto.custo_total)) : 0,
    /** Custo do aparelho que voltou (fica parado até ser consertado) */
    custoParado: r2(n(produto.custo_total)),
  }
}

const SEM_VENDA = {
  preco_venda_final: null,
  lucro: null,
  data_venda: null,
  obsvenda: null,
  comprador: null,
  comprador_contato: null,
  comprador_endereco: null,
  negociante: null,
  negociante_contato: null,
  forma_pagamento: null,
} satisfies Partial<ProdutoBrick>

export type DadosDevolucaoCliente = {
  produto: ProdutoCompleto
  data: string
  credito: number
  motivo: string
  troca: { produto: ProdutoBrick; valor: number } | null
  /** Para onde vai o aparelho que voltou */
  destino: "em_manutencao" | "disponivel"
}

/** Registra a devolução. Devolve como desfazer (volta tudo como estava). */
export async function registrarDevolucaoCliente(d: DadosDevolucaoCliente) {
  const { produto, troca } = d
  const contas = contasDaDevolucao(produto, d.credito, troca)
  const venda_anterior: Partial<ProdutoBrick> = {
    preco_venda_final: produto.preco_venda_final,
    lucro: produto.lucro,
    data_venda: produto.data_venda,
    obsvenda: produto.obsvenda,
    comprador: produto.comprador,
    comprador_contato: produto.comprador_contato,
    comprador_endereco: produto.comprador_endereco,
    negociante: produto.negociante,
    negociante_contato: produto.negociante_contato,
    forma_pagamento: produto.forma_pagamento,
    devolvido_em: produto.devolvido_em ?? null,
    devolucao_motivo: produto.devolucao_motivo ?? null,
    status: produto.status,
  }
  // 1) O registro (antes de mexer nos aparelhos: sem a migração, para aqui sem mudar nada)
  const linha = checar(
    await db()
      .from("brick_devolucoes_cliente")
      .insert({
        produto_id: produto.id,
        data: d.data,
        credito: r2(d.credito),
        troca_produto_id: troca?.produto.id ?? null,
        troca_valor: troca ? r2(troca.valor) : null,
        dinheiro: contas.dinheiro,
        motivo: d.motivo.trim() || null,
        venda_anterior,
      })
      .select("id")
      .single(),
  ) as { id: number }

  const antesTroca = troca ? { ...troca.produto } : null
  let moveu = false
  try {
    // 2) O aparelho dado na troca vira vendido para o mesmo cliente, pago com o crédito
    if (troca) {
      await atualizarProduto(troca.produto.id, {
        status: "vendido",
        preco_venda_final: r2(troca.valor),
        lucro: contas.lucroTroca,
        data_venda: d.data,
        comprador: produto.comprador,
        comprador_contato: produto.comprador_contato,
        comprador_endereco: produto.comprador_endereco,
        forma_pagamento: "troca",
        obsvenda: `Troca na devolução do ${produto.produto ?? `aparelho #${produto.id}`} (crédito ${r2(d.credito).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${contas.dinheiro > 0.005 ? `; devolvido ${contas.dinheiro.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em dinheiro` : ""})`,
      })
      // O dinheiro que entrou na venda (transação ligada, carteira) e os adicionais que o cliente
      // ficou passam para a venda do aparelho da troca
      await tentar(db().from("brick_pagamentos").update({ produto_id: troca.produto.id }).eq("produto_id", produto.id).eq("tipo", "venda"))
      await tentar(db().from("brick_carteira").update({ produto_id: troca.produto.id }).eq("produto_id", produto.id).eq("tipo", "venda"))
      await tentar(db().from("venda_adicionais").update({ produto_id: troca.produto.id }).eq("produto_id", produto.id))
      moveu = true
    }
    // 3) O aparelho que voltou: a venda é desfeita e ele vai para manutenção (ou direto ao estoque)
    await atualizarProduto(produto.id, { ...SEM_VENDA, status: d.destino, devolvido_em: d.data, devolucao_motivo: d.motivo.trim() || "Devolvido pelo cliente" })
  } catch (e) {
    await desfazer().catch(() => undefined)
    throw e
  }

  async function desfazer() {
    if (moveu && troca) {
      await db().from("brick_pagamentos").update({ produto_id: produto.id }).eq("produto_id", troca.produto.id).eq("tipo", "venda")
      await db().from("brick_carteira").update({ produto_id: produto.id }).eq("produto_id", troca.produto.id).eq("tipo", "venda")
      await db().from("venda_adicionais").update({ produto_id: produto.id }).eq("produto_id", troca.produto.id)
    }
    if (antesTroca)
      await atualizarProduto(antesTroca.id, {
        status: antesTroca.status,
        preco_venda_final: antesTroca.preco_venda_final,
        lucro: antesTroca.lucro,
        data_venda: antesTroca.data_venda,
        comprador: antesTroca.comprador,
        comprador_contato: antesTroca.comprador_contato,
        comprador_endereco: antesTroca.comprador_endereco,
        forma_pagamento: antesTroca.forma_pagamento,
        obsvenda: antesTroca.obsvenda,
      })
    await atualizarProduto(produto.id, venda_anterior)
    await db().from("brick_devolucoes_cliente").delete().eq("id", linha.id)
  }
  return { desfazer, dinheiro: contas.dinheiro }
}

// ---------------------------------------------------------------------------
// Manutenção

/** Lança um conserto: soma no custo adicional (e no custo total) do aparelho */
export async function registrarConserto(p: ProdutoBrick, valor: number, descricao: string, data: string) {
  const adicional = r2(n(p.custo_adicional) + valor)
  const texto = `${data.split("-").reverse().join("/")} conserto${descricao.trim() ? `: ${descricao.trim()}` : ""} (${valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`
  await atualizarProduto(p.id, {
    custo_adicional: adicional,
    custo_total: r2(n(p.custo) + adicional),
    desc_adicional: [p.desc_adicional?.trim(), texto].filter(Boolean).join(" · "),
  })
}

/** Consertado: volta ao estoque (disponível), com o preço de venda escolhido */
export async function prontoParaVender(p: ProdutoBrick, preco: number | null) {
  await atualizarProduto(p.id, { status: "disponivel", ...(preco != null ? { preco_venda: r2(preco) } : {}) })
}
