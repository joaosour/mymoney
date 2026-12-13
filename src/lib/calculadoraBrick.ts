// Brick → Calculadora: contas de venda, troca e comparação de compras, e os modelos cadastrados
// (preço de venda, faixa de compra e giro), com sugestões tiradas do histórico de vendas.
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { tabelaAusente, totaisDaVenda, type ProdutoCompleto } from "@/lib/api-brick"
import { supabase } from "@/lib/supabase"

const r2 = (n: number) => Math.round(n * 100) / 100

// ---------------------------------------------------------------------------
// Modelos

export type Variante = "normal" | "plus" | "pro" | "pro_max" | "mini" | "outro"
export const NOMES_VARIANTE: Record<Variante, string> = { normal: "", plus: "Plus", pro: "Pro", pro_max: "Pro Max", mini: "mini", outro: "" }
const ORDEM_VARIANTE: Variante[] = ["normal", "plus", "pro", "pro_max", "mini", "outro"]

export type Modelo = {
  id: number
  linha: number
  variante: Variante
  armazenamento: number
  preco_venda: number | null
  custo_min: number | null
  custo_max: number | null
  giro_dias: number | null
  observacao: string | null
  ativo: boolean
}

export type ChaveModelo = Pick<Modelo, "linha" | "variante" | "armazenamento">

export function nomeModelo(m: Pick<Modelo, "linha" | "variante">, comGb?: number) {
  const v = NOMES_VARIANTE[m.variante]
  return `iPhone ${m.linha}${v ? ` ${v}` : ""}${comGb ? ` ${comGb}GB` : ""}`
}
export const nomeCompleto = (m: ChaveModelo) => nomeModelo(m, m.armazenamento)
export const chaveDe = (m: ChaveModelo) => `${m.linha}|${m.variante}|${m.armazenamento}`

export function ordenarModelos<T extends ChaveModelo>(lista: T[]) {
  return [...lista].sort((a, b) => a.linha - b.linha || ORDEM_VARIANTE.indexOf(a.variante) - ORDEM_VARIANTE.indexOf(b.variante) || a.armazenamento - b.armazenamento)
}

/**
 * Lê o modelo do nome do produto ("Iphone 13 Pro Max 128GB 87% RS" → 13, pro_max, 128).
 * Sem o armazenamento no nome, volta armazenamento 0 (casa com qualquer um da linha/variante).
 */
export function identificarModelo(texto: string | null | undefined): ChaveModelo | null {
  if (!texto) return null
  const t = texto.toLowerCase().replace(/\s+/g, " ")
  const m = /iphone ?(\d{1,2})\b ?(pro ?max|promax|pro|plus|mini|max)?/.exec(t)
  if (!m) return null
  const linha = Number(m[1])
  const v = (m[2] ?? "").replace(/\s/g, "")
  const variante: Variante = v === "promax" || v === "max" ? "pro_max" : v === "pro" ? "pro" : v === "plus" ? "plus" : v === "mini" ? "mini" : "normal"
  const gb = /(\d{2,4}) ?(gb|g\b)/.exec(t.slice(m.index + m[0].length)) ?? /\b(64|128|256|512)\b/.exec(t.slice(m.index + m[0].length))
  const armazenamento = gb ? Number(gb[1]) : 0
  return { linha, variante, armazenamento: armazenamento === 1 ? 1024 : armazenamento }
}

export const mesmoModelo = (a: ChaveModelo, b: ChaveModelo) =>
  a.linha === b.linha && a.variante === b.variante && (a.armazenamento === b.armazenamento || !a.armazenamento || !b.armazenamento)

export type Historico = {
  vendidos: number
  vendaMedia: number | null
  custoMedio: number | null
  lucroMedio: number | null
  /** Média de dias entre a compra e a venda */
  diasMedios: number | null
  /** No estoque agora */
  emEstoque: number
  ultimaVenda: string | null
}

const media = (l: number[]) => (l.length ? r2(l.reduce((a, b) => a + b, 0) / l.length) : null)
const dias = (de: string, ate: string) => Math.max(0, Math.round((Date.parse(ate.slice(0, 10)) - Date.parse(de.slice(0, 10))) / 864e5))

/** O que o histórico do Brick diz de um modelo: preço médio de venda e de compra, giro e estoque */
export function historicoDoModelo(produtos: Pick<ProdutoCompleto, "produto" | "status" | "custo_total" | "preco_venda_final" | "dtcompra" | "data_venda">[], m: ChaveModelo): Historico {
  const doModelo = produtos.filter((p) => {
    const x = identificarModelo(p.produto)
    return !!x && mesmoModelo(x, m)
  })
  const vendidos = doModelo.filter((p) => p.status === "vendido" && p.data_venda)
  const comDias = vendidos.filter((p) => p.dtcompra)
  return {
    vendidos: vendidos.length,
    vendaMedia: media(vendidos.filter((p) => Number(p.preco_venda_final) > 0).map((p) => Number(p.preco_venda_final))),
    custoMedio: media(doModelo.filter((p) => Number(p.custo_total) > 0).map((p) => Number(p.custo_total))),
    lucroMedio: media(vendidos.filter((p) => Number(p.preco_venda_final) > 0 && Number(p.custo_total) > 0).map((p) => Number(p.preco_venda_final) - Number(p.custo_total))),
    diasMedios: comDias.length ? Math.round(comDias.reduce((a, p) => a + dias(p.dtcompra!, p.data_venda!), 0) / comDias.length) : null,
    emEstoque: doModelo.filter((p) => p.status === "disponivel" || p.status === "reservado" || p.status === "em_consignacao").length,
    ultimaVenda: vendidos.map((p) => p.data_venda!.slice(0, 10)).sort().at(-1) ?? null,
  }
}

/** Giro usado nas contas: o do modelo, senão o do histórico, senão 15 dias */
export const GIRO_PADRAO = 15
export function giroDe(m: Pick<Modelo, "giro_dias"> | null, h: Pick<Historico, "diasMedios"> | null) {
  return m?.giro_dias ?? h?.diasMedios ?? GIRO_PADRAO
}

// ---------------------------------------------------------------------------
// Venda simples (com adicionais e taxa)

export type ItemAdicional = { nome: string; preco: number; custo: number }
export type EntradaVenda = { custo: number; gastos: number; preco: number; taxaPct: number; adicionais: ItemAdicional[] }

export function calcularVenda(e: EntradaVenda) {
  const receitaAparelho = e.preco
  const receitaAdicionais = e.adicionais.reduce((a, x) => a + x.preco, 0)
  const custoAdicionais = e.adicionais.reduce((a, x) => a + x.custo, 0)
  const receita = receitaAparelho + receitaAdicionais
  const taxa = r2((receita * e.taxaPct) / 100)
  const custoTotal = e.custo + e.gastos + custoAdicionais + taxa
  const lucro = r2(receita - custoTotal)
  return {
    receita: r2(receita),
    taxa,
    custoTotal: r2(custoTotal),
    lucroAparelho: r2(receitaAparelho - e.custo - e.gastos),
    lucroAdicionais: r2(receitaAdicionais - custoAdicionais),
    lucro,
    margem: receita > 0 ? r2((lucro / receita) * 100) : 0,
    /** Retorno sobre o que foi gasto */
    retorno: custoTotal > 0 ? r2((lucro / custoTotal) * 100) : 0,
  }
}

// ---------------------------------------------------------------------------
// Troca

export type EntradaTroca = {
  /** Meu aparelho: custo e preço na troca */
  meuCusto: number
  meuPreco: number
  /** Se não fizer a troca, por quanto vendo o meu (em geral o mesmo preço) */
  precoSemTroca: number
  /** Aparelho que entra: valor que dou por ele (o custo dele para mim) */
  entradaValor: number
  /** Gastos para deixar o aparelho que entra pronto (tela, bateria...) */
  entradaGastos: number
  /** Por quanto pretendo vender o aparelho que entra */
  entradaRevenda: number
  /**
   * O que o cliente dá de volta em dinheiro, quando combinado direto (ex.: "dou 1.000 + o meu").
   * Sem ele, a volta é o preço na troca − o valor do aparelho que entra.
   */
  volta?: number | null
}

/** Lucro de um cenário, separado no que ganho com o meu aparelho e com o que entra */
export type Cenario = { lucro: number; diferenca: number; lucroMeu: number; lucroEntrada: number }

export function calcularTroca(e: EntradaTroca) {
  const semTroca = r2(e.precoSemTroca - e.meuCusto)
  /** O que o cliente paga em dinheiro na troca */
  const volta = r2(e.volta ?? e.meuPreco - e.entradaValor)
  /** Por quanto o meu aparelho sai de fato: a volta + o valor que dou no aparelho que entra */
  const precoMeu = r2(volta + e.entradaValor)
  /** Desconto (+) ou ágio (−) em relação ao preço que pedi na troca, quando a volta foi combinada à parte */
  const descontoNoMeu = r2(e.meuPreco - precoMeu)
  /** Lucro só no meu aparelho, vendido por `precoMeu` */
  const lucroMeu = r2(precoMeu - e.meuCusto)
  /** Dinheiro que entra na hora menos o custo do meu aparelho (negativo = dinheiro preso no aparelho que entrou) */
  const caixaNaHora = r2(volta - e.meuCusto - e.entradaGastos)
  const cenario = (revendaEntrada: number): Cenario => {
    const lucroEntrada = r2(revendaEntrada - e.entradaValor - e.entradaGastos)
    const lucro = r2(lucroMeu + lucroEntrada)
    return { lucro, diferenca: r2(lucro - semTroca), lucroMeu, lucroEntrada }
  }
  const otimista = cenario(e.entradaRevenda)
  // Conservador: o aparelho que entra só sai pelo valor que dei nele (os gastos com ele se perdem)
  const conservador = cenario(e.entradaValor)
  // Por quanto o aparelho que entra precisa sair para a troca empatar com vender sem troca
  const empate = r2(e.precoSemTroca - volta + e.entradaGastos)
  const lucroEntrada = otimista.lucroEntrada
  /** Desconto que dei no meu aparelho por fazer a troca (o meu preço na troca acima do sem troca é ágio) */
  const agioNoMeu = r2(precoMeu - e.precoSemTroca)
  // Volta mínima para a troca empatar com vender sem troca (no esperado e no conservador)
  const voltaMinima = r2(e.precoSemTroca - e.entradaRevenda + e.entradaGastos)
  const voltaSegura = r2(e.precoSemTroca - e.entradaValor + e.entradaGastos)
  // vale: não perde nem no pior caso e ganha no esperado; empata: dá no mesmo; so-otimista: só compensa se revender bem
  const naoPerde = conservador.diferenca >= -0.005
  const ganha = otimista.diferenca > 0.005
  const veredito: "vale" | "empata" | "nao-vale" | "so-otimista" = naoPerde && ganha ? "vale" : naoPerde ? "empata" : ganha ? "so-otimista" : "nao-vale"
  return { semTroca, volta, precoMeu, descontoNoMeu, lucroMeu, caixaNaHora, otimista, conservador, empate, lucroEntrada, agioNoMeu, voltaMinima, voltaSegura, veredito }
}

// ---------------------------------------------------------------------------
// Comparar compras (ex.: um 14 Pro × dois 12)

export type OpcaoCompra = { nome: string; qtd: number; custo: number; venda: number; giro: number }

export function avaliarCompra(o: OpcaoCompra) {
  const capital = r2(o.qtd * o.custo)
  const lucro = r2(o.qtd * (o.venda - o.custo))
  const giro = Math.max(1, o.giro)
  return {
    capital,
    lucro,
    lucroUnidade: r2(o.venda - o.custo),
    margem: o.venda > 0 ? r2(((o.venda - o.custo) / o.venda) * 100) : 0,
    /** Lucro ÷ capital no ciclo */
    retorno: capital > 0 ? r2((lucro / capital) * 100) : 0,
    /** Retorno em 30 dias, girando o capital no ritmo de venda do modelo */
    retornoMes: capital > 0 ? r2((lucro / capital) * (30 / giro) * 100) : 0,
    /** Lucro em 30 dias com esse capital girando */
    lucroMes: r2(lucro * (30 / giro)),
    lucroDia: r2(lucro / giro),
  }
}

export function compararCompras(a: OpcaoCompra, b: OpcaoCompra) {
  const ra = avaliarCompra(a)
  const rb = avaliarCompra(b)
  const melhor: "a" | "b" | "empate" = Math.abs(ra.lucroMes - rb.lucroMes) < 0.5 ? "empate" : ra.lucroMes > rb.lucroMes ? "a" : "b"
  return { a: ra, b: rb, melhor, difCapital: r2(ra.capital - rb.capital), difLucro: r2(ra.lucro - rb.lucro), difLucroMes: r2(ra.lucroMes - rb.lucroMes) }
}

// ---------------------------------------------------------------------------
// Banco

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

export function useModelos() {
  return useQuery({
    queryKey: ["brick", "modelos"],
    // "Tabela ainda não existe" (null) não fica guardado: depois de rodar a migração já aparece
    staleTime: (q) => (q.state.data === null ? 0 : 5 * 60 * 1000),
    refetchOnMount: (q) => (q.state.data === null ? "always" : true),
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_modelos").select("*").limit(1000)
      if (r.error) {
        if (tabelaAusente(r.error.message)) return null
        throw new Error(r.error.message)
      }
      return ordenarModelos(
        (r.data as Modelo[]).map((m) => ({ ...m, preco_venda: num(m.preco_venda), custo_min: num(m.custo_min), custo_max: num(m.custo_max), giro_dias: num(m.giro_dias) })),
      )
    },
  })
}

export function useSalvarModelo() {
  const qc = useQueryClient()
  return async (m: Partial<Modelo> & ChaveModelo) => {
    const { id, ...dados } = m
    const r = id ? await db().from("brick_modelos").update({ ...dados, atualizado_em: new Date().toISOString() }).eq("id", id) : await db().from("brick_modelos").insert(dados)
    if (r.error) throw new Error(/duplicate|unique/i.test(r.error.message) ? "Esse modelo já está cadastrado" : r.error.message)
    await qc.invalidateQueries({ queryKey: ["brick", "modelos"] })
  }
}

export function useExcluirModelo() {
  const qc = useQueryClient()
  return async (id: number) => {
    const r = await db().from("brick_modelos").delete().eq("id", id)
    if (r.error) throw new Error(r.error.message)
    await qc.invalidateQueries({ queryKey: ["brick", "modelos"] })
  }
}

/** Custo e preço de um aparelho do estoque (para preencher a calculadora) */
export function valoresDoProduto(p: ProdutoCompleto) {
  const t = totaisDaVenda(p)
  return { custo: r2(Number(p.custo_total) || t.custoTotal), preco: r2(Number(p.preco_venda) || 0) }
}

// ---------------------------------------------------------------------------
// Decrementadores: descontos no valor de compra pelo estado do aparelho (tela trocada, bateria...)

export type Decrementador = { id: number; nome: string; valor: number; ordem: number; ativo: boolean }
/** Decremento marcado numa simulação: o valor pode ser ajustado (o padrão fica guardado) */
export type DecrementoMarcado = { id: number | null; nome: string; valor: number | null }

export const somaDecrementos = (l: DecrementoMarcado[]) => r2(l.reduce((a, d) => a + (d.valor ?? 0), 0))

export function useDecrementadores() {
  return useQuery({
    queryKey: ["brick", "decrementadores"],
    // "Tabela ainda não existe" (null) não fica guardado: depois de rodar a migração já aparece
    staleTime: (q) => (q.state.data === null ? 0 : 5 * 60 * 1000),
    refetchOnMount: (q) => (q.state.data === null ? "always" : true),
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_decrementadores").select("*").order("ordem").order("nome").limit(200)
      if (r.error) {
        if (tabelaAusente(r.error.message)) return null
        throw new Error(r.error.message)
      }
      return (r.data as Decrementador[]).map((d) => ({ ...d, valor: Number(d.valor) }))
    },
  })
}

export function useSalvarDecrementador() {
  const qc = useQueryClient()
  return async (d: Partial<Decrementador> & { nome: string; valor: number }) => {
    const { id, ...dados } = d
    const r = id ? await db().from("brick_decrementadores").update({ ...dados, atualizado_em: new Date().toISOString() }).eq("id", id) : await db().from("brick_decrementadores").insert(dados)
    if (r.error) throw new Error(/duplicate|unique/i.test(r.error.message) ? "Já existe um decrementador com esse nome" : r.error.message)
    await qc.invalidateQueries({ queryKey: ["brick", "decrementadores"] })
  }
}

export function useExcluirDecrementador() {
  const qc = useQueryClient()
  return async (id: number) => {
    const r = await db().from("brick_decrementadores").delete().eq("id", id)
    if (r.error) throw new Error(r.error.message)
    await qc.invalidateQueries({ queryKey: ["brick", "decrementadores"] })
  }
}

// ---------------------------------------------------------------------------
// Simulações salvas e o aviso de preço padrão alterado

/**
 * De onde veio um valor do formulário: um campo do modelo (preço de venda, compra máxima...) ou o
 * valor de um decrementador, e quanto ele valia quando foi usado. Some quando o valor é editado à mão.
 */
export type Vinculo = { fonte: "modelo"; id: number; campo: "preco_venda" | "custo_min" | "custo_max" | "giro_dias"; valor: number | null } | { fonte: "decrementador"; id: number; valor: number | null }
export type Vinculos = Record<string, Vinculo>

export type Simulacao = { id: number; nome: string; tipo: "troca" | "venda" | "comparar"; dados: Record<string, unknown>; vinculos: Vinculos; criado_em: string; atualizado_em: string }

export const NOMES_CAMPO_MODELO: Record<string, string> = { preco_venda: "preço de venda", custo_min: "compra ideal", custo_max: "compra máxima", giro_dias: "dias para vender" }

/** Valor atual do cadastro para um vínculo (undefined: o modelo/decrementador não existe mais) */
export function valorAtual(v: Vinculo, modelos: Modelo[], decrementadores: Decrementador[]): number | null | undefined {
  if (v.fonte === "modelo") {
    const m = modelos.find((x) => x.id === v.id)
    return m ? m[v.campo] : undefined
  }
  const d = decrementadores.find((x) => x.id === v.id)
  return d ? d.valor : undefined
}

export type Mudanca = { chave: string; fonte: string; antes: number | null; depois: number | null }

/** O que mudou no cadastro desde que a simulação foi salva (só os valores que vieram do padrão) */
export function mudancasDePadrao(vinculos: Vinculos, modelos: Modelo[], decrementadores: Decrementador[]): Mudanca[] {
  const lista: Mudanca[] = []
  for (const [chave, v] of Object.entries(vinculos)) {
    const atual = valorAtual(v, modelos, decrementadores)
    if (atual === undefined) continue
    if ((atual ?? null) === (v.valor ?? null) || (atual != null && v.valor != null && Math.abs(atual - v.valor) < 0.005)) continue
    let fonte: string
    if (v.fonte === "modelo") {
      const m = modelos.find((x) => x.id === v.id)!
      fonte = `${nomeCompleto(m)} · ${NOMES_CAMPO_MODELO[v.campo]}`
    } else fonte = `Decrementador · ${decrementadores.find((x) => x.id === v.id)!.nome}`
    lista.push({ chave, fonte, antes: v.valor, depois: atual })
  }
  return lista
}

export function useSimulacoes(tipo: Simulacao["tipo"]) {
  return useQuery({
    queryKey: ["brick", "simulacoes", tipo],
    // "Tabela ainda não existe" (null) não fica guardado: depois de rodar a migração já aparece
    staleTime: (q) => (q.state.data === null ? 0 : 5 * 60 * 1000),
    refetchOnMount: (q) => (q.state.data === null ? "always" : true),
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_simulacoes").select("*").eq("tipo", tipo).order("atualizado_em", { ascending: false }).limit(200)
      if (r.error) {
        if (tabelaAusente(r.error.message)) return null
        throw new Error(r.error.message)
      }
      return r.data as Simulacao[]
    },
  })
}

export function useSalvarSimulacao() {
  const qc = useQueryClient()
  return async (s: { id?: number | null; nome: string; tipo: Simulacao["tipo"]; dados: Record<string, unknown>; vinculos: Vinculos }) => {
    const { id, ...dados } = s
    const r = id
      ? await db().from("brick_simulacoes").update({ ...dados, atualizado_em: new Date().toISOString() }).eq("id", id).select("*").single()
      : await db().from("brick_simulacoes").insert(dados).select("*").single()
    if (r.error) throw new Error(tabelaAusente(r.error.message) ? "Falta rodar a migração 20261213000200 no Supabase" : r.error.message)
    await qc.invalidateQueries({ queryKey: ["brick", "simulacoes"] })
    return r.data as Simulacao
  }
}

export function useExcluirSimulacao() {
  const qc = useQueryClient()
  return async (id: number) => {
    const r = await db().from("brick_simulacoes").delete().eq("id", id)
    if (r.error) throw new Error(r.error.message)
    await qc.invalidateQueries({ queryKey: ["brick", "simulacoes"] })
  }
}
