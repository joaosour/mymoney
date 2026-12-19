import { PostgrestClient } from "@supabase/postgrest-js"

import { buscarComLogin } from "@/lib/login"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/**
 * Cliente do banco (só a API REST do Supabase: tabelas, views e funções).
 * O login (src/lib/login.ts) e os arquivos falam direto com a API, então o supabase-js
 * inteiro não é carregado — fica bem mais leve para abrir no celular.
 * Toda busca sai com o token do dono: sem login o banco não responde.
 * Fica `null` enquanto o .env.local não estiver preenchido.
 */
export const supabase: PostgrestClient | null =
  url && key
    ? new PostgrestClient(`${url.replace(/\/$/, "")}/rest/v1`, {
        headers: { apikey: key },
        fetch: buscarComLogin,
      })
    : null

export const supabaseConfigurado = supabase !== null
