// Sugere a categoria de um lançamento pela descrição: primeiro pelo que você já lançou
// (mesma descrição ou parecida), depois por palavras conhecidas e pelo nome das categorias.

import { chaveNome } from "@/lib/categorias"
import { sugerirCategoria as sugerirPorRegra } from "@/lib/importacao/comum"

export type RegistroHistorico = { texto: string; categoria_id: string; receita: boolean; data: string }
export type CategoriaBase = { id: string; nome: string; tipo: "despesa" | "receita"; ativa: boolean; categoria_pai_id: string | null }
export type SugestaoCategoria = {
  id: string
  pontos: number
  /** Por que foi sugerida (mostrado abaixo do nome) */
  motivo: string
  /** Quantas vezes essa descrição (igual) já foi lançada nessa categoria */
  vezes: number
}

// Palavras que não dizem nada sobre a categoria
const VAZIAS = new Set(
  "de da do das dos e em no na nos nas com para pra por o a os as um uma pix enviado enviada recebido recebida pagamento pago compra debito credito transferencia ted doc boleto".split(
    " ",
  ),
)

/** Palavras com significado: "Pix enviado · Padaria do Zé" → ["padaria", "ze"] */
export function palavras(texto: string) {
  return chaveNome(texto)
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(" ")
    .filter((p) => p.length >= 2 && !VAZIAS.has(p) && !/^\d+$/.test(p))
}

// Regras a mais (subcategorias e receitas), antes das regras gerais da importação
const REGRAS_EXTRAS: [RegExp, string[]][] = [
  [/salario|holerite|contracheque/, ["Salário"]],
  [/\bfgts\b/, ["FGTS"]],
  [/decimo|13o/, ["Salario Décimo"]],
  [/reembols/, ["Reembolso"]],
  [/rendiment|\bcdb\b|tesouro|dividend/, ["Rendimentos"]],
  [/pro ?labore/, ["Pró-labore"]],
  [/freela|bico|trabalho extra/, ["Trabalho extra"]],
  [/padaria|\bpao\b/, ["Padaria", "Alimentação"]],
  [/acougue|carne/, ["Açougue", "Alimentação"]],
  [/\bfeira\b/, ["Feira", "Alimentação"]],
  [/capinha|capa |pelicula|carregador|cabo |fone|acessorio/, ["Compra acessórios"]],
  [/frutaria|hortifruti|verdura/, ["Frutaria", "Alimentação"]],
  [/almoco|janta|lanche|marmita|restaurante|pizza|hamburg|acai|sorvete/, ["Alimentação fora", "Alimentação"]],
  [/ifood|delivery|99 ?food|rappi/, ["Delivery", "Alimentação"]],
  [/aluguel/, ["Aluguel", "Moradia"]],
  [/energia|\bluz\b|equatorial|enel|cemig|celpa/, ["Energia", "Moradia"]],
  [/internet|\bvivo\b|\bclaro\b|\btim\b|celular|recarga/, ["Telefone Internet", "Moradia"]],
  [/\bgas\b|botijao/, ["Gás", "Moradia"]],
  [/oferta|dizimo/, ["Oferta"]],
  [/presente|aniversario/, ["Presentes", "Doação/Presente"]],
  [/cabelo|barbearia|barbeiro|manicure|salao|perfume/, ["Cuidados pessoais"]],
  [/roupa|camisa|calca|tenis|sapato/, ["Vestuário"]],
  [/gasolina|etanol|alcool|diesel|abastec/, ["Combustível"]],
  [/mercado|supermerc|atacad/, ["Mercado", "Supermercado"]],
]

/** Categoria pelo nome ("Mercado") ou pela sub ("Alimentação › Mercado"); só as ativas */
function porNome(nome: string, cats: CategoriaBase[]) {
  const k = chaveNome(nome)
  return cats.find((c) => c.ativa && chaveNome(c.nome) === k) ?? null
}

/** Textos do histórico já normalizados: a importação pergunta dezenas de vezes sobre a mesma lista */
const preparados = new WeakMap<RegistroHistorico[], { k: string; rp: string[] }[]>()
function preparar(historico: RegistroHistorico[]) {
  let p = preparados.get(historico)
  if (!p) preparados.set(historico, (p = historico.map((r) => ({ k: chaveNome(r.texto), rp: palavras(r.texto) }))))
  return p
}

/** Quanto mais recente, mais pesa (de 1 a 2, no último ano) */
function pesoData(data: string, hoje: string) {
  const dias = (Date.parse(hoje) - Date.parse(data)) / 86_400_000
  return 1 + Math.max(0, 1 - dias / 365)
}

export function sugerirCategorias(
  descricao: string,
  historico: RegistroHistorico[],
  categorias: CategoriaBase[],
  { limite = 3, hoje = new Date().toISOString().slice(0, 10), tipo }: { limite?: number; hoje?: string; tipo?: "despesa" | "receita" } = {},
): SugestaoCategoria[] {
  const q = chaveNome(descricao)
  if (q.length < 2) return []
  const qPalavras = palavras(descricao)
  const ativas = new Map(categorias.filter((c) => c.ativa).map((c) => [c.id, c]))
  type Acum = { pontos: number; exato: number; parecidoSoma: number; vezes: number; parecido: string | null; parecidoPontos: number; regra: boolean; nomeNoTexto: boolean }
  const acc = new Map<string, Acum>()
  const de = (id: string) => {
    let a = acc.get(id)
    if (!a) acc.set(id, (a = { pontos: 0, exato: 0, parecidoSoma: 0, vezes: 0, parecido: null, parecidoPontos: 0, regra: false, nomeNoTexto: false }))
    return a
  }

  // 1) Histórico: a mesma descrição vale muito; parecida vale menos, proporcional a quanto as
  //    palavras batem (e com teto: muitos "Mercado Mercadolivre" não viram certeza para "mercado")
  const textos = preparar(historico)
  for (const [i, r] of historico.entries()) {
    if (!ativas.has(r.categoria_id)) continue
    const { k, rp } = textos[i]
    const w = pesoData(r.data, hoje)
    if (k === q) {
      const a = de(r.categoria_id)
      a.exato += 10 * w
      a.vezes++
      continue
    }
    if (!qPalavras.length) continue
    if (!rp.length) continue
    const comuns = qPalavras.filter((x) => rp.some((y) => y === x || (y.length >= 4 && x.length >= 4 && (y.startsWith(x) || x.startsWith(y))))).length
    if (!comuns) continue
    const cobertura = comuns / Math.max(qPalavras.length, rp.length)
    const p = (k.startsWith(q) || q.startsWith(k) ? 4 : 3) * w * cobertura
    const a = de(r.categoria_id)
    a.parecidoSoma += p
    if (p > a.parecidoPontos) {
      a.parecido = r.texto
      a.parecidoPontos = p
    }
  }
  for (const a of acc.values()) a.pontos += Math.min(a.exato, 50) + Math.min(a.parecidoSoma, 9)

  // 2) Palavras conhecidas (mercado, uber, farmácia, salário...)
  const t = ` ${q.replace(/[^a-z0-9 ]+/g, " ")} `
  const nomesRegra: string[] = []
  for (const [re, nomes] of REGRAS_EXTRAS) if (re.test(t)) nomesRegra.push(...nomes)
  // Sem "pix", "débito"...: na importação "pix" vira Serviços, aqui não diz nada
  const geral = qPalavras.length ? sugerirPorRegra(qPalavras.join(" ")) : null
  if (geral) nomesRegra.push(geral)
  let peso = 6
  for (const nome of nomesRegra) {
    const c = porNome(nome, categorias)
    if (!c || acc.get(c.id)?.regra) continue
    const a = de(c.id)
    a.pontos += peso
    a.regra = true
    peso = Math.max(2, peso - 1.5)
  }

  // 3) O nome da categoria aparece na descrição ("Farmácia Pague Menos" → Farmácia)
  for (const c of ativas.values()) {
    const kn = chaveNome(c.nome)
    if (kn.length >= 4 && t.includes(` ${kn} `)) {
      const a = de(c.id)
      a.pontos += 5
      a.nomeNoTexto = true
    }
  }

  // O tipo já escolhido (despesa/receita) pesa um pouco a favor
  if (tipo) for (const [id, a] of acc) if (ativas.get(id)?.tipo !== tipo && !a.vezes) a.pontos *= 0.7

  return [...acc.entries()]
    .filter(([, a]) => a.pontos > 0)
    .sort((x, y) => y[1].pontos - x[1].pontos)
    .slice(0, limite)
    .map(([id, a]) => ({
      id,
      pontos: Math.round(a.pontos * 10) / 10,
      vezes: a.vezes,
      motivo: a.vezes
        ? `Você usou ${a.vezes === 1 ? "1 vez" : `${a.vezes} vezes`} para “${descricao.trim()}”`
        : a.parecido
          ? `Parecido com “${a.parecido}”`
          : a.nomeNoTexto
            ? "O nome da categoria está na descrição"
            : "Pelas palavras da descrição",
    }))
}

/**
 * Confere a descrição antes de seguir: avisa se parece um valor e separa "Mercado 50" em
 * descrição + valor.
 */
export function conferirDescricao(texto: string): { aviso: string | null; separar: { descricao: string; valor: number } | null } {
  const t = texto.trim()
  if (!t) return { aviso: null, separar: null }
  if (/^(r\$\s*)?[\d.,]+$/i.test(t)) return { aviso: "Isso parece um valor. Na descrição vai o nome do gasto (ex.: Mercado).", separar: null }
  const m = t.match(/^(.*\D)\s+(?:r\$\s*)?(\d{1,6}(?:[.,]\d{1,2})?)$/i)
  // "iPhone 13", "Parcela 3", "Apto 12": o número faz parte do nome
  if (m && palavras(m[1]).length && !/(iphone|galaxy|moto|redmi|xiaomi|playstation|ps|xbox|parcela|apto|apartamento|casa|lote|sala|n|no|numero|#)$/i.test(chaveNome(m[1]))) {
    const valor = Number(m[2].replace(",", "."))
    if (valor > 0) return { aviso: null, separar: { descricao: m[1].trim(), valor } }
  }
  if (chaveNome(t).replace(/[^a-z]/g, "").length < 2) return { aviso: "Descrição muito curta: dê um nome que você reconheça depois.", separar: null }
  return { aviso: null, separar: null }
}
