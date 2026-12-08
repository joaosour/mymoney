// Interessados do Brick: quem pediu um aparelho que não havia no estoque (modelo, giga, cor,
// bateria, caixa) e quando pediu. "Qualquer cor" e "qualquer bateria" ficam como null.
import { useQuery } from "@tanstack/react-query"

import { tabelaAusente } from "@/lib/api-brick"
import { supabase } from "@/lib/supabase"

export type StatusInteressado = "ativo" | "comprou" | "desistiu"
export type Caixa = "com" | "sem" | "tanto_faz"
export type Interessado = {
  id: number
  nome: string | null
  telefone: string | null
  modelo: string
  giga: string | null
  /** null = qualquer cor */
  cor: string | null
  /** Saúde mínima da bateria (%); null = qualquer */
  bateria_min: number | null
  caixa: Caixa
  data: string
  observacao: string | null
  status: StatusInteressado
  resolvido_em: string | null
}
export const NOMES_STATUS: Record<StatusInteressado, string> = { ativo: "Com interesse", comprou: "Já comprou", desistiu: "Sem interesse" }
export const NOMES_CAIXA: Record<Caixa, string> = { com: "Com caixa", sem: "Sem caixa", tanto_faz: "Caixa tanto faz" }
export const SQL_INTERESSADOS = "supabase/migrations/20261208000100_brick_interessados.sql"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

export function useInteressados() {
  return useQuery({
    queryKey: ["brick", "interessados"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_interessados").select("*").order("data", { ascending: false }).order("id", { ascending: false }).limit(5000)
      if (r.error) {
        // Migração ainda não rodada: lista vazia e aviso na tela
        if (tabelaAusente(r.error.message)) return { lista: [] as Interessado[], ausente: true }
        throw new Error(r.error.message)
      }
      return { lista: (r.data ?? []) as Interessado[], ausente: false }
    },
  })
}

export async function salvarInteressado(i: Omit<Interessado, "id"> & { id?: number }) {
  const { id, ...dados } = i
  const r = id ? await db().from("brick_interessados").update(dados).eq("id", id) : await db().from("brick_interessados").insert(dados)
  if (r.error) throw new Error(r.error.message)
}
export async function mudarStatusInteressado(id: number, status: StatusInteressado, hoje: string) {
  const r = await db().from("brick_interessados").update({ status, resolvido_em: status === "ativo" ? null : hoje }).eq("id", id)
  if (r.error) throw new Error(r.error.message)
}
export async function excluirInteressado(id: number) {
  const r = await db().from("brick_interessados").delete().eq("id", id)
  if (r.error) throw new Error(r.error.message)
}

/** Só os números do telefone, sem o 55 do país */
export function soNumeros(tel: string | null | undefined) {
  const d = (tel ?? "").replace(/\D/g, "")
  return d.length > 11 && d.startsWith("55") ? d.slice(2) : d
}
/** Chave para achar o mesmo contato: os 8 últimos números (ignora DDD, o 9 e o código do país) */
export const chaveTelefone = (tel: string | null | undefined) => {
  const d = soNumeros(tel)
  return d.length >= 8 ? d.slice(-8) : null
}
/** "(11) 91234-5678" */
export function formatarTelefone(tel: string | null | undefined) {
  const d = soNumeros(tel)
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  if (d.length === 9) return `${d.slice(0, 5)}-${d.slice(5)}`
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4)}`
  return tel ?? ""
}
/** O que a pessoa quer, numa linha: "iPhone 13 128GB · qualquer cor · bateria 85%+ · com caixa" */
export function resumoDoInteresse(i: Pick<Interessado, "modelo" | "giga" | "cor" | "bateria_min" | "caixa">) {
  return [
    [i.modelo, i.giga].filter(Boolean).join(" "),
    i.cor ?? "qualquer cor",
    i.bateria_min ? `bateria ${i.bateria_min}%+` : "qualquer bateria",
    i.caixa === "tanto_faz" ? null : NOMES_CAIXA[i.caixa].toLowerCase(),
  ]
    .filter(Boolean)
    .join(" · ")
}
