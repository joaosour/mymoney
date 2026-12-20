// Categorias usadas (ou criadas) por último: aparecem primeiro no atalho "Mais usadas".
import { gravarPreferencia } from "@/lib/preferencias"

const CHAVE_RECENTES = "mymoney:categorias-recentes"

export function lerCategoriasRecentes(): string[] {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_RECENTES) ?? "[]") as unknown
    return Array.isArray(lista) ? lista.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

/** Guarda a categoria como usada agora (as 6 mais recentes ficam no topo da escolha). */
export function registrarCategoriaRecente(id: string | null) {
  if (!id) return
  const lista = [id, ...lerCategoriasRecentes().filter((x) => x !== id)].slice(0, 6)
  gravarPreferencia(CHAVE_RECENTES, JSON.stringify(lista))
}

/**
 * O atalho "Mais usadas": primeiro as escolhidas por último (mesmo as recém-criadas, ainda sem uso),
 * depois as mais usadas de todos os tempos. Só entram as da lista (do tipo que está aberto).
 */
export function maisUsadasDe<T extends { id: string }>(lista: T[], usos: Map<string, number>, recentes: string[], limite = 6): T[] {
  const doRecente = recentes.map((id) => lista.find((c) => c.id === id)).filter((c): c is T => !!c)
  const porUso = lista.filter((c) => (usos.get(c.id) ?? 0) > 0).sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0))
  return [...doRecente, ...porUso.filter((c) => !doRecente.includes(c))].slice(0, limite)
}
