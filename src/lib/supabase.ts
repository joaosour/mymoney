import { PostgrestClient } from "@supabase/postgrest-js"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/**
 * Cliente do banco (só a API REST do Supabase: tabelas, views e funções).
 * O app não usa login, arquivos nem tempo real, então não carrega o supabase-js
 * inteiro — fica bem mais leve para abrir no celular.
 * Fica `null` enquanto o .env.local não estiver preenchido.
 */
export const supabase: PostgrestClient | null =
  url && key
    ? new PostgrestClient(`${url.replace(/\/$/, "")}/rest/v1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      })
    : null

export const supabaseConfigurado = supabase !== null
