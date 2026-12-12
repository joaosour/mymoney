// Cálculos da aba Análise do Brick (sem tela, testados em __testes__/analiseBrick.test.ts):
// vendas com dias em estoque, custo, lucro e margem; séries por dia (acumulado no mês) e por mês;
// comparação de meses só até o mesmo dia quando o mês ainda está em andamento.
import { totaisDaVenda, type ProdutoCompleto, type VendaAvulsa } from "@/lib/api-brick"
import type { Prejuizo } from "@/lib/api-prejuizos"
import { diaNoMes, partesISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"

export type Metrica = "lucro" | "quantidade" | "faturamento"
const r2 = (v: number) => Math.round(v * 100) / 100

/** Uma venda de aparelho com tudo que a tabela mostra */
export type VendaAnalise = {
  id: number
  nome: string
  compra: string | null
  venda: string
  /** Dias entre a compra e a venda (null sem data de compra) */
  dias: number | null
  custo: number
  valor: number
  lucro: number
  /** Prejuízos ligados ao aparelho (defeito, ressarcimento...) */
  prejuizo: number
  /** Lucro − prejuízos do aparelho */
  lucroReal: number
  /** Lucro real ÷ valor vendido, em % */
  margem: number
  adicionais: number
}

const dia = (s: string | null | undefined) => (s ? s.slice(0, 10) : null)
function diasEntre(de: string, ate: string) {
  const a = partesISO(de)
  const b = partesISO(ate)
  return Math.round((Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / 86_400_000)
}

export function vendasDetalhadas(produtos: ProdutoCompleto[], prejuizos: Prejuizo[]): VendaAnalise[] {
  const prejPorProduto = new Map<number, number>()
  for (const p of prejuizos) if (p.produto_id != null) prejPorProduto.set(p.produto_id, (prejPorProduto.get(p.produto_id) ?? 0) + p.valor)
  return produtos
    .filter((p) => p.status === "vendido" && dia(p.data_venda))
    .map((p) => {
      const t = totaisDaVenda(p)
      const venda = dia(p.data_venda)!
      const compra = dia(p.dtcompra)
      const prejuizo = r2(prejPorProduto.get(p.id) ?? 0)
      const lucroReal = r2(t.lucroTotal - prejuizo)
      return {
        id: p.id,
        nome: p.produto ?? `Aparelho #${p.id}`,
        compra,
        venda,
        dias: compra ? Math.max(0, diasEntre(compra, venda)) : null,
        custo: r2(t.custoTotal),
        valor: r2(t.valorTotal),
        lucro: r2(t.lucroTotal),
        prejuizo,
        lucroReal,
        margem: t.valorTotal > 0 ? Math.round((lucroReal / t.valorTotal) * 1000) / 10 : 0,
        adicionais: t.qtdAdic,
      }
    })
    .sort((a, b) => b.venda.localeCompare(a.venda) || b.id - a.id)
}

/** Tudo que mexe nos números, por dia: vendas de aparelho, vendas avulsas e prejuízos */
type Evento = { data: string; lucro: number; quantidade: number; faturamento: number }
export function eventos(vendas: VendaAnalise[], avulsas: VendaAvulsa[], prejuizos: Prejuizo[]): Evento[] {
  return [
    // Lucro da venda sem descontar o prejuízo do aparelho aqui: o prejuízo entra na data dele
    ...vendas.map((v) => ({ data: v.venda, lucro: v.lucro, quantidade: 1, faturamento: v.valor })),
    ...avulsas.map((a) => ({ data: a.data.slice(0, 10), lucro: a.lucro_unitario * a.quantidade, quantidade: 0, faturamento: a.preco_venda_unitario * a.quantidade })),
    ...prejuizos.map((p) => ({ data: p.data.slice(0, 10), lucro: -p.valor, quantidade: 0, faturamento: 0 })),
  ]
}

export const diasDoMes = (mes: string) => Number(diaNoMes(partesISO(mes).ano, partesISO(mes).mes, 31).slice(8, 10))

/**
 * Acumulado do mês dia a dia. `ateDia`: corta a série (mês em andamento: até hoje).
 * Devolve um valor por dia de 1 até o último dia do mês (null depois do corte).
 */
export function acumuladoDoMes(evs: Evento[], mes: string, metrica: Metrica, ateDia?: number): (number | null)[] {
  const ini = primeiroDiaDoMes(mes)
  const n = diasDoMes(ini)
  const porDia = new Array<number>(n).fill(0)
  for (const e of evs) {
    if (e.data.slice(0, 7) !== ini.slice(0, 7)) continue
    porDia[Number(e.data.slice(8, 10)) - 1] += e[metrica]
  }
  let soma = 0
  return porDia.map((v, i) => {
    soma += v
    return ateDia != null && i + 1 > ateDia ? null : r2(soma)
  })
}

/** Total de cada mês (lista de meses AAAA-MM-01) */
export function totalPorMes(evs: Evento[], meses: string[], metrica: Metrica): number[] {
  const mapa = new Map(meses.map((m) => [m.slice(0, 7), 0]))
  for (const e of evs) {
    const k = e.data.slice(0, 7)
    if (mapa.has(k)) mapa.set(k, mapa.get(k)! + e[metrica])
  }
  return meses.map((m) => r2(mapa.get(m.slice(0, 7))!))
}

/**
 * Comparação de dois meses no mesmo ponto: se o mês visto é o atual, os dois vão só até o dia
 * de hoje (o mês ainda não acabou); senão, mês inteiro contra mês inteiro.
 */
export function compararMeses(evs: Evento[], mes: string, outro: string, metrica: Metrica, hoje: string) {
  const emAndamento = primeiroDiaDoMes(hoje) === primeiroDiaDoMes(mes)
  const ate = emAndamento ? partesISO(hoje).dia : undefined
  const a = acumuladoDoMes(evs, mes, metrica, ate)
  // O outro mês pode ter menos dias (ex.: fevereiro): fica no último dia dele
  const b = acumuladoDoMes(evs, outro, metrica, ate)
  const ultimo = <T>(l: (T | null)[]) => l.filter((x) => x !== null).at(-1) ?? 0
  const atual = ultimo(a) as number
  const anterior = ultimo(b) as number
  return { ateDia: ate ?? null, atual, anterior, diferenca: r2(atual - anterior), pct: anterior !== 0 ? Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10 : null }
}

/** Últimos `n` meses até `ate` (inclusive), do mais antigo ao mais novo */
export function ultimosMeses(ate: string, n: number) {
  const fim = primeiroDiaDoMes(ate)
  return Array.from({ length: n }, (_, i) => somarMeses(fim, i - (n - 1)))
}
