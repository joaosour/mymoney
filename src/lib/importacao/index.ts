import { lerPdfBradesco } from "./bradesco-pdf"
import { lerCsvNubank } from "./nubank-csv"
import type { ItemTexto, LinhaPdf } from "./pdf-linhas"
import { montarLinhas } from "./pdf-linhas"
import { lerPdfSantander } from "./santander-pdf"
import type { LeituraArquivo } from "./tipos"

export { analisar } from "./analise"
export * from "./comparar"
export * from "./tipos"

export const FORMATOS_SUPORTADOS = "Nubank (CSV), Santander (PDF) e Bradesco (PDF)"

/** Escolhe o leitor pelo conteúdo do PDF. */
export function lerLinhasPdf(linhas: LinhaPdf[], arquivo: string): LeituraArquivo {
  const texto = linhas.map((l) => l.texto).join("\n")
  if (/santander/i.test(texto)) return lerPdfSantander(linhas, arquivo)
  if (/bradesco/i.test(texto)) return lerPdfBradesco(linhas, arquivo)
  throw new Error(`Não reconheci o banco desta fatura. Formatos suportados: ${FORMATOS_SUPORTADOS}.`)
}

/** Extrai o texto do PDF no navegador (pdf.js é carregado só quando necessário). */
export async function textoDoPdf(arquivo: File): Promise<LinhaPdf[]> {
  const pdfjs = await import("pdfjs-dist")
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  const doc = await tarefa.promise
  const itens: ItemTexto[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const conteudo = await (await doc.getPage(p)).getTextContent()
    for (const it of conteudo.items) {
      if ("str" in it) itens.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, pagina: p })
    }
  }
  await tarefa.destroy()
  if (itens.length === 0) throw new Error("O PDF não tem texto (parece ser uma imagem escaneada).")
  return montarLinhas(itens)
}

export async function lerArquivoFatura(arquivo: File): Promise<LeituraArquivo> {
  const nome = arquivo.name
  if (/\.pdf$/i.test(nome) || arquivo.type === "application/pdf") {
    return lerLinhasPdf(await textoDoPdf(arquivo), nome)
  }
  if (/\.csv$/i.test(nome) || arquivo.type.includes("csv")) {
    const texto = await arquivo.text()
    const cabecalho = texto.replace(/^﻿/, "").split(/\r?\n/)[0]?.toLowerCase() ?? ""
    if (cabecalho.includes("identificador")) throw new Error("Este CSV é extrato de conta. Importe na aba Extrato.")
    return lerCsvNubank(texto, nome)
  }
  throw new Error(`Formato não suportado. Use ${FORMATOS_SUPORTADOS}.`)
}
