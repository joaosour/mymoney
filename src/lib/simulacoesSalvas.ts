// Vendas previstas (simulações da Projeção) ficam salvas: no aparelho e nas preferências do banco
// (valem nos outros aparelhos). Aparelho que foi vendido sai sozinho; item de pedido que chegou
// passa a apontar para o aparelho do estoque.
import { useEffect, useSyncExternalStore } from "react"

import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { usePedidos } from "@/lib/api-pedidos"
import { gravarPreferencia } from "@/lib/preferencias"
import type { Simulacao } from "@/lib/projecao"

const CHAVE = "mymoney:projecao-simulacoes"
const EVENTO = "mymoney:simulacoes"
const VAZIO: Simulacao[] = []
let cache: { texto: string | null; lista: Simulacao[] } = { texto: null, lista: VAZIO }

function ler(): Simulacao[] {
  let texto: string | null = null
  try {
    texto = localStorage.getItem(CHAVE)
  } catch {
    /* sem armazenamento local */
  }
  if (texto === cache.texto) return cache.lista
  let lista = VAZIO
  try {
    const v = texto ? JSON.parse(texto) : null
    if (Array.isArray(v)) lista = v.filter((s) => s && typeof s.id === "string" && typeof s.valor === "number" && typeof s.data === "string")
  } catch {
    /* texto inválido: começa vazio */
  }
  cache = { texto, lista }
  return lista
}

export function gravarSimulacoes(lista: Simulacao[]) {
  const ordenada = [...lista].sort((a, b) => a.data.localeCompare(b.data))
  gravarPreferencia(CHAVE, ordenada.length ? JSON.stringify(ordenada) : null)
  window.dispatchEvent(new Event(EVENTO))
}

export function useSimulacoesSalvas() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    ler,
    () => VAZIO,
  )
}

type ProdutoMin = { id: number; status: string | null }
type PedidoMin = { status: string; itens: { id: number; produto_id: number | null; devolvido_em: string | null }[] }

/**
 * Ajusta as simulações ao estoque atual (função pura, testada):
 * - aparelho "p-<id>" que não está mais em estoque/troca (vendido) sai;
 * - item de pedido "i-<id>" que chegou vira o aparelho "p-<produto>"; devolvido sai.
 * Devolve null quando nada muda.
 */
export function ajustarAoEstoque(lista: Simulacao[], produtos: ProdutoMin[], pedidos: PedidoMin[]): Simulacao[] | null {
  const produto = new Map(produtos.map((p) => [p.id, p]))
  const item = new Map(pedidos.flatMap((p) => p.itens.map((i) => [i.id, i] as const)))
  let mudou = false
  const nova: Simulacao[] = []
  for (const s of lista) {
    const m = /^([pi])-(\d+)$/.exec(s.origem)
    if (!m) {
      nova.push(s)
      continue
    }
    const id = Number(m[2])
    if (m[1] === "p") {
      const p = produto.get(id)
      if (p && !emEstoque(p.status) && p.status !== "em_troca") {
        mudou = true
        continue
      }
      nova.push(s)
    } else {
      const i = item.get(id)
      if (i?.devolvido_em) {
        mudou = true
        continue
      }
      if (i?.produto_id) {
        mudou = true
        const p = produto.get(i.produto_id)
        if (p && !emEstoque(p.status) && p.status !== "em_troca") continue
        nova.push({ ...s, origem: `p-${i.produto_id}` })
        continue
      }
      nova.push(s)
    }
  }
  return mudou ? nova : null
}

/** Mantém as simulações salvas em dia com o estoque (roda na Projeção) */
export function useLimparSimulacoesVendidas(lista: Simulacao[]) {
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  useEffect(() => {
    if (!lista.length || !produtos.data || !pedidos.data) return
    const nova = ajustarAoEstoque(lista, produtos.data, pedidos.data)
    if (nova) gravarSimulacoes(nova)
  }, [lista, produtos.data, pedidos.data])
}
