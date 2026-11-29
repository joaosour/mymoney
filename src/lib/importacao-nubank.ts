// Leitura e análise da fatura do Nubank exportada em CSV (colunas: date,title,amount).
// Não depende de React nem do Supabase, para poder ser testada isoladamente.

import { competenciaDaData, primeiroDiaDoMes, somarMeses } from "@/lib/datas"

export type TipoLinha = "compra" | "estorno" | "credito" | "pagamento"

export type LinhaImportada = {
  chave: string
  /** Número da linha no arquivo (1 = cabeçalho) */
  linhaArquivo: number
  incluir: boolean
  tipo: TipoLinha
  data: string
  descricaoOriginal: string
  descricao: string
  /** Sempre positivo; o sinal vem do tipo */
  valor: number
  categoriaNome: string | null
  entidade: "pessoal" | "empresa"
  parcela: { numero: number; total: number } | null
  /** Chave do grupo de parcelas (mesma compra) */
  grupoParcela: string | null
  /** Para parcelas: lançar as parcelas que ainda virão nas próximas faturas */
  lancarFuturas: boolean
  /** Linha (chave) da compra relacionada, para estornos */
  origemChave: string | null
  avisos: string[]
  /** Já existe um item igual na fatura de destino */
  duplicada: boolean
}

export type GrupoParcelas = {
  chave: string
  descricao: string
  valor: number
  total: number
  numeros: number[]
  /** Todas as parcelas restantes já estão nesta fatura (antecipação) */
  antecipado: boolean
  /** Maior parcela presente */
  ultimaPresente: number
}

export type ErroLeitura = { linhaArquivo: number; conteudo: string; motivo: string }

export type AnaliseImportacao = {
  linhas: LinhaImportada[]
  grupos: GrupoParcelas[]
  erros: ErroLeitura[]
  totalLinhasArquivo: number
  /** Soma com sinal de tudo que foi lido (compras − créditos), igual ao total da fatura */
  totalArquivo: number
  /** Competência sugerida + como foi descoberta */
  competencia: string
  origemCompetencia: string
  periodo: { inicio: string; fim: string } | null
  avisosGerais: string[]
}

// ---------- CSV ----------

function dividirCsv(linha: string): string[] {
  const campos: string[] = []
  let atual = ""
  let aspas = false
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]
    if (aspas) {
      if (c === '"' && linha[i + 1] === '"') {
        atual += '"'
        i++
      } else if (c === '"') aspas = false
      else atual += c
    } else if (c === '"') aspas = true
    else if (c === ",") {
      campos.push(atual)
      atual = ""
    } else atual += c
  }
  campos.push(atual)
  return campos
}

/** "3.653,65" -> 3653.65 · "- 1,50" -> -1.5 · "10.10" -> 10.1 */
export function lerValor(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, "").replace(/^R\$/, "")
  const negativo = t.startsWith("-") || (t.startsWith("(") && t.endsWith(")"))
  t = t.replace(/[-()]/g, "")
  if (!/^[\d.,]+$/.test(t)) return null
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".")
  else if ((t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, "")
  const n = Number(t)
  if (!Number.isFinite(n)) return null
  return Math.round((negativo ? -n : n) * 100) / 100
}

/** Aceita AAAA-MM-DD e DD/MM/AAAA */
export function lerData(texto: string): string | null {
  const t = texto.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  return null
}

// ---------- Interpretação ----------

const RE_PARCELA = /\s*-\s*Parcela\s+(\d+)\s*\/\s*(\d+)\s*$/i

function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/** Deixa a descrição mais legível: "Mercado*Mercadolivre" -> "Mercado Mercadolivre" */
function limparDescricao(texto: string) {
  return texto.replace(/\*/g, " ").replace(/\s+/g, " ").trim()
}

function classificar(titulo: string, valor: number): TipoLinha {
  const t = normalizar(titulo)
  if (/pagamento (recebido|efetuado)|pagamento de fatura/.test(t)) return "pagamento"
  if (valor > 0) return "compra"
  if (/estorno|reembolso|cancelamento/.test(t)) return "estorno"
  return "credito"
}

/** Regras simples de categoria (por nome das categorias cadastradas). */
const REGRAS_CATEGORIA: [RegExp, string][] = [
  [/\biof\b|imposto|tarifa|anuidade|juros|multa/, "Impostos e taxas"],
  [/posto|shell|ipiranga|petrobras|\bbr\b|combust|gasolina|ale /, "Combustível"],
  [/uber|99 ?app|99pop|taxi|onibus|metro|estacion|sem parar|veloe|conectcar/, "Transporte"],
  [/ifood|rappi|delivery|99 ?food|ze delivery/, "Delivery"],
  // antes de "Mercado", senão "Mercado*Mercadolivre" vira supermercado
  [/mercado ?livre|mercadolivre|amazon|shopee|aliexpress|magalu|magazine|americanas|shein|kabum/, "Compras"],
  [/mercado(?! ?livre| ?pago)|supermerc|atacad|assai|carrefour|extra|pao de acucar|hortifruti/, "Mercado"],
  [/restaurante|lanchon|padaria|cafe|burger|pizza|bar |churrasc|sushi/, "Alimentação fora"],
  [/farmac|drogaria|droga|raia|pague menos|panvel/, "Farmácia"],
  [/hospital|clinica|laborat|medic|odonto|dentist|unimed|hapvida/, "Saúde"],
  [/netflix|spotify|disney|hbo|max\b|prime video|youtube|apple com|google|icloud|github|openai|chatgpt|anthropic|claude|microsoft|adobe|canva/, "Assinaturas"],
  [/lojas|renner|riachuelo|c ?& ?a|zara|centauro|netshoes|calcad|moda/, "Vestuário"],
  [/escola|faculdade|curso|udemy|alura|livraria/, "Educação"],
  [/cinema|ingresso|show|teatro|steam|playstation|xbox|nintendo/, "Lazer"],
  [/hotel|airbnb|booking|latam|gol |azul|decolar|passagem/, "Viagem"],
  [/pet|petz|cobasi|veterin/, "Pets"],
  [/recargapay|nupay|picpay|pix/, "Serviços"],
]

export function sugerirCategoria(titulo: string): string | null {
  const t = ` ${normalizar(titulo)} `
  for (const [re, nome] of REGRAS_CATEGORIA) if (re.test(t)) return nome
  return null
}

/** Data de vencimento no nome do arquivo (ex.: Nubank_2026-12-18.csv) */
export function vencimentoDoNomeArquivo(nome: string): string | null {
  const m = nome.match(/(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

// ---------- Análise principal ----------

export function analisarCsvNubank(
  conteudo: string,
  opcoes: { nomeArquivo: string; diaFechamento: number; diaVencimento: number },
): AnaliseImportacao {
  const brutas = conteudo.replace(/^﻿/, "").split(/\r?\n/)
  const erros: ErroLeitura[] = []
  const linhas: LinhaImportada[] = []

  const cabecalho = dividirCsv(brutas[0] ?? "").map((c) => normalizar(c))
  const iData = cabecalho.findIndex((c) => c === "date" || c === "data")
  const iTitulo = cabecalho.findIndex((c) => c === "title" || c === "descricao" || c === "titulo")
  const iValor = cabecalho.findIndex((c) => c === "amount" || c === "valor")
  const temCabecalho = iData >= 0 && iTitulo >= 0 && iValor >= 0
  const [cData, cTitulo, cValor] = temCabecalho ? [iData, iTitulo, iValor] : [0, 1, 2]

  let totalLinhasArquivo = 0
  brutas.forEach((bruta, idx) => {
    if (idx === 0 && temCabecalho) return
    if (bruta.trim() === "") return
    totalLinhasArquivo++
    const campos = dividirCsv(bruta)
    const data = lerData(campos[cData] ?? "")
    const titulo = (campos[cTitulo] ?? "").trim()
    const valor = lerValor(campos[cValor] ?? "")
    const motivo = !data
      ? "data inválida"
      : !titulo
        ? "descrição vazia"
        : valor == null
          ? "valor inválido"
          : valor === 0
            ? "valor zero"
            : null
    if (motivo) {
      erros.push({ linhaArquivo: idx + 1, conteudo: bruta, motivo })
      return
    }

    const tipo = classificar(titulo, valor!)
    const mParcela = titulo.match(RE_PARCELA)
    const base = mParcela ? titulo.replace(RE_PARCELA, "") : titulo
    const parcela = mParcela ? { numero: Number(mParcela[1]), total: Number(mParcela[2]) } : null
    const avisos: string[] = []
    if (parcela && (parcela.numero < 1 || parcela.numero > parcela.total)) {
      avisos.push(`Parcela ${parcela.numero}/${parcela.total} parece inconsistente.`)
    }

    linhas.push({
      chave: `l${idx}`,
      linhaArquivo: idx + 1,
      incluir: tipo !== "pagamento",
      tipo,
      data: data!,
      descricaoOriginal: titulo,
      descricao: limparDescricao(base),
      valor: Math.abs(valor!),
      categoriaNome: tipo === "compra" ? sugerirCategoria(base) : null,
      entidade: "pessoal",
      parcela,
      grupoParcela: parcela ? `${normalizar(base)}|${parcela.total}|${Math.abs(valor!)}` : null,
      lancarFuturas: false,
      origemChave: null,
      avisos,
      duplicada: false,
    })
  })

  // Grupos de parcelas: mesma descrição base + total de parcelas + valor
  const mapaGrupos = new Map<string, LinhaImportada[]>()
  for (const l of linhas) if (l.grupoParcela) mapaGrupos.set(l.grupoParcela, [...(mapaGrupos.get(l.grupoParcela) ?? []), l])
  const grupos: GrupoParcelas[] = [...mapaGrupos.entries()].map(([chave, ls]) => {
    const numeros = ls.map((l) => l.parcela!.numero).sort((a, b) => a - b)
    const total = ls[0].parcela!.total
    const ultimaPresente = numeros[numeros.length - 1]
    return {
      chave,
      descricao: ls[0].descricao,
      valor: ls[0].valor,
      total,
      numeros,
      antecipado: ls.length > 1 && ultimaPresente === total,
      ultimaPresente,
    }
  })

  for (const g of grupos) {
    const ls = mapaGrupos.get(g.chave)!
    if (g.antecipado) {
      for (const l of ls) l.avisos.push(`Parcelas ${g.numeros[0]} a ${g.total} estão todas nesta fatura (antecipação). Nada a lançar no futuro.`)
    } else if (g.ultimaPresente < g.total) {
      // Só a linha da maior parcela presente oferece lançar as próximas
      const ultima = ls.find((l) => l.parcela!.numero === g.ultimaPresente)!
      ultima.lancarFuturas = true
    }
    const repetidas = g.numeros.filter((n, i) => g.numeros.indexOf(n) !== i)
    if (repetidas.length > 0) for (const l of ls) l.avisos.push(`Parcela ${repetidas[0]} aparece mais de uma vez.`)
  }

  // Estornos: procura a compra correspondente (mesmo valor, ou múltiplo exato de uma parcela)
  const compras = linhas.filter((l) => l.tipo === "compra")
  for (const e of linhas.filter((l) => l.tipo === "estorno")) {
    const nomeEstorno = normalizar(e.descricaoOriginal)
    const parecido = (c: LinhaImportada) =>
      normalizar(c.descricao)
        .split(" ")
        .some((p) => p.length >= 4 && nomeEstorno.replace(/\s/g, "").includes(p))
    const igual = compras.find((c) => Math.abs(c.valor - e.valor) < 0.005 && parecido(c))
      ?? compras.find((c) => Math.abs(c.valor - e.valor) < 0.005)
    if (igual) {
      e.origemChave = igual.chave
      e.avisos.push(`Mesmo valor da compra “${igual.descricao}” (linha ${igual.linhaArquivo}).`)
      continue
    }
    const multiplo = compras.find((c) => {
      if (!c.parcela) return false
      const k = e.valor / c.valor
      return Math.abs(k - Math.round(k)) < 0.0001 && Math.round(k) >= 2 && Math.round(k) <= c.parcela.total
    })
    if (multiplo) {
      const k = Math.round(e.valor / multiplo.valor)
      e.origemChave = multiplo.chave
      e.avisos.push(
        `Vale ${k} × ${multiplo.valor.toFixed(2).replace(".", ",")} — as parcelas 1 a ${k} de “${multiplo.descricao}”. A compra provavelmente foi cancelada.`,
      )
      if (multiplo.lancarFuturas) {
        multiplo.lancarFuturas = false
        multiplo.avisos.push(
          `Possível cancelamento: há um estorno de ${k} parcelas (linha ${e.linhaArquivo}). As parcelas futuras ficaram desligadas.`,
        )
      }
    } else {
      e.avisos.push("Não achei a compra original neste arquivo (pode ser de uma fatura anterior).")
    }
  }

  const temAntecipacao = grupos.some((g) => g.antecipado)
  for (const l of linhas) {
    if (l.tipo === "credito" && /antecip/.test(normalizar(l.descricaoOriginal))) {
      l.avisos.push(
        temAntecipacao
          ? "Desconto pela antecipação das parcelas desta fatura. Entra como crédito."
          : "Desconto de antecipação. Entra como crédito.",
      )
    }
    if (l.tipo === "pagamento") l.avisos.push("Pagamento da fatura anterior — não entra como item desta fatura.")
    if (l.tipo === "compra" && !l.categoriaNome) l.avisos.push("Sem categoria sugerida.")
  }

  // Fatura de destino
  const datas = linhas.map((l) => l.data).sort()
  const periodo = datas.length ? { inicio: datas[0], fim: datas[datas.length - 1] } : null
  const venc = vencimentoDoNomeArquivo(opcoes.nomeArquivo)
  let competencia: string
  let origemCompetencia: string
  if (venc) {
    // vencimento no mesmo mês do fechamento ou no seguinte, conforme os dias do cartão
    competencia =
      opcoes.diaVencimento > opcoes.diaFechamento
        ? primeiroDiaDoMes(venc)
        : somarMeses(primeiroDiaDoMes(venc), -1)
    origemCompetencia = `vencimento ${venc.slice(8, 10)}/${venc.slice(5, 7)}/${venc.slice(0, 4)} no nome do arquivo`
  } else {
    const contagem = new Map<string, number>()
    for (const d of datas) {
      const c = competenciaDaData(d, opcoes.diaFechamento)
      contagem.set(c, (contagem.get(c) ?? 0) + 1)
    }
    competencia = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? primeiroDiaDoMes(datas[0] ?? "")
    origemCompetencia = "datas das compras e dia de fechamento do cartão"
  }

  const avisosGerais: string[] = []
  const foraDaFatura = linhas.filter((l) => competenciaDaData(l.data, opcoes.diaFechamento) !== competencia)
  if (foraDaFatura.length > 0) {
    avisosGerais.push(
      `${foraDaFatura.length} item(ns) têm data que, pela regra do fechamento, cairia em outra fatura. Eles serão colocados nesta fatura e marcados como “movidos”.`,
    )
  }

  const totalArquivo =
    Math.round(
      linhas.reduce((acc, l) => acc + (l.tipo === "compra" ? l.valor : l.tipo === "pagamento" ? 0 : -l.valor), 0) *
        100,
    ) / 100

  return { linhas, grupos, erros, totalLinhasArquivo, totalArquivo, competencia, origemCompetencia, periodo, avisosGerais }
}
