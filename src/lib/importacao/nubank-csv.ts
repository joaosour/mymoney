// Fatura do Nubank exportada em CSV (colunas: date,title,amount).

import { ehPagamentoDeFatura, lerData, lerValor, limparDescricao, normalizar } from "./comum"
import type { LeituraArquivo, LinhaBruta } from "./tipos"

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

const RE_PARCELA = /\s*-\s*Parcela\s+(\d+)\s*\/\s*(\d+)\s*$/i

/** Data de vencimento no nome do arquivo (ex.: Nubank_2026-12-18.csv) */
function vencimentoDoNome(nome: string): string | null {
  const m = nome.match(/(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

export function lerCsvNubank(conteudo: string, arquivo: string): LeituraArquivo {
  const brutas = conteudo.replace(/^﻿/, "").split(/\r?\n/)
  const cabecalho = dividirCsv(brutas[0] ?? "").map((c) => normalizar(c))
  const iData = cabecalho.findIndex((c) => c === "date" || c === "data")
  const iTitulo = cabecalho.findIndex((c) => c === "title" || c === "descricao" || c === "titulo")
  const iValor = cabecalho.findIndex((c) => c === "amount" || c === "valor")
  const temCabecalho = iData >= 0 && iTitulo >= 0 && iValor >= 0
  const [cData, cTitulo, cValor] = temCabecalho ? [iData, iTitulo, iValor] : [0, 1, 2]

  const linhas: LinhaBruta[] = []
  const erros: LeituraArquivo["erros"] = []
  let totalCandidatas = 0

  brutas.forEach((bruta, idx) => {
    if ((idx === 0 && temCabecalho) || bruta.trim() === "") return
    totalCandidatas++
    const origem = `linha ${idx + 1}`
    const campos = dividirCsv(bruta)
    const data = lerData(campos[cData] ?? "")
    const titulo = (campos[cTitulo] ?? "").trim()
    const valor = lerValor(campos[cValor] ?? "")
    const motivo = !data ? "data inválida" : !titulo ? "descrição vazia" : valor == null ? "valor inválido" : valor === 0 ? "valor zero" : null
    if (motivo) {
      erros.push({ origem, conteudo: bruta, motivo })
      return
    }
    const m = titulo.match(RE_PARCELA)
    linhas.push({
      origem,
      data: data!,
      descricaoOriginal: titulo,
      descricao: limparDescricao(m ? titulo.replace(RE_PARCELA, "") : titulo),
      valor: valor!,
      parcela: m ? { numero: Number(m[1]), total: Number(m[2]) } : null,
      finalCartao: null,
      pagamento: valor! < 0 && ehPagamentoDeFatura(titulo),
    })
  })

  return {
    meta: {
      banco: "nubank",
      formato: "csv",
      arquivo,
      finais: [],
      vencimento: vencimentoDoNome(arquivo),
      diaFechamentoSugerido: null,
      limite: null,
      totalDeclarado: null,
      futurasDeclaradas: null,
      nomeProduto: null,
    },
    linhas,
    erros,
    totalCandidatas,
  }
}
