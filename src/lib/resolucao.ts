// Empréstimo / troca "já resolvido": o registro saiu, mas já foi acertado por fora (como marcar
// "já paguei" num boleto do DDA). Não vai para o Acerto de contas e não conta nos gastos nem no
// lucro real do Brick. Pode ser:
// - sem lançamento: só marca como resolvido (ex.: Pix para alguém que devolveu em dinheiro há tempos);
// - com lançamento: liga a um registro de volta (que já existe ou é cadastrado agora).
// Sem migração: usa as colunas que já existem — troca (fora dos gastos), uso_pessoal = "corrigido"
// (fora do lucro real, só nos registros da empresa) e uso_pessoal_correcao_id (o registro da volta).
import { comHora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar(r: { error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message)
}

export type Resolucao = { tipo: "sem-lancamento" } | { tipo: "com-lancamento"; volta_id: string }

type Registro = Pick<Transacao, "id" | "entidade" | "troca" | "emprestimo_id" | "uso_pessoal" | "uso_pessoal_correcao_id">

/** Como o registro está resolvido (null = não está). Registro no Acerto de contas não conta aqui. */
export function resolucaoDe(t: Registro): Resolucao | null {
  if (t.emprestimo_id) return null
  if (t.uso_pessoal_correcao_id && (t.troca || t.uso_pessoal === "corrigido")) return { tipo: "com-lancamento", volta_id: t.uso_pessoal_correcao_id }
  if (t.troca || (t.entidade === "empresa" && t.uso_pessoal === "corrigido")) return { tipo: "sem-lancamento" }
  return null
}

/** O que gravar no registro para resolvê-lo (a empresa sai também do lucro real) */
export function camposResolvido(t: Pick<Transacao, "entidade" | "uso_pessoal">, voltaId: string | null) {
  return {
    troca: true,
    uso_pessoal_correcao_id: voltaId,
    ...(t.entidade === "empresa" || t.uso_pessoal ? { uso_pessoal: "corrigido" as const } : {}),
  }
}

/** O que gravar para desfazer: volta a contar; o uso pessoal (Brick) volta para "a repor" */
export function camposNaoResolvido(t: Pick<Transacao, "entidade" | "uso_pessoal">) {
  return {
    troca: false,
    uso_pessoal_correcao_id: null,
    ...(t.uso_pessoal === "corrigido" ? { uso_pessoal: "pendente" as const } : {}),
  }
}

export async function resolverSemLancamento(t: Registro) {
  checar(await db().from("transacoes").update(camposResolvido(t, null)).eq("id", t.id))
}

/** Liga à volta (registro que já existe). A volta também sai das receitas (é devolução, não ganho). */
export async function resolverComLancamento(t: Registro, voltaId: string) {
  checar(await db().from("transacoes").update(camposResolvido(t, voltaId)).eq("id", t.id))
  checar(await db().from("transacoes").update({ troca: true }).eq("id", voltaId))
}

export async function desfazerResolucao(t: Registro) {
  const r = resolucaoDe(t)
  checar(await db().from("transacoes").update(camposNaoResolvido(t)).eq("id", t.id))
  if (r?.tipo === "com-lancamento") checar(await db().from("transacoes").update({ troca: false }).eq("id", r.volta_id))
}

/**
 * Cadastra a volta e liga ao registro. Com conta de origem (sua), é uma transferência entre as duas
 * contas; sem origem (veio de fora, ex.: Pix de alguém), é uma entrada fora das receitas.
 */
export async function cadastrarVolta(
  t: Registro,
  p: { contaId: string; origemId: string | null; valor: number; data: string; hora?: string | null; descricao: string; entidade: Transacao["entidade"]; entidadeOrigem?: Transacao["entidade"]; saida?: boolean },
) {
  // Registro que foi entrada (alguém me emprestou): a volta é uma saída minha
  if (p.saida) {
    const s = await db()
      .from("transacoes")
      .insert(comHora({ valor: p.valor, data: p.data, status: "pago", descricao: p.descricao, troca: true, natureza: "despesa", conta_id: p.contaId, entidade: p.entidade }, p.hora))
      .select("id")
      .single()
    checar(s)
    const id = (s.data as { id: string }).id
    checar(await db().from("transacoes").update(camposResolvido(t, id)).eq("id", t.id))
    return id
  }
  const vinculo = p.origemId ? crypto.randomUUID() : null
  const base = comHora({ valor: p.valor, data: p.data, status: "pago", descricao: p.descricao, troca: true, ...(vinculo ? { vinculo_id: vinculo } : {}) }, p.hora)
  let saidaId: string | null = null
  if (p.origemId) {
    const s = await db()
      .from("transacoes")
      .insert({ ...base, natureza: "transferencia_saida", conta_id: p.origemId, entidade: p.entidadeOrigem ?? "pessoal" })
      .select("id")
      .single()
    checar(s)
    saidaId = (s.data as { id: string }).id
  }
  const e = await db()
    .from("transacoes")
    .insert({ ...base, natureza: p.origemId ? "transferencia_entrada" : "receita", conta_id: p.contaId, entidade: p.entidade })
    .select("id")
    .single()
  if (e.error) {
    if (saidaId) await db().from("transacoes").delete().eq("id", saidaId)
    throw new Error(e.error.message)
  }
  const voltaId = (e.data as { id: string }).id
  checar(await db().from("transacoes").update(camposResolvido(t, voltaId)).eq("id", t.id))
  return voltaId
}

export type Candidato = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "natureza" | "conta_id" | "entidade">

/** Ordem dos registros para ligar como volta: mesmo valor primeiro, depois o valor e a data mais perto */
export function ordenarCandidatos<T extends Pick<Candidato, "valor" | "data">>(lista: T[], valor: number, data: string): T[] {
  const dias = (d: string) => Math.abs(Date.parse(d) - Date.parse(data)) / 864e5
  const peso = (c: T) => (Math.abs(c.valor - valor) < 0.005 ? 0 : 1e6 + Math.abs(c.valor - valor) * 10) + dias(c.data)
  return [...lista].sort((a, b) => peso(a) - peso(b))
}
