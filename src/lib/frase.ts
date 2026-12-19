// Lançamento por frase: "mercado 45 no nubank ontem" vira descrição, valor, banco e data.
// Tudo no aparelho, sem IA: responde na hora, funciona sem internet e não gasta cota. O que a frase
// não diz (categoria, banco, pessoal/empresa) fica para o preenchimento pelo histórico
// (preenchimentoRapido). Aqui nada é gravado: quem confere e salva é você, na adição rápida.
import { ehDataValida, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import type { Entidade } from "@/lib/tipos"

export type ContextoFrase = {
  hoje: string
  contas: { id: string; nome: string; banco?: string | null; tipo?: string | null }[]
  cartoes: { id: string; nome: string; banco?: string | null; final_cartao?: string | null }[]
  /** Descrições já usadas (mais recentes primeiro): "99 Pop" e "Posto 7" não viram valor */
  nomes?: string[]
}

export type ItemDaFrase = {
  descricao: string
  valor: number | null
  /** null = a frase não disse */
  tipo: "despesa" | "receita" | null
  data: string | null
  /** "HH:MM" ou "" */
  hora: string
  modo: "conta" | "cartao" | null
  /** Contas e cartões que atendem pelo nome dito. Mais de um ("PicPay" com duas contas): decide o histórico */
  contas: string[]
  cartoes: string[]
  entidade: Entidade | null
  parcelas: number
  falta: ("descricao" | "valor" | "data")[]
}

export type LeituraDaFrase = {
  itens: ItemDaFrase[]
  /** O que a adição rápida não sabe gravar: a tela diz onde fazer, em vez de lançar errado */
  foraDaqui: "transferencia" | "fatura" | "estorno" | null
  aviso: "repetir" | "emprestimo" | "venda" | null
  /** Dá para confiar sem tocar (o Enter já usa). Fraca: só um nome e um número pequeno, como "Posto 7" */
  forte: boolean
  /** Disse que aconteceu (gastei, recebi, lança...): no chat, separa lançamento de pergunta */
  temVerbo: boolean
}

/** `antes`: o que separava do anterior (para devolver o nome como foi escrito). `nome`: faz parte de um nome
 *  que não se mexe; o primeiro pedaço traz o nome inteiro e os outros, "" */
type Token = { t: string; n: string; antes: string; usado: boolean; nome: string | null }
type Tempo = "passado" | "futuro" | null
type Marca = { pos: number } & (
  | { k: "data"; iso: string | null }
  | { k: "hora"; hora: string }
  | { k: "parcelas"; n: number; cada: number | null }
  | { k: "banco"; contas: string[]; cartoes: string[]; destino: boolean }
  | { k: "modo"; modo: "conta" | "cartao"; nome?: string }
  | { k: "entidade"; entidade: Entidade }
  | { k: "tipo"; tipo: "despesa" | "receita"; nome?: string }
  | { k: "tudo" }
  | { k: "valor"; fim: number; valor: number; pontos: number }
)

// ---------- Palavras ----------
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const lista = (s: string) => new Set(s.split(" "))
const dois = (v: number) => String(v).padStart(2, "0")

const UNIDADES: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
}
const DEZENAS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 }
const CENTENAS: Record<string, number> = {
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500,
  seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
}
const ehNumeroPorExtenso = (p: string) => p in UNIDADES || p in DEZENAS || p in CENTENAS || p === "mil"
const DIAS: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 }
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]
const mesDe = (p: string) => (p.length >= 3 ? MESES.findIndex((m) => m === p || m.slice(0, 3) === p) + 1 : 0)

const MOEDA = lista("real reais conto contos pila pilas mangos pratas paus brl")
const SEPARADORES = new Set([",", ";", ".", ":", "+", "\n", "e", "mais", "depois"])
const PONTUACAO = new Set([",", ";", ".", ":", "+", "\n", "?", "!", "%"])
const LIGACAO = lista("no na nos nas em de do da dos das com pro pra pros pras para por pelo pela pelos pelas ao aos num numa")
const SOLTAS = lista("a o as os um uma uns umas e la ali aqui ai eu me meu minha meus minhas que foi deu fica ficou custa custou vem veio valor total so ne entao tipo acho era ta esta isso ja agora ok oi ola favor mais depois tambem via aprovada aprovado autorizada realizada estabelecimento")
/** Sozinhas, dizem como ou quando, não o quê */
const SEM_ASSUNTO = lista("pix ted cartao credito debito dinheiro boleto conta pago paga real reais hoje ontem anteontem amanha mil r$")
const soltaOuLigacao = (p: string) => LIGACAO.has(p) || SOLTAS.has(p) || PONTUACAO.has(p)

/** Depois destas, um número até o limite faz parte do nome: "iPhone 13", "Apto 12" (mas "capinha iPhone 60" é valor) */
const ANTES_DE_NUMERO: Record<string, number> = {
  iphone: 20, ipad: 20, galaxy: 99, moto: 99, redmi: 20, xiaomi: 20, poco: 20, playstation: 9, ps: 9, xbox: 360, parcela: 72, apto: 999, apartamento: 999, casa: 20, lote: 99,
  sala: 99, bloco: 20, mesa: 99, numero: 9999, n: 9999, linha: 99, br: 999, km: 999, quadra: 99, final: 9999, versao: 99, android: 20, ios: 30, serie: 20,
}
/** Antes destas, o número é medida ou quantidade */
const MEDIDAS = lista("gb tb mb kg g gr grama gramas quilo quilos l lt litro litros ml km m metro metros cm un unidade unidades dias meses anos horas h min minuto minutos % vezes vez x parcelas pessoas")

const RECEBEU = lista("recebi recebemos ganhei caiu cairam entrou entraram vendi vendemos depositou depositaram pagou pagaram devolveu devolveram reembolsou reembolsaram mandou mandaram transferiu transferiram")
const GASTOU = lista("gastei gastamos paguei pagamos comprei compramos torrei mandei dei doei saiu debitou debitaram descontou descontaram cobrou cobraram abasteci almocei jantei lanchei devolvi emprestei assinei transferi passei movi parcelei parcelamos dividi saquei fiz fizemos tomei comi bebi peguei pegamos fui fomos renovei coloquei botei")
/** Verbos que já dizem o quê, quando a frase não traz outro nome: "almocei 38" */
const NOME_DO_VERBO: Record<string, string> = { abasteci: "Combustível", almocei: "Almoço", jantei: "Jantar", lanchei: "Lanche", saquei: "Saque" }
const VAI_PAGAR = lista("pagar gastar comprar vence vencem vencer vencendo")
const VAI_RECEBER = lista("receber cair entrar recebo")
const AUXILIARES = lista("vou vai vamos preciso previsto prevista agendar agendado agendada lembrar")
const COMANDOS = lista("lanca lancar lance anota anotar anote registra registrar registre adiciona adicionar adicione coloca colocar coloque cadastra cadastrar cadastre bota poe inclui incluir inclua cria criar")
const TRANSFERIU = lista("transferi transferir transfere passei passar movi mover")
/** Dinheiro que só muda de lugar: "guardei 200 na poupança" não é gasto */
const GUARDOU = lista("guardei guardar investi investir apliquei aplicar poupei poupar resgatei resgatar")
const EMPRESTADO = /^emprestad[oa]s?$/
/** Terminam em "s" mas são uma coisa só: em "café 8 ônibus 5", o 8 não é quantidade */
const SINGULAR_COM_S = lista("onibus gas lapis tenis pires virus tres mes mais menos jeans")
const ehPlural = (p: string) => p.length > 3 && /^[a-z]+s$/.test(p) && !SINGULAR_COM_S.has(p)

/** Como cada banco é chamado na fala, além do nome dele no app */
const APELIDOS: Record<string, string[]> = {
  // O ditado do iPhone nem sempre acerta o nome
  nubank: ["nubank", "nu bank", "new bank", "nubanque", "nubanco", "nu", "roxinho"],
  mercadopago: ["mercado pago", "mercadopago", "mp"],
  itau: ["itau"],
  santander: ["santander"],
  bradesco: ["bradesco"],
  inter: ["inter", "banco inter"],
  c6: ["c6", "c6 bank"],
  bb: ["banco do brasil", "bb"],
  bancodobrasil: ["banco do brasil", "bb"],
  picpay: ["picpay", "pic pay"],
  flash: ["flash"],
  neon: ["neon"],
  pagbank: ["pagbank", "pag bank", "pagseguro"],
}

const RE_TOKEN =
  /R\$|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?!\d)|\d{1,2}:\d{2}(?!\d)|\d{1,2}h(?:\d{2})?(?![\p{L}\d])|\d{1,2}x(?![\p{L}\d])|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?(?!\d)|\d+[.,]\d{1,2}(?![\d\p{L}])|\d+(?:\p{L}[\p{L}\d]*|[º°ª%])|\d+|\p{L}(?:[\p{L}\p{M}\d'’&º°*-]|[./](?=\p{L}))*|[,;.\n?!:+%]/giu

const LANCAR = "(?:lan[çc]ar?|anotar?|registrar?|adicionar?|colocar?|incluir?|inclui|cadastrar?|p[ôo]r)"
/** "Pode lançar", "quero anotar", "esqueci de registrar": pede o lançamento, mas não faz parte dele */
const PEDIDO = new RegExp(
  `(^|[^\\p{L}])(?:(?:mas |e )?(?:eu )?(?:me )?(?:esqueci|faltou|falta) (?:de )?|(?:voc[eê] |vc )?(?:pode|podia|poderia|consegue|quero|queria|preciso|vou|vamos|d[áa] (?:pra|para)|tem como) )${LANCAR}(?: (?:isso|a[íi]|essa|esse))?(?![\\p{L}])`,
  "giu",
)

function separarEmTokens(texto: string): Token[] {
  const limpo = texto
    .replace(/^\s*(oi|ol[áa]|opa|ei|bom dia|boa tarde|boa noite)(?=[\s,!.])[\s,!.]*/i, "")
    .replace(PEDIDO, "$1 ")
    .replace(/(^|\s)(pra|para) mim(?=\s|[,.]|$)/gi, "$1")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/×/g, "x")
    .replace(/(\d)[.,](\d)\s*k\b/gi, "$1,$2 mil")
    .replace(/(\d)(mil|reais|real|contos?|centavos)\b/gi, "$1 $2")
    .replace(/\b(\d{1,2})\s+x\b/gi, "$1x")
    .replace(/\b(\d{1,2})\s*hr?s\b/gi, "$1h")
    // Não dizem nada do lançamento e atrapalham a leitura do que está em volta
    .replace(/\b(mais ou menos|cerca de|por volta de|sem juros|com juros|por favor|quase)\b/gi, " ")
  let fim = 0
  return [...limpo.matchAll(RE_TOKEN)].map((m) => {
    const antes = limpo.slice(fim, m.index)
    fim = m.index + m[0].length
    return { t: m[0], n: semAcento(m[0]), antes, usado: false, nome: null }
  })
}
const palavrasDe = (s: string) => separarEmTokens(s).map((x) => x.n)

/** "1.234,56" → 1234.56 · "23.50" → 23.5 · "2k" → 2000 */
function digitos(p: string): { v: number; decimal: boolean } | null {
  if (/^\d{1,3}k$/.test(p)) return { v: parseInt(p) * 1000, decimal: false }
  if (!/^\d[\d.,]*$/.test(p)) return null
  const milhar = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(p)
  const v = Number((milhar ? p.replace(/\./g, "") : p).replace(",", "."))
  return Number.isFinite(v) ? { v, decimal: /,\d{1,2}$/.test(p) || (!milhar && /\.\d{1,2}$/.test(p)) } : null
}

const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00`).getDay()

// ---------- Leitura ----------
/** null = não é uma frase de lançamento (sem valor, ou um nome qualquer) */
export function entenderFrase(texto: string, ctx: ContextoFrase): LeituraDaFrase | null {
  const toks = separarEmTokens(texto)
  if (toks.length < 2 || toks.length > 150 || !toks.some((x) => /\d/.test(x.n) || ehNumeroPorExtenso(x.n))) return null
  horaQueEhValor(toks)
  const comNomes = reservarNomes(toks, ctx)
  const leitura = ler(toks, ctx)
  if (leitura || !comNomes) return leitura
  // Tudo é um nome que você já usou ("99 Pop"): ler o número como valor é só um palpite
  const palpite = ler(separarEmTokens(texto), ctx)
  return palpite && { ...palpite, forte: false }
}

/** O teclado do iPhone escreve "vinte e três e cinquenta" como 23:50: sem "às" e sem outro número, é o valor */
function horaQueEhValor(toks: Token[]) {
  const corte = (x?: Token) => !x || SEPARADORES.has(x.n)
  for (let i = 0; i < toks.length; i++) {
    if (!/^\d{1,2}:\d{2}$/.test(toks[i].n)) continue
    if (/^(as|umas|pelas|das|hora|horas)$/.test(toks[i - 1]?.n ?? "") || /^(da|de)$/.test(toks[i + 1]?.n ?? "")) continue
    let a = i
    let b = i
    while (!corte(toks[a - 1])) a--
    while (!corte(toks[b + 1])) b++
    if (toks.slice(a, b + 1).some((x, k) => a + k !== i && (/^\d/.test(x.n) || ehNumeroPorExtenso(x.n)))) continue
    const v = toks[i].t.replace(":", ",")
    toks[i] = { ...toks[i], t: v, n: v }
  }
}

/** Palavras dos nomes já usados, prontas para comparar (a lista é a mesma a cada tecla) */
const prontos = new WeakMap<string[], { nome: string; ps: string[] }[]>()
function nomesUsados(nomes: string[]) {
  const ja = prontos.get(nomes)
  if (ja) return ja
  const novos = [...new Set(nomes.map((x) => x.trim()))]
    .slice(0, 600)
    .map((nome) => ({ nome, ps: palavrasDe(nome) }))
    .filter((x) => x.ps.length >= 2 && x.ps.length <= 12)
    .sort((x, y) => y.ps.length - x.ps.length)
  prontos.set(nomes, novos)
  return novos
}

/** Nomes com duas palavras ou mais que você já usou ficam inteiros: "99 Pop", "Reserva Mensal", "Pão e leite" */
function reservarNomes(toks: Token[], ctx: ContextoFrase) {
  if (!ctx.nomes?.length) return false
  // "Mercado Pago", "Nubank 45": só banco, número e palavra de ligação não é nome
  const doBanco = new Set([...ctx.contas, ...ctx.cartoes].flatMap((c) => [c.nome, ...apelidosDe(c.banco)].flatMap((x) => palavrasDe(x))))
  const temAssunto = (w: string) => !doBanco.has(w) && !soltaOuLigacao(w) && !SEM_ASSUNTO.has(w) && !(w in DIAS) && !digitos(w) && !ehNumeroPorExtenso(w)
  let achou = false
  for (const { nome, ps } of nomesUsados(ctx.nomes))
    for (let i = 0; i + ps.length <= toks.length; i++)
      if (ps.every((x, k) => toks[i + k].n === x && toks[i + k].nome === null) && ps.some(temAssunto)) {
        for (let k = 0; k < ps.length; k++) toks[i + k].nome = k ? "" : nome
        achou = true
      }
  return achou
}

function apelidosDe(banco?: string | null) {
  const chave = semAcento(banco ?? "").replace(/[^a-z0-9]/g, "")
  return chave ? (APELIDOS[chave] ?? [chave]) : []
}

function ler(toks: Token[], ctx: ContextoFrase): LeituraDaFrase | null {
  const { hoje } = ctx
  const marcas: Marca[] = []
  const livre = (i: number) => i >= 0 && i < toks.length && !toks[i].usado && toks[i].nome === null
  /** Palavra na posição, se ainda não foi entendida */
  const p = (i: number) => (livre(i) ? toks[i].n : "")
  const usar = (ini: number, fim: number) => {
    for (let k = ini; k < fim; k++) toks[k].usado = true
  }
  const recuar = (i: number, quais: Set<string>) => {
    while (quais.has(p(i - 1))) i--
    return i
  }
  const todas = toks.map((x) => x.n)
  const tempoDe = (ini: number, fim: number): Tempo => {
    const ps = todas.slice(ini, fim)
    if (ps.some((x, i) => VAI_PAGAR.has(x) || AUXILIARES.has(x) || VAI_RECEBER.has(x) || (x === "que" && ps[i + 1] === "vem") || x === "proximo" || x === "proxima")) return "futuro"
    return ps.some((x) => RECEBEU.has(x) || GASTOU.has(x)) ? "passado" : null
  }
  /** "Paguei a luz dia 10 e vou pagar a água dia 22": vale o verbo do pedaço e, sem ele, o de antes */
  const tempoEm = (i: number): Tempo => {
    let ini = i
    let fim = i
    while (ini > 0 && !SEPARADORES.has(todas[ini - 1])) ini--
    while (fim < toks.length && !SEPARADORES.has(todas[fim])) fim++
    const daqui = tempoDe(ini, fim)
    return daqui ?? (ini > 0 ? tempoEm(ini - 1) : null)
  }

  // ---------- Números ----------
  function ate999(i: number): { v: number; fim: number; decimal: boolean; extenso: boolean } | null {
    const d = digitos(p(i))
    if (d) return { v: d.v, fim: i + 1, decimal: d.decimal, extenso: false }
    let k = i
    let v = 0
    const fim = () => ({ v, fim: k, decimal: false, extenso: true })
    if (p(k) in CENTENAS) {
      v = CENTENAS[p(k)]
      const cem = p(k) === "cem"
      k++
      if (cem || p(k) !== "e" || !(p(k + 1) in DEZENAS || p(k + 1) in UNIDADES)) return fim()
      k++
    }
    if (p(k) in DEZENAS) {
      v += DEZENAS[p(k)]
      k++
      if (p(k) === "e" && UNIDADES[p(k + 1)] < 10) {
        v += UNIDADES[p(k + 1)]
        k += 2
      }
      return fim()
    }
    if (p(k) in UNIDADES) {
      v += UNIDADES[p(k)]
      k++
      return fim()
    }
    return null
  }
  function inteiro(i: number): ReturnType<typeof ate999> {
    const a = p(i) === "mil" ? { v: 1, fim: i, decimal: false, extenso: true } : ate999(i)
    if (!a || p(a.fim) !== "mil") return a
    let k = a.fim + 1
    let v = a.v * 1000
    // "2 mil e 800", "mil novecentos e noventa"
    const b = ate999(p(k) === "e" ? k + 1 : k)
    if (b && !b.decimal && b.v < 1000 && !MEDIDAS.has(p(b.fim)) && (b.extenso || b.v >= 100 || p(k) === "e")) {
      v += b.v
      k = b.fim
    }
    return { v, fim: k, decimal: false, extenso: a.extenso }
  }
  /** Há uma palavra com sentido (não só "de", "no") ainda livre entre as posições */
  const temNome = (ini: number, fim: number) => {
    for (let k = ini; k < Math.min(fim, toks.length); k++) {
      if (toks[k].nome !== null) return true
      if (livre(k) && !soltaOuLigacao(toks[k].n) && !digitos(toks[k].n) && !ehNumeroPorExtenso(toks[k].n)) return true
    }
    return false
  }
  /** Valor em dinheiro a partir da posição: "R$ 45", "45 reais e 50 centavos", "23 e 50", "2 mil" */
  function dinheiro(i: number): { valor: number; fim: number; moeda: boolean; decimal: boolean; extenso: boolean } | null {
    const cifrao = p(i) === "r$"
    const a = inteiro(cifrao ? i + 1 : i)
    if (!a) return null
    let k = a.fim
    let valor = a.v
    if (p(k) === "centavos" || p(k) === "centavo") return { valor: valor / 100, fim: k + 1, moeda: true, decimal: true, extenso: a.extenso }
    let moeda = cifrao
    if (MOEDA.has(p(k))) {
      moeda = true
      k++
    }
    // Sozinho, "um"/"uma" é artigo: "comprei um tênis"
    if (a.extenso && a.v === 1 && a.fim === i + 1 && !moeda) return null
    let decimal = a.decimal
    if (!decimal) {
      const liga = p(k) === "e" || p(k) === "com"
      const c = ate999(liga ? k + 1 : k)
      if (c && !c.decimal && Number.isInteger(c.v) && c.v >= 1 && c.v <= 99 && (liga || moeda)) {
        const centavos = p(c.fim) === "centavos" || p(c.fim) === "centavo"
        // "uber 23 e 50 de gasolina" são dois gastos; "23 e 50 de uber" é um só
        let comeco = i
        while (comeco > 0 && !(PONTUACAO.has(toks[comeco - 1].n) || toks[comeco - 1].n === "e")) comeco--
        let fimDoTrecho = c.fim
        while (fimDoTrecho < toks.length && !SEPARADORES.has(toks[fimDoTrecho].n)) fimDoTrecho++
        const outroGasto = temNome(comeco, i) && temNome(c.fim, fimDoTrecho)
        const acabou = !p(c.fim) || SEPARADORES.has(p(c.fim)) || LIGACAO.has(p(c.fim))
        if (centavos || (liga && c.v >= 5 && !outroGasto && !MOEDA.has(p(c.fim)) && p(c.fim) !== "mil" && !MEDIDAS.has(p(c.fim)) && (p(k) === "e" || acabou))) {
          valor += c.v / 100
          k = centavos ? c.fim + 1 : c.fim
          decimal = true
        }
      }
    }
    return { valor: Math.round(valor * 100) / 100, fim: k, moeda, decimal, extenso: a.extenso }
  }

  // ---------- Como cada conta e cartão pode ser chamado ----------
  /** `comum`: conta com nome de coisa ("Cofre", "Viagem"), que só vale em "no cofre" */
  type Alvo = { palavras: string[]; contas: string[]; cartoes: string[]; comum: boolean }
  const alvos = new Map<string, Alvo>()
  const juntar = (nome: string, onde: "contas" | "cartoes", id: string, comum: boolean) => {
    const palavras = palavrasDe(nome)
    const chave = palavras.join(" ")
    if (!chave || (palavras.length === 1 && palavras[0].length < 2)) return
    const ja = alvos.get(chave) ?? { palavras, contas: [], cartoes: [], comum }
    if (!ja[onde].includes(id)) ja[onde].push(id)
    alvos.set(chave, { ...ja, comum: ja.comum && comum })
  }
  const marcasDeBanco = new Set(Object.values(APELIDOS).flat())
  for (const [onde, l] of [["contas", ctx.contas], ["cartoes", ctx.cartoes]] as const) {
    for (const c of l) {
      const ps = palavrasDe(c.nome)
      juntar(c.nome, onde, c.id, ![...marcasDeBanco, ...apelidosDe(c.banco)].some((b) => b.split(" ").every((w) => ps.includes(w))))
    }
    // O apelido do banco vale para todos dele, menos quando um já se chama assim
    const proprios = new Set([...alvos].filter(([, a]) => a[onde].length).map(([k]) => k))
    for (const c of l) for (const x of apelidosDe(c.banco)) if (!proprios.has(x)) juntar(x, onde, c.id, false)
  }
  const carteira = ctx.contas.find((c) => /carteira|dinheiro/.test(semAcento(`${c.nome} ${c.tipo ?? ""}`)))
  const emOrdem = [...alvos.values()].sort((a, b) => b.palavras.length - a.palavras.length)
  const alvoEm = (i: number) => emOrdem.find((x) => x.palavras.every((w, k) => p(i + k) === w))

  // ---------- Parcelas: "em 3x", "3x de 120", "parcelado em dez vezes" ----------
  for (let i = 0; i < toks.length; i++) {
    if (p(i) === "a" && p(i + 1) === "vista") {
      usar(i, i + 2)
      marcas.push({ k: "parcelas", pos: i, n: 1, cada: null })
      continue
    }
    const x = /^(\d{1,2})x$/.exec(p(i))
    const q = x ? null : ate999(i)
    const n = x ? Number(x[1]) : q && Number.isInteger(q.v) ? q.v : 0
    const fim = x ? i + 1 : q && /^(vezes|parcelas|prestacoes)$/.test(p(q.fim)) ? q.fim + 1 : 0
    if (!fim || n < 1 || n > 72) continue
    const ini = recuar(i, lista("em de por parcelado parcelada parcelei dividido dividida dividi"))
    const cada = p(fim) === "de" ? dinheiro(fim + 1) : x ? dinheiro(fim) : null
    // "fui 2 vezes no mercado" não é parcela, nem "2x carregador"
    const depois = p(fim)
    if (ini === i && !cada && (!x || (depois && !SEPARADORES.has(depois) && !LIGACAO.has(depois) && !/^(cartao|credito|a)$/.test(depois) && !alvoEm(fim)))) continue
    usar(ini, cada ? cada.fim : fim)
    marcas.push({ k: "parcelas", pos: i, n, cada: cada?.valor ?? null })
  }

  // ---------- Datas ----------
  let repetir = false
  const ANTES_DA_DATA = lista("no na em de do da pro pra para ate desde nesta nessa essa esta neste nesse desta dessa deste desse")
  const marcarData = (ini: number, fim: number, iso: string | null) => {
    const a = recuar(ini, ANTES_DA_DATA)
    usar(a, fim)
    marcas.push({ k: "data", pos: ini, iso })
  }
  /** Dia sem mês (ou sem ano): o mais perto de hoje, respeitando "paguei" (já foi) e "vence" (ainda vem). Sem verbo, o que já passou tem preferência */
  function diaCerto(i: number, dia: number, mes?: number, ano?: number): string | null {
    const tempo = tempoEm(i) ?? (repetir ? "futuro" : null)
    const [a0] = hoje.split("-").map(Number)
    const opcoes = (
      mes
        ? (ano ? [ano] : [a0 - 1, a0, a0 + 1]).map((a) => `${a}-${dois(mes)}-${dois(dia)}`)
        : [-1, 0, 1].map((k) => `${somarMeses(primeiroDiaDoMes(hoje), k).slice(0, 8)}${dois(dia)}`)
    ).filter(ehDataValida)
    const longe = (d: string) => Math.abs(Date.parse(d) - Date.parse(hoje)) * (d > hoje ? 2 : 1)
    const doLado = opcoes.filter((d) => (tempo === "futuro" ? d >= hoje : tempo === "passado" ? d <= hoje : true))
    return [...(doLado.length ? doLado : opcoes)].sort((x, y) => longe(x) - longe(y) || x.localeCompare(y))[0] ?? null
  }
  for (let i = 0; i < toks.length; i++) {
    const a = p(i)
    if (!a) continue
    if (/^(todo|toda|todos|todas)$/.test(a) && /^(mes|meses|dia|semana|ano)$/.test(p(i + 1))) {
      repetir = true
      // "todo dia 5": o dia continua valendo
      usar(i, p(i + 1) === "dia" && ate999(i + 2) ? i + 1 : i + 2)
      continue
    }
    // "Reserva mensal 150" é o nome; "academia 99 mensal" repete
    if (a === "mensalmente" || (a === "mensal" && (!p(i - 1) || digitos(p(i - 1)) || MOEDA.has(p(i - 1))))) {
      repetir = true
      usar(i, i + 1)
      continue
    }
    if (a === "anteontem" || a === "antiontem") marcarData(i, i + 1, somarDias(hoje, -2))
    else if (a === "antes" && p(i + 1) === "de" && p(i + 2) === "ontem") marcarData(i, i + 3, somarDias(hoje, -2))
    else if (a === "depois" && p(i + 1) === "de" && p(i + 2) === "amanha") marcarData(i, i + 3, somarDias(hoje, 2))
    else if (a === "ontem") marcarData(i, i + 1, somarDias(hoje, -1))
    else if (a === "hoje" || a === "hj") marcarData(i, i + 1, hoje)
    else if (a === "amanha") marcarData(i, i + 1, somarDias(hoje, 1))
    else if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(a) && p(i - 1) !== "parcela") {
      const [d, m, y] = a.split("/").map(Number)
      const iso = d >= 1 && d <= 31 && m >= 1 && m <= 12 ? diaCerto(i, d, m, y ? (y < 100 ? 2000 + y : y) : undefined) : null
      // "Curso 1/2": longe de hoje e sem "dia" ou "em" antes, é a parcela 1 de 2
      const parcela = !!iso && !y && d <= m && !ANTES_DA_DATA.has(p(i - 1)) && p(i - 1) !== "dia" && Math.abs(Date.parse(iso) - Date.parse(hoje)) > 35 * 864e5
      if (iso && !parcela) marcarData(p(i - 1) === "dia" ? i - 1 : i, i + 1, iso)
    } else if (a === "dia" || ((digitos(a) || /^(primeiro|1[ºo°])$/.test(a)) && p(i + 1) === "de" && mesDe(p(i + 2)))) {
      const k = a === "dia" ? i + 1 : i
      const q = /^(primeiro|1[ºo°])$/.test(p(k)) ? { v: 1, fim: k + 1, decimal: false } : ate999(k)
      if (!q || q.decimal || !Number.isInteger(q.v) || q.v < 1 || q.v > 31) continue
      let fim = q.fim
      let iso: string | null
      const m = p(fim) === "de" ? mesDe(p(fim + 1)) : 0
      if (m) {
        fim += 2
        const y = digitos(p(fim) === "de" ? p(fim + 1) : p(fim))
        const ano = y && y.v >= 2020 && y.v <= 2040 ? y.v : undefined
        if (ano) fim += p(fim) === "de" ? 2 : 1
        iso = diaCerto(i, q.v, m, ano)
      } else {
        // "dia 5 do mês que vem", "dia 5 do mês passado"
        const d = /^(do|de|deste|desse)$/.test(p(fim)) ? fim + 1 : fim
        const doMes = (k: number) => {
          const dia = `${somarMeses(primeiroDiaDoMes(hoje), k).slice(0, 8)}${dois(q.v)}`
          return ehDataValida(dia) ? dia : null
        }
        if (p(d) === "mes" && p(d + 1) === "que" && p(d + 2) === "vem") [iso, fim] = [doMes(1), d + 3]
        else if (p(d) === "proximo" && p(d + 1) === "mes") [iso, fim] = [doMes(1), d + 2]
        else if (p(d) === "mes" && p(d + 1) === "passado") [iso, fim] = [doMes(-1), d + 2]
        else if (d > fim && p(d) === "mes") [iso, fim] = [doMes(0), d + 1]
        else iso = diaCerto(i, q.v)
      }
      if (iso) marcarData(i, fim, iso)
    } else if (a.replace("-feira", "") in DIAS) {
      const nome = a.replace("-feira", "")
      const feira = a.endsWith("-feira") || (p(i + 1) === "feira" && nome !== "sabado" && nome !== "domingo")
      let fim = i + (feira && !a.endsWith("-feira") ? 2 : 1)
      const passada = /^(passada|passado)$/.test(p(fim))
      const vem = p(fim) === "que" && p(fim + 1) === "vem"
      const proxima = /^(proxima|proximo)$/.test(p(i - 1))
      // "segunda via", "quinta parcela": ordem, não dia
      const claro = feira || passada || vem || proxima || nome === "sabado" || nome === "domingo" || ANTES_DA_DATA.has(p(i - 1)) || !p(fim) || SEPARADORES.has(p(fim)) || p(fim) === "r$" || !!digitos(p(fim)) || GASTOU.has(p(fim)) || RECEBEU.has(p(fim))
      if (!claro || /^(via|parcela|vez|mao)$/.test(p(fim))) continue
      if (passada) fim++
      if (vem) fim += 2
      const alvo = DIAS[nome]
      const atual = diaDaSemana(hoje)
      const adiante = vem || proxima || (tempoEm(i) === "futuro" && !passada)
      const d = adiante ? (alvo - atual + 7) % 7 || (vem || proxima ? 7 : 0) : -((atual - alvo + 7) % 7 || (passada ? 7 : 0))
      marcarData(proxima ? i - 1 : i, fim, somarDias(hoje, d))
    } else if (/^(ha|faz)$/.test(a) || (ate999(i) && /^dias?$/.test(p(ate999(i)!.fim)) && p(ate999(i)!.fim + 1) === "atras")) {
      const k = /^(ha|faz)$/.test(a) ? i + 1 : i
      const q = ate999(k)
      if (!q || !/^dias?$/.test(p(q.fim)) || q.v > 60) continue
      marcarData(i, q.fim + (p(q.fim + 1) === "atras" ? 2 : 1), somarDias(hoje, -q.v))
    } else if (/^(fim|final)$/.test(a) && p(i + 1) === "do" && p(i + 2) === "mes") {
      marcarData(i, i + 3, somarDias(somarMeses(primeiroDiaDoMes(hoje), 1), -1))
    } else if (/^(semana|mes)$/.test(a)) {
      // Disse quando, mas não o dia: a tela pergunta
      if (/^(passada|passado)$/.test(p(i + 1))) marcarData(i, i + 2, null)
      else if (p(i + 1) === "que" && p(i + 2) === "vem") marcarData(i, i + 3, null)
      else if (/^(proxima|proximo)$/.test(p(i - 1))) marcarData(i - 1, i + 1, null)
    }
  }

  // ---------- Horas ----------
  const periodoEm = (i: number): { nome: string; fim: number } | null =>
    /^(da|de|a)$/.test(p(i)) && /^(manha|tarde|noite|madrugada)$/.test(p(i + 1)) ? { nome: p(i + 1), fim: i + 2 } : null
  const marcarHora = (ini: number, fim: number, h: number, m: number, periodo: string | null, exata = false) => {
    if (h > 23 || m > 59) return
    let hora = h
    if (periodo === "tarde" || periodo === "noite") hora = h < 12 ? h + 12 : periodo === "noite" && h === 12 ? 0 : h
    else if (periodo === "madrugada" || periodo === "manha") hora = h === 12 ? 0 : h
    // "às 3" quase sempre é da tarde
    else if (!exata && h >= 1 && h <= 6) hora = h + 12
    usar(recuar(ini, lista("as umas pelas la por volta das")), fim)
    marcas.push({ k: "hora", pos: ini, hora: `${dois(hora)}:${dois(m)}` })
  }
  for (let i = 0; i < toks.length; i++) {
    const a = p(i)
    if (!a) continue
    const hm = /^(\d{1,2}):(\d{2})$/.exec(a) ?? /^(\d{1,2})h(\d{2})?$/.exec(a)
    if (hm) {
      // "estacionamento 3h": duração
      if (a.includes("h") && Number(hm[1]) < 5 && !/^(as|umas|pelas)$/.test(p(i - 1)) && !periodoEm(i + 1)) continue
      const per = periodoEm(i + 1)
      marcarHora(i, per?.fim ?? i + 1, Number(hm[1]), Number(hm[2] ?? 0), per?.nome ?? null, hm[1].startsWith("0"))
      continue
    }
    const junto = a === "meio-dia" || a === "meia-noite"
    if (junto || (a === "meio" && p(i + 1) === "dia") || (a === "meia" && p(i + 1) === "noite")) {
      let fim = i + (junto ? 1 : 2)
      const meia = p(fim) === "e" && p(fim + 1) === "meia"
      if (meia) fim += 2
      usar(recuar(i, lista("ao as a no")), fim)
      marcas.push({ k: "hora", pos: i, hora: `${a.startsWith("meio") ? "12" : "00"}:${meia ? "30" : "00"}` })
      continue
    }
    const q = ate999(i)
    if (q && !q.decimal && Number.isInteger(q.v) && q.v <= 23) {
      let fim = q.fim
      const horas = /^horas?$/.test(p(fim))
      if (horas) fim++
      let min = 0
      const comE = p(fim) === "e" ? (p(fim + 1) === "meia" ? { v: 30, fim: fim + 2 } : ate999(fim + 1)) : null
      if (comE && Number.isInteger(comE.v) && comE.v <= 59 && !MOEDA.has(p(comE.fim))) {
        min = comE.v
        fim = comE.fim
      }
      const per = periodoEm(fim)
      const marcador = /^(as|umas|pelas)$/.test(p(i - 1))
      const depois = p(per?.fim ?? fim)
      // "as 2 pizzas" não é hora: depois vem um nome
      if (per || (marcador && (horas || !depois || SEPARADORES.has(depois) || LIGACAO.has(depois)))) {
        marcarHora(i, per?.fim ?? fim, q.v, min, per?.nome ?? null)
        continue
      }
    }
    const per = periodoEm(i)
    if (per) {
      if (a === "a" || !p(i - 1) || digitos(p(i - 1)) || PONTUACAO.has(p(i - 1))) usar(i, per.fim)
    }
    else if (a === "agora" || a === "cedo") usar(i, i + 1 + (p(i + 1) === "mesmo" || p(i + 1) === "pouco" ? 1 : p(i + 1) === "ha" && p(i + 2) === "pouco" ? 2 : 0))
  }

  // ---------- Banco, cartão e forma de pagamento ----------
  const PERTO_DO_BANCO = lista("no na do da pelo pela com o a via em conta banco cartao credito debito pix de meu minha usando")
  const PALAVRA_DE_MODO: Record<string, "conta" | "cartao"> = { cartao: "cartao", credito: "cartao", debito: "conta", pix: "conta", conta: "conta" }
  const modoEntre = (ini: number, fim: number) => {
    const ps = todas.slice(ini, fim)
    // "cartão de débito" sai da conta
    const qual = ps.includes("debito") || ps.includes("pix") ? "debito" : ps.find((x) => x in PALAVRA_DE_MODO)
    if (qual) marcas.push({ k: "modo", pos: ini, modo: PALAVRA_DE_MODO[qual], nome: ps.includes("pix") ? "Pix" : undefined })
  }
  for (let i = 0; i < toks.length; i++) {
    if (!p(i)) continue
    const alvo = alvoEm(i)
    if (!alvo) continue
    let fim = i + alvo.palavras.length
    // "MP Loja 45": o apelido curto no começo do nome da loja não é o banco
    const depoisDele = p(fim)
    if (alvo.palavras.join("").length <= 3 && !PERTO_DO_BANCO.has(p(i - 1)) && depoisDele && !SEPARADORES.has(depoisDele) && !digitos(depoisDele) && depoisDele !== "r$") continue
    // "cofre de moedas", "comprei um cofre": aqui é a coisa, não a conta
    if (alvo.comum && (!/^(no|na|do|da|pro|pra|para|pelo|pela|conta|cartao)$/.test(p(i - 1)) || (/^(de|do|da)$/.test(p(fim)) && temNome(fim + 1, toks.length)))) continue
    const destino = /^(pro|pra|para)$/.test(p(i - 1)) || (/^(o|a)$/.test(p(i - 1)) && p(i - 2) === "para")
    const ini = destino ? i - (p(i - 1) === "para" || /^(pro|pra)$/.test(p(i - 1)) ? 1 : 2) : recuar(i, PERTO_DO_BANCO)
    // "Nubank crédito", "Nubank cartão"
    while (/^(cartao|credito|debito|pix)$/.test(p(fim))) fim++
    modoEntre(ini, i)
    if (fim > i + alvo.palavras.length) modoEntre(i + alvo.palavras.length, fim)
    usar(ini, fim)
    marcas.push({ k: "banco", pos: i, contas: alvo.contas, cartoes: alvo.cartoes, destino })
    i = fim - 1
  }
  for (let i = 0; i < toks.length; i++) {
    const a = p(i)
    const antes = LIGACAO.has(p(i - 1)) || p(i - 1) === "via" || /^(o|meu)$/.test(p(i - 1))
    if (a === "final" && /^\d{4}$/.test(p(i + 1))) {
      const c = ctx.cartoes.find((x) => x.final_cartao === p(i + 1))
      if (c) {
        usar(recuar(i, PERTO_DO_BANCO), i + 2)
        marcas.push({ k: "banco", pos: i, contas: [], cartoes: [c.id], destino: false }, { k: "modo", pos: i, modo: "cartao" })
      }
    } else if (a === "cartao" || a === "credito" || a === "debito") {
      let fim = i + 1
      if (p(fim) === "de" && /^(credito|debito)$/.test(p(fim + 1))) fim += 2
      if (p(fim) === "automatico") fim++
      // "cartão de memória", "crédito do celular" são nomes
      const depois = p(fim)
      if (!antes && depois && !SEPARADORES.has(depois) && !digitos(depois) && depois !== "r$") continue
      if (antes && depois === "de") continue
      modoEntre(i, fim)
      usar(recuar(i, lista("no na do da pelo com o meu via em de")), fim)
    } else if (a === "pix" || a === "ted") {
      marcas.push({ k: "modo", pos: i, modo: "conta", nome: "Pix" })
      usar(recuar(i, lista("no do por via em um o de")), i + 1)
    } else if (a === "boleto" && antes) {
      marcas.push({ k: "modo", pos: i, modo: "conta", nome: "Boleto" })
      usar(i - 1, i + 1)
    } else if ((a === "dinheiro" || a === "especie") && antes) {
      marcas.push({ k: "modo", pos: i, modo: "conta" })
      if (carteira) marcas.push({ k: "banco", pos: i, contas: [carteira.id], cartoes: [], destino: false })
      usar(i - 1, i + 1)
    }
  }

  // ---------- Pessoal ou empresa ----------
  for (let i = 0; i < toks.length; i++) {
    const a = p(i)
    const empresa = a === "empresa" || a === "firma" || a === "brick"
    if (!empresa && a !== "pessoal" && a !== "particular") continue
    const depois = p(i + 1)
    if (!(LIGACAO.has(p(i - 1)) || /^(a|o|meu|uso)$/.test(p(i - 1)) || !depois || SEPARADORES.has(depois))) continue
    marcas.push({ k: "entidade", pos: i, entidade: empresa ? "empresa" : "pessoal" })
    usar(recuar(i, lista("da do pela pelo na no pra pro para a o meu de uso")), i + 1)
  }

  // ---------- Verbos, comandos e "tudo" ----------
  let temVerbo = false
  const fatura = /\b(paguei|pagar|pagamento|pago)\b.*\bfatura\b|\bfatura\b.*\b(paguei|paga|pago)\b|\b(paguei|pagar) o cartao\b|\bpagamento do cartao\b/.test(todas.join(" "))
  // Pagar a parcela de um empréstimo não é um empréstimo novo
  const emprestou =
    todas.some((x) => EMPRESTADO.test(x) || /^emprest(ei|amos|ou|aram)$/.test(x)) || (todas.includes("emprestimo") && !todas.some((x) => /^(paguei|pagar|pago|paga|devolvi|quitei|parcela)$/.test(x)))
  const pedacoDe = (i: number) => {
    let ini = i
    let fim = i
    while (ini > 0 && !SEPARADORES.has(todas[ini - 1])) ini--
    while (fim < toks.length && !SEPARADORES.has(todas[fim])) fim++
    return todas.slice(ini, fim)
  }
  const vendeu = todas.includes("vendi") && todas.some((x) => /^(iphone|ipad|macbook|watch|airpods|aparelho|celular)$/.test(x))
  for (let i = 0; i < toks.length; i++) {
    const a = p(i)
    if (!a) continue
    if (COMANDOS.has(a) && i < 3) {
      temVerbo = true
      usar(0, i + 1)
      // "lança um gasto de 45": o tipo vem no nome
      let k = i + 1
      while (/^(ai|um|uma|novo|nova|o|a|la)$/.test(p(k))) k++
      const tipo = /^(gasto|despesa|saida|compra)$/.test(p(k)) ? "despesa" : /^(receita|entrada|recebimento|ganho)$/.test(p(k)) ? "receita" : null
      if (tipo) {
        marcas.push({ k: "tipo", pos: k, tipo })
        usar(i + 1, k + 1)
      }
      continue
    }
    if (i === 0 && /^(gasto|gastos|despesa|compra|receita|recebimento)$/.test(a) && (/^(de|no|na|com|em)$/.test(p(1)) || digitos(p(1)) || p(1) === "r$") && !(a === "compra" && p(1) === "de" && !digitos(p(2)) && p(2) !== "r$")) {
      marcas.push({ k: "tipo", pos: 0, tipo: /^rece/.test(a) ? "receita" : "despesa" })
      usar(0, 1)
      continue
    }
    // "Peguei 300 emprestado", "meu irmão me emprestou 500": o dinheiro entrou
    const tomou = /^emprest(ou|aram)$/.test(a) || (/^(peguei|pegamos|pedi|pedimos|tomei|tomamos)$/.test(a) && pedacoDe(i).some((x) => EMPRESTADO.test(x)))
    const recebeu = tomou || RECEBEU.has(a) || VAI_RECEBER.has(a)
    const gastou = GASTOU.has(a) || VAI_PAGAR.has(a)
    if (recebeu || gastou) {
      temVerbo = true
      marcas.push({ k: "tipo", pos: i, tipo: recebeu ? "receita" : "despesa", nome: tomou || a === "emprestei" ? "Empréstimo" : NOME_DO_VERBO[a] })
      usar(i, i + 1)
    } else if (EMPRESTADO.test(a)) {
      usar(i, i + 1)
    } else if (AUXILIARES.has(a) || (a === "tenho" && /^(que|de)$/.test(p(i + 1)))) {
      temVerbo = true
      usar(i, i + (a === "tenho" ? 2 : 1))
    } else if (/^pag[oa]s?$/.test(a) && p(i - 1) !== "mercado") {
      // "mercado 45 pago no Nubank"
      usar(i, i + 1)
    } else if (/^(tudo|todos|todas|ambos|ambas)$/.test(a)) {
      marcas.push({ k: "tudo", pos: i })
      usar(i, i + 1)
    }
  }
  if (/^(estorno|reembolso)$/.test(todas[0])) marcas.push({ k: "tipo", pos: 0, tipo: "receita" })

  // ---------- Valores ----------
  for (let i = 1; i < toks.length; i++) {
    const limite = ANTES_DE_NUMERO[p(i - 1)]
    const q = limite ? ate999(i) : null
    if (!q || q.decimal || q.v > limite || MOEDA.has(p(q.fim))) continue
    // "iPhone 13 e 14"
    const mais = p(q.fim) === "e" ? ate999(q.fim + 1) : null
    const fim = mais && Number.isInteger(mais.v) && mais.v <= Math.min(20, limite) && !MOEDA.has(p(mais.fim)) ? mais.fim : q.fim
    for (let k = i; k < fim; k++) toks[k].nome = toks[k].t
  }
  for (let i = 0; i < toks.length; i++) {
    if (!p(i)) continue
    const d = dinheiro(i)
    // Milhões sem "R$" são documento ou telefone
    if (!d || d.valor <= 0 || (d.valor > 2e6 && !d.moeda)) continue
    const antes = toks[i - 1]?.n ?? ""
    const depois = p(d.fim)
    let pontos = (d.moeda ? 5 : 0) + (d.decimal ? 3 : 0) + (d.valor >= 10 ? 1 : 0)
    if (RECEBEU.has(antes) || GASTOU.has(antes)) pontos += 3
    else if (/^(por|de|deu|foi|custou|ficou|valor|total|uns|umas)$/.test(antes)) pontos += 2
    if (d.fim >= toks.length || PONTUACAO.has(depois) || !depois) pontos += 2
    // "2 pizzas": quantidade
    else if (!SEPARADORES.has(depois) && !LIGACAO.has(depois) && !digitos(depois) && depois !== "r$" && !ehNumeroPorExtenso(depois)) pontos -= 2
    // "cinema 2 ingressos 60": o 60 é o valor
    if (!d.moeda && !d.decimal && d.valor >= 2 && d.valor <= 20 && ehPlural(depois)) pontos -= 4
    if (!d.moeda && !d.decimal && MEDIDAS.has(depois)) pontos -= 9
    if (pontos > -4) {
      marcas.push({ k: "valor", pos: i, fim: d.fim, valor: d.valor, pontos })
      i = d.fim - 1
    }
  }
  // "3 camisas por 50 cada": o total é 150
  for (const v of marcas.filter((m) => m.k === "valor")) {
    if (p(v.fim) !== "cada") continue
    const n = marcas.findLast((m): m is Extract<Marca, { k: "valor" }> => m.k === "valor" && m.pos < v.pos && Number.isInteger(m.valor) && m.valor >= 2 && m.valor <= 50)
    usar(v.fim, v.fim + (/^(um|uma)$/.test(p(v.fim + 1)) ? 2 : 1))
    if (!n) continue
    v.valor = Math.round(v.valor * n.valor * 100) / 100
    v.pontos += 9
    marcas.splice(marcas.indexOf(n), 1)
  }
  const valores = marcas.filter((m) => m.k === "valor")
  const cadaParcela = marcas.some((m) => m.k === "parcelas" && m.cada)
  if (!valores.length && !cadaParcela) return null

  // ---------- Divide em lançamentos ----------
  type Trecho = { ini: number; fim: number; sep: string }
  const dentroDeValor = (i: number) => valores.some((v) => i >= v.pos && i < v.fim)
  const trechos: Trecho[] = []
  let ini = 0
  let sep = ""
  for (let i = 0; i <= toks.length; i++) {
    if (i < toks.length && !(livre(i) && SEPARADORES.has(toks[i].n) && !dentroDeValor(i))) continue
    if (i > ini) trechos.push(...semSeparador({ ini, fim: i, sep }))
    if (i > ini || !sep) sep = toks[i]?.n ?? ""
    ini = i + 1
  }
  /** "uber 23 almoço 38" (ditado, sem vírgula): nome e valor se alternam */
  function semSeparador(t: Trecho): Trecho[] {
    let vs = valores.filter((v) => v.pos >= t.ini && v.pos < t.fim).sort((a, b) => a.pos - b.pos)
    const nomesAntes = (lista: typeof vs) => lista.filter((v, k) => temNome(k ? lista[k - 1].fim : t.ini, v.pos)).length
    const nomesDepois = (lista: typeof vs) => lista.filter((v, k) => temNome(v.fim, lista[k + 1]?.pos ?? t.fim)).length
    while (vs.length > 1) {
      const nomeValor = nomesAntes(vs) === vs.length
      if (nomeValor || nomesDepois(vs) === vs.length) {
        const cortes = nomeValor ? vs.slice(0, -1).map((v) => v.fim) : vs.slice(1).map((v) => v.pos)
        return [t.ini, ...cortes].map((c, k) => ({ ini: c, fim: cortes[k] ?? t.fim, sep: k ? "," : t.sep }))
      }
      // Sobra número: o mais fraco (ex.: "2 pizzas 90") é quantidade
      const pior = vs.reduce((a, b) => (b.pontos < a.pontos ? b : a))
      vs = vs.filter((v) => v !== pior)
    }
    return [t]
  }

  type Parte = Trecho & { valor: (typeof valores)[number] | null; nome: string; marcas: Marca[] }
  const partes = trechos.map((t): Parte => {
    const dele = marcas.filter((m) => m.pos >= t.ini && m.pos < t.fim)
    const vs = valores.filter((v) => v.pos >= t.ini && v.pos < t.fim)
    const valor = vs.length ? vs.reduce((a, b) => (b.pontos > a.pontos ? b : a)) : null
    return { ...t, valor, nome: nomeEntre(t.ini, t.fim, valor), marcas: dele }
  })
  /** O que sobrou do trecho, sem as palavras de ligação das pontas */
  function nomeEntre(a: number, b: number, valor: { pos: number; fim: number } | null) {
    const pedacos: Token[][] = [[]]
    for (let k = a; k < b; k++) {
      const meu = toks[k].nome !== null
      if (!meu && (toks[k].usado || (valor && k >= valor.pos && k < valor.fim) || PONTUACAO.has(toks[k].n))) pedacos.push([])
      else pedacos.at(-1)!.push(toks[k])
    }
    let nome = ""
    for (const ped of pedacos) {
      const l = [...ped]
      while (l.length && l.at(-1)!.nome === null && soltaOuLigacao(l.at(-1)!.n)) l.pop()
      // No meio da frase a ligação faz sentido: "almoço 38 com a Ana" → "Almoço com a Ana"
      while (l.length && l[0].nome === null && (nome ? SOLTAS.has(l[0].n) : soltaOuLigacao(l[0].n))) l.shift()
      const texto = l.map((x, k) => (x.nome === "" ? "" : (k ? x.antes.replace(/\s+/g, " ") || " " : "") + (x.nome ?? x.t))).join("")
      if (texto) nome += (nome ? " " : "") + texto + (texto.includes("(") && !texto.includes(")") ? ")" : "")
    }
    return nome
  }

  const temParcelaComValor = (x: Parte) => x.marcas.some((m) => m.k === "parcelas" && m.cada)
  const temValor = (x: Parte) => !!x.valor || temParcelaComValor(x)
  const valorPrimeiro = (() => {
    const x = partes.find((y) => temValor(y) && y.nome)
    return !!x?.valor && !temNome(x.ini, x.valor.pos)
  })()
  const juntarPartes = (a: Parte, b: Parte): Parte => ({
    ini: a.ini,
    fim: b.fim,
    sep: a.sep,
    valor: a.valor ?? b.valor,
    nome: a.nome && b.nome ? `${a.nome}${/^[a-z]/.test(b.sep) ? ` ${b.sep} ` : b.sep === "," ? ", " : " "}${b.nome}` : a.nome || b.nome,
    marcas: [...a.marcas, ...b.marcas],
  })
  const prontas: Parte[] = []
  const deTodos: Marca[] = []
  let espera: Parte | null = null
  for (const x of partes) {
    // "Posto 7, 150 reais": o valor é o segundo, e o 7 volta para o nome
    const antes = prontas.at(-1)
    if (x.valor && !x.nome && !espera && x.sep === "," && antes?.valor && antes.nome && x.valor.pontos > antes.valor.pontos && antes.valor.pontos < 5) {
      antes.nome = nomeEntre(antes.ini, antes.fim, null)
      antes.valor = x.valor
      antes.fim = x.fim
      antes.marcas.push(...x.marcas)
      continue
    }
    if (!temValor(x) && !x.nome) {
      // Só "ontem", "no cartão", "tudo no Nubank": vale para o que está em volta
      const anterior = prontas.at(-1)
      if (espera) espera = juntarPartes(espera, x)
      else if (anterior && x !== partes.at(-1) && !x.marcas.some((m) => m.k === "tudo")) anterior.marcas.push(...x.marcas)
      else deTodos.push(...x.marcas)
      continue
    }
    if (espera && !(temValor(espera) && temValor(x))) {
      const junta: Parte = juntarPartes(espera, x)
      espera = null
      if (temValor(junta) && junta.nome) prontas.push(junta)
      else espera = junta
    } else if (temValor(x) && x.nome) {
      if (espera) prontas.push(espera)
      espera = null
      prontas.push(x)
    } else if (!temValor(x) && prontas.length && (valorPrimeiro || x === partes.at(-1))) {
      // "50 em pão e leite": o resto do nome
      prontas[prontas.length - 1] = juntarPartes(prontas.at(-1)!, x)
    } else {
      if (espera) prontas.push(espera)
      espera = x
    }
  }
  if (espera) prontas.push(espera)
  const comValor = prontas.filter(temValor)
  if (!comValor.length) return null

  // ---------- O que vale para todos ----------
  type MarcaDe<K extends Marca["k"]> = Extract<Marca, { k: K }>
  const de = <K extends Marca["k"]>(x: { marcas: Marca[] }, k: K) => x.marcas.filter((m): m is MarcaDe<K> => m.k === k)
  const primeira = comValor[0]
  const ultima = comValor.at(-1)!
  if (comValor.length > 1) {
    const miolo = (x: Parte) => {
      const posicoes = [x.valor?.pos ?? x.ini]
      for (let k = x.ini; k < x.fim; k++) if (toks[k].nome !== null || (livre(k) && !soltaOuLigacao(toks[k].n))) posicoes.push(k)
      return { de: Math.min(...posicoes), ate: Math.max(...posicoes) }
    }
    const assunto = (m: Marca) => (m.k === "data" || m.k === "entidade" ? m.k : m.k === "banco" || m.k === "modo" ? "onde" : null)
    // "ontem gastei 30 no iFood e 50 de gasolina"
    deTodos.push(...primeira.marcas.filter((m) => assunto(m) && m.pos < miolo(primeira).de))
    // "uber 23 e almoço 38 no Nubank": vale para os dois, a não ser que outro já diga o seu
    const jaDito = new Set(comValor.slice(0, -1).flatMap((x) => x.marcas.map(assunto)))
    // "almoço 38 e tênis 360 em 3x no Santander": o cartão das parcelas é só delas
    if (de(ultima, "parcelas").some((m) => m.n > 1)) jaDito.add("onde")
    deTodos.push(...ultima.marcas.filter((m) => assunto(m) && !jaDito.has(assunto(m)) && m.pos > miolo(ultima).ate))
  }

  // O que continua valendo no item seguinte: "gastei 30 no iFood ontem e 50 no mercado"
  let anterior: { data?: MarcaDe<"data">; tipo?: MarcaDe<"tipo">; valorAntes: boolean } | null = null
  const itens = comValor.map((x): ItemDaFrase => {
    const todos = { marcas: deTodos }
    const valorAntes = !!x.valor && !temNome(x.ini, x.valor.pos)
    const segue: typeof anterior = x.sep === "e" || x.sep === "," || x.sep === "mais" ? anterior : null
    const marcaData = de(x, "data").at(-1) ?? de(todos, "data").at(-1) ?? segue?.data
    // "recebi 200 do João, mercado 50": mudou o jeito de falar, então o "recebi" não vale para o mercado
    const marcaTipo = de(x, "tipo").at(-1) ?? (segue?.valorAntes === valorAntes ? segue?.tipo : undefined)
    anterior = { data: marcaData, tipo: marcaTipo, valorAntes }
    const parcela = de(x, "parcelas").at(-1)
    const banco = de(x, "banco").at(-1) ?? de(todos, "banco").at(-1)
    const modos = de(x, "modo").length ? de(x, "modo") : de(x, "banco").length ? [] : de(todos, "modo")
    const parcelas = parcela?.n ?? 1
    const modo = parcelas > 1 ? "cartao" : (modos.at(-1)?.modo ?? (banco && !banco.contas.length ? "cartao" : (banco && !banco.cartoes.length) || marcaTipo?.tipo === "receita" ? "conta" : null))
    const valor = parcela?.cada ? Math.round(parcela.cada * parcelas * 100) / 100 : (x.valor?.valor ?? null)
    const descricao = x.nome || marcaTipo?.nome || modos.find((m) => m.nome)?.nome || ""
    const semDia = marcaData ? marcaData.iso === null : tempoEm(x.valor?.pos ?? x.ini) === "futuro"
    return {
      descricao: descricao ? descricao.charAt(0).toLocaleUpperCase("pt-BR") + descricao.slice(1) : "",
      valor,
      tipo: marcaTipo?.tipo ?? null,
      data: marcaData?.iso ?? null,
      hora: de(x, "hora").at(-1)?.hora ?? "",
      modo,
      contas: modo === "cartao" ? [] : (banco?.contas ?? []),
      cartoes: modo === "conta" ? [] : (banco?.cartoes ?? []),
      entidade: (de(x, "entidade").at(-1) ?? de(todos, "entidade").at(-1))?.entidade ?? null,
      parcelas,
      falta: [...(descricao ? [] : (["descricao"] as const)), ...(valor ? [] : (["valor"] as const)), ...(semDia ? (["data"] as const) : [])],
    }
  })

  const bancos = marcas.filter((m): m is MarcaDe<"banco"> => m.k === "banco" && m.contas.length > 0)
  const entreContas =
    (new Set(bancos.map((m) => m.contas[0])).size > 1 && (bancos.some((m) => m.destino) || todas.some((x) => TRANSFERIU.has(x)))) || todas.some((x) => GUARDOU.has(x))
  const estorno = itens.some((x) => x.modo === "cartao" && x.tipo === "receita")
  const v = comValor[0].valor
  // "IPTU 2026": um ano sozinho é mais nome do que valor
  const ano = !!v && Number.isInteger(v.valor) && v.valor >= 2020 && v.valor <= 2035 && v.pontos < 5
  return {
    itens,
    foraDaqui: entreContas ? "transferencia" : fatura ? "fatura" : estorno ? "estorno" : null,
    aviso: repetir ? "repetir" : emprestou ? "emprestimo" : vendeu ? "venda" : null,
    forte: itens.length > 1 || temVerbo || (!ano && (v?.valor ?? 10) >= 10) || (v?.pontos ?? 0) >= 5 || marcas.some((m) => m.k !== "valor" && m.k !== "tudo"),
    temVerbo,
  }
}

const PERGUNTA = new RegExp(
  "^(quero|queria|gostaria|gastos|despesas|receitas|parcelas|faturas|saldos?|lancamentos|vendas|extrato|lucro|media|total|maior|menor|ultim|top|quant[oa]s?|qual|quais|quando|onde|como|quem|cade|tem|tenho|vou ter|" +
    "posso|consigo|da (pra|para)|sera|o que|que|por ?que|me (diz|diga|mostr|fal|explic)|e (se|em|no|na|o|a|quant|qual)|se|preciso (saber|ver|vender)|falta)\\b" +
    // Verbos de consulta e de mudança, em qualquer forma: "mostra", "compare", "corrige"
    "|^(mostr|list|compar|calcul|som[ae]|simul|explic|resum|apag|corrig|corrij|mud[ae]|exclu|alter|edit|remov|cancel|delet|desfa)",
)
const COMPARA = /\b(acima|abaixo) de\b|\b(mais|menos|maior(es)?|menor(es)?) (de|que|do que)\b|\bentre\b.*\be\b|\bou (foi|nao|mais|menos|sera)\b/

/** No chat: a frase conta um lançamento ("gastei 45 no mercado"), em vez de fazer uma pergunta */
export function contaLancamento(texto: string, leitura: LeituraDaFrase | null): leitura is LeituraDaFrase {
  // "Transferi 200 do Inter pro Nubank" não tem nome, mas o aviso de que não entra por aqui já responde
  if (!leitura || !leitura.itens.every((x) => x.valor && (x.descricao || leitura.foraDaqui))) return false
  const t = semAcento(texto).trim()
  // "Pode lançar 45 no mercado?" é pedido, mesmo com cara de pergunta
  PEDIDO.lastIndex = 0
  if (PEDIDO.test(texto) || COMANDOS.has(palavrasDe(t)[0] ?? "")) return true
  if (/\?\s*$/.test(t)) return false
  if (/^(tenho (que|de) (pagar|receber)|e (gastei|paguei|comprei|recebi))\b/.test(t)) return true
  if (PERGUNTA.test(t) || COMPARA.test(t)) return false
  // Sem "gastei", banco ou data, só frases curtas: "mercado 45"
  return leitura.forte && (leitura.temVerbo || leitura.itens.length > 1 || leitura.itens.some((x) => x.data || x.modo || x.contas.length || x.cartoes.length) || t.split(/\s+/).length <= 6)
}
