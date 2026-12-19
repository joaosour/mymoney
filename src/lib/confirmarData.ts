// Ao passar um registro de previsto para confirmado: perguntar se a data vira a de hoje.
// Comportamento em Configurações → Preferências ("perguntar", "sempre hoje" ou "manter a data").
import { perguntar } from "@/components/Pergunta"
import { lerCache } from "@/lib/cacheLocal"
import { dataCurta, dataLonga, hojeISO } from "@/lib/datas"
import { guardarDataPrevista, lerDataPrevista } from "@/lib/lancados"
import { supabase } from "@/lib/supabase"

export type ModoDataConfirmar = "perguntar" | "hoje" | "manter"

/** Lê a preferência direto da cópia das configurações (serve fora de componentes) */
function modoAtual(): ModoDataConfirmar {
  return lerCache<{ dataAoConfirmar?: ModoDataConfirmar }>("configuracoes")?.dataAoConfirmar ?? "perguntar"
}

/** Data que já vem preenchida na janela de confirmar (ConfirmarPrevisto), conforme Configurações */
export function dataInicialAoConfirmar(dataAtual: string): string {
  const modo = modoAtual()
  const destaque = lerCache<{ destaqueDataConfirmar?: "hoje" | "manter" }>("configuracoes")?.destaqueDataConfirmar ?? "hoje"
  return modo === "hoje" || (modo === "perguntar" && destaque === "hoje") ? hojeISO() : dataAtual
}

/**
 * Data a usar ao confirmar: a de hoje ou a original. Se a data já é hoje, não pergunta.
 * `qtd` > 1 ajusta o texto para vários registros.
 */
export async function dataAoConfirmar(dataAtual: string, qtd = 1): Promise<string> {
  const hoje = hojeISO()
  if (dataAtual === hoje) return dataAtual
  const modo = modoAtual()
  if (modo === "hoje") return hoje
  if (modo === "manter") return dataAtual
  const destaque = lerCache<{ destaqueDataConfirmar?: "hoje" | "manter" }>("configuracoes")?.destaqueDataConfirmar ?? "hoje"
  const mudar = await perguntar({
    destaque: destaque === "hoje" ? "sim" : "nao",
    titulo: qtd > 1 ? `Mudar a data dos ${qtd} registros para hoje?` : "Mudar a data para hoje?",
    descricao:
      qtd > 1
        ? `Eles estão com datas diferentes de hoje (${dataLonga(hoje)}). Se aconteceram hoje, use a data de hoje.`
        : `Está com ${dataLonga(dataAtual)}. Se aconteceu hoje (${dataLonga(hoje)}), use a data de hoje.`,
    sim: "Usar hoje",
    nao: "Manter a data",
  })
  return mudar ? hoje : dataAtual
}

/** Data que estava prevista antes de confirmar: guardada no app ou, se não, no histórico de alterações */
async function dataPrevistaAntes(transacaoId: string): Promise<string | null> {
  const guardada = lerDataPrevista(transacaoId)
  if (guardada) return guardada
  if (!supabase) return null
  // Última vez que passou de previsto para confirmado: a data de antes dessa mudança
  const { data } = await supabase
    .from("historico_alteracoes")
    .select("antes, campos_alterados, criado_em")
    .eq("registro_id", transacaoId)
    .order("criado_em", { ascending: false })
    .limit(30)
  for (const h of (data ?? []) as { antes: { status?: string; data?: string } | null; campos_alterados: string[] | null }[]) {
    if (h.campos_alterados?.includes("status") && h.antes?.status === "pendente" && h.antes.data) return h.antes.data
  }
  return null
}

type Voltar = { data: "perguntar" | "voltar" | "manter"; hora: "perguntar" | "limpar" | "manter" }

/**
 * Ao voltar um registro de confirmado para previsto: data (voltar para a prevista ou manter a
 * atual) e hora (limpar ou manter), conforme Configurações — perguntando quando for o caso.
 * Devolve os campos a gravar junto com o status.
 */
export async function aoVoltarParaPrevisto(item: { id: string; data: string; hora?: string | null }): Promise<{ data?: string; hora?: null }> {
  const cfg = lerCache<{ voltarPrevisto?: Partial<Voltar> }>("configuracoes")?.voltarPrevisto
  const modoData = cfg?.data ?? "perguntar"
  const modoHora = cfg?.hora ?? "limpar"
  const campos: { data?: string; hora?: null } = {}

  const prevista = modoData === "manter" ? null : await dataPrevistaAntes(item.id)
  if (prevista && prevista !== item.data) {
    const voltar =
      modoData === "voltar" ||
      (await perguntar({
        titulo: "Voltar para a data prevista?",
        descricao: `Agora está em ${dataLonga(item.data)}. Antes de confirmar, estava previsto para ${dataLonga(prevista)}.`,
        sim: `Voltar para ${dataCurta(prevista)}`,
        nao: `Manter ${dataCurta(item.data)}`,
      }))
    if (voltar) campos.data = prevista
  }
  guardarDataPrevista(item.id, null)

  if (item.hora && modoHora !== "manter") {
    const limpar =
      modoHora === "limpar" ||
      (await perguntar({
        titulo: "Limpar a hora?",
        descricao: `Está com ${item.hora.slice(0, 5)}, a hora em que foi confirmado. Um previsto normalmente fica sem hora.`,
        sim: "Limpar a hora",
        nao: "Manter",
      }))
    if (limpar) campos.hora = null
  }
  return campos
}

/** Compatível: só a data (usado onde a hora é tratada à parte) */
export async function dataAoDesconfirmar(transacaoId: string, dataAtual: string): Promise<string> {
  const r = await aoVoltarParaPrevisto({ id: transacaoId, data: dataAtual })
  return r.data ?? dataAtual
}
