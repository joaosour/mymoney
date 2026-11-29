// Leitores de extrato: Nubank (CSV e PDF) e Mercado Pago (PDF).

import { lerData, lerValor } from "@/lib/importacao/comum"
import type { LinhaPdf } from "@/lib/importacao/pdf-linhas"

import type { LeituraExtrato, MovimentoBruto } from "./tipos"
import { horaNoTexto } from "@/lib/hora"

const RE_DINHEIRO = /^[+-]?\s?\d{1,3}(?:\.\d{3})*,\d{2}$/
const valorDe = (t: string) => lerValor(t.replace(/^R\$\s?/, "").replace(/\s/g, "").replace(/^\+/, ""))

// ---------------- Nubank CSV (Data,Valor,Identificador,Descrição) ----------------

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

export function ehCsvExtratoNubank(conteudo: string) {
  const cab = conteudo.replace(/^﻿/, "").split(/\r?\n/)[0]?.toLowerCase() ?? ""
  return cab.includes("identificador") && cab.includes("valor") && cab.includes("data")
}

export function lerCsvExtratoNubank(conteudo: string, arquivo: string): LeituraExtrato {
  const linhas = conteudo.replace(/^﻿/, "").split(/\r?\n/)
  const cab = dividirCsv(linhas[0]).map((c) => c.trim().toLowerCase())
  const i = {
    data: cab.indexOf("data"),
    valor: cab.indexOf("valor"),
    id: cab.indexOf("identificador"),
    desc: cab.findIndex((c) => c.startsWith("descri")),
  }
  const movimentos: MovimentoBruto[] = []
  const erros: LeituraExtrato["erros"] = []
  let totalCandidatas = 0
  linhas.slice(1).forEach((l, k) => {
    if (!l.trim()) return
    totalCandidatas++
    const c = dividirCsv(l)
    const origem = `linha ${k + 2}`
    const data = lerData(c[i.data] ?? "")
    // O CSV do Nubank usa ponto decimal ("-7.10")
    const valor = Number((c[i.valor] ?? "").trim())
    const descricao = (c[i.desc] ?? "").trim()
    if (!data || !Number.isFinite(valor) || valor === 0 || !descricao) {
      erros.push({ origem, conteudo: l, motivo: !data ? "data inválida" : !descricao ? "descrição vazia" : "valor inválido" })
      return
    }
    movimentos.push({ origem, data, descricao, valor, idExterno: (c[i.id] ?? "").trim() || null, saldoApos: null })
  })
  const datas = movimentos.map((m) => m.data).sort()
  return {
    meta: {
      banco: "nubank",
      formato: "csv",
      arquivo,
      titular: null,
      periodo: datas.length ? { inicio: datas[0], fim: datas[datas.length - 1] } : null,
      saldoInicial: null,
      saldoFinal: null,
      totalEntradas: null,
      totalSaidas: null,
    },
    movimentos,
    erros,
    totalCandidatas,
  }
}

// ---------------- Nubank PDF ----------------

const MESES: Record<string, string> = {
  JAN: "01", FEV: "02", MAR: "03", ABR: "04", MAI: "05", JUN: "06",
  JUL: "07", AGO: "08", SET: "09", OUT: "10", NOV: "11", DEZ: "12",
}
const MESES_LONGOS: Record<string, string> = {
  JANEIRO: "01", FEVEREIRO: "02", "MARÇO": "03", MARCO: "03", ABRIL: "04", MAIO: "05", JUNHO: "06",
  JULHO: "07", AGOSTO: "08", SETEMBRO: "09", OUTUBRO: "10", NOVEMBRO: "11", DEZEMBRO: "12",
}

/** Junta pedaços de descrição quebrados em linhas ("•••." + "240.672-••" -> "•••.240.672-••"). */
function juntar(a: string, b: string) {
  // "SOUSA -" + "61.367.911/0001-46" é separador " - " quebrado: mantém o espaço
  if (/\s-$/.test(a)) return `${a} ${b}`
  return /[./-]$/.test(a) && /^[\d•/]/.test(b) ? a + b : `${a} ${b}`
}

const RODAPE_NUBANK =
  /^(Tem alguma dúvida|metropolitanas|Caso a solução|disponíveis em|Extrato gerado|VALORES EM R\$|O saldo líquido|Saldo do dia|Rendimento líquido)/i
/** Avisos legais do fim do extrato: nada depois deles é movimento. */
const FIM_NUBANK = /^(O saldo líquido|Não nos responsabilizamos|Asseguramos a autenticidade|Nu Financeira S\.A\.)/i

export function lerPdfExtratoNubank(linhas: LinhaPdf[], arquivo: string): LeituraExtrato {
  // As 3 primeiras linhas da página 1 (nome, CPF/agência, número da conta) se repetem no topo de cada página
  const cabecalho = new Set(linhas.filter((l) => l.pagina === 1).slice(0, 3).map((l) => l.texto))
  const titular = linhas[0]?.texto ?? null

  const resumo = (re: RegExp) => {
    // A primeira linha do rótulo que tenha valor (o resumo vem antes das movimentações)
    const temValor = (x: LinhaPdf) => x.segmentos.slice(1).some((s) => RE_DINHEIRO.test(s.replace(/\s/g, "")))
    const l = linhas.find((x) => re.test(x.segmentos[0] ?? "") && temValor(x))
    const v = l?.segmentos.find((s, i) => i > 0 && RE_DINHEIRO.test(s.replace(/\s/g, "")))
    return v ? valorDe(v) : null
  }
  const per = linhas
    .map((l) => l.texto.match(/(\d{2}) DE ([A-ZÇ]+) DE (\d{4}) a (\d{2}) DE ([A-ZÇ]+) DE (\d{4})/i))
    .find(Boolean)
  const periodo = per
    ? {
        inicio: `${per[3]}-${MESES_LONGOS[per[2].toUpperCase()]}-${per[1]}`,
        fim: `${per[6]}-${MESES_LONGOS[per[5].toUpperCase()]}-${per[4]}`,
      }
    : null

  const movimentos: MovimentoBruto[] = []
  const erros: LeituraExtrato["erros"] = []
  let dentro = false
  let data: string | null = null
  let sinal = -1
  let atual: { mov: MovimentoBruto; tipo: string; contra: string } | null = null
  const fechar = () => {
    if (!atual) return
    atual.mov.descricao = atual.contra ? `${atual.tipo} - ${atual.contra}` : atual.tipo
    movimentos.push(atual.mov)
    atual = null
  }

  for (const l of linhas) {
    if (!dentro) {
      if (/^Movimentações$/i.test(l.texto)) dentro = true
      continue
    }
    if (FIM_NUBANK.test(l.texto)) {
      fechar()
      dentro = false
      continue
    }
    if (cabecalho.has(l.texto) || RODAPE_NUBANK.test(l.texto) || /^\d{2} DE [A-ZÇ]+ DE \d{4} a /i.test(l.texto)) continue

    const s = l.segmentos
    const cabData = s[0]?.match(/^(\d{2}) ([A-Z]{3}) (\d{4})$/)
    if (cabData) {
      fechar()
      data = `${cabData[3]}-${MESES[cabData[2]]}-${cabData[1]}`
      if (/Total de entradas/i.test(s[1] ?? "")) sinal = 1
      if (/Total de saídas/i.test(s[1] ?? "")) sinal = -1
      continue
    }
    if (/^Total de (entradas|saídas)$/i.test(s[0] ?? "")) {
      fechar()
      sinal = /entradas/i.test(s[0]) ? 1 : -1
      continue
    }
    const ultimo = s[s.length - 1] ?? ""
    if (s.length >= 2 && RE_DINHEIRO.test(ultimo) && data) {
      fechar()
      const v = valorDe(ultimo)
      if (v == null) {
        erros.push({ origem: `pág. ${l.pagina}`, conteudo: l.texto, motivo: "valor inválido" })
        continue
      }
      atual = {
        mov: { origem: `pág. ${l.pagina}`, data, descricao: "", valor: sinal * Math.abs(v), idExterno: null, saldoApos: null, hora: horaNoTexto(l.texto) },
        tipo: s[0],
        contra: s.slice(1, -1).join(" "),
      }
      continue
    }
    // Continuação da descrição do movimento anterior. Parágrafos longos (avisos de rodapé) não entram,
    // e uma descrição que já terminou no número da conta está completa.
    // "Estorno - Compra no débito via" ‖ "99Food" + "NuPay": o pedaço completa o tipo, não o destinatário
    if (atual && /\bvia$/i.test(atual.tipo) && l.texto.length <= 20) {
      atual.tipo = `${atual.tipo} ${l.texto}`
      continue
    }
    const completa = atual && /Conta:\s?\d[\d.]*-?[\dXx]$/.test(atual.contra)
    if (atual && !completa && l.texto.length <= 70) atual.contra = atual.contra ? juntar(atual.contra, l.texto) : l.texto
  }
  fechar()

  return {
    meta: {
      banco: "nubank",
      formato: "pdf",
      arquivo,
      titular,
      periodo,
      saldoInicial: resumo(/^Saldo inicial$/i),
      saldoFinal: resumo(/^Saldo final do período$/i),
      totalEntradas: resumo(/^Total de entradas$/i),
      totalSaidas: resumo(/^Total de saídas$/i),
    },
    movimentos,
    erros,
    totalCandidatas: movimentos.length + erros.length,
  }
}

// ---------------- Mercado Pago PDF ----------------
// Tabela: Data ‖ Descrição ‖ ID da operação ‖ Valor ‖ Saldo. A descrição quebra em linhas
// acima e abaixo da linha com a data; cada pedaço pertence à linha de data mais próxima.

const RE_DATA_MP = /^(\d{2})-(\d{2})-(\d{4})$/
const RE_RS = /^R\$\s?-?[\d.]+,\d{2}$/

export function lerPdfExtratoMercadoPago(linhas: LinhaPdf[], arquivo: string): LeituraExtrato {
  const texto = linhas.map((l) => l.texto).join("\n")
  const valorApos = (re: RegExp) => {
    const m = texto.match(re)
    return m ? valorDe(m[1]) : null
  }
  const per = texto.match(/Periodo:\s*De\s*(\d{2})-(\d{2})-(\d{4})\s*al\s*(\d{2})-(\d{2})-(\d{4})/i)
  const iTit = linhas.findIndex((l) => /^EXTRATO DE CONTA$/i.test(l.texto))

  type LinhaData = { l: LinhaPdf; partes: { y: number; t: string }[] }
  const comData: LinhaData[] = []
  const soltas: LinhaPdf[] = []
  let dentro = false
  for (const l of linhas) {
    if (!dentro) {
      if (/^DETALHE DOS MOVIMENTOS$/i.test(l.texto)) dentro = true
      continue
    }
    if (/^Data ‖|^Data Descrição/i.test(l.segmentos.join(" ‖ ")) || /^\d+\/\d+$/.test(l.texto) || /Mercado Pago Instituição|mercadopago\.com|^\d{3}\. Encontre/i.test(l.texto))
      continue
    if (RE_DATA_MP.test(l.segmentos[0] ?? "") && l.segmentos.filter((s) => RE_RS.test(s)).length >= 2) comData.push({ l, partes: [] })
    else soltas.push(l)
  }
  // Cada pedaço solto vai para a linha de data mais próxima na mesma página
  for (const s of soltas) {
    let melhor: LinhaData | null = null
    for (const d of comData) {
      if (d.l.pagina !== s.pagina) continue
      if (!melhor || Math.abs(d.l.y - s.y) < Math.abs(melhor.l.y - s.y)) melhor = d
    }
    if (melhor && Math.abs(melhor.l.y - s.y) <= 14) melhor.partes.push({ y: s.y, t: s.texto })
  }

  const movimentos: MovimentoBruto[] = []
  const erros: LeituraExtrato["erros"] = []
  for (const { l, partes } of comData) {
    const s = l.segmentos
    const [, dd, mm, aaaa] = s[0].match(RE_DATA_MP)!
    const iId = s.findIndex((x, i) => i > 0 && /^\d{9,}$/.test(x))
    const reais = s.filter((x) => RE_RS.test(x))
    const valor = valorDe(reais[reais.length - 2])
    const saldo = valorDe(reais[reais.length - 1])
    const meio = s.slice(1, iId > 0 ? iId : 1).join(" ")
    const acima = partes.filter((p) => p.y > l.y).sort((a, b) => b.y - a.y).map((p) => p.t)
    const abaixo = partes.filter((p) => p.y < l.y).sort((a, b) => b.y - a.y).map((p) => p.t)
    const descricao = [...acima, meio, ...abaixo].filter(Boolean).join(" ").replace(/\s+/g, " ").trim()
    if (valor == null || valor === 0) {
      erros.push({ origem: `pág. ${l.pagina}`, conteudo: l.texto, motivo: "valor inválido" })
      continue
    }
    const id = iId > 0 ? s[iId] : null
    movimentos.push({
      origem: `pág. ${l.pagina}`,
      data: `${aaaa}-${mm}-${dd}`,
      descricao: descricao || "(sem descrição)",
      valor,
      // O reembolso usa o mesmo ID do Pix original: o valor diferencia os dois
      idExterno: id ? `${id}|${valor.toFixed(2)}` : null,
      saldoApos: saldo,
      hora: horaNoTexto(l.texto),
    })
  }

  return {
    meta: {
      banco: "mercadopago",
      formato: "pdf",
      arquivo,
      titular: iTit >= 0 ? (linhas[iTit + 1]?.texto ?? null) : null,
      periodo: per ? { inicio: `${per[3]}-${per[2]}-${per[1]}`, fim: `${per[6]}-${per[5]}-${per[4]}` } : null,
      saldoInicial: valorApos(/Saldo inicial:\s*(R\$\s?-?[\d.]+,\d{2})/i),
      saldoFinal: valorApos(/Saldo final:\s*(R\$\s?-?[\d.]+,\d{2})/i),
      totalEntradas: valorApos(/Entradas:\s*(R\$\s?-?[\d.]+,\d{2})/i),
      totalSaidas: valorApos(/Saidas:\s*(R\$\s?-?[\d.]+,\d{2})/i),
    },
    movimentos,
    erros,
    totalCandidatas: comData.length,
  }
}

/** Escolhe o leitor pelo conteúdo do PDF. */
export function lerPdfExtrato(linhas: LinhaPdf[], arquivo: string): LeituraExtrato {
  const texto = linhas.map((l) => l.texto).join("\n")
  if (/DETALHE DOS MOVIMENTOS/i.test(texto) && /mercado ?pago/i.test(texto)) return lerPdfExtratoMercadoPago(linhas, arquivo)
  if (/nubank/i.test(texto) && /Movimentações/i.test(texto)) return lerPdfExtratoNubank(linhas, arquivo)
  if (/fatura do seu cart[aã]o|Detalhamento da Fatura|Total desta Fatura|Pagamento M[ií]nimo/i.test(texto))
    throw new Error("Este PDF é fatura de cartão de crédito, não extrato de conta. Importe na aba Faturas.")
  throw new Error("Não reconheci este extrato. Formatos suportados: Nubank (CSV ou PDF) e Mercado Pago (PDF).")
}
