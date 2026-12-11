// Mudança de data em registro recorrente: pergunta se vale só para ele ou para a recorrência toda
// (os próximos previstos da série andam a mesma quantidade de dias). Usado em todas as telas.
import { perguntarComExtra } from "@/components/Pergunta"
import { dataCurta, partesISO, somarDias } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

export type MudancaData = { item: Pick<Transacao, "id" | "data" | "recorrencia_id">; data: string }
export type EscopoData = "este" | "serie"

/** Dias de `de` até `ate` (negativo se for para trás) */
export function diasEntre(de: string, ate: string) {
  const a = partesISO(de)
  const b = partesISO(ate)
  return Math.round((Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / 86400000)
}

const recorrentesQueMudam = (m: MudancaData[]) => m.filter((x) => x.item.recorrencia_id && x.data !== x.item.data)

/**
 * Se algum registro recorrente muda de data, pergunta: só este(s) ou toda a recorrência.
 * Sem recorrente mudando: "este" sem perguntar. Cancelou: null.
 */
export async function perguntarEscopoDaData(mudancas: MudancaData[]): Promise<EscopoData | null> {
  const rec = recorrentesQueMudam(mudancas)
  if (!rec.length) return "este"
  const um = mudancas.length === 1
  const r = await perguntarComExtra({
    titulo: um ? "Lançamento recorrente" : `${rec.length} de ${mudancas.length} são recorrentes`,
    descricao: um
      ? `A data vai de ${dataCurta(rec[0].item.data)} para ${dataCurta(rec[0].data)}. Mudar só este ou toda a recorrência (os próximos previstos andam os mesmos dias)?`
      : "Mudar a data só dos selecionados ou de toda a recorrência de cada um (os próximos previstos andam os mesmos dias)?",
    sim: um ? "Só este" : "Só estes",
    extra: "Toda a recorrência",
    nao: "Cancelar",
  })
  return r === true ? "este" : r === "extra" ? "serie" : null
}

/**
 * Leva os próximos previstos de cada série a mesma quantidade de dias que o registro mudou.
 * Os que já estão em `mudancas` ficam de fora (já foram mudados). Devolve quantos andaram.
 */
export async function moverProximosDaSerie(mudancas: MudancaData[]): Promise<number> {
  if (!supabase) return 0
  const ja = new Set(mudancas.map((m) => m.item.id))
  // Por série, a referência é o registro mais adiante (os seguintes a ele é que andam)
  const porSerie = new Map<string, MudancaData>()
  for (const m of recorrentesQueMudam(mudancas)) {
    const s = porSerie.get(m.item.recorrencia_id!)
    if (!s || m.item.data > s.item.data) porSerie.set(m.item.recorrencia_id!, m)
  }
  let n = 0
  for (const [serie, m] of porSerie) {
    const delta = diasEntre(m.item.data, m.data)
    if (!delta) continue
    const r = await supabase
      .from("transacoes")
      .select("id, data, vinculo_id")
      .eq("recorrencia_id", serie)
      .eq("status", "pendente")
      .gt("data", m.item.data)
    if (r.error) throw new Error(r.error.message)
    const vinculos = new Set<string>()
    const alvos = ((r.data ?? []) as { id: string; data: string; vinculo_id: string | null }[])
      .filter((t) => !ja.has(t.id))
      // Do mais distante para o mais perto (ou o contrário, se volta): ninguém passa por cima do outro
      .sort((a, b) => (delta > 0 ? b.data.localeCompare(a.data) : a.data.localeCompare(b.data)))
    for (const t of alvos) {
      const nova = { data: somarDias(t.data, delta) }
      // Transferência: os dois lados andam juntos
      const q = t.vinculo_id
        ? vinculos.has(t.vinculo_id)
          ? null
          : (vinculos.add(t.vinculo_id), supabase.from("transacoes").update(nova).eq("vinculo_id", t.vinculo_id).eq("data", t.data))
        : supabase.from("transacoes").update(nova).eq("id", t.id)
      if (!q) continue
      const u = await q
      if (u.error) throw new Error(u.error.message)
      n++
    }
  }
  return n
}
