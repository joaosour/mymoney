// Orçamento pessoal: só as despesas pessoais (cartão pela data da compra, débito, Pix, boleto), cada
// uma com um TIPO e um NÍVEL.
// - Tipo: fixo (todo mês, valor quase igual), comum (todo mês, valor varia) ou eventual (de vez em
//   quando). Fixo + comum = o previsível, que é comparado com o limite de cada categoria. O eventual
//   tem uma cota própria no mês (um "fundo" para o que não é todo mês), para não estourar o previsível.
// - Nível: A essencial, B importante, C desejável, D dispensável. Cada nível tem um máximo em % da
//   renda (padrão 50/15/10/5, sobrando 20% para guardar), para mostrar quando o C e o D estão pesando demais.
// O tipo e o nível vêm da categoria (configurado, ou sugerido pelo nome), e dá para trocar num gasto só.
// Categorias da empresa (Brick, iPhone...) e de movimentação (troca, empréstimo) ficam fora.

export type TipoGasto = "fixo" | "comum" | "eventual"
export type NivelGasto = "A" | "B" | "C" | "D"
export const TIPOS_GASTO: TipoGasto[] = ["fixo", "comum", "eventual"]
export const NIVEIS_GASTO: NivelGasto[] = ["A", "B", "C", "D"]

export const TIPOS: Record<TipoGasto, { nome: string; desc: string }> = {
  fixo: { nome: "Fixo", desc: "Todo mês, valor quase igual (aluguel, internet, assinaturas)" },
  comum: { nome: "Comum", desc: "Todo mês, valor varia (mercado, gasolina, delivery)" },
  eventual: { nome: "Eventual", desc: "De vez em quando (bateria e lavagem da moto, presente, roupa)" },
}

export const NIVEIS: Record<NivelGasto, { nome: string; desc: string; max: number }> = {
  A: { nome: "Essencial", desc: "Indispensável: casa, comida, contas, saúde, se locomover", max: 50 },
  B: { nome: "Importante", desc: "Não dá para cortar, mas dá para ajustar", max: 15 },
  C: { nome: "Desejável", desc: "Conforto, oportunidade do momento", max: 10 },
  D: { nome: "Dispensável", desc: "Dava para ter esperado ou não comprado", max: 5 },
}

/** O que a categoria é no orçamento; `fora` = não entra (empresa, troca, empréstimo...) */
export type ClasseCategoria = { tipo?: TipoGasto; nivel?: NivelGasto; fora?: boolean }

export type ConfigOrcamento = {
  /** Limite do previsível (fixo + comum) por categoria (mãe ou sub), todo mês */
  padrao: Record<string, number>
  /** Ajuste de um mês ("2026-12") por categoria */
  meses: Record<string, Record<string, number>>
  /** Tipo, nível e "fora" de cada categoria (mãe ou sub) */
  categorias?: Record<string, ClasseCategoria>
  /** Renda pessoal planejada no mês (vazio = o que entrou no mês) */
  renda?: number | null
  /** Cota do mês para os gastos eventuais */
  eventuais?: number
  /** Máximo de cada nível em % da renda */
  maxNivel?: Partial<Record<NivelGasto, number>>
  /** Cópia já resolvida de todas as categorias (o aviso do servidor lê daqui) */
  resolvidas?: Record<string, Required<ClasseCategoria>>
  /** Como ordenar a lista da tela (categorias, subcategorias e gastos) */
  ordem?: Partial<OrdemOrcamento>
  /** Categorias (mãe ou sub) cujo limite entra na projeção: só o que ainda falta gastar no mês */
  reservas?: Record<string, ReservaCfg>
}

/** Reserva na projeção: em que dia do mês e de qual conta o que falta do limite sai */
export type ReservaCfg = { dia: number; contaId: string | null }

export type OrdemCategorias = "valor" | "nome" | "data" | "limite" | "atingido"
export type OrdemLista = "valor" | "nome" | "data"
export type OrdemOrcamento = { categorias: OrdemCategorias; subs: OrdemLista; itens: OrdemLista }
export const ORDEM_PADRAO: OrdemOrcamento = { categorias: "valor", subs: "valor", itens: "valor" }
export const NOMES_ORDEM: Record<OrdemCategorias, string> = { valor: "Valor gasto", nome: "Nome", data: "Mais recente", limite: "Limite", atingido: "% do limite" }

/** "E se eu cortasse...": níveis, tipos ou gastos (pelo id) que saem da conta */
export type Simulacao = { niveis?: NivelGasto[]; tipos?: TipoGasto[]; ids?: string[] }
export const ORCAMENTO_PADRAO: ConfigOrcamento = { padrao: {}, meses: {} }

export function valorDoOrcamento(cfg: ConfigOrcamento, mes: string, categoriaId: string) {
  const doMes = cfg.meses?.[mes.slice(0, 7)]
  return doMes && categoriaId in doMes ? doMes[categoriaId] : (cfg.padrao?.[categoriaId] ?? 0)
}

const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()

/** Sugestões pelo nome (a primeira que bate vale) */
const REGRAS: [RegExp, ClasseCategoria][] = [
  [/brick|empresa|iphone|troca|emprestimo|movimentacao|pagamento (de )?fatura|estorno|rendimento|transferencia|investimento/, { fora: true }],
  [/manutencao|conserto|reparo|peca|bateria|pneu|revisao|lavagem|oficina|mecanic|(moto|carro).*cuidado/, { tipo: "eventual", nivel: "B" }],
  [/assinatura|streaming|academia|clube/, { tipo: "fixo", nivel: "B" }],
  [/aluguel|condominio|energia|\bluz\b|agua|internet|telefone|celular|seguro|escola|faculdade|mensalidade|financiamento|consorcio|plano de saude/, { tipo: "fixo", nivel: "A" }],
  [/saude|medic|consulta|exame|dentista|hospital/, { tipo: "eventual", nivel: "A" }],
  [/presente|doacao|oferta|viagem|passagem|lazer|vestuario|roupa|calcado|compras|eletronic|adereco|decoracao|acessorio|hobby/, { tipo: "eventual", nivel: "C" }],
  [/delivery|ifood|alimentacao fora|restaurante|lanche|lanchonete|\bbar\b|cafe|sorvete|doce/, { tipo: "comum", nivel: "C" }],
  [/farmacia|remedio|mercado|feira|acougue|padaria|frutaria|hortifruti|\bgas\b|combustivel|gasolina|transporte|onibus|uber|99|alimentacao|moradia|casa|educacao/, { tipo: "comum", nivel: "A" }],
  [/cuidados|beleza|cabelo|barbearia|servicos|pets?\b|imposto|taxa/, { tipo: "comum", nivel: "B" }],
]

export function sugestaoPeloNome(nome: string): ClasseCategoria {
  const n = normal(nome)
  return REGRAS.find(([r]) => r.test(n))?.[1] ?? {}
}

type Cat = { id: string; nome: string; categoria_pai_id: string | null }

export type ClasseResolvida = { tipo: TipoGasto; nivel: NivelGasto; fora: boolean; configurada: boolean }

/**
 * Tipo, nível e "fora" de uma categoria: o configurado nela, a sugestão pelo nome dela, o configurado
 * na mãe e a sugestão pelo nome da mãe, nessa ordem ("Moto Manutenção" fica eventual mesmo com
 * Transporte comum). O "fora" da mãe vale para as filhas.
 */
export function classeDaCategoria(id: string | null, cats: Map<string, Cat>, cfg: Record<string, ClasseCategoria> | undefined): ClasseResolvida {
  const c = id ? cats.get(id) : undefined
  if (!c) return { tipo: "comum", nivel: "B", fora: false, configurada: false }
  const mae = c.categoria_pai_id ? cats.get(c.categoria_pai_id) : undefined
  const propria = cfg?.[c.id]
  const daMae = mae ? cfg?.[mae.id] : undefined
  const sug = sugestaoPeloNome(c.nome)
  const sugMae = mae ? sugestaoPeloNome(mae.nome) : {}
  const camadas = [propria, sug, daMae, sugMae]
  return {
    tipo: camadas.find((x) => x?.tipo)?.tipo ?? "comum",
    nivel: camadas.find((x) => x?.nivel)?.nivel ?? "B",
    fora: propria?.fora ?? daMae?.fora ?? sug.fora ?? sugMae.fora ?? false,
    configurada: !!(propria?.tipo || propria?.nivel),
  }
}

/**
 * Mês ("2026-12") em que o gasto pesa no orçamento: a data da compra; numa compra parcelada, cada
 * parcela no mês da fatura dela (sem a fatura, o mês da compra + as parcelas anteriores).
 */
export function mesDoGasto(t: { data: string; parcela_numero?: number | null; parcela_total?: number | null; fatura?: { competencia: string } | null }) {
  if ((t.parcela_total ?? 0) <= 1) return t.data.slice(0, 7)
  if (t.fatura?.competencia) return t.fatura.competencia.slice(0, 7)
  const [a, m] = t.data.split("-").map(Number)
  const n = a * 12 + (m - 1) + ((t.parcela_numero ?? 1) - 1)
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`
}

/** Pedaço de um gasto com outro nível (ou tipo/categoria): ex.: o refrigerante da compra do mês */
export type ParteOrc = { valor: number; nivel: NivelGasto; tipo?: TipoGasto | null; categoria_id?: string | null }

/** O que o formulário guarda; null = o da categoria */
export type EscolhaOrc = { tipo: TipoGasto | null; nivel: NivelGasto | null; partes: ParteOrc[] }
export const ESCOLHA_VAZIA: EscolhaOrc = { tipo: null, nivel: null, partes: [] }
export const escolhaVazia = (e: EscolhaOrc | null | undefined) => !e || (!e.tipo && !e.nivel && !e.partes.length)
/** Campos para gravar na transação (só quando há algo escolhido, para não mexer no resto) */
export const camposOrc = (e: EscolhaOrc | null | undefined, comPartes = true): { orc_tipo?: TipoGasto | null; orc_nivel?: NivelGasto | null; orc_partes?: ParteOrc[] | null } =>
  escolhaVazia(e) ? {} : { orc_tipo: e!.tipo, orc_nivel: e!.nivel, orc_partes: comPartes && e!.partes.length ? e!.partes : null }
export const partesValidas = (e: EscolhaOrc, total: number) =>
  e.partes.every((p) => p.valor > 0) && e.partes.reduce((s, p) => s + p.valor, 0) <= total + 0.005

/** Um gasto pessoal do mês: valor = a minha parte (sem a dos outros), sempre positivo */
export type GastoOrc = {
  id: string
  valor: number
  estorno: boolean
  pendente: boolean
  categoria_id: string | null
  orc_tipo?: TipoGasto | null
  orc_nivel?: NivelGasto | null
  orc_partes?: ParteOrc[] | null
  etiquetas?: string[]
}

/**
 * Reparte um gasto nas partes dele: cada parte com o seu nível (e tipo/categoria, se tiver); o que
 * sobra fica com o tipo/nível do gasto. Partes que passam do valor são cortadas no que cabe.
 * Estorno não tem partes.
 */
export function partesDoGasto<G extends GastoOrc>(g: G): (G & { parte?: number })[] {
  if (g.estorno || !g.orc_partes?.length) return [g]
  const saida: (G & { parte?: number })[] = []
  let resto = g.valor
  g.orc_partes.forEach((p, i) => {
    const v = r2(Math.min(Math.max(0, Number(p.valor) || 0), resto))
    if (v <= 0) return
    resto = r2(resto - v)
    saida.push({ ...g, id: `${g.id}:${i}`, parte: i, valor: v, orc_nivel: p.nivel, orc_tipo: p.tipo ?? g.orc_tipo, categoria_id: p.categoria_id ?? g.categoria_id, orc_partes: null })
  })
  if (resto > 0.004) saida.unshift({ ...g, valor: resto, orc_partes: null })
  return saida
}

const r2 = (v: number) => Math.round(v * 100) / 100
const SEM = "__sem__"

/** Um gasto já com tipo e nível; `retirado` = fora da conta na simulação (aparece riscado) */
export type ItemOrcamento<G> = G & { tipo: TipoGasto; nivel: NivelGasto; retirado?: boolean }

/** Subcategoria dentro da linha (ou "Sem subcategoria": gastos direto na categoria mãe) */
export type SubOrcamento<G> = { id: string; nome: string; orcado: number; previsivel: number; eventual: number; total: number; itens: ItemOrcamento<G>[] }

export type LinhaOrcamento<G> = {
  id: string
  nome: string
  orcado: number
  /** Fixo + comum: o que conta no limite */
  previsivel: number
  previstoPendente: number
  eventual: number
  /** Previsível + eventual */
  total: number
  itens: ItemOrcamento<G>[]
  subs: SubOrcamento<G>[]
}

/** Id da sub "Sem subcategoria" de uma categoria mãe */
export const subDireta = (raiz: string) => `${raiz}:direto`

export function montarOrcamento<G extends GastoOrc>({
  gastos,
  categorias,
  cfg,
  mes,
  rendaRecebida,
  simular,
}: {
  gastos: G[]
  categorias: Cat[]
  cfg: ConfigOrcamento
  mes: string
  rendaRecebida: number
  simular?: Simulacao | null
}) {
  const cats = new Map(categorias.map((c) => [c.id, c]))
  const raizDe = (id: string | null) => {
    const c = id ? cats.get(id) : undefined
    if (!c) return SEM
    return c.categoria_pai_id && cats.has(c.categoria_pai_id) ? c.categoria_pai_id : c.id
  }
  const linhas = new Map<string, LinhaOrcamento<G>>()
  const linha = (id: string) => {
    let l = linhas.get(id)
    if (!l) {
      l = { id, nome: cats.get(id)?.nome ?? "Sem categoria", orcado: id === SEM ? 0 : valorDoOrcamento(cfg, mes, id), previsivel: 0, previstoPendente: 0, eventual: 0, total: 0, itens: [], subs: [] }
      linhas.set(id, l)
    }
    return l
  }
  const porTipo: Record<TipoGasto, number> = { fixo: 0, comum: 0, eventual: 0 }
  const porNivel: Record<NivelGasto, number> = { A: 0, B: 0, C: 0, D: 0 }
  const porEtiqueta = new Map<string, number>()
  let total = 0
  let fora = 0
  let retirado = 0
  let nRetirados = 0
  const tirar = (g: G, tipo: TipoGasto, nivel: NivelGasto) =>
    !!simular && (!!simular.niveis?.includes(nivel) || !!simular.tipos?.includes(tipo) || !!simular.ids?.includes(g.id))

  for (const g of gastos.flatMap((x) => partesDoGasto(x))) {
    const classe = classeDaCategoria(g.categoria_id, cats, cfg.categorias)
    const v = g.estorno ? -g.valor : g.valor
    if (classe.fora) {
      fora += v
      continue
    }
    const tipo = g.orc_tipo ?? classe.tipo
    const nivel = g.orc_nivel ?? classe.nivel
    if (tirar(g, tipo, nivel)) {
      // Fora da conta, mas continua na lista (riscado) para dar para voltar
      retirado += v
      nRetirados++
      linha(raizDe(g.categoria_id)).itens.push({ ...g, tipo, nivel, retirado: true })
      continue
    }
    total += v
    porTipo[tipo] += v
    porNivel[nivel] += v
    for (const e of g.etiquetas ?? []) porEtiqueta.set(e, (porEtiqueta.get(e) ?? 0) + v)
    const l = linha(raizDe(g.categoria_id))
    if (tipo === "eventual") l.eventual += v
    else {
      l.previsivel += v
      if (g.pendente) l.previstoPendente += v
    }
    l.itens.push({ ...g, tipo, nivel })
  }
  // Categorias (ou subs) com limite e sem gasto ainda também aparecem
  const comLimite = [...new Set([...Object.keys(cfg.padrao ?? {}), ...Object.keys(cfg.meses?.[mes.slice(0, 7)] ?? {})])].filter(
    (id) => cats.has(id) && valorDoOrcamento(cfg, mes, id) > 0 && !classeDaCategoria(id, cats, cfg.categorias).fora,
  )
  for (const id of comLimite) linha(raizDe(id))

  // Subcategorias de cada linha: a sub do gasto, ou "Sem subcategoria" quando é direto na mãe
  for (const l of linhas.values()) {
    const subs = new Map<string, SubOrcamento<G>>()
    for (const it of l.itens) {
      const c = it.categoria_id ? cats.get(it.categoria_id) : undefined
      const id = c && c.id !== l.id && c.categoria_pai_id === l.id ? c.id : subDireta(l.id)
      let s = subs.get(id)
      if (!s) {
        s = { id, nome: id === subDireta(l.id) ? "Sem subcategoria" : c!.nome, orcado: id === subDireta(l.id) ? 0 : valorDoOrcamento(cfg, mes, id), previsivel: 0, eventual: 0, total: 0, itens: [] }
        subs.set(id, s)
      }
      s.itens.push(it)
      if (it.retirado) continue
      const v = it.estorno ? -it.valor : it.valor
      if (it.tipo === "eventual") s.eventual += v
      else s.previsivel += v
    }
    // Subs com limite e sem gasto ainda
    for (const id of comLimite)
      if (id !== l.id && cats.get(id)?.categoria_pai_id === l.id && !subs.has(id))
        subs.set(id, { id, nome: cats.get(id)!.nome, orcado: valorDoOrcamento(cfg, mes, id), previsivel: 0, eventual: 0, total: 0, itens: [] })
    // Sem limite na mãe: o limite dela é a soma dos limites das subs
    if (!l.orcado) l.orcado = r2([...subs.values()].reduce((s, x) => s + x.orcado, 0))
    l.subs = [...subs.values()]
      .map((s) => ({ ...s, previsivel: r2(s.previsivel), eventual: r2(s.eventual), total: r2(s.previsivel + s.eventual) }))
      .sort((a, b) => b.total - a.total)
  }

  const lista = [...linhas.values()]
    .map((l) => ({ ...l, previsivel: r2(l.previsivel), previstoPendente: r2(l.previstoPendente), eventual: r2(l.eventual), total: r2(l.previsivel + l.eventual) }))
    .sort((a, b) => (b.orcado > 0 ? 1 : 0) - (a.orcado > 0 ? 1 : 0) || b.previsivel + b.eventual - (a.previsivel + a.eventual))

  const limites = r2(lista.reduce((s, l) => s + l.orcado, 0))
  const usadoComLimite = r2(lista.filter((l) => l.orcado > 0).reduce((s, l) => s + l.previsivel, 0))
  const cotaEventuais = cfg.eventuais ?? 0
  const renda = cfg.renda && cfg.renda > 0 ? cfg.renda : rendaRecebida
  // Base dos % por nível: a renda; sem renda, o total planejado
  const base = renda > 0 ? renda : limites + cotaEventuais
  const niveis = NIVEIS_GASTO.map((n) => {
    const valor = r2(porNivel[n])
    const max = cfg.maxNivel?.[n] ?? NIVEIS[n].max
    const pct = base > 0 ? (valor / base) * 100 : null
    return { nivel: n, valor, max, pct, passou: pct !== null && pct > max + 0.05, doTotal: total > 0 ? (valor / total) * 100 : 0 }
  })

  return {
    linhas: lista,
    total: r2(total),
    fora: r2(fora),
    porTipo: { fixo: r2(porTipo.fixo), comum: r2(porTipo.comum), eventual: r2(porTipo.eventual) },
    previsivel: { orcado: limites, usado: usadoComLimite, semLimite: r2(porTipo.fixo + porTipo.comum - usadoComLimite), total: r2(porTipo.fixo + porTipo.comum), passaram: lista.filter((l) => l.orcado > 0 && l.previsivel > l.orcado + 0.005).length },
    eventuais: { cota: cotaEventuais, usado: r2(porTipo.eventual) },
    renda: r2(renda),
    rendaPlanejada: !!(cfg.renda && cfg.renda > 0),
    sobra: r2(renda - total),
    niveis,
    etiquetas: [...porEtiqueta.entries()].map(([nome, valor]) => ({ nome, valor: r2(valor) })).sort((a, b) => b.valor - a.valor),
    simulacao: { retirado: r2(retirado), n: nRetirados },
  }
}

/**
 * Ordena a lista da tela: as categorias, as subcategorias de cada uma e os gastos de cada sub.
 * Valor, data, limite e % do limite: do maior para o menor; nome: A a Z. Empate: pelo valor.
 * `info` dá a data e o nome de um gasto (a lista não sabe onde eles ficam).
 */
export function ordenarOrcamento<G extends GastoOrc>(linhas: LinhaOrcamento<G>[], ordem: OrdemOrcamento, info: (g: G) => { data: string; nome: string }) {
  const nome = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" })
  const valorItem = (g: ItemOrcamento<G>) => (g.estorno ? -g.valor : g.valor)
  const recente = (itens: ItemOrcamento<G>[]) => itens.reduce((m, g) => (info(g).data > m ? info(g).data : m), "")
  const porLista = <T extends { nome: string; total: number; itens: ItemOrcamento<G>[] }>(o: OrdemLista) => (a: T, b: T) =>
    (o === "nome" ? nome(a.nome, b.nome) : o === "data" ? recente(b.itens).localeCompare(recente(a.itens)) : 0) || b.total - a.total
  const itens = (l: ItemOrcamento<G>[]) =>
    [...l].sort((a, b) => {
      if (ordem.itens === "nome") return nome(info(a).nome, info(b).nome) || valorItem(b) - valorItem(a)
      if (ordem.itens === "data") return info(b).data.localeCompare(info(a).data) || valorItem(b) - valorItem(a)
      return valorItem(b) - valorItem(a)
    })
  const pct = (l: LinhaOrcamento<G>) => (l.orcado > 0 ? l.previsivel / l.orcado : -1)
  const cat = (a: LinhaOrcamento<G>, b: LinhaOrcamento<G>) => {
    switch (ordem.categorias) {
      case "nome":
        return nome(a.nome, b.nome)
      case "data":
        return recente(b.itens).localeCompare(recente(a.itens)) || b.total - a.total
      case "limite":
        return b.orcado - a.orcado || b.total - a.total
      case "atingido":
        return pct(b) - pct(a) || b.total - a.total
      default:
        return b.total - a.total
    }
  }
  return [...linhas].sort(cat).map((l) => ({
    ...l,
    itens: itens(l.itens),
    subs: [...l.subs].sort(porLista<SubOrcamento<G>>(ordem.subs)).map((s) => ({ ...s, itens: itens(s.itens) })),
  }))
}

/** O que falta do limite de uma categoria com reserva, num mês: vai para a projeção como previsto */
export type ReservaDoMes = { categoriaId: string; nome: string; mes: string; limite: number; gasto: number; falta: number; data: string; contaId: string | null }

const ultimoDia = (mes: string) => {
  const [a, m] = mes.split("-").map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

/**
 * Reservas do orçamento num mês (`mes` = "2026-12"): para cada categoria marcada, o limite menos o que
 * já foi gasto nela (a mãe soma as subs), contando também os previstos (uma recorrência na mesma
 * categoria já está na projeção: não conta duas vezes). Todos os tipos contam, até o eventual: o
 * dinheiro sai do mesmo jeito. Mês que já passou não tem reserva; no mês atual, o dia que já passou
 * vira hoje. `gastos` = os do mês (parcela no mês da fatura).
 */
export function reservasDoMes({ gastos, categorias, cfg, mes, hoje }: { gastos: GastoOrc[]; categorias: Cat[]; cfg: ConfigOrcamento; mes: string; hoje: string }): ReservaDoMes[] {
  const chave = mes.slice(0, 7)
  if (chave < hoje.slice(0, 7)) return []
  const cats = new Map(categorias.map((c) => [c.id, c]))
  const saida: ReservaDoMes[] = []
  for (const [id, r] of Object.entries(cfg.reservas ?? {})) {
    const c = cats.get(id)
    if (!c) continue
    const limite = valorDoOrcamento(cfg, `${chave}-01`, id)
    if (limite <= 0) continue
    const daqui = (cid: string | null) => !!cid && (cid === id || cats.get(cid)?.categoria_pai_id === id)
    const gasto = r2(gastos.flatMap((g) => partesDoGasto(g)).reduce((s, g) => (daqui(g.categoria_id) ? s + (g.estorno ? -g.valor : g.valor) : s), 0))
    const falta = r2(Math.max(0, limite - gasto))
    if (falta <= 0.004) continue
    const dia = Math.min(Math.max(1, Math.round(r.dia) || 1), ultimoDia(chave))
    const naData = `${chave}-${String(dia).padStart(2, "0")}`
    saida.push({ categoriaId: id, nome: c.nome, mes: chave, limite, gasto, falta, data: naData < hoje ? hoje : naData, contaId: r.contaId })
  }
  return saida
}

/** Para o aviso do servidor: tipo/nível/fora de todas as categorias, já resolvidos */
export function classesResolvidas(categorias: Cat[], cfg: Record<string, ClasseCategoria> | undefined) {
  const cats = new Map(categorias.map((c) => [c.id, c]))
  return Object.fromEntries(
    categorias.map((c) => {
      const r = classeDaCategoria(c.id, cats, cfg)
      return [c.id, { tipo: r.tipo, nivel: r.nivel, fora: r.fora }]
    }),
  ) as Record<string, Required<ClasseCategoria>>
}
