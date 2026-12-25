// O que estava previsto já foi lançado? Compara lançamentos confirmados com previstos em aberto,
// mesmo com outro nome ou em outra conta (ex.: caiu no benefício o que estava previsto no banco).
import { chaveNome } from "@/lib/categorias"
import { diasEntre } from "@/lib/dataRecorrente"
import type { Transacao } from "@/lib/tipos"

type Ligacoes = Pick<Transacao, "id" | "natureza" | "descricao" | "valor" | "data" | "status" | "conta_id" | "recorrencia_id"> &
  Partial<Pick<Transacao, "apelido" | "emprestimo_id" | "vinculo_id" | "fatura_paga_id" | "parte_outros" | "recebimento_id">>

/** Distância máxima entre as datas para o app sugerir sozinho (menos de um mês: não pega o mês vizinho) */
export const DIAS_SUGESTAO = 15

const simples = (t: Ligacoes) =>
  !!t.conta_id && (t.natureza === "receita" || t.natureza === "despesa") && !t.emprestimo_id && !t.vinculo_id && !t.fatura_paga_id

/** Previsto que pode ser trocado por um lançamento já feito (empréstimo e transferência têm fluxo próprio) */
export const podeDarBaixa = (p: Ligacoes) => p.status === "pendente" && simples(p) && !Number(p.parte_outros ?? 0)
/** Lançamento que pode ocupar o lugar de um previsto: confirmado e ainda fora de recorrência */
export const podeSerOPrevisto = (r: Ligacoes) => r.status === "pago" && simples(r) && !r.recorrencia_id

// Palavras que aparecem em qualquer extrato: não dizem que é a mesma coisa
const GENERICAS = new Set(["recebido", "recebida", "enviado", "enviada", "pagamento", "deposito", "transferencia", "compra", "debito", "credito", "mensal", "conta", "para", "virtual", "mensalidade", "boleto", "auxilio"])
const palavras = (t: Ligacoes) =>
  new Set(
    chaveNome(`${t.apelido ?? ""} ${t.descricao}`)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length >= 4 && !/^\d+$/.test(p) && !GENERICAS.has(p)),
  )

/** Quanto menor, mais parecido; null = não parece o mesmo */
export function semelhanca(real: Ligacoes, previsto: Ligacoes): number | null {
  if (!podeSerOPrevisto(real) || !podeDarBaixa(previsto) || real.natureza !== previsto.natureza) return null
  const dias = Math.abs(diasEntre(previsto.data, real.data))
  if (dias > DIAS_SUGESTAO) return null
  const dif = Math.abs(real.valor - previsto.valor) / Math.max(previsto.valor, 0.01)
  const nomes = palavras(previsto)
  const mesmoNome = [...palavras(real)].some((p) => nomes.has(p))
  // Valor igual (ou centavos de diferença) basta; com o mesmo nome, o valor pode variar
  const mesmoValor = dif <= 0.01
  if (!mesmoValor && !(mesmoNome && dif <= 0.3)) return null
  return (mesmoNome ? 0 : 100) + (mesmoValor ? 0 : 50) + dias + (real.conta_id === previsto.conta_id ? 0 : 0.5)
}

export type Par<T extends Ligacoes = Transacao> = { real: T; previsto: T }

/** Junta cada lançamento com o previsto mais parecido, sem repetir nenhum dos dois */
export function parear<T extends Ligacoes>(reais: T[], previstos: T[]): Par<T>[] {
  const possiveis = reais.flatMap((real) =>
    previstos.flatMap((previsto) => {
      const nota = semelhanca(real, previsto)
      return nota === null ? [] : [{ real, previsto, nota }]
    }),
  )
  possiveis.sort((a, b) => a.nota - b.nota || a.previsto.data.localeCompare(b.previsto.data))
  const usados = new Set<string>()
  const pares: Par<T>[] = []
  for (const { real, previsto } of possiveis) {
    if (usados.has(real.id) || usados.has(previsto.id)) continue
    usados.add(real.id).add(previsto.id)
    pares.push({ real, previsto })
  }
  return pares
}

/** Para escolher à mão: os parecidos primeiro, depois os de valor mais próximo */
export function ordenarParaEscolher<T extends Ligacoes>(previsto: T, reais: T[]): T[] {
  const nota = (r: T) => semelhanca(r, previsto) ?? 1000 + Math.abs(r.valor - previsto.valor)
  return reais
    .filter((r) => podeSerOPrevisto(r) && r.natureza === previsto.natureza)
    .sort((a, b) => nota(a) - nota(b) || b.data.localeCompare(a.data))
}

type Herdavel = Ligacoes & { categoria_id?: string | null; observacao?: string | null; orc_tipo?: unknown; orc_nivel?: unknown; orc_partes?: unknown }

/**
 * O que o lançamento feito recebe do previsto: o lugar na recorrência e o que ele não tinha.
 * Valor, data, conta e nome não mudam: é por isso que o saldo não se mexe.
 */
export function camposHerdados(real: Herdavel, previsto: Herdavel): Record<string, unknown> {
  const c: Record<string, unknown> = {}
  if (previsto.recorrencia_id) c.recorrencia_id = previsto.recorrencia_id
  if (!real.categoria_id && previsto.categoria_id) c.categoria_id = previsto.categoria_id
  if (!real.observacao && previsto.observacao) c.observacao = previsto.observacao
  // As partes do orçamento são em reais do valor previsto: só servem se o valor for o mesmo
  if (!real.orc_tipo && !real.orc_nivel && !real.orc_partes) {
    if (previsto.orc_tipo) c.orc_tipo = previsto.orc_tipo
    if (previsto.orc_nivel) c.orc_nivel = previsto.orc_nivel
    if (previsto.orc_partes && Math.abs(real.valor - previsto.valor) < 0.005) c.orc_partes = previsto.orc_partes
  }
  return c
}
