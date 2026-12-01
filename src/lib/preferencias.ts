// Preferências pequenas (última conta vista, período do extrato, cartão aberto, adiamento do
// aviso...): ficam no aparelho para abrir instantâneo e também no banco (configurações →
// "preferencias_ui"), para não se perderem e valerem nos outros aparelhos.
import { supabase } from "@/lib/supabase"

const CHAVE_DB = "preferencias_ui"
let pendentes: Record<string, string | null> = {}
let timer: ReturnType<typeof setTimeout> | undefined

/** Grava no aparelho na hora e no banco logo em seguida (agrupado). */
export function gravarPreferencia(chave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, valor)
  } catch {
    /* sem armazenamento local */
  }
  pendentes[chave] = valor
  clearTimeout(timer)
  timer = setTimeout(() => void enviar(), 800)
}

async function enviar() {
  if (!supabase) return
  const lote = pendentes
  pendentes = {}
  try {
    const { data } = await supabase.from("configuracoes").select("valor").eq("chave", CHAVE_DB).maybeSingle()
    // Desligado/limpo fica gravado como null (e não apagado): assim os outros aparelhos também
    // ficam sabendo e removem a cópia deles
    const atual = { ...((data?.valor as Record<string, string | null> | null) ?? {}), ...lote }
    await supabase.from("configuracoes").upsert({ chave: CHAVE_DB, valor: atual, atualizado_em: new Date().toISOString() })
  } catch {
    // sem conexão: tenta de novo na próxima gravação
    pendentes = { ...lote, ...pendentes }
  }
}

/** Ao carregar as configurações: o que está no banco vale (menos o que ainda vai ser enviado). */
export function aplicarPreferencias(salvas: unknown) {
  if (!salvas || typeof salvas !== "object") return
  for (const [k, v] of Object.entries(salvas as Record<string, string | null>)) {
    if (k in pendentes) continue
    try {
      if (v === null) localStorage.removeItem(k)
      else if (typeof v === "string") localStorage.setItem(k, v)
    } catch {
      /* sem armazenamento local */
    }
  }
}
