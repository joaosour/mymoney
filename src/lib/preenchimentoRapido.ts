// Preenchimento inteligente da adição rápida: pela descrição (ou pela categoria) puxa tipo, conta,
// cartão, pessoal/empresa e categoria do último lançamento parecido; sem histórico, valem as
// últimas opções usadas no formulário. O tipo, sem nada que diga o contrário, é sempre despesa.
import { chaveNome } from "@/lib/categorias"
import { gravarPreferencia } from "@/lib/preferencias"
import { sugerirCategorias, type CategoriaBase } from "@/lib/sugestaoCategoria"
import type { Entidade } from "@/lib/tipos"

type Modo = "conta" | "cartao"

/** Um lançamento já feito (a lista vem do mais recente para o mais antigo) */
export type LancamentoFeito = {
  texto: string
  categoria_id: string | null
  receita: boolean
  data: string
  valor: number
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade
  /** Troca/empréstimo: não serve de modelo */
  troca: boolean
}

/** Últimas opções usadas no formulário (ficam nas preferências) */
export type UltimasOpcoes = {
  conta_id?: string | null
  cartao_id?: string | null
  /** Pessoal ou empresa, por conta/cartão */
  entidades?: Record<string, Entidade>
}

/** Campos que se preenchem sozinhos enquanto você não escolhe */
export const CAMPOS_AUTOMATICOS = ["tipo", "categoria_id", "conta_id", "cartao_id", "entidade"] as const
export type CampoAutomatico = (typeof CAMPOS_AUTOMATICOS)[number]

type Valores = {
  descricao: string
  tipo: "despesa" | "receita"
  categoria_id: string | null
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade | null
}

export type Preenchimento = {
  valores: Omit<Valores, "descricao">
  /** Lançamento que serviu de modelo (null = últimas opções usadas) */
  modelo: LancamentoFeito | null
  /** O modelo tem a mesma descrição (senão, é só a mesma categoria) */
  mesmaDescricao: boolean
  /** Último lançamento com esta descrição foi no outro modo (conta ↔ cartão) */
  noOutroModo: LancamentoFeito | null
}

/** Só preenche sozinho uma categoria "adivinhada" quando ela ganha com folga */
const PONTOS_SEGUROS = 9

export function preencher({
  form,
  escolhidos,
  modo,
  historico,
  categorias,
  contas,
  cartoes,
  contaInicial,
  ultimas,
  hoje,
}: {
  form: Valores
  /** Campos que você escolheu: não mudam */
  escolhidos: readonly CampoAutomatico[]
  modo: Modo
  historico: LancamentoFeito[]
  categorias: CategoriaBase[]
  contas: { id: string; entidade_padrao?: Entidade | null }[]
  cartoes: { id: string }[]
  /** Conta de quem ainda não usou o formulário */
  contaInicial: string | null
  ultimas: UltimasOpcoes
  hoje: string
}): Preenchimento {
  const fixo = (c: CampoAutomatico) => escolhidos.includes(c)
  const existeConta = (id?: string | null) => !!id && contas.some((c) => c.id === id)
  const existeCartao = (id?: string | null) => !!id && cartoes.some((c) => c.id === id)
  const categoria = (id: string | null) => categorias.find((c) => c.id === id && c.ativa)

  // Parcelas e previstos futuros não são "o último lançamento"
  const feitos = historico.filter((t) => !t.troca && t.data <= hoje)
  const deste = feitos.filter((t) => (modo === "conta" ? existeConta(t.conta_id) : existeCartao(t.cartao_id)))
  const q = chaveNome(form.descricao)
  const igual = (t: LancamentoFeito) => q.length >= 2 && chaveNome(t.texto) === q
  const ultimoIgual = deste.find(igual) ?? null

  // Categoria que a descrição indica: a do último igual ou, sem ele, uma sugestão com folga
  let sugerida = categoria(ultimoIgual?.categoria_id ?? null)
  if (!ultimoIgual && q.length >= 3) {
    const [a, b] = sugerirCategorias(
      form.descricao,
      feitos.flatMap((t) => (t.categoria_id ? [{ texto: t.texto, categoria_id: t.categoria_id, receita: t.receita, data: t.data }] : [])),
      categorias.filter((c) => modo === "conta" || c.tipo === "despesa"),
      { limite: 2, hoje },
    )
    if (a && a.pontos >= PONTOS_SEGUROS && (!b || a.pontos >= b.pontos * 1.3)) sugerida = categoria(a.id)
  }

  const tipo = fixo("tipo") ? form.tipo : ultimoIgual ? (ultimoIgual.receita ? "receita" : "despesa") : (sugerida?.tipo ?? "despesa")
  // Tipo trocado à mão: a categoria sugerida do outro tipo não serve mais
  const categoriaServe = sugerida && (modo === "cartao" || sugerida.tipo === tipo)
  const categoria_id = fixo("categoria_id") ? form.categoria_id : categoriaServe ? sugerida!.id : null

  // De quem copiar conta/cartão e origem. Categoria diferente da do último igual: ela manda
  const daCategoria = categoria_id ? (deste.find((t) => t.categoria_id === categoria_id && igual(t)) ?? deste.find((t) => t.categoria_id === categoria_id)) : undefined
  const modelo = (ultimoIgual && (!categoria_id || ultimoIgual.categoria_id === categoria_id) ? ultimoIgual : (daCategoria ?? ultimoIgual)) ?? null

  const contaBase = existeConta(ultimas.conta_id) ? ultimas.conta_id! : contaInicial
  const cartaoBase = existeCartao(ultimas.cartao_id) ? ultimas.cartao_id! : (cartoes[0]?.id ?? null)
  const conta_id = (fixo("conta_id") ? form.conta_id : modo === "conta" ? modelo?.conta_id : null) ?? contaBase
  const cartao_id = (fixo("cartao_id") ? form.cartao_id : modo === "cartao" ? modelo?.cartao_id : null) ?? cartaoBase

  // Pessoal/empresa só vem do modelo se for no mesmo banco; em outro, vale o último uso dele
  const onde = modo === "conta" ? conta_id : cartao_id
  const doModelo = modelo && (modo === "conta" ? modelo.conta_id : modelo.cartao_id) === onde ? modelo.entidade : null
  const padraoDaConta = modo === "conta" ? contas.find((c) => c.id === conta_id)?.entidade_padrao : null
  const entidade = (fixo("entidade") ? form.entidade : null) ?? doModelo ?? (onde ? ultimas.entidades?.[onde] : null) ?? padraoDaConta ?? "pessoal"

  const ultimoDeTodos = feitos.find((t) => igual(t) && (existeConta(t.conta_id) || existeCartao(t.cartao_id)))
  const noOutroModo = ultimoDeTodos && (modo === "conta" ? !existeConta(ultimoDeTodos.conta_id) : !existeCartao(ultimoDeTodos.cartao_id)) ? ultimoDeTodos : null

  return { valores: { tipo, categoria_id, conta_id, cartao_id, entidade }, modelo, mesmaDescricao: !!modelo && igual(modelo), noOutroModo }
}

// ---------- Últimas opções usadas ----------
export const CHAVE_ULTIMAS = "mymoney:rapido-ultimas"

/** `cartaoAntigo`: o último cartão era guardado sozinho, em outra chave */
export function lerUltimas(texto: string | null, cartaoAntigo: string | null = null): UltimasOpcoes {
  try {
    const u = JSON.parse(texto ?? "null") as UltimasOpcoes | null
    if (u && typeof u === "object" && !Array.isArray(u)) return { ...u, cartao_id: u.cartao_id ?? cartaoAntigo }
  } catch {
    /* valor estragado: começa de novo */
  }
  return { cartao_id: cartaoAntigo }
}

export function comUltimas(u: UltimasOpcoes, modo: Modo, usado: { conta_id: string | null; cartao_id: string | null; entidade: Entidade | null }): UltimasOpcoes {
  const onde = modo === "conta" ? usado.conta_id : usado.cartao_id
  if (!onde) return u
  return {
    ...u,
    [modo === "conta" ? "conta_id" : "cartao_id"]: onde,
    entidades: usado.entidade ? { ...u.entidades, [onde]: usado.entidade } : u.entidades,
  }
}

/** Onde ficava só o último cartão, antes das últimas opções completas */
const ULTIMO_CARTAO = "mymoney:rapido-cartao"
export function ultimasSalvas(): UltimasOpcoes {
  try {
    return lerUltimas(localStorage.getItem(CHAVE_ULTIMAS), localStorage.getItem(ULTIMO_CARTAO))
  } catch {
    return {}
  }
}

/** Salvou por outro formulário: o próximo lançamento também começa com essas opções */
export function lembrarUltimas(modo: Modo, usado: Parameters<typeof comUltimas>[2]) {
  gravarPreferencia(CHAVE_ULTIMAS, JSON.stringify(comUltimas(ultimasSalvas(), modo, usado)))
}
