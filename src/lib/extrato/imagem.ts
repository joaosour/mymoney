// Prints do extrato do banco: transforma o que a IA leu na imagem em movimentos e junta vários
// prints numa lista só. A IA só copia o que está escrito; quem calcula a data, o sinal e os
// repetidos é este arquivo (testado em __testes__/extrato-imagem.test.ts).
import { ehDataValida, partesISO, somarDias } from "@/lib/datas"
import { normalizar } from "@/lib/importacao/comum"

import type { LeituraExtrato, MovimentoBruto } from "./tipos"

/** Como a IA devolve cada linha do print (textos copiados da tela) */
export type ItemLido = { dia: string; hora: string; nome: string; meio: string; valor: string; entrada: boolean; /** Notificação do celular: só mostra o horário, sem o dia */ notificacao?: boolean; /** O texto inteiro da notificação */ frase?: string }
/**
 * Um print já lido. `em`: o dia em que foi tirado (é o "Hoje" dele). `colado`: quando entrou no
 * app ("2026-12-22T08:16"), para saber se o horário de uma notificação já passou hoje
 */
export type Print = { id: string; em: string; colado?: string; itens: ItemLido[] }
export type MovimentoDoPrint = MovimentoBruto & {
  /** O dia não aparecia no print: foi deduzido e precisa ser conferido */
  diaDeduzido: boolean
  /** Como o dia foi deduzido, para mostrar na revisão */
  comoDeduziu?: string
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
const SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"]
const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`

/** "Hoje", "Ontem", "19 de dezembro", "Sáb, 19 DEZ 2026", "19/12", "Segunda-feira" → data. null: não deu */
export function diaDoTexto(texto: string, em: string): string | null {
  const t = normalizar(texto)
  if (!t) return null
  if (/\bhoje\b/.test(t)) return em
  if (/\banteontem\b/.test(t)) return somarDias(em, -2)
  if (/\bontem\b/.test(t)) return somarDias(em, -1)
  let dia = 0
  let mes = 0
  let ano = 0
  const extenso = t.match(/\b(\d{1,2}) (?:de )?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*(?: (?:de )?(\d{4}|\d{2}))?\b/)
  const numeros = texto.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/)
  if (extenso) [dia, mes, ano] = [Number(extenso[1]), MESES.indexOf(extenso[2]) + 1, Number(extenso[3] ?? 0)]
  else if (numeros) [dia, mes, ano] = [Number(numeros[1]), Number(numeros[2]), Number(numeros[3] ?? 0)]
  if (dia) {
    if (ano && ano < 100) ano += 2000
    const escolhida = iso(ano || partesISO(em).ano, mes, dia)
    // Sem o ano: é a mais recente que já passou (print de janeiro com "30 de dezembro")
    const data = !ano && escolhida > em ? iso(partesISO(em).ano - 1, mes, dia) : escolhida
    return ehDataValida(data) ? data : null
  }
  const semana = SEMANA.findIndex((s) => t.startsWith(s) || t === s.slice(0, 3))
  if (semana < 0) return null
  const { ano: a, mes: m, dia: d } = partesISO(em)
  return somarDias(em, -((new Date(a, m - 1, d).getDay() - semana + 7) % 7 || 7))
}

/** "+ R$ 1.250,00" → 1250 (sem sinal). null: ilegível */
export function valorDoTexto(texto: string): number | null {
  const n = texto.replace(/[^\d.,]/g, "")
  if (!n) return null
  const v = /,\d{2}$/.test(n) ? Number(n.replace(/[.,](?=.*,)/g, "").replace(",", ".")) : /\.\d{2}$/.test(n) ? Number(n.replace(/[.,](?=.*\.)/g, "")) : Number(n.replace(/[.,]/g, ""))
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null
}

function horaDoTexto(texto: string): string | null {
  const m = texto.match(/\b(\d{1,2})[:h](\d{2})\b/)
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : null
}

/**
 * Dia e hora de uma notificação. Ela só mostra o horário: se ele ainda não chegou hoje, é de ontem.
 * "agora" e "há 5 min" contam a partir da hora em que o print foi colado.
 */
export function quandoNotificou(i: ItemLido, p: Print): { data: string; hora: string | null; deduzido: boolean } {
  const agora = p.colado?.slice(11, 16) ?? null
  const t = normalizar(i.hora)
  let hora = horaDoTexto(i.hora)
  let diasAtras = 0
  if (!hora && agora) {
    const min = t.match(/\b(\d{1,2}) ?m(?:in|inutos?)?\b/)
    const h = t.match(/\b(\d{1,2}) ?h(?:oras?)?\b/)
    if (min || h || /\bagora\b/.test(t)) {
      const total = Number(agora.slice(0, 2)) * 60 + Number(agora.slice(3)) - Number(min?.[1] ?? 0) - Number(h?.[1] ?? 0) * 60
      diasAtras = total < 0 ? 1 : 0
      const m = (total + 1440) % 1440
      // "há 2 h" é arredondado: serve para o dia, não para gravar a hora
      hora = h ? null : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
    }
  } else if (hora && agora && p.em === p.colado?.slice(0, 10) && hora > agora) diasAtras = 1
  const escrito = diaDoTexto(i.dia, p.em) ?? diaDoTexto(i.hora.replace(/\d{1,2}[:h]\d{2}/, ""), p.em)
  return escrito ? { data: escrito, hora, deduzido: false } : { data: somarDias(p.em, -diasAtras), hora, deduzido: true }
}

/** O título precisa falar de dinheiro que andou: conversa de outro app, propaganda e aviso de fatura ficam de fora */
const FALA_DE_DINHEIRO = /\b(transferencia|transferiu|pix|ted|compra|pagamento|pagou|pag[oa]|deposito|saque|estorno|reembolso|rendimento|cashback|dinheiro|debito|recebeu|recebid[oa]|enviou|enviad[oa])\b/
const NAO_ACONTECEU = /\b(recusad[oa]|negad[oa]|nao autorizad[oa]|nao aprovad[oa]|agendad[oa]|agendamento|cancelad[oa]|lembrete|vence|vencimento)\b/
const ehMovimentacao = (i: ItemLido) => FALA_DE_DINHEIRO.test(normalizar(i.meio)) && !NAO_ACONTECEU.test(normalizar(i.meio))

/** O valor às vezes só vem na frase ("... no valor: R$ 45,90") */
const valorDaNotificacao = (i: ItemLido) => i.valor.trim() || (i.frase?.match(/R\$\s*\d[\d.]*(?:,\d{2})?/)?.[0] ?? "")

/** Compra no crédito não sai da conta: entra na fatura do cartão */
const ehCompraNoCredito = (i: ItemLido) => /\bcompra\b.*\bcredito\b|\bcartao de credito\b/.test(normalizar(i.meio))

/** O sinal escrito no valor manda; depois, o título da notificação ou o "recebido" da linha; sem eles, vale a cor (cores.ts) */
function ehEntrada(i: ItemLido) {
  if (/^\s*\+/.test(i.valor)) return true
  if (/^\s*(R\$\s*)?[-−–]/.test(i.valor)) return false
  const titulo = normalizar(i.meio)
  if (/\b(recebid[oa]|recebeu|estorno|estornad[oa]|reembolso)\b/.test(titulo)) return true
  if (i.notificacao && /\b(enviad[oa]|enviou|compra|saque|realizad[oa]|efetuad[oa])\b/.test(titulo)) return false
  return i.entrada
}

/** No mesmo jeito do extrato em arquivo, para o app reconhecer o repetido se você importar o arquivo depois */
function descricaoDe(i: ItemLido, entrada: boolean) {
  const nome = i.nome.replace(/\s+/g, " ").replace(/[\s,(-]*\b(CPF|CNPJ)\b.*$/i, "").replace(/\s*(\.{2,}|…)\s*$/, "").trim()
  const meio = normalizar(i.meio)
  if (/^(pix|transferencia|pagamento|estorno|reembolso|compra)\b/.test(normalizar(nome))) return nome
  if (/\bpix\b|transferencia/.test(meio)) return `Pix ${entrada ? "recebido" : "enviado"} ${nome}`
  if (/debito/.test(meio) && !entrada) return `Compra no débito - ${nome}`
  return nome
}

const soLetras = (t: string) => normalizar(t).replace(/ /g, "")
/** O nome cortado com "..." pode variar de um print para o outro: basta um começar com o outro */
const mesmoNome = (a: string, b: string) => {
  const [x, y] = [soLetras(a), soLetras(b)]
  return x === y || (Math.min(x.length, y.length) >= 6 && (x.startsWith(y.slice(0, -2)) || y.startsWith(x.slice(0, -2))))
}
const mesmo = (a: MovimentoBruto, b: MovimentoBruto) => a.valor === b.valor && (a.hora ?? "") === (b.hora ?? "") && mesmoNome(a.descricao, b.descricao)

/**
 * Junta os prints na ordem em que foram colados. O que aparece em mais de um (a tela rolada repete
 * algumas linhas) entra uma vez só; duas compras iguais no MESMO print continuam sendo duas.
 */
export function juntarPrints(prints: Print[]): { movimentos: MovimentoDoPrint[]; repetidos: number; erros: LeituraExtrato["erros"] } {
  const movimentos: MovimentoDoPrint[] = []
  const erros: LeituraExtrato["erros"] = []
  let repetidos = 0
  let ultimoDia: string | null = null
  prints.forEach((p, n) => {
    const lidos: MovimentoDoPrint[] = []
    // Numa tela de notificações, todas são: a IA às vezes marca a de outro app como linha de extrato
    const notificacoes = p.itens.some((i) => i.notificacao)
    p.itens.forEach((lido, k) => {
      const i = notificacoes ? { ...lido, notificacao: true, valor: valorDaNotificacao(lido) } : lido
      if (notificacoes && !ehMovimentacao(i)) {
        erros.push({ origem: `print ${n + 1}`, conteudo: `${i.nome} ${i.valor}`.trim(), motivo: "não parece dinheiro que entrou ou saiu do banco" })
        return
      }
      const valor = valorDoTexto(i.valor)
      if (!valor || !i.nome.trim()) {
        erros.push({ origem: `print ${n + 1}`, conteudo: `${i.nome} ${i.valor}`.trim() || "linha vazia", motivo: "não consegui ler" })
        return
      }
      if (i.notificacao && ehCompraNoCredito(i)) {
        erros.push({ origem: `print ${n + 1}`, conteudo: `${i.nome} ${i.valor}`, motivo: "compra no crédito não sai da conta, entra na fatura do cartão" })
        return
      }
      const entrada = ehEntrada(i)
      const base = { origem: `${p.id}:${k}`, descricao: descricaoDe(i, entrada), valor: entrada ? valor : -valor, idExterno: null, saldoApos: null }
      if (i.notificacao) {
        const { data, hora, deduzido } = quandoNotificou(i, p)
        const dia = data === p.em ? "o dia do print" : "o dia anterior, porque esse horário ainda não tinha chegado"
        lidos.push({ ...base, data, hora, diaDeduzido: deduzido, ...(deduzido ? { comoDeduziu: `A notificação só mostra o horário: usei ${dia}. Confira a data.` } : {}) })
        return
      }
      const data = diaDoTexto(i.dia, p.em)
      lidos.push({ ...base, data: data ?? "", hora: horaDoTexto(i.hora), diaDeduzido: !data })
    })

    // Sem o dia na tela (o título ficou para cima): se a linha já veio num print anterior, é o dia
    // dela; senão, continua do último dia do print anterior. Sem nada antes, o dia do print.
    const semDia = lidos.filter((m) => !m.data)
    const conhecido = semDia.map((m) => movimentos.find((x) => mesmo(x, m))).find((x) => x && !x.diaDeduzido)
    for (const m of semDia) {
      m.data = conhecido?.data ?? ultimoDia ?? p.em
      m.diaDeduzido = !conhecido
    }

    const usados = new Set<MovimentoDoPrint>()
    const novos: MovimentoDoPrint[] = []
    for (const m of lidos) {
      const igual = movimentos.find((x) => !usados.has(x) && mesmo(x, m) && (x.data === m.data || x.diaDeduzido || m.diaDeduzido))
      if (!igual) {
        novos.push(m)
        continue
      }
      usados.add(igual)
      repetidos++
      // O print de agora mostra o dia certo de uma linha que tinha sido deduzida
      if (igual.diaDeduzido && !m.diaDeduzido) Object.assign(igual, { data: m.data, diaDeduzido: false })
    }
    movimentos.push(...novos)
    // Notificação não diz em que ponto do extrato o próximo print continua
    if (!notificacoes) ultimoDia = lidos.at(-1)?.data ?? ultimoDia
  })
  // Como no banco: o dia mais novo primeiro, sem mexer na ordem dentro do dia
  movimentos.sort((a, b) => b.data.localeCompare(a.data))
  return { movimentos, repetidos, erros }
}

/** Correções feitas na revisão que mudam a leitura (dia, hora e valor), por linha */
export type AjustesPrint = Record<string, { data?: string; hora?: string | null; valor?: number }>

export function leituraDosPrints(prints: Print[], ajustes: AjustesPrint, banco: string): { leitura: LeituraExtrato; deduzidos: Map<string, string> } {
  const { movimentos, erros } = juntarPrints(prints)
  const deduzidos = new Map(movimentos.filter((m) => m.diaDeduzido && !ajustes[m.origem]?.data).map((m) => [m.origem, m.comoDeduziu ?? "O dia não aparecia no print: confira a data."]))
  const finais = movimentos
    .map((m): MovimentoBruto => ({ origem: m.origem, data: m.data, descricao: m.descricao, valor: m.valor, idExterno: null, saldoApos: null, hora: m.hora, ...ajustes[m.origem] }))
    .sort((a, b) => b.data.localeCompare(a.data))
  const datas = finais.map((m) => m.data).sort()
  return {
    leitura: {
      meta: {
        banco, formato: "imagem", arquivo: prints.length === 1 ? "1 print do extrato" : `${prints.length} prints do extrato`, titular: null,
        periodo: datas.length ? { inicio: datas[0], fim: datas.at(-1)! } : null,
        saldoInicial: null, saldoFinal: null, totalEntradas: null, totalSaidas: null,
      },
      movimentos: finais,
      erros,
      totalCandidatas: finais.length + erros.length,
    },
    deduzidos,
  }
}
