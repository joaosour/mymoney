// A conversa fica só neste aparelho (some ao sair da conta ou em "Limpar"). Fora da tela do
// Assistente, para a resposta chegar mesmo se você trocar de tela enquanto ele pensa.
import type { Fala } from "@/lib/assistente/conversa"
import { logado } from "@/lib/login"

export const CHAVE_CONVERSA = "mymoney:assistente"
const MAX_FALAS = 60

type Estado = { falas: Fala[]; etapa: string | null }

function ler(): Fala[] {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_CONVERSA) ?? "[]") as Fala[]
    return Array.isArray(l) ? l.filter((f) => f && typeof f.texto === "string") : []
  } catch {
    return []
  }
}

let estado: Estado = { falas: ler(), etapa: null }
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

export const lerConversa = () => estado
export function ouvirConversa(f: () => void) {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}

export function mudarFalas(f: (falas: Fala[]) => Fala[]) {
  estado = { ...estado, falas: f(estado.falas).slice(-MAX_FALAS) }
  try {
    if (!estado.falas.length) localStorage.removeItem(CHAVE_CONVERSA)
    else if (logado()) localStorage.setItem(CHAVE_CONVERSA, JSON.stringify(estado.falas))
  } catch {
    /* sem armazenamento: a conversa vale só enquanto o app estiver aberto */
  }
  avisar()
}

/** Um dos `total` lançamentos contados nesta fala foi salvo */
export const marcarLancada = (id: string, total: number) =>
  mudarFalas((l) => l.map((f) => (f.id === id && f.lancar ? { ...f, lancar: { ...f.lancar, total, salvos: Math.min(total, (f.lancar.salvos ?? 0) + 1) } } : f)))

/** O que ele está fazendo agora ("Vendo as faturas"); null = parado */
export function mudarEtapa(etapa: string | null) {
  estado = { ...estado, etapa }
  avisar()
}
