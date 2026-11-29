import { textoDoPdf } from "@/lib/importacao"

import { ehCsvExtratoNubank, lerCsvExtratoNubank, lerPdfExtrato } from "./leitores"
import type { LeituraExtrato } from "./tipos"

export * from "./analise"
export * from "./tipos"

export const FORMATOS_EXTRATO = "Nubank (CSV ou PDF) e Mercado Pago (PDF)"

export async function lerArquivoExtrato(arquivo: File): Promise<LeituraExtrato> {
  const nome = arquivo.name
  if (/\.pdf$/i.test(nome) || arquivo.type === "application/pdf") return lerPdfExtrato(await textoDoPdf(arquivo), nome)
  if (/\.csv$/i.test(nome) || arquivo.type.includes("csv")) {
    const texto = await arquivo.text()
    if (ehCsvExtratoNubank(texto)) return lerCsvExtratoNubank(texto, nome)
    if (/^﻿?date,title,amount/i.test(texto)) throw new Error("Este CSV é de fatura de cartão. Importe em Faturas.")
    throw new Error(`CSV não reconhecido. Formatos suportados: ${FORMATOS_EXTRATO}.`)
  }
  throw new Error(`Formato não suportado. Use ${FORMATOS_EXTRATO}.`)
}
