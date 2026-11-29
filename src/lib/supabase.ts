import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/**
 * Cliente do Supabase. Fica `null` enquanto o .env.local não estiver preenchido,
 * para o app abrir normalmente antes do banco existir.
 */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key) : null

export const supabaseConfigurado = supabase !== null
