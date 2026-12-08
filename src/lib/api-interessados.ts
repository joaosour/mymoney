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
  /** Bateria desejada: "85%" (exata) ou "90%+" (dessa faixa para cima); null = qualquer */
  bateria: string | null
  caixa: Caixa
  data: string
  observacao: string | null
  status: StatusInteressado
  resolvido_em: string | null
}
export const NOMES_STATUS: Record<StatusInteressado, string> = { ativo: "Com interesse", comprou: "Já comprou", desistiu: "Sem interesse" }
export const NOMES_CAIXA: Record<Caixa, string> = { com: "Com caixa", sem: "Sem caixa", tanto_faz: "Caixa tanto faz" }
export const SQL_INTERESSADOS = "supabase/migrations/20261208000100_brick_interessados.sql"
export const SQL_BATERIA_TEXTO = "supabase/migrations/20261208000200_brick_interessados_bateria_texto.sql"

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
        if (tabelaAusente(r.error.message)) return { lista: [] as Interessado[], ausente: true, bateriaTexto: false }
        throw new Error(r.error.message)
      }
      // A bateria virou texto ("90%+") numa migração à parte: enquanto ela não roda, a coluna antiga é um número
      const bateriaTexto = !(await db().from("brick_interessados").select("bateria").limit(1)).error
      const lista = ((r.data ?? []) as (Interessado & { bateria_min?: number | string | null })[]).map(({ bateria_min, ...i }): Interessado => ({
        ...i,
        bateria: i.bateria ?? (bateria_min == null ? null : /%/.test(String(bateria_min)) ? String(bateria_min) : `${bateria_min}%+`),
      }))
      return { lista, ausente: false, bateriaTexto }
    },
  })
}

export async function salvarInteressado(i: Omit<Interessado, "id"> & { id?: number }, bateriaTexto: boolean) {
  const { id, bateria, ...resto } = i
  // Sem a migração da bateria em texto: grava só o número, na coluna antiga
  const dados: Record<string, unknown> = bateriaTexto ? { ...resto, bateria } : { ...resto, bateria_min: bateria ? Number(bateria.replace(/\D/g, "")) || null : null }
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
export function resumoDoInteresse(i: Pick<Interessado, "modelo" | "giga" | "cor" | "bateria" | "caixa">) {
  return [
    [i.modelo, i.giga].filter(Boolean).join(" "),
    i.cor ?? "qualquer cor",
    i.bateria ? `bateria ${i.bateria}` : "qualquer bateria",
    i.caixa === "tanto_faz" ? null : NOMES_CAIXA[i.caixa].toLowerCase(),
  ]
    .filter(Boolean)
    .join(" · ")
}

/**
 * Texto para colar na descrição do contato (WhatsApp / agenda):
 * "08/12 - Interessado João iPhone 13 128GB Branco 90%+ X CX".
 * O que a pessoa não exigiu vira X: "X cor", "X%" e "X CX".
 */
export function textoParaCopiar(i: Pick<Interessado, "nome" | "modelo" | "giga" | "cor" | "bateria" | "caixa" | "data">) {
  const [, mes, dia] = i.data.split("-")
  const caixa = i.caixa === "com" ? "C/ CX" : i.caixa === "sem" ? "S/ CX" : "X CX"
  return `${dia}/${mes} - ${["Interessado", i.nome, i.modelo, i.giga, i.cor ?? "X cor", i.bateria ?? "X%", caixa].filter(Boolean).join(" ")}`
}
