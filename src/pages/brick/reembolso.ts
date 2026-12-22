// Reembolso do fornecedor: um recebimento só (ex.: um Pix) cobrindo um ou vários aparelhos devolvidos,
// do mesmo pedido ou de pedidos diferentes. Cada pedido fica com a sua parte do valor em
// brick_pagamentos, dizendo quanto é de cada aparelho; todas as partes apontam para a mesma transação.
import { supabase } from "@/lib/supabase"
import { comHora } from "@/lib/hora"
import type { Transacao } from "@/lib/tipos"

import { mudarTipo, voltando, type Devolucao } from "./capital"

const r2 = (v: number) => Math.round(v * 100) / 100

export const fornecedorDe = (d: Devolucao) => (d.pedido?.fornecedor_nome ?? d.produto?.negociante ?? "").trim() || "Sem fornecedor"

/** Devoluções que ainda voltam, por fornecedor (ignora maiúsculas e espaços); o de maior valor primeiro */
export function porFornecedor(lista: Devolucao[]) {
  const grupos = new Map<string, { nome: string; itens: Devolucao[]; total: number }>()
  for (const d of lista.filter(voltando)) {
    const nome = fornecedorDe(d)
    const k = nome.toLowerCase().replace(/\s+/g, " ")
    const g = grupos.get(k) ?? { nome, itens: [], total: 0 }
    g.itens.push(d)
    g.total = r2(g.total + d.aVoltar)
    grupos.set(k, g)
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total)
}

/** Reparte o valor recebido entre os aparelhos, na ordem da lista: cada um até o que falta voltar dele */
export function repartirReembolso(escolhidos: Devolucao[], valor: number) {
  let resta = r2(valor)
  const partes = escolhidos.map((d) => {
    const v = r2(Math.min(d.aVoltar, Math.max(0, resta)))
    resta = r2(resta - v)
    return { d, valor: v, falta: r2(d.aVoltar - v) }
  })
  return { partes, falta: r2(partes.reduce((a, p) => a + p.falta, 0)), sobra: Math.max(0, resta) }
}

export type LinhaReembolso = { pedido_id: number | null; produto_id: number | null; valor: number; itens: { item_id: number; valor: number }[] | null }

/** Uma linha por pedido (ou por aparelho sem pedido); a soma é sempre o valor recebido */
export function linhasDoReembolso(escolhidos: Devolucao[], valor: number): LinhaReembolso[] {
  const { partes, sobra } = repartirReembolso(escolhidos, valor)
  const linhas = new Map<string, LinhaReembolso>()
  for (const { d, valor: v } of partes) {
    if (v <= 0) continue
    const k = d.pedido ? `pedido-${d.pedido.id}` : d.chave
    const l = linhas.get(k) ?? { pedido_id: d.pedido?.id ?? null, produto_id: d.pedido ? null : (d.produto?.id ?? null), valor: 0, itens: d.pedido ? [] : null }
    l.valor = r2(l.valor + v)
    if (d.item) l.itens?.push({ item_id: d.item.id, valor: v })
    linhas.set(k, l)
  }
  const lista = [...linhas.values()]
  // O que veio a mais fica na última linha, sem ser de nenhum aparelho
  if (sobra > 0 && lista.length) lista[lista.length - 1].valor = r2(lista[lista.length - 1].valor + sobra)
  return lista
}

/** Solta o reembolso de todos os aparelhos que ele cobriu: voltam a aguardar; a transação continua no extrato */
export async function desligarReembolso(ligacoes: number[]) {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  const r = await supabase.from("brick_pagamentos").delete().in("id", ligacoes)
  if (r.error) throw new Error(r.error.message)
}

export type OrigemReembolso =
  | { nova: { contaId: string; valor: number; data: string; hora: string | null; descricao: string; categoriaId: string | null } }
  | { existente: Pick<Transacao, "id" | "data" | "cartao_id">; valor: number }

/**
 * Registra o reembolso: cria a entrada na conta (ou usa a que já está no extrato), liga aos aparelhos
 * e passa para "reembolso" os que ainda estavam como troca. Se algo falhar, volta tudo como estava.
 * Devolve como desfazer.
 */
export async function registrarReembolso(escolhidos: Devolucao[], origem: OrigemReembolso) {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  const db = supabase
  const ok = (r: { error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message)
  }
  const valor = "nova" in origem ? origem.nova.valor : origem.valor
  const linhas = linhasDoReembolso(escolhidos, valor)
  // Só os que receberam alguma parte ficam ligados (e só eles deixam de ser troca)
  const pagos = repartirReembolso(escolhidos, valor)
    .partes.filter((p) => p.valor > 0)
    .map((p) => p.d)
  if (!linhas.length) throw new Error("Nenhum aparelho para reembolsar")

  let criada: string | null = null
  let ligados: number[] = []
  const mudados: Devolucao[] = []

  async function desfazer() {
    for (const d of mudados) await mudarTipo({ ...d, tipo: "reembolso", produto: d.produto && { ...d.produto, status: "devolvido" } }, "troca")
    if (ligados.length) ok(await db.from("brick_pagamentos").delete().in("id", ligados))
    if (criada) ok(await db.from("transacoes").delete().eq("id", criada))
  }

  try {
    let transacao: Pick<Transacao, "id" | "data" | "cartao_id">
    if ("nova" in origem) {
      const o = origem.nova
      const pedidos = [...new Set(pagos.map((d) => d.pedido?.id).filter((x) => x != null))]
      const r = await db
        .from("transacoes")
        .insert(
          comHora(
            {
              natureza: "receita",
              descricao: o.descricao,
              valor: r2(o.valor),
              data: o.data,
              status: "pago",
              conta_id: o.contaId,
              categoria_id: o.categoriaId,
              entidade: "empresa",
              etiquetas: ["iPhone"],
              observacao: `Reembolso de ${pagos.length} aparelho${pagos.length === 1 ? "" : "s"}${pedidos.length ? ` · pedido ${pedidos.map((p) => `#${p}`).join(", ")}` : ""}: ${pagos.map((d) => d.nome).join("; ")}`,
            },
            o.hora,
          ),
        )
        .select("id, data, cartao_id")
        .single()
      ok(r)
      transacao = r.data as unknown as typeof transacao
      criada = transacao.id
    } else transacao = origem.existente

    const l = await db
      .from("brick_pagamentos")
      .insert(linhas.map((x) => ({ ...x, tipo: "devolucao", metodo: transacao.cartao_id ? "cartao" : "pix", data: transacao.data, transacao_id: transacao.id })))
      .select("id")
    ok(l)
    ligados = (l.data as { id: number }[]).map((x) => x.id)

    for (const d of pagos.filter((x) => x.tipo === "troca")) {
      mudados.push(d)
      await mudarTipo(d, "reembolso")
    }
  } catch (e) {
    await desfazer().catch(() => undefined)
    throw e
  }
  return { desfazer }
}
