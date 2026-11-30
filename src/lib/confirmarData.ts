// Ao passar um registro de previsto para confirmado: perguntar se a data vira a de hoje.
// Comportamento em Configurações → Preferências ("perguntar", "sempre hoje" ou "manter a data").
import { perguntar } from "@/components/Pergunta"
import { lerCache } from "@/lib/cacheLocal"
import { dataLonga, hojeISO } from "@/lib/datas"

export type ModoDataConfirmar = "perguntar" | "hoje" | "manter"

/** Lê a preferência direto da cópia das configurações (serve fora de componentes) */
function modoAtual(): ModoDataConfirmar {
  return lerCache<{ dataAoConfirmar?: ModoDataConfirmar }>("configuracoes")?.dataAoConfirmar ?? "perguntar"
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
  const mudar = await perguntar({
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
