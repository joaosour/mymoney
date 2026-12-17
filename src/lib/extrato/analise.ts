// Análise de um extrato lido: tipo de cada movimento, transferências entre contas próprias,
// pagamentos de fatura, etiquetas (iPhone), duplicados, conciliação com previstos e conferências.

import { normalizar, sugerirCategoria } from "@/lib/importacao/comum"

import type { Conferencia, LeituraExtrato, MovimentoImportado, TipoMovimento } from "./tipos"

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const r2 = (v: number) => Math.round(v * 100) / 100
const igual = (a: number, b: number) => Math.abs(a - b) < 0.005

/** Só letras e números: "S. A." e "S.A." ficam iguais (o PDF e o CSV quebram diferente). */
export const chaveTexto = (t: string) => normalizar(t).replace(/[^a-z0-9]/g, "")

export type ContaRef = { id: string; banco: string | null; entidade_padrao?: string | null }
export type CartaoRef = { id: string; banco: string | null; nome: string }
export type Existente = {
  id: string
  data: string
  /** Com sinal: + entrada, − saída */
  valor: number
  descricao: string
  /** Nome que você deu ao registro (quando há) */
  apelido?: string | null
  id_externo: string | null
  status: "pago" | "pendente"
  natureza: string
  /** Recebido junto: registros com o mesmo id formam um movimento só do banco */
  recebimento_id?: string | null
}

/** Banco mencionado na descrição (Pix do Nubank traz o banco do destinatário). */
const BANCOS_NO_TEXTO: [RegExp, string][] = [
  [/nu pagamentos/, "nubank"],
  [/mercado pago/, "mercadopago"],
  [/itau/, "itau"],
  [/bradesco/, "bradesco"],
  [/banco inter\b/, "inter"],
  [/santander/, "santander"],
  [/\bc6\b/, "c6"],
  [/bco do brasil|banco do brasil/, "bb"],
  [/caixa economica/, "caixa"],
]

/** Pagamentos de fatura reconhecidos no extrato, por banco do cartão. */
const PAGAMENTO_FATURA: [RegExp, string][] = [
  [/^pagamento de fatura\b/, "nubank"],
  [/free mastercard/, "santander"],
  [/bradesco est unif|bradesco cartoes|bradesco cartao/, "bradesco"],
]

/** Título curto e legível para a lista. */
export function tituloDe(descricao: string): string {
  const d = descricao.replace(/\s+/g, " ").trim()
  const partes = d.split(" - ")
  const nome = (i: number) => (partes[i] ?? "").replace(/^[\d./]+\s+/, "").trim()
  let m: RegExpMatchArray | null
  if (/^Transferência enviada pelo Pix/i.test(d)) return `Pix enviado · ${nome(1)}`
  if (/^Transferência recebida( pelo Pix)?/i.test(d)) return `Pix recebido · ${nome(1)}`
  if (/^Compra no débito via NuPay/i.test(d)) return `NuPay · ${nome(1)}`
  if (/^Compra no débito/i.test(d)) return `Débito · ${nome(1)}`
  if (/^Pagamento de boleto efetuado/i.test(d)) return `Boleto · ${nome(1)}`
  if (/^Estorno - /i.test(d)) return `Estorno · ${tituloDe(partes.slice(1).join(" - "))}`
  if ((m = d.match(/^Pix (enviado|recebido)\s+(?:[\d.]+\s+)?(.+)$/i))) return `Pix ${m[1].toLowerCase()} · ${m[2]}`
  if ((m = d.match(/^Pagamento com Pix\s+(.+)$/i))) return `Pix · ${m[1]}`
  if ((m = d.match(/^Reembolso de Pix enviado\s+(.+)$/i))) return `Reembolso de Pix · ${m[1]}`
  return d
}

function categoriaDespesa(descricao: string, titulo: string): string | null {
  const d = normalizar(descricao)
  if (/99 ?food|ifd |ifood/.test(d)) return "Delivery"
  if (/via nupay 99\b|^nupay 99$/.test(d) || /^NuPay · 99$/i.test(titulo)) return "Transporte"
  // Só sugere pelo nome do estabelecimento (não pelo banco do Pix)
  return sugerirCategoria(titulo.replace(/^[^·]+·\s*/, ""))
}

export function analisarExtrato(
  leitura: LeituraExtrato,
  opcoes: {
    conta: ContaRef
    contas: ContaRef[]
    cartoes: CartaoRef[]
    titular: string | null
    dataInicio: string
    existentes: Existente[]
    /** Desmarca o que já parece lançado no app (mesmo valor e mesma data). Padrão: sim */
    desmarcarParecidos?: boolean
    /** Entrou e saiu o mesmo valor em até N dias (0: mesmo dia): desmarca os dois (0 a 0). null: não procura. Padrão: 10 */
    diasZeroAZero?: number | null
  },
) {
  const { conta, contas, cartoes, dataInicio } = opcoes
  const titular = opcoes.titular ?? leitura.meta.titular
  const tokensTitular = titular
    ? normalizar(titular)
        .split(" ")
        .filter((t) => t.length >= 3 && !["dos", "das"].includes(t))
    : []
  const ehTitular = (d: string) =>
    tokensTitular.length >= 2 && d.includes(tokensTitular[0]) && d.includes(tokensTitular[tokensTitular.length - 1])
  const bancosComConta = new Set(contas.filter((c) => c.id !== conta.id).map((c) => c.banco))
  const entidadePadrao = conta.entidade_padrao === "empresa" ? "empresa" : "pessoal"

  // Duplicados: pelo id do banco ou pela chave data|valor|texto (contagem, para repetições legítimas)
  const idsExistentes = new Set(opcoes.existentes.map((e) => e.id_externo).filter(Boolean))
  // Por data|valor, os textos ainda livres. O CSV e o PDF do mesmo banco cortam a descrição em pontos
  // diferentes, então basta um texto começar com o outro.
  const porDataValor = new Map<string, { texto: string; id: string }[]>()
  for (const e of opcoes.existentes) {
    const k = `${e.data}|${e.valor.toFixed(2)}`
    porDataValor.set(k, [...(porDataValor.get(k) ?? []), { texto: chaveTexto(e.descricao), id: e.id }])
  }
  // Registros do app já "usados" por um movimento do arquivo (duplicado, previsto confirmado, parecido)
  const usados = new Set<string>()
  const consumirIgual = (data: string, valor: number, titulo: string) => {
    const lista = porDataValor.get(`${data}|${valor.toFixed(2)}`)
    if (!lista?.length) return false
    const t = chaveTexto(titulo)
    const parecido = (e: string) => e === t || (Math.min(e.length, t.length) >= 6 && (e.startsWith(t) || t.startsWith(e)))
    const i = lista.findIndex((e) => parecido(e.texto))
    if (i < 0) return false
    usados.add(lista[i].id)
    lista.splice(i, 1)
    return true
  }
  const previstosLivres = opcoes.existentes.filter(
    (e) => e.status === "pendente" && (e.natureza === "receita" || e.natureza === "despesa"),
  )

  const movimentos: MovimentoImportado[] = leitura.movimentos.map((m, i) => {
    const d = normalizar(m.descricao)
    const titulo = tituloDe(m.descricao)
    const entrada = m.valor > 0
    const avisos: string[] = []
    let tipo: TipoMovimento = entrada ? "receita" : "despesa"
    let categoriaNome: string | null = null
    const etiquetas: string[] = []
    let cartaoPagoId: string | null = null

    const reserva = d.match(/dinheiro (reservado|retirado)\s*(.*)|^aplicacao|^resgate|caixinha|cofrinho/)
    const fatura = !entrada ? PAGAMENTO_FATURA.find(([re]) => re.test(d)) : undefined
    if (reserva) {
      tipo = entrada ? "transferencia_entrada" : "transferencia_saida"
      if (/iphone/.test(d)) etiquetas.push("iPhone")
      avisos.push(`Movimentação da sua reserva${reserva[2] ? ` “${reserva[2]}”` : ""}: entra como transferência, não como gasto.`)
    } else if (fatura) {
      const cartao = cartoes.find((c) => c.banco === fatura[1])
      if (cartao) {
        tipo = "pagamento_fatura"
        cartaoPagoId = cartao.id
        avisos.push(`Pagamento da fatura do cartão ${cartao.nome}: os gastos já estão na fatura, então não conta de novo.`)
      } else {
        avisos.push(`Parece pagamento de fatura de cartão ${fatura[1]}, mas esse cartão não está cadastrado. Entra como despesa.`)
      }
    } else if (ehTitular(d)) {
      const bancoDestino = BANCOS_NO_TEXTO.find(([re]) => re.test(d))?.[1] ?? null
      if (bancoDestino && bancoDestino !== conta.banco && bancosComConta.has(bancoDestino)) {
        tipo = entrada ? "transferencia_entrada" : "transferencia_saida"
        avisos.push(`Transferência entre as suas contas (${bancoDestino}): não conta como receita nem despesa.`)
      } else if (!bancoDestino && bancosComConta.size > 0) {
        tipo = entrada ? "transferencia_entrada" : "transferencia_saida"
        avisos.push("Pix com o seu nome: considerei transferência entre as suas contas. Confira.")
      } else {
        avisos.push(
          `Pix com o seu nome${bancoDestino ? ` (${bancoDestino})` : ""}, mas essa conta não está cadastrada no app: entra como ${entrada ? "receita" : "despesa"}.`,
        )
      }
    } else if (/^estorno|reembolso/.test(d)) {
      categoriaNome = "Reembolso"
    } else if (/rendimento/.test(d)) {
      categoriaNome = "Rendimentos"
    } else if (!entrada) {
      categoriaNome = categoriaDespesa(m.descricao, titulo)
    }

    // Duplicado?
    let duplicada = false
    if (m.idExterno && idsExistentes.has(m.idExterno)) {
      duplicada = true
      const e = opcoes.existentes.find((x) => x.id_externo === m.idExterno)
      if (e) usados.add(e.id)
    } else if (consumirIgual(m.data, m.valor, titulo)) duplicada = true
    if (duplicada) avisos.push("Já existe na conta (importado antes): desmarcado para não duplicar.")

    // Conciliação: confirma um lançamento previsto de mesmo valor e data próxima
    let previstoId: string | null = null
    let previstoDescricao: string | null = null
    if (!duplicada && (tipo === "receita" || tipo === "despesa")) {
      const dias = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000)
      const k = previstosLivres.findIndex((p) => igual(p.valor, m.valor) && dias(p.data, m.data) <= 7)
      if (k >= 0) {
        previstoId = previstosLivres[k].id
        usados.add(previstoId)
        previstoDescricao = previstosLivres[k].descricao
        avisos.push(`Confirma o previsto “${previstoDescricao}” de ${previstosLivres[k].data.split("-").reverse().join("/")} em vez de criar outro.`)
        previstosLivres.splice(k, 1)
      }
    }

    const antesDoInicio = m.data < dataInicio
    if (antesDoInicio) avisos.push(`Antes do início do app (${dataInicio.split("-").reverse().join("/")}): não entra.`)

    return {
      ...m,
      chave: `m${i}`,
      incluir: !duplicada && !antesDoInicio,
      tipo,
      titulo,
      categoriaNome,
      entidade: entidadePadrao,
      etiquetas,
      cartaoPagoId,
      previstoId,
      previstoDescricao,
      previstosJuntos: null as MovimentoImportado["previstosJuntos"],
      duplicada,
      parecido: null,
      antesDoInicio,
      zeroAZero: null as MovimentoImportado["zeroAZero"],
      avisos,
    }
  })

  // ---------- Recebido junto ----------
  // Vários registros do app ligados como um movimento só (um Pix de 3.950 para vendas de 2.000 e
  // 1.950): o movimento do arquivo com a soma do grupo e data próxima já está lançado.
  const grupos = new Map<string, Existente[]>()
  for (const e of opcoes.existentes) if (e.recebimento_id) grupos.set(e.recebimento_id, [...(grupos.get(e.recebimento_id) ?? []), e])
  for (const partes of grupos.values()) {
    if (partes.length < 2 || partes.some((e) => usados.has(e.id))) continue
    const soma = r2(partes.reduce((a, e) => a + e.valor, 0))
    const dia = partes[0].data
    const m = movimentos
      .filter((x) => !x.duplicada && !x.previstoId && !x.antesDoInicio && igual(x.valor, soma))
      .map((x) => ({ x, dias: Math.round(Math.abs(Date.parse(x.data) - Date.parse(dia)) / 86400000) }))
      .filter((c) => c.dias <= 3)
      .sort((a, b) => a.dias - b.dias)[0]?.x
    if (!m) continue
    for (const e of partes) usados.add(e.id)
    m.duplicada = true
    m.incluir = false
    m.avisos.push(
      `Já lançado como ${partes.length} registros recebidos juntos (${partes.map((e) => `“${e.apelido || e.descricao}”`).join(" + ")}): desmarcado para não duplicar.`,
    )
  }

  // ---------- Já lançado à mão? ----------
  // Registro confirmado do app com o mesmo valor: primeiro os de mesma data (provavelmente a mesma
  // transação, lançada com outro nome), depois os com 1 dia de diferença (pouco provável: só avisa).
  // Cada registro do app serve a um movimento só (duas compras iguais no dia continuam duas).
  const desmarcar = opcoes.desmarcarParecidos ?? true
  const candidatos = opcoes.existentes.filter((e) => e.status === "pago")
  const diasEntre = (a: string, b: string) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 86400000)
  for (const dias of [0, 1]) {
    for (const m of movimentos) {
      if (m.duplicada || m.previstoId || m.parecido || m.antesDoInicio) continue
      const e = candidatos.find((x) => !usados.has(x.id) && igual(x.valor, m.valor) && diasEntre(x.data, m.data) === dias)
      if (!e) continue
      usados.add(e.id)
      const nome = e.apelido || e.descricao
      m.parecido = { id: e.id, descricao: nome, data: e.data, dias }
      if (dias === 0) {
        if (desmarcar) m.incluir = false
        m.avisos.push(`Parece já lançado: “${nome}”, mesmo valor e mesma data.${desmarcar ? " Desmarcado para não duplicar." : ""}`)
      }
    }
  }

  // ---------- Um movimento para vários previstos ----------
  // Um Pix de 3.950 para duas vendas previstas de 2.000 e 1.950: confirma as duas e liga como
  // recebidas juntas. Só quando existe uma única combinação possível (2 a 4 previstos, até 7 dias).
  for (const m of movimentos) {
    if (m.duplicada || m.previstoId || m.antesDoInicio || m.parecido?.dias === 0) continue
    if (m.tipo !== "receita" && m.tipo !== "despesa") continue
    const candidatos = previstosLivres
      .filter((p) => p.valor > 0 === m.valor > 0 && Math.abs(p.valor) < Math.abs(m.valor) && diasEntre(p.data, m.data) <= 7)
      .slice(0, 14)
    const alvo = Math.round(Math.abs(m.valor) * 100)
    const achadas: Existente[][] = []
    const buscar = (inicio: number, resto: number, escolhidos: Existente[]) => {
      if (achadas.length > 1) return
      if (resto === 0 && escolhidos.length >= 2) return void achadas.push([...escolhidos])
      if (resto <= 0 || escolhidos.length === 4) return
      for (let k = inicio; k < candidatos.length; k++) {
        escolhidos.push(candidatos[k])
        buscar(k + 1, resto - Math.round(Math.abs(candidatos[k].valor) * 100), escolhidos)
        escolhidos.pop()
      }
    }
    buscar(0, alvo, [])
    if (achadas.length !== 1) continue
    const partes = achadas[0]
    m.previstosJuntos = partes.map((p) => ({ id: p.id, descricao: p.apelido || p.descricao, valor: Math.abs(p.valor) }))
    for (const p of partes) {
      usados.add(p.id)
      previstosLivres.splice(previstosLivres.indexOf(p), 1)
    }
    m.avisos.push(
      `Vale por ${partes.length} previstos (${partes.map((p) => `“${p.apelido || p.descricao}” ${fmt(Math.abs(p.valor))}`).join(" + ")}): confirma cada um e liga como ${m.valor > 0 ? "recebidos" : "pagos"} juntos, em vez de criar outro.`,
    )
  }

  // ---------- Entrou e saiu: 0 a 0 ----------
  // Uma entrada e uma saída de mesmo valor em até N dias (em qualquer ordem), que não estão no app:
  // o dinheiro só passou pela conta. Os dois vêm desmarcados. O par mais próximo primeiro; cada
  // movimento entra em um par só.
  const diasZero = opcoes.diasZeroAZero === undefined ? 10 : opcoes.diasZeroAZero
  if (diasZero != null && diasZero >= 0) {
    const livre = (x: MovimentoImportado) =>
      !x.duplicada && !x.previstoId && !x.previstosJuntos?.length && x.parecido?.dias !== 0 && !x.antesDoInicio && !x.zeroAZero && x.tipo !== "pagamento_fatura"
    const pares: { a: MovimentoImportado; b: MovimentoImportado; dias: number; ordem: number }[] = []
    movimentos.forEach((a, i) => {
      if (a.valor <= 0 || !livre(a)) return
      movimentos.forEach((b, j) => {
        if (b.valor >= 0 || !livre(b) || !igual(a.valor, -b.valor)) return
        const dias = diasEntre(a.data, b.data)
        // Entrada antes da saída é o caso comum (passou pela conta); a ordem do arquivo desempata
        if (dias <= diasZero) pares.push({ a, b, dias, ordem: Math.abs(i - j) })
      })
    })
    pares.sort((x, y) => x.dias - y.dias || x.ordem - y.ordem)
    for (const { a, b, dias } of pares) {
      if (a.zeroAZero || b.zeroAZero) continue
      const quando = dias === 0 ? "no mesmo dia" : `${dias} dia${dias > 1 ? "s" : ""} depois`
      const [primeiro, segundo] = a.data <= b.data ? [a, b] : [b, a]
      for (const [m, outro] of [
        [a, b],
        [b, a],
      ] as const) {
        m.zeroAZero = { chave: outro.chave, titulo: outro.titulo, data: outro.data, valor: outro.valor, dias }
        m.incluir = false
        m.avisos.push(
          `Entrou e saiu ${fmt(Math.abs(a.valor))} (${primeiro === a ? "entrada" : "saída"} em ${primeiro.data.split("-").reverse().join("/")}, ${segundo === a ? "entrada" : "saída"} ${quando}): fica 0 a 0. Desmarcado, porque não costuma ser lançado no app.`,
        )
      }
    }
  }

  // ---------- Conferências ----------
  const conferencias: Conferencia[] = []
  const entradas = r2(leitura.movimentos.filter((m) => m.valor > 0).reduce((a, m) => a + m.valor, 0))
  const saidas = r2(leitura.movimentos.filter((m) => m.valor < 0).reduce((a, m) => a + m.valor, 0))
  const { meta } = leitura
  conferencias.push({
    ok: leitura.erros.length === 0 && leitura.movimentos.length > 0,
    texto: `${leitura.movimentos.length} de ${leitura.totalCandidatas} movimentos lidos${leitura.erros.length ? ` · ${leitura.erros.length} com erro` : ""}`,
  })
  if (meta.totalEntradas != null) {
    conferencias.push({
      ok: igual(entradas, meta.totalEntradas),
      texto: `Entradas ${fmt(entradas)}${igual(entradas, meta.totalEntradas) ? " = " : " ≠ "}total do extrato ${fmt(meta.totalEntradas)}`,
    })
  }
  if (meta.totalSaidas != null) {
    conferencias.push({
      ok: igual(saidas, meta.totalSaidas),
      texto: `Saídas ${fmt(saidas)}${igual(saidas, meta.totalSaidas) ? " = " : " ≠ "}total do extrato ${fmt(meta.totalSaidas)}`,
    })
  }
  if (meta.saldoInicial != null && meta.saldoFinal != null) {
    const calc = r2(meta.saldoInicial + entradas + saidas)
    conferencias.push({
      ok: igual(calc, meta.saldoFinal),
      texto: `Saldo inicial ${fmt(meta.saldoInicial)} + movimentos = ${fmt(calc)}${igual(calc, meta.saldoFinal) ? " = " : " ≠ "}saldo final ${fmt(meta.saldoFinal)}`,
    })
  }
  const comSaldo = leitura.movimentos.filter((m) => m.saldoApos != null)
  if (comSaldo.length > 1) {
    let quebras = 0
    for (let k = 1; k < comSaldo.length; k++) {
      if (!igual(r2(comSaldo[k - 1].saldoApos! + comSaldo[k].valor), comSaldo[k].saldoApos!)) quebras++
    }
    conferencias.push({
      ok: quebras === 0,
      texto: quebras === 0 ? `Saldo confere linha a linha (${comSaldo.length} movimentos)` : `${quebras} linha(s) com saldo que não fecha`,
    })
  }

  // Saldo no começo do período (do extrato, ou calculado pela primeira linha com saldo)
  const primeiro = comSaldo[0]
  const saldoInicioPeriodo =
    meta.saldoInicial ?? (primeiro ? r2(primeiro.saldoApos! - primeiro.valor) : null)

  return {
    movimentos,
    conferencias,
    entradas,
    saidas,
    saldoInicioPeriodo,
    periodo: meta.periodo,
  }
}

export type AnaliseExtrato = ReturnType<typeof analisarExtrato>
