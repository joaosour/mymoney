// Horário das transações (coluna "hora", opcional). Enquanto a migração não for aplicada no
// Supabase, o app simplesmente não grava nem mostra horário — nada quebra.
import { supabase } from "@/lib/supabase"

let colunaHora = false
let colunaLocal = false
let colunaTroca = false
let tabelaEmprestimos = false
let tabelaLembretes = false

/** Confere uma vez se as colunas opcionais (hora, local) existem (chamado ao abrir o app). */
export async function verificarColunaHora() {
  if (!supabase) return
  const [h, l, t, e, lb] = await Promise.all([
    supabase.from("transacoes").select("hora").limit(1),
    supabase.from("transacoes").select("local_lat").limit(1),
    supabase.from("transacoes").select("troca").limit(1),
    supabase.from("emprestimos").select("id").limit(1),
    supabase.from("lembretes").select("id").limit(1),
  ])
  colunaHora = !h.error
  colunaLocal = !l.error
  colunaTroca = !t.error
  tabelaEmprestimos = !e.error
  tabelaLembretes = !lb.error
}

export const temColunaHora = () => colunaHora
export const temColunaLocal = () => colunaLocal
/** Trocas/empréstimos (migração 20261201000300_trocas.sql) */
export const temColunaTroca = () => colunaTroca
/** Acerto de contas / empréstimos (migração 20261201000400_emprestimos.sql) */
export const temEmprestimos = () => tabelaEmprestimos
/** Lembretes com notificação (migração 20261202000100_lembretes.sql) */
export const temLembretes = () => tabelaLembretes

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

/**
 * Ordem "mais recente no topo": data (desc); no mesmo dia, os com hora primeiro (hora desc);
 * os sem hora depois, na ordem em que foram adicionados (o último adicionado em cima).
 */
type ItemOrdem = { data: string; hora?: string | null; criado_em: string; natureza?: string; vinculo_id?: string | null; id?: string }

export function compararRecentes(a: ItemOrdem, b: ItemOrdem) {
  if (a.data !== b.data) return a.data < b.data ? 1 : -1
  const ha = a.hora ? a.hora.slice(0, 5) : null
  const hb = b.hora ? b.hora.slice(0, 5) : null
  if (ha && hb && ha !== hb) return ha < hb ? 1 : -1
  if (ha && !hb) return -1
  if (!ha && hb) return 1
  // Os dois lados da mesma transferência no mesmo horário: quem enviou embaixo, quem recebeu
  // logo em cima (o dinheiro sai antes de chegar)
  if (a.vinculo_id && a.vinculo_id === b.vinculo_id && a.natureza !== b.natureza) {
    if (a.natureza === "transferencia_entrada") return -1
    if (b.natureza === "transferencia_entrada") return 1
  }
  if (a.criado_em !== b.criado_em) return a.criado_em < b.criado_em ? 1 : -1
  // Criados juntos: os lados de uma transferência ficam lado a lado, sempre na mesma ordem
  const va = a.vinculo_id ?? a.id ?? ""
  const vb = b.vinculo_id ?? b.id ?? ""
  return va < vb ? 1 : va > vb ? -1 : 0
}

/** Do mais antigo ao mais novo, com a hora (o inverso de compararRecentes) */
export const compararCronologico = (a: ItemOrdem, b: ItemOrdem) => compararRecentes(b, a)
