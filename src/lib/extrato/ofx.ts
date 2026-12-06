// Leitor de extrato em OFX (o formato "Money/Quicken" que quase todo banco exporta).
// Aceita o OFX antigo (SGML, sem fechar as marcas) e o novo (XML). Só conta/poupança: o OFX de
// cartão de crédito é fatura (importa em Faturas).

import type { LeituraExtrato, MovimentoBruto } from "./tipos"

/** Código do banco (BANKID / FID) ou nome (ORG) → banco do app */
const BANCOS: [RegExp, string][] = [
  [/^0?260$|nu pagamentos|nubank/i, "nubank"],
  [/^0?323$|^10573521$|mercado ?pago/i, "mercadopago"],
  [/^0?237$|bradesco/i, "bradesco"],
  [/^0?033$|santander/i, "santander"],
  [/^0?341$|ita[uú]/i, "itau"],
  [/^0?077$|banco inter|^inter$/i, "inter"],
  [/^0?001$|banco do brasil/i, "bb"],
  [/^0?104$|caixa/i, "caixa"],
  [/^0?336$|c6/i, "c6"],
]

/** Bytes → texto, respeitando a codificação que o cabeçalho informa (o padrão antigo é Windows-1252) */
export function textoDoOfx(bytes: ArrayBuffer) {
  const inicio = new TextDecoder("ascii").decode(bytes.slice(0, 600))
  const utf8 = /CHARSET:\s*UTF-?8|ENCODING:\s*UTF-?8|encoding="utf-?8"/i.test(inicio)
  if (utf8) return new TextDecoder("utf-8").decode(bytes)
  // Sem aviso de UTF-8: tenta UTF-8 estrito e cai para Windows-1252
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

export const ehOfx = (texto: string) => /<OFX>/i.test(texto) && /<STMTTRN>/i.test(texto)

const desescapar = (t: string) =>
  t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")

/** Valor de uma marca dentro de um trecho: <TAG>valor (até a próxima marca ou fim da linha) */
function campo(trecho: string, tag: string): string | null {
  const m = trecho.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"))
  return m ? desescapar(m[1]).trim() || null : null
}

/** "20261205120000[-3:BRT]" → { data: "2026-12-05", hora: "12:00" } */
function dataOfx(t: string | null): { data: string; hora: string | null } | null {
  const m = t?.match(/^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2}))?/)
  if (!m) return null
  const hora = m[4] && !(m[4] === "00" && m[5] === "00") && !(m[4] === "12" && m[5] === "00") ? `${m[4]}:${m[5]}` : null
  return { data: `${m[1]}-${m[2]}-${m[3]}`, hora }
}

/** "-1.234,56", "-1234.56", "1,234.56" → número */
function valorOfx(t: string | null): number {
  if (!t) return NaN
  let s = t.replace(/\s/g, "")
  const virgula = s.lastIndexOf(",")
  const ponto = s.lastIndexOf(".")
  if (virgula > ponto) s = s.replace(/\./g, "").replace(",", ".")
  else s = s.replace(/,/g, "")
  return Number(s)
}

export function lerOfxExtrato(conteudo: string, arquivo: string): LeituraExtrato {
  if (/<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(conteudo) && !/<BANKMSGSRSV1>/i.test(conteudo))
    throw new Error("Este OFX é de cartão de crédito. Importe a fatura em Faturas (CSV ou PDF).")

  const codigos = [campo(conteudo, "BANKID"), campo(conteudo, "FID"), campo(conteudo, "ORG")].filter(Boolean) as string[]
  const banco = codigos.map((c) => BANCOS.find(([re]) => re.test(c))?.[1]).find(Boolean) ?? "outro"

  const movimentos: MovimentoBruto[] = []
  const erros: LeituraExtrato["erros"] = []
  const blocos = conteudo.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0])
  blocos.forEach((b, k) => {
    const origem = `movimento ${k + 1}`
    const quando = dataOfx(campo(b, "DTPOSTED"))
    const valor = valorOfx(campo(b, "TRNAMT"))
    const nome = campo(b, "NAME")
    const memo = campo(b, "MEMO")
    // MEMO costuma ser a descrição completa; NAME, o resumo (ou o favorecido)
    const descricao = [memo, nome && nome !== memo && !memo?.includes(nome) ? nome : null].filter(Boolean).join(" - ")
    if (!quando || !Number.isFinite(valor) || valor === 0 || !descricao) {
      erros.push({
        origem,
        conteudo: b.replace(/\s+/g, " ").trim().slice(0, 160),
        motivo: !quando ? "data inválida" : !descricao ? "descrição vazia" : "valor inválido",
      })
      return
    }
    movimentos.push({ origem, data: quando.data, descricao, valor, idExterno: campo(b, "FITID"), saldoApos: null, hora: quando.hora })
  })
  // Do mais antigo para o mais novo (alguns bancos mandam ao contrário)
  movimentos.sort((a, b) => a.data.localeCompare(b.data))

  const datas = movimentos.map((m) => m.data)
  const inicio = dataOfx(campo(conteudo, "DTSTART"))?.data ?? datas[0]
  const fim = dataOfx(campo(conteudo, "DTEND"))?.data ?? datas[datas.length - 1]
  const saldoBloco = conteudo.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>)/i)?.[1] ?? ""
  const saldoFinal = valorOfx(campo(saldoBloco, "BALAMT"))
  const dataSaldo = dataOfx(campo(saldoBloco, "DTASOF"))?.data
  // O saldo do arquivo só serve de prova se for o do fim do período
  const saldoValido = Number.isFinite(saldoFinal) && (!dataSaldo || !fim || dataSaldo >= fim)

  return {
    meta: {
      banco,
      formato: "ofx",
      arquivo,
      titular: null,
      periodo: datas.length ? { inicio: inicio <= datas[0] ? inicio : datas[0], fim: fim >= datas[datas.length - 1] ? fim : datas[datas.length - 1] } : null,
      saldoInicial: null,
      saldoFinal: saldoValido ? saldoFinal : null,
      totalEntradas: null,
      totalSaidas: null,
    },
    movimentos,
    erros,
    totalCandidatas: blocos.length,
  }
}
