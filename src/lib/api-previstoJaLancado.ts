// Dar baixa num previsto com um lançamento que já existe: o lançamento fica no lugar dele.
import { useQuery } from "@tanstack/react-query"

import { excluirComBrick } from "@/components/ExclusaoBrick"
import { normalizar } from "@/lib/api-movimentos"
import { hojeISO, somarDias } from "@/lib/datas"
import { camposHerdados, DIAS_SUGESTAO, parear, podeDarBaixa, podeSerOPrevisto, type Par } from "@/lib/previstoJaLancado"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

const SELECT = "*, categoria:categorias(id, nome)"
const lista = ({ data, error }: { data: unknown; error: { message: string } | null }) => {
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map((t) => normalizar(t as never)) as Transacao[]
}

/** Confirmados que ainda não são de nenhuma recorrência, desde `desde` até hoje */
export function useLancadosAvulsos(desde: string | null) {
  return useQuery({
    queryKey: ["lancamentos", "avulsos-para-baixa", desde, hojeISO()],
    enabled: !!supabase && !!desde,
    queryFn: async () =>
      lista(
        await supabase!
          .from("transacoes")
          .select(SELECT)
          .eq("status", "pago")
          .is("recorrencia_id", null)
          .not("conta_id", "is", null)
          .in("natureza", ["receita", "despesa"])
          .gte("data", desde!)
          .lte("data", hojeISO())
          .order("data", { ascending: false })
          .limit(1000),
      ).filter(podeSerOPrevisto),
  })
}

/** Dos lançamentos que acabaram de ser salvos, quais parecem um previsto ainda em aberto */
export async function paresDosLancados(ids: string[]): Promise<Par[]> {
  if (!supabase || !ids.length) return []
  const reais: Transacao[] = []
  // Importação grande: aos poucos, para o endereço da consulta não passar do limite
  for (let i = 0; i < ids.length; i += 100) reais.push(...lista(await supabase.from("transacoes").select(SELECT).in("id", ids.slice(i, i + 100))))
  const candidatos = reais.filter(podeSerOPrevisto)
  if (!candidatos.length) return []
  const datas = candidatos.map((t) => t.data).sort()
  const previstos = lista(
    await supabase
      .from("transacoes")
      .select(SELECT)
      .eq("status", "pendente")
      .not("conta_id", "is", null)
      .in("natureza", ["receita", "despesa"])
      .gte("data", somarDias(datas[0], -DIAS_SUGESTAO))
      .lte("data", somarDias(datas[datas.length - 1], DIAS_SUGESTAO)),
  )
  return parear(candidatos, previstos)
}

/**
 * O lançamento já feito assume o lugar do previsto: entra na recorrência dele, e o previsto sai.
 * Nenhum valor é lançado de novo, então o saldo não muda.
 */
export async function darBaixa({ real, previsto }: Par) {
  if (!supabase) throw new Error("Supabase não configurado")
  // Como estão agora (a tela pode estar atrasada)
  const [r, p] = await Promise.all([real.id, previsto.id].map(async (id) => lista(await supabase!.from("transacoes").select(SELECT).eq("id", id))[0]))
  if (!p || !podeDarBaixa(p)) throw new Error("Esse previsto já foi resolvido")
  if (!r || !podeSerOPrevisto(r)) throw new Error("Esse lançamento já está ligado a outra coisa")
  const campos = camposHerdados(r, p)
  const mudar = async (c: Record<string, unknown>) => {
    if (!Object.keys(c).length) return
    const u = await supabase!.from("transacoes").update(c).eq("id", r.id)
    if (u.error) throw new Error(u.error.message)
  }
  await mudar(campos)
  try {
    await excluirComBrick([p.id], async () => {
      const d = await supabase!.from("transacoes").delete().eq("id", p.id).eq("status", "pendente").select("id")
      if (d.error) throw new Error(d.error.message)
      if (!d.data?.length) throw new Error("Esse previsto já foi resolvido")
    })
  } catch (e) {
    // O previsto continua: o lançamento volta a ser como era
    await mudar(Object.fromEntries(Object.keys(campos).map((k) => [k, (r as unknown as Record<string, unknown>)[k] ?? null])))
    throw e
  }
}
