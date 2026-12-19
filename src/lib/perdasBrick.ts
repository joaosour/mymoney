// O que diminuiu o lucro do Brick, item por item: manutenção, peças, outros custos extras e prejuízos.
// Atenção à conta: os custos extras JÁ estão no custo total do aparelho (o lucro da venda já vem sem
// eles, no mês da venda); os prejuízos são descontados à parte, no mês em que aconteceram. Aqui só se
// discrimina: nada é descontado de novo.
// O frete e os juros do pedido não entram: são parte do preço de compra do aparelho, não um gasto extra.
import type { ProdutoBrick } from "@/lib/api-brick"
import { NOMES_TIPO_CUSTO, semDetalhe, teveManutencao, type CustoAdicional } from "@/lib/api-custos-adicionais"
import { NOMES_PREJUIZO, type Prejuizo } from "@/lib/api-prejuizos"

const r2 = (v: number) => Math.round(v * 100) / 100

export type GrupoPerda = "manutencao" | "outros" | "prejuizo"
export const NOMES_GRUPO: Record<GrupoPerda, string> = { manutencao: "Manutenção e peças", outros: "Outros custos extras", prejuizo: "Prejuízos" }

export type Perda = {
  chave: string
  grupo: GrupoPerda
  rotulo: string
  descricao: string | null
  /** null: valor antigo, lançado antes do histórico */
  data: string | null
  valor: number
  produtoId: number | null
  pedidoId: number | null
  /** O registro, quando é um prejuízo (abre para editar) */
  prejuizo?: Prejuizo
}
type Aparelho = Pick<ProdutoBrick, "id" | "custo_adicional" | "desc_adicional">

/** O valor sem lançamento é o frete e os juros rateados do pedido (quem grava a descrição é o próprio pedido) */
export const ehCustoDoPedido = (desc: string | null | undefined) => /^\s*frete e juros do pedido/i.test(desc ?? "")

/** Cada custo extra do aparelho; o que não tem lançamento entra como "Sem detalhe" (a soma fecha com o custo adicional, fora o frete e os juros do pedido) */
export function custosDoAparelho(p: Aparelho, lista: CustoAdicional[] = []): Perda[] {
  const base = { produtoId: p.id, pedidoId: null }
  const itens: Perda[] = lista.map((c) => ({
    ...base,
    chave: `c${c.id}`,
    grupo: c.tipo === "manutencao" || c.tipo === "peca" ? "manutencao" : "outros",
    rotulo: NOMES_TIPO_CUSTO[c.tipo] ?? "Custo",
    descricao: c.descricao?.trim() || null,
    data: c.data.slice(0, 10),
    valor: c.valor,
  }))
  const resto = semDetalhe(p, lista)
  if (Math.abs(resto) > 0.004 && !ehCustoDoPedido(p.desc_adicional))
    itens.push({
      ...base,
      chave: `s${p.id}`,
      // Mesma regra do selo de manutenção: a descrição antiga fala de conserto, tela, bateria...
      grupo: teveManutencao({ ...p, status: null }, []) ? "manutencao" : "outros",
      rotulo: lista.length ? "Sem detalhe" : p.desc_adicional?.trim() || "Sem detalhe",
      descricao: lista.length ? "Diferença entre o cadastro e os lançamentos" : "Lançado antes do histórico",
      data: null,
      valor: resto,
    })
  return itens
}

export const prejuizoComoPerda = (x: Prejuizo): Perda => ({
  chave: `p${x.id}`,
  grupo: "prejuizo",
  rotulo: NOMES_PREJUIZO[x.tipo]?.rotulo ?? "Prejuízo",
  descricao: x.motivo?.trim() || null,
  data: x.data.slice(0, 10),
  valor: x.valor,
  produtoId: x.produto_id,
  pedidoId: x.pedido_id,
  prejuizo: x,
})

/** Custos dos aparelhos vendidos no período + prejuízos do período (as duas listas já filtradas) */
export function perdasDe(vendidos: Aparelho[], custos: Map<number, CustoAdicional[]> | null | undefined, prejuizos: Prejuizo[]): Perda[] {
  return [...vendidos.flatMap((p) => custosDoAparelho(p, custos?.get(p.id))), ...prejuizos.map(prejuizoComoPerda)]
}

export function somarPerdas(perdas: Perda[]) {
  const de = (g: GrupoPerda) => r2(perdas.filter((x) => x.grupo === g).reduce((a, x) => a + x.valor, 0))
  const manutencao = de("manutencao")
  const outros = de("outros")
  const prejuizo = de("prejuizo")
  return { manutencao, outros, prejuizo, custos: r2(manutencao + outros), total: r2(manutencao + outros + prejuizo) }
}
