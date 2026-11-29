// Fatura do cartão Santander em PDF.
// Os lançamentos ficam entre "Detalhamento da Fatura" e "Resumo da Fatura", em seções
// ("Pagamento e Demais Créditos", "Parcelamentos", "Despesas") e por cartão (titular, virtual "@"...).
// Linha típica: [ícone] ‖ "05/10 MP *ALIEXPRESS" ‖ "01/04" ‖ "76,22" ‖ [US$]

import { dataComAno, ehPagamentoDeFatura, finaisNoTexto, lerData, lerValor, limparDescricao } from "./comum"
import type { LinhaPdf } from "./pdf-linhas"
import { RE_DDMM, RE_VALOR_COLUNA, valorAbaixo, valorNaLinha } from "./pdf-util"
import type { LeituraArquivo, LinhaBruta } from "./tipos"

export function lerPdfSantander(linhas: LinhaPdf[], arquivo: string): LeituraArquivo {
  const textoTodo = linhas.map((l) => l.texto).join("\n")

  const vencTexto = valorAbaixo(linhas, /^Vencimento$/)
  const vencimento =
    (vencTexto && lerData(vencTexto)) ?? lerData(textoTodo.match(/Vencimento\s+(\d{2}\/\d{2}\/\d{4})/)?.[1] ?? "")
  const limiteTexto = valorAbaixo(linhas, /Seu limite/)
  // "compras e pagamentos realizados até 03/11" -> o dia 04 já é da fatura seguinte
  const ate = textoTodo.match(/realizad[oa]s até (\d{2})\/(\d{2})/i)
  const diaFechamentoSugerido = ate ? (Number(ate[1]) % 31) + 1 : null

  const itens: LinhaBruta[] = []
  const erros: LeituraArquivo["erros"] = []
  let totalCandidatas = 0
  let dentro = false
  let secao = ""
  let finalAtual: string | null = null

  for (const l of linhas) {
    if (/Detalhamento da Fatura/i.test(l.texto)) {
      dentro = true
      continue
    }
    if (/^Resumo da Fatura/i.test(l.texto)) dentro = false
    if (!dentro) continue

    const finais = finaisNoTexto(l.texto)
    if (finais.length) {
      finalAtual = finais[0]
      continue
    }
    if (/^(Pagamento e Demais Créditos|Parcelamentos|Despesas|Despesas no Exterior|Encargos|Tarifas)/i.test(l.texto)) {
      secao = l.texto
      continue
    }

    // Segmento que começa com a data ("05/10 MP *ALIEXPRESS"); antes dele pode vir um ícone
    const iData = l.segmentos.findIndex((s) => /^\d{2}\/\d{2}\s+\S/.test(s))
    if (iData < 0) continue
    totalCandidatas++
    const origem = `pág. ${l.pagina}`
    const [, ddmm, resto] = l.segmentos[iData].match(/^(\d{2}\/\d{2})\s+(.+)$/)!
    let parcela: LinhaBruta["parcela"] = null
    let valor: number | null = null
    for (const s of l.segmentos.slice(iData + 1)) {
      if (!parcela && RE_DDMM.test(s) && valor == null) {
        const [n, t] = s.split("/").map(Number)
        parcela = { numero: n, total: t }
        continue
      }
      if (RE_VALOR_COLUNA.test(s)) {
        valor = lerValor(s) // a primeira coluna de valor é R$ (a segunda, US$)
        break
      }
    }
    const data = dataComAno(ddmm, vencimento)
    if (!data || valor == null || valor === 0) {
      erros.push({ origem, conteudo: l.texto, motivo: !data ? "data inválida" : "valor não encontrado" })
      continue
    }
    itens.push({
      origem: `${origem}${secao ? ` · ${secao}` : ""}`,
      data,
      descricaoOriginal: l.segmentos.slice(iData).join(" "),
      descricao: limparDescricao(resto),
      valor,
      parcela,
      finalCartao: finalAtual,
      pagamento: valor < 0 && ehPagamentoDeFatura(resto),
    })
  }

  return {
    meta: {
      banco: "santander",
      formato: "pdf",
      arquivo,
      finais: [...new Set(finaisNoTexto(textoTodo))],
      vencimento: vencimento || null,
      diaFechamentoSugerido,
      limite: limiteTexto ? lerValor(limiteTexto) : null,
      totalDeclarado: valorNaLinha(linhas, /Saldo Desta Fatura/i),
      futurasDeclaradas: valorNaLinha(linhas, /Compras parceladas com e sem juros/i),
      nomeProduto: textoTodo.match(/fatura do seu cartão ([A-Z][A-Z ]+?)(?:\s+contendo|\n|$)/)?.[1]?.trim() ?? null,
    },
    linhas: itens,
    erros,
    totalCandidatas,
  }
}
