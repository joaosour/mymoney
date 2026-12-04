// Ordem personalizada da barra de baixo (até 4 itens) e do "Mais" (Configurações → App e aparelho).
import { useMemo } from "react"

import { useConfiguracoes } from "@/lib/api-extrato"
import { navegacao, navegacaoMais, type ItemNavegacao } from "@/navigation"

export const MAX_BARRA = 4

/** Aplica a ordem salva: o que não estiver em nenhuma lista fica no fim do "Mais" */
export function aplicarOrdemNavegacao(ordem?: { principal?: string[]; mais?: string[] } | null) {
  const todos = [...navegacao, ...navegacaoMais]
  const porRota = new Map(todos.map((i) => [i.to, i]))
  const principalSalvo = (ordem?.principal ?? []).filter((r) => porRota.has(r)).slice(0, MAX_BARRA)
  const principal = principalSalvo.length ? principalSalvo.map((r) => porRota.get(r)!) : navegacao
  const usados = new Set(principal.map((i) => i.to))
  const maisSalvo = (ordem?.mais ?? []).filter((r) => porRota.has(r) && !usados.has(r))
  const mais: ItemNavegacao[] = maisSalvo.map((r) => porRota.get(r)!)
  const jaNoMais = new Set(mais.map((i) => i.to))
  for (const i of todos) if (!usados.has(i.to) && !jaNoMais.has(i.to)) mais.push(i)
  return { principal, mais }
}

export function useNavegacao() {
  const ordem = useConfiguracoes().data?.navegacaoOrdem
  return useMemo(() => aplicarOrdemNavegacao(ordem), [ordem])
}
