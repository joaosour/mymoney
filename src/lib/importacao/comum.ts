// Funções de leitura reaproveitadas pelos leitores de cada banco.

/** "3.653,65" -> 3653.65 · "- 1,50" -> -1.5 · "4.805,37 -" -> -4805.37 · "10.10" -> 10.1 */
export function lerValor(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, "")
  const negativo = t.startsWith("-") || t.endsWith("-") || (t.startsWith("(") && t.endsWith(")"))
  t = t.replace(/[-()]/g, "").replace(/^R\$/, "")
  if (!/^[\d.,]+$/.test(t)) return null
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".")
  else if ((t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, "")
  const n = Number(t)
  if (!Number.isFinite(n)) return null
  return Math.round((negativo ? -n : n) * 100) / 100
}

/** Valor em reais no formato brasileiro, com sinal opcional antes ou depois */
export const RE_VALOR = /^-?\s?(?:R\$\s?)?\d{1,3}(?:\.\d{3})*,\d{2}(?:\s?-)?$/

/** Aceita AAAA-MM-DD e DD/MM/AAAA */
export function lerData(texto: string): string | null {
  const t = texto.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  return null
}

/**
 * Faturas em PDF trazem só "DD/MM". O ano sai do vencimento: a compra é sempre
 * anterior ao vencimento, então se a data cair depois dele, é do ano anterior.
 */
export function dataComAno(ddmm: string, vencimento: string | null): string | null {
  const m = ddmm.match(/^(\d{2})\/(\d{2})$/)
  if (!m) return null
  const ref = vencimento ?? new Date().toISOString().slice(0, 10)
  let ano = Number(ref.slice(0, 4))
  const iso = (a: number) => `${a}-${m[2]}-${m[1]}`
  if (iso(ano) > ref) ano--
  return iso(ano)
}

export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/** Deixa a descrição mais legível: "Mercado*Mercadolivre" -> "Mercado Mercadolivre" */
export function limparDescricao(texto: string) {
  return texto.replace(/\*/g, " ").replace(/\s+/g, " ").trim()
}

/** Regras simples de categoria (pelos nomes das categorias cadastradas). A ordem importa. */
const REGRAS_CATEGORIA: [RegExp, string][] = [
  [/\biof\b|imposto|tarifa|anuidade|juros|multa|encargo/, "Impostos e taxas"],
  [/posto|shell|ipiranga|petrobras|\bbr mania\b|combust|gasolina/, "Combustível"],
  [/uber|99 ?app|99pop|taxi|onibus|metro|estacion|sem parar|veloe|conectcar/, "Transporte"],
  [/ifood|rappi|delivery|99 ?food|ze delivery/, "Delivery"],
  // antes de "Mercado", senão "Mercado*Mercadolivre" vira supermercado
  [/mercado ?livre|mercadolivre|amazon|shopee|shps|aliexpress|magalu|magazine|americanas|shein|kabum/, "Compras"],
  [/mercado(?! ?livre| ?pago)|supermerc|super center|atacad|assai|carrefour|extra|pao de acucar|hortifruti/, "Mercado"],
  [/restaurante|lanchon|padaria|cafe|burger|pizza|bar |churrasc|sushi/, "Alimentação fora"],
  [/farmac|drogaria|droga|raia|pague menos|panvel/, "Farmácia"],
  [/hospital|clinica|laborat|medic|odonto|dentist|unimed|hapvida|saude/, "Saúde"],
  [/netflix|spotify|disney|hbo|max\b|prime video|youtube|apple com|google|icloud|github|openai|chatgpt|anthropic|claude|microsoft|adobe|canva|hubla/, "Assinaturas"],
  [/vivo|claro|tim\b|oi\b|internet|energia|equatorial|celpa|cosanpa|sabesp|agua/, "Moradia"],
  [/lojas|renner|riachuelo|c ?& ?a|zara|centauro|netshoes|calcad|sapataria|moda/, "Vestuário"],
  [/escola|faculdade|curso|udemy|alura|livraria/, "Educação"],
  [/cinema|ingresso|show|teatro|steam|playstation|xbox|nintendo/, "Lazer"],
  [/hotel|airbnb|booking|latam|gol |azul|decolar|passagem/, "Viagem"],
  [/\bpet\b|petz|cobasi|veterin/, "Pets"],
  [/informatic|eletron|kalunga|fast shop|pichau|terabyte/, "Compras"],
  [/recargapay|nupay|picpay|pix/, "Serviços"],
]

export function sugerirCategoria(titulo: string): string | null {
  const t = ` ${normalizar(titulo)} `
  for (const [re, nome] of REGRAS_CATEGORIA) if (re.test(t)) return nome
  return null
}

export function ehPagamentoDeFatura(titulo: string) {
  return /pagamento (recebido|efetuado|de fatura)|pagto|pagamento antecipado/.test(normalizar(titulo))
}

/** Finais de cartão no texto: "5289 XXXX XXXX 1617" -> "1617" */
export function finaisNoTexto(texto: string): string[] {
  return [...texto.matchAll(/\d{4}\s*X{4}\s*X{4}\s*(\d{4})/gi)].map((m) => m[1])
}
