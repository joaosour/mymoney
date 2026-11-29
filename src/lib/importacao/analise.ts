// Análise comum a qualquer formato: tipo de cada linha, parcelas (antecipadas ou futuras),
// estornos ligados às compras, fatura de destino e conferência com os totais do banco.

import { competenciaDaData, datasDaFatura, dataCurta, primeiroDiaDoMes, somarMeses } from "@/lib/datas"

import { normalizar, sugerirCategoria } from "./comum"
import type { AnaliseImportacao, Conferencia, GrupoParcelas, LeituraArquivo, LinhaImportada, TipoLinha } from "./tipos"

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const igual = (a: number, b: number) => Math.abs(a - b) < 0.005

function classificar(descricao: string, valor: number, pagamento?: boolean): TipoLinha {
  if (pagamento) return "pagamento"
  if (valor > 0) return "compra"
  if (/estorno|reembolso|cancelamento|devolucao/.test(normalizar(descricao))) return "estorno"
  return "credito"
}

/** Fatura que vence na data informada (ou, sem vencimento, a mais comum pelas datas). */
function descobrirCompetencia(
  leitura: LeituraArquivo,
  cartao: { dia_fechamento: number; dia_vencimento: number },
): { competencia: string; origem: string } {
  const venc = leitura.meta.vencimento
  if (venc) {
    const candidatas = [primeiroDiaDoMes(venc), somarMeses(primeiroDiaDoMes(venc), -1)]
    const exata = candidatas.find(
      (c) => datasDaFatura(c, cartao.dia_fechamento, cartao.dia_vencimento).vencimento === venc,
    )
    const descricaoVenc = `vencimento ${dataCurta(venc)}/${venc.slice(0, 4)}`
    const onde = leitura.meta.formato === "pdf" ? "informado na fatura" : "no nome do arquivo"
    if (exata) return { competencia: exata, origem: `${descricaoVenc} ${onde}` }
    return {
      competencia: cartao.dia_vencimento > cartao.dia_fechamento ? candidatas[0] : candidatas[1],
      origem: `${descricaoVenc} ${onde} (não bate com o dia de vencimento do cartão)`,
    }
  }
  const contagem = new Map<string, number>()
  for (const l of leitura.linhas) {
    const c = competenciaDaData(l.data, cartao.dia_fechamento)
    contagem.set(c, (contagem.get(c) ?? 0) + 1)
  }
  const maisComum = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  return {
    competencia: maisComum ?? primeiroDiaDoMes(new Date().toISOString().slice(0, 10)),
    origem: "datas das compras e dia de fechamento do cartão",
  }
}

export function analisar(
  leitura: LeituraArquivo,
  cartao: { dia_fechamento: number; dia_vencimento: number },
): AnaliseImportacao {
  const linhas: LinhaImportada[] = leitura.linhas.map((b, i) => {
    const tipo = classificar(b.descricaoOriginal, b.valor, b.pagamento)
    return {
      chave: `l${i}`,
      origem: b.origem,
      incluir: tipo !== "pagamento",
      tipo,
      data: b.data,
      descricaoOriginal: b.descricaoOriginal,
      descricao: b.descricao,
      apelido: null,
      valor: Math.abs(b.valor),
      categoriaNome: tipo === "compra" ? sugerirCategoria(b.descricao) : null,
      entidade: "pessoal",
      parcela: b.parcela,
      grupoParcela: b.parcela ? `${normalizar(b.descricao)}|${b.parcela.total}|${Math.abs(b.valor)}` : null,
      lancarFuturas: false,
      origemChave: null,
      finalCartao: b.finalCartao,
      avisos: [],
      duplicada: false,
    }
  })

  for (const l of linhas) {
    if (l.parcela && (l.parcela.numero < 1 || l.parcela.numero > l.parcela.total)) {
      l.avisos.push(`Parcela ${l.parcela.numero}/${l.parcela.total} parece inconsistente.`)
    }
  }

  // Grupos de parcelas: mesma descrição + total de parcelas + valor
  const mapa = new Map<string, LinhaImportada[]>()
  for (const l of linhas) if (l.grupoParcela) mapa.set(l.grupoParcela, [...(mapa.get(l.grupoParcela) ?? []), l])
  const grupos: GrupoParcelas[] = [...mapa.entries()].map(([chave, ls]) => {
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

  let futurasPossiveis = 0
  for (const g of grupos) {
    const ls = mapa.get(g.chave)!
    if (g.antecipado) {
      for (const l of ls) {
        l.avisos.push(`Parcelas ${g.numeros[0]} a ${g.total} estão todas nesta fatura (antecipação). Nada a lançar no futuro.`)
      }
    } else if (g.ultimaPresente < g.total) {
      ls.find((l) => l.parcela!.numero === g.ultimaPresente)!.lancarFuturas = true
      futurasPossiveis += g.valor * (g.total - g.ultimaPresente)
    }
    const repetidas = g.numeros.filter((n, i) => g.numeros.indexOf(n) !== i)
    if (repetidas.length > 0) for (const l of ls) l.avisos.push(`Parcela ${repetidas[0]} aparece mais de uma vez.`)
  }
  futurasPossiveis = Math.round(futurasPossiveis * 100) / 100

  // Estornos: mesma compra pelo valor, ou múltiplo exato do valor de uma parcela
  const compras = linhas.filter((l) => l.tipo === "compra")
  for (const e of linhas.filter((l) => l.tipo === "estorno")) {
    const nomeEstorno = normalizar(e.descricaoOriginal).replace(/\s/g, "")
    const parecido = (c: LinhaImportada) =>
      normalizar(c.descricao)
        .split(" ")
        .some((p) => p.length >= 4 && nomeEstorno.includes(p))
    const mesmoValor = compras.find((c) => igual(c.valor, e.valor) && parecido(c)) ?? compras.find((c) => igual(c.valor, e.valor))
    if (mesmoValor) {
      e.origemChave = mesmoValor.chave
      e.avisos.push(`Mesmo valor da compra “${mesmoValor.descricao}” (${mesmoValor.origem}).`)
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
      e.avisos.push(`Vale ${k} × ${fmt(multiplo.valor)}: as parcelas 1 a ${k} de “${multiplo.descricao}”. A compra provavelmente foi cancelada.`)
      if (multiplo.lancarFuturas) {
        multiplo.lancarFuturas = false
        multiplo.avisos.push(`Possível cancelamento: há um estorno de ${k} parcelas. As parcelas futuras ficaram desligadas.`)
      }
    } else {
      e.avisos.push("Não achei a compra original neste arquivo (pode ser de uma fatura anterior).")
    }
  }

  const temAntecipacao = grupos.some((g) => g.antecipado)
  for (const l of linhas) {
    if (l.tipo === "credito" && /antecip/.test(normalizar(l.descricaoOriginal))) {
      l.avisos.push(temAntecipacao ? "Desconto pela antecipação das parcelas desta fatura. Entra como crédito." : "Desconto de antecipação. Entra como crédito.")
    }
    if (l.tipo === "pagamento") l.avisos.push("Pagamento da fatura anterior: não entra como item desta fatura.")
    if (l.tipo === "compra" && !l.categoriaNome) l.avisos.push("Sem categoria sugerida.")
  }

  const { competencia, origem } = descobrirCompetencia(leitura, cartao)
  const datas = linhas.map((l) => l.data).sort()
  const totalLido =
    Math.round(linhas.reduce((a, l) => a + (l.tipo === "compra" ? l.valor : l.tipo === "pagamento" ? 0 : -l.valor), 0) * 100) / 100

  // Conferências: o que dá para provar que a leitura está completa
  const conferencias: Conferencia[] = []
  const lidas = leitura.linhas.length
  conferencias.push({
    ok: leitura.erros.length === 0 && lidas > 0,
    texto: `${lidas} de ${leitura.totalCandidatas} lançamentos lidos${leitura.erros.length ? ` · ${leitura.erros.length} com erro` : ""}`,
  })
  if (leitura.meta.totalDeclarado != null) {
    conferencias.push(
      igual(totalLido, leitura.meta.totalDeclarado)
        ? { ok: true, texto: `Soma dos itens ${fmt(totalLido)} = total da fatura ${fmt(leitura.meta.totalDeclarado)}` }
        : {
            ok: false,
            texto: `Soma dos itens ${fmt(totalLido)} é diferente do total da fatura ${fmt(leitura.meta.totalDeclarado)} (diferença ${fmt(leitura.meta.totalDeclarado - totalLido)})`,
          },
    )
  }
  if (leitura.meta.futurasDeclaradas != null) {
    conferencias.push(
      igual(futurasPossiveis, leitura.meta.futurasDeclaradas)
        ? { ok: true, texto: `Parcelas futuras ${fmt(futurasPossiveis)} = valor informado pelo banco` }
        : {
            ok: false,
            texto: `Parcelas futuras calculadas ${fmt(futurasPossiveis)}; o banco informa ${fmt(leitura.meta.futurasDeclaradas)}`,
          },
    )
  }

  const avisosGerais: string[] = []
  const fora = linhas.filter((l) => !l.parcela && l.tipo !== "pagamento" && competenciaDaData(l.data, cartao.dia_fechamento) !== competencia)
  if (fora.length > 0) {
    avisosGerais.push(
      `${fora.length} item(ns) têm data que, pelo dia de fechamento do cartão, cairia em outra fatura. Eles entram nesta fatura e ficam marcados como “movidos”. Se forem muitos, confira o dia de fechamento do cartão.`,
    )
  }

  return {
    meta: leitura.meta,
    linhas,
    grupos,
    erros: leitura.erros,
    totalCandidatas: leitura.totalCandidatas,
    totalLido,
    futurasCalculadas: futurasPossiveis,
    competencia,
    origemCompetencia: origem,
    periodo: datas.length ? { inicio: datas[0], fim: datas[datas.length - 1] } : null,
    conferencias,
    avisosGerais,
  }
}
