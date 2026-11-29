// Horário das transações (coluna "hora", opcional). Enquanto a migração não for aplicada no
// Supabase, o app simplesmente não grava nem mostra horário — nada quebra.
import { supabase } from "@/lib/supabase"

let colunaHora = false
let colunaLocal = false

/** Confere uma vez se as colunas opcionais (hora, local) existem (chamado ao abrir o app). */
export async function verificarColunaHora() {
  if (!supabase) return
  const [h, l] = await Promise.all([
    supabase.from("transacoes").select("hora").limit(1),
    supabase.from("transacoes").select("local_lat").limit(1),
  ])
  colunaHora = !h.error
  colunaLocal = !l.error
}

export const temColunaHora = () => colunaHora
export const temColunaLocal = () => colunaLocal

/** Hora atual "HH:MM" */
export function horaAgora() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** Inclui a hora na linha a gravar (só se a coluna existir e houver hora). */
export function comHora<T extends object>(linha: T, hora: string | null | undefined): T & { hora?: string } {
  return colunaHora && hora ? { ...linha, hora } : linha
}

/** "14:32:00" → "14:32" */
export const formatarHora = (h: string | null | undefined) => (h ? h.slice(0, 5) : null)

/** Acha um horário no texto ("14:32", "14h32") */
export function horaNoTexto(texto: string): string | null {
  const m = texto.match(/\b([01]?\d|2[0-3])[:h]([0-5]\d)\b/)
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null
}
