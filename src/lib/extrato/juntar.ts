// Vários extratos do mesmo banco (ex.: novembro e dezembro) viram uma leitura só, em ordem de data.
// O que aparece nos dois arquivos (dias que se sobrepõem) entra uma vez só.
import type { LeituraExtrato, MovimentoBruto } from "./tipos"

const chave = (m: MovimentoBruto) => (m.idExterno ? `id:${m.idExterno}` : `${m.data}|${m.valor.toFixed(2)}|${m.descricao}|${m.saldoApos ?? ""}`)

export function juntarLeituras(leituras: LeituraExtrato[]): LeituraExtrato {
  if (leituras.length === 1) return leituras[0]
  const bancos = new Set(leituras.map((l) => l.meta.banco))
  if (bancos.size > 1) throw new Error(`Os arquivos são de bancos diferentes (${[...bancos].join(", ")}): escolha extratos da mesma conta`)
  const inicio = (l: LeituraExtrato) => l.meta.periodo?.inicio ?? l.movimentos[0]?.data ?? ""
  const fim = (l: LeituraExtrato) => l.meta.periodo?.fim ?? l.movimentos[l.movimentos.length - 1]?.data ?? ""
  const ordem = [...leituras].sort((a, b) => inicio(a).localeCompare(inicio(b)) || fim(a).localeCompare(fim(b)))

  // Repetidos entre arquivos: cada arquivo pode repetir o que os anteriores já trouxeram, na mesma quantidade
  const vistos = new Map<string, number>()
  const movimentos: MovimentoBruto[] = []
  let repetidos = 0
  for (const l of ordem) {
    const doArquivo = new Map<string, number>()
    for (const m of l.movimentos) {
      const k = chave(m)
      const antes = vistos.get(k) ?? 0
      const aqui = (doArquivo.get(k) ?? 0) + 1
      doArquivo.set(k, aqui)
      if (aqui <= antes) {
        repetidos++
        continue
      }
      movimentos.push({ ...m, origem: `${l.meta.arquivo} · ${m.origem}` })
    }
    for (const [k, n] of doArquivo) vistos.set(k, Math.max(vistos.get(k) ?? 0, n))
  }
  // Ordem de data, sem mudar a ordem do banco dentro do mesmo dia
  movimentos.sort((a, b) => a.data.localeCompare(b.data))

  const primeiro = ordem[0]
  const ultimo = ordem[ordem.length - 1]
  const todosTotais = !repetidos && ordem.every((l) => l.meta.totalEntradas != null && l.meta.totalSaidas != null)
  return {
    meta: {
      ...primeiro.meta,
      arquivo: ordem.map((l) => l.meta.arquivo).join(" + "),
      titular: ordem.find((l) => l.meta.titular)?.meta.titular ?? null,
      periodo: { inicio: inicio(primeiro), fim: ordem.map(fim).sort().at(-1)! },
      saldoInicial: primeiro.meta.saldoInicial,
      saldoFinal: ultimo.meta.saldoFinal,
      totalEntradas: todosTotais ? ordem.reduce((a, l) => a + l.meta.totalEntradas!, 0) : null,
      totalSaidas: todosTotais ? ordem.reduce((a, l) => a + l.meta.totalSaidas!, 0) : null,
    },
    movimentos,
    erros: ordem.flatMap((l) => l.erros.map((e) => ({ ...e, origem: `${l.meta.arquivo} · ${e.origem}` }))),
    totalCandidatas: ordem.reduce((a, l) => a + l.totalCandidatas, 0) - repetidos,
  }
}
