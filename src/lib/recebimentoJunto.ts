// Recebido junto: vários lançamentos da mesma conta que chegaram (ou saíram) num movimento só
// do banco. Cada um continua sendo um registro separado; o que os une é o mesmo recebimento_id.
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { atualizarQuitacaoDe } from "@/lib/emprestimos"
import { comHora } from "@/lib/hora"
import { avisarMudancaDeSituacao } from "@/lib/lancados"
import { supabase } from "@/lib/supabase"
import { ehEntrada, type Transacao } from "@/lib/tipos"

const SEM_COLUNA =
  "Falta rodar no Supabase (SQL Editor) o arquivo supabase/migrations/20261207000100_recebimento_junto.sql para ligar lançamentos recebidos juntos."

function db() {
  if (!supabase) throw new Error("Supabase não configurado")
  return supabase
}
function checar(error: { message: string } | null) {
  if (!error) return
  throw new Error(/recebimento_id/.test(error.message) ? SEM_COLUNA : error.message)
}

/** Por que estes registros não podem ser unidos (null = podem). */
export function motivoParaNaoJuntar(itens: Transacao[]): string | null {
  if (itens.length < 2) return "Selecione pelo menos 2 lançamentos."
  if (itens.some((t) => t.cartao_id || !t.conta_id)) return "Só vale para lançamentos de conta (não para compras no cartão)."
  if (new Set(itens.map((t) => t.conta_id)).size > 1) return "Os lançamentos precisam ser da mesma conta."
  if (new Set(itens.map((t) => ehEntrada(t.natureza))).size > 1) return "Misture só entradas ou só saídas."
  if (itens.some((t) => t.natureza === "pagamento_fatura")) return "Pagamento de fatura não entra."
  return null
}

/**
 * Une os lançamentos num movimento só: todos ficam confirmados na mesma data e com o mesmo
 * recebimento_id. Valores, nomes e categorias de cada um não mudam.
 */
export async function juntarRecebimento(itens: Transacao[], data: string, hora?: string | null) {
  const motivo = motivoParaNaoJuntar(itens)
  if (motivo) throw new Error(motivo)
  // Se algum já fazia parte de um grupo, o grupo inteiro vem junto
  const antigos = [...new Set(itens.map((t) => t.recebimento_id).filter(Boolean))] as string[]
  const id = antigos[0] ?? crypto.randomUUID()
  const campos = comHora({ recebimento_id: id, status: "pago", data }, hora)
  checar((await db().from("transacoes").update(campos).in("id", itens.map((t) => t.id))).error)
  for (const antigo of antigos.slice(1)) checar((await db().from("transacoes").update(campos).eq("recebimento_id", antigo)).error)
  // Como em qualquer confirmação: oferece somar no saldo informado do banco
  for (const t of itens) avisarMudancaDeSituacao(t, "pago", data)
  // Volta de empréstimo confirmada: quita
  await atualizarQuitacaoDe(itens)
  return id
}

/** Desfaz a união (os lançamentos continuam confirmados, só deixam de estar ligados). */
export async function separarRecebimento(recebimentoId: string, soEste?: string) {
  const q = db().from("transacoes").update({ recebimento_id: null })
  checar((await (soEste ? q.eq("id", soEste) : q.eq("recebimento_id", recebimentoId))).error)
  if (soEste) {
    // Sobrou um sozinho: não é mais um grupo
    const resto = await db().from("transacoes").select("id").eq("recebimento_id", recebimentoId)
    checar(resto.error)
    if ((resto.data ?? []).length === 1) checar((await db().from("transacoes").update({ recebimento_id: null }).eq("recebimento_id", recebimentoId)).error)
  }
}

export type ParteDoRecebimento = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "natureza" | "status">

/** Os lançamentos que formam o mesmo movimento do banco. */
export function useRecebimento(recebimentoId: string | null | undefined) {
  return useQuery({
    queryKey: ["lancamentos", "recebimento", recebimentoId],
    enabled: !!supabase && !!recebimentoId,
    queryFn: async () => {
      const r = await db()
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, natureza, status")
        .eq("recebimento_id", recebimentoId!)
        .order("valor", { ascending: false })
      checar(r.error)
      return (r.data ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as ParteDoRecebimento[]
    },
  })
}

export function useRecarregarLancamentos() {
  const qc = useQueryClient()
  return () => Promise.all(["lancamentos", "historico", "faturas-a-pagar"].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}
