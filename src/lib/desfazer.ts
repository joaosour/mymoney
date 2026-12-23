// Desfazer: antes de salvar/excluir, guarda o "marco" (último registro do histórico de
// alterações). Para desfazer, aplica ao contrário tudo o que o banco registrou depois dele:
// alteração → volta os campos antigos; exclusão → recria o registro.
import { toast } from "sonner"
import { lerCache } from "@/lib/cacheLocal"

import { queryClient } from "@/lib/queryClient"
import { supabase } from "@/lib/supabase"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

type Registro = {
  id: number
  tabela: string
  registro_id: string
  operacao: "UPDATE" | "DELETE"
  antes: Record<string, unknown> | null
  campos_alterados: string[] | null
}

/** Último id do histórico (ponto de partida para desfazer). */
export async function marcoHistorico(): Promise<number> {
  const { data, error } = await db().from("historico_alteracoes").select("id").order("id", { ascending: false }).limit(1)
  if (error) throw new Error(error.message)
  return (data?.[0]?.id as number | undefined) ?? 0
}

// Antes de voltar um registro: deixa pronto o que ele precisa e não está no histórico
// (ex.: o empréstimo do Acerto de contas apagado junto com o lançamento que o originou)
const preparos: ((antes: Record<string, unknown>) => Promise<void>)[] = []
export function antesDeReverter(fn: (antes: Record<string, unknown>) => Promise<void>) {
  preparos.push(fn)
}

/** Volta um registro do histórico (alteração ou exclusão). */
export async function reverter(r: Registro) {
  if (!r.antes) return
  for (const f of preparos) await f(r.antes)
  if (r.operacao === "UPDATE") {
    const campos = r.campos_alterados?.length ? r.campos_alterados : Object.keys(r.antes)
    const volta = Object.fromEntries(campos.filter((c) => c !== "atualizado_em").map((c) => [c, r.antes![c]]))
    const res = await db().from(r.tabela).update(volta).eq("id", r.registro_id)
    if (res.error) throw new Error(res.error.message)
  } else {
    const res = await db().from(r.tabela).insert(r.antes)
    if (res.error) throw new Error(res.error.message)
    if (r.tabela === "transacoes") await transacaoRecriada(r.registro_id)
  }
}

/** Desfaz tudo o que aconteceu depois do marco, do mais novo para o mais antigo. */
export async function desfazerDesde(marco: number) {
  const { data, error } = await db()
    .from("historico_alteracoes")
    .select("id, tabela, registro_id, operacao, antes, campos_alterados")
    .gt("id", marco)
    .order("id", { ascending: false })
  if (error) throw new Error(error.message)
  const lista = (data ?? []) as Registro[]
  // Exclusões de parcelas etc.: recria primeiro o que foi apagado por último
  for (const r of lista) await reverter(r)
  return lista.length
}

// O que precisa ser refeito quando transações excluídas voltam (ex.: a ligação com o Brick, que
// não entra no histórico). Roda quando TODAS as transações do grupo foram recriadas.
const aoRecriar = new Map<string, { faltam: Set<string>; fn: () => Promise<void> }>()

export function aoRecriarTransacoes(ids: string[], fn: () => Promise<void>) {
  if (!ids.length) return
  const grupo = { faltam: new Set(ids), fn }
  for (const id of ids) aoRecriar.set(id, grupo)
}

async function transacaoRecriada(id: string) {
  const grupo = aoRecriar.get(id)
  if (!grupo) return
  aoRecriar.delete(id)
  grupo.faltam.delete(id)
  if (!grupo.faltam.size) await grupo.fn()
}

/** Recarrega todas as telas depois de desfazer. */
export function recarregarTudo() {
  return queryClient.invalidateQueries()
}

/**
 * Executa a ação (salvar/excluir) e mostra o aviso de sucesso com o botão "Desfazer"
 * por alguns segundos. Se der erro, mostra o erro e repassa.
 */
export async function comDesfazer<T>(acao: () => Promise<T>, mensagem: string, descricao?: string): Promise<T> {
  let marco: number | null = null
  try {
    marco = await marcoHistorico()
  } catch {
    // sem histórico: salva sem a opção de desfazer
  }
  const resultado = await acao()
  toast.success(mensagem, {
    description: descricao,
    // Tempo para tocar em Desfazer (Configurações → Preferências)
    duration: (lerCache<{ tempoDesfazer?: number }>("configuracoes")?.tempoDesfazer ?? 5) * 1000,
    action:
      marco === null
        ? undefined
        : botaoDesfazer(descricao ? `${mensagem}: ${descricao}` : mensagem, () => {
              const m = marco!
              toast.promise(
                desfazerDesde(m).then(() => recarregarTudo()),
                { loading: "Desfazendo...", success: "Desfeito", error: (e: Error) => `Não foi possível desfazer: ${e.message}` },
              )
            }),
  })
  return resultado
}

/** Aviso de sucesso com "Desfazer" para uma ação já feita a partir do marco guardado antes. */
export function avisarComDesfazer(mensagem: string, marco: number | null, descricao?: string) {
  toast.success(mensagem, {
    description: descricao,
    duration: 7000,
    action:
      marco === null
        ? undefined
        : botaoDesfazer(descricao ? `${mensagem}: ${descricao}` : mensagem, () => {
              toast.promise(
                desfazerDesde(marco).then(() => recarregarTudo()),
                { loading: "Desfazendo...", success: "Desfeito", error: (e: Error) => `Não foi possível desfazer: ${e.message}` },
              )
            }),
  })
}

/** Marco do histórico sem quebrar a ação se a consulta falhar. */
export async function marcoSeguro() {
  try {
    return await marcoHistorico()
  } catch {
    return null
  }
}
