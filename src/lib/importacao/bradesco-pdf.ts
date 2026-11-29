// Fatura do cartão Bradesco em PDF.
// Os lançamentos ficam na seção "Lançamentos", agrupados por cartão ("Cartão 4066 XXXX XXXX 3905").
// Colunas: Data · Histórico · Cidade · US$ · Cotação · R$. A página tem um segundo painel à direita
// (limites, taxas) que aparece na MESMA linha, depois do valor em R$.
// A parcela pode vir colada na descrição: "ESSENCIAL INFORMATIC06/12".

import { dataComAno, ehPagamentoDeFatura, finaisNoTexto, lerData, lerValor, limparDescricao } from "./comum"
import type { LinhaPdf } from "./pdf-linhas"
import { RE_DDMM, RE_VALOR_COLUNA, valorAbaixo, valorNaLinha } from "./pdf-util"
import type { LeituraArquivo, LinhaBruta } from "./tipos"

const RE_PARCELA_COLADA = /^(.*?)\s*(\d{2})\/(\d{2})$/

export function lerPdfBradesco(linhas: LinhaPdf[], arquivo: string): LeituraArquivo {
  const textoTodo = linhas.map((l) => l.texto).join("\n")

  const vencTexto = valorAbaixo(linhas, /^Vencimento$/) ?? valorAbaixo(linhas, /Data de Vencimento/)
  const vencimento = vencTexto ? lerData(vencTexto) : null
  const limiteTexto = valorAbaixo(linhas, /^Limite de compras$/)
  // "A previsão de fechamento da sua próxima fatura é dia 15/12/2026" -> 16 já é da seguinte
  const fech = textoTodo.match(/fechamento da sua próxima fatura é dia (\d{2})\/\d{2}/i)
  const diaFechamentoSugerido = fech ? (Number(fech[1]) % 31) + 1 : null

  const itens: LinhaBruta[] = []
  const erros: LeituraArquivo["erros"] = []
  let totalCandidatas = 0
  let dentro = false
  let finalAtual: string | null = null

  for (const l of linhas) {
    if (/^Lançamentos\b/i.test(l.segmentos[0] ?? "")) {
      dentro = true
      continue
    }
    if (!dentro) continue
    if (/^Total da fatura em real/i.test(l.texto)) {
      dentro = false
      continue
    }
    const cartao = l.texto.match(/Cartão\s+(\d{4}\s*X{4}\s*X{4}\s*\d{4})/i)
    if (cartao) {
      finalAtual = finaisNoTexto(cartao[1])[0] ?? finalAtual
      continue
    }

    const m0 = (l.segmentos[0] ?? "").match(/^(\d{2}\/\d{2})(?:\s+(.+))?$/)
    if (!m0) continue
    totalCandidatas++
    const origem = `pág. ${l.pagina}`
    const ddmm = m0[1]

    // Segmentos de texto até o primeiro valor; depois, a sequência de valores (US$, cotação, R$)
    const partes: string[] = m0[2] ? [m0[2]] : []
    let iValor = -1
    for (let i = 1; i < l.segmentos.length; i++) {
      if (RE_VALOR_COLUNA.test(l.segmentos[i])) {
        iValor = i
        break
      }
      partes.push(l.segmentos[i])
    }
    let valorTexto: string | null = null
    if (iValor >= 0) {
      // O R$ é o último da sequência contínua de valores (o painel da direita vem depois, com outro texto)
      let j = iValor
      while (j + 1 < l.segmentos.length && RE_VALOR_COLUNA.test(l.segmentos[j + 1])) j++
      valorTexto = l.segmentos[j]
    }

    let parcela: LinhaBruta["parcela"] = null
    const semParcela = partes.filter((p) => {
      if (!parcela && RE_DDMM.test(p)) {
        const [n, t] = p.split("/").map(Number)
        parcela = { numero: n, total: t }
        return false
      }
      return true
    })
    // Com mais de um pedaço, o último é a cidade
    const descricaoBruta = semParcela.length >= 2 ? semParcela.slice(0, -1).join(" ") : (semParcela[0] ?? "")
    let descricao = descricaoBruta
    if (!parcela) {
      const colada = descricaoBruta.match(RE_PARCELA_COLADA)
      if (colada && Number(colada[2]) >= 1 && Number(colada[2]) <= Number(colada[3])) {
        parcela = { numero: Number(colada[2]), total: Number(colada[3]) }
        descricao = colada[1]
      }
    }

    const valor = valorTexto ? lerValor(valorTexto) : null
    const data = dataComAno(ddmm, vencimento)
    if (!data || valor == null || valor === 0 || !descricao.trim()) {
      erros.push({
        origem,
        conteudo: l.texto,
        motivo: !data ? "data inválida" : valor == null ? "valor não encontrado" : "descrição vazia",
      })
      continue
    }
    itens.push({
      origem,
      data,
      descricaoOriginal: [m0[0], ...l.segmentos.slice(1, iValor >= 0 ? iValor : undefined)].join(" "),
      descricao: limparDescricao(descricao),
      valor,
      parcela,
      finalCartao: finalAtual,
      pagamento: valor < 0 && ehPagamentoDeFatura(descricao),
    })
  }

  return {
    meta: {
      banco: "bradesco",
      formato: "pdf",
      arquivo,
      finais: [...new Set(finaisNoTexto(textoTodo))],
      vencimento,
      diaFechamentoSugerido,
      limite: limiteTexto ? lerValor(limiteTexto) : null,
      totalDeclarado: valorNaLinha(linhas, /^Total da fatura em real/i) ?? (valorAbaixo(linhas, /^Total de fatura$/) ? lerValor(valorAbaixo(linhas, /^Total de fatura$/)!) : null),
      futurasDeclaradas: valorNaLinha(linhas, /^Total para as próximas faturas/i),
      nomeProduto: linhas.find((l) => /^(VISA|MASTERCARD|ELO|AMEX)\b/i.test(l.texto))?.texto ?? null,
    },
    linhas: itens,
    erros,
    totalCandidatas,
  }
}
