// Prints do extrato do banco: transforma o que a IA leu na imagem em movimentos e junta vários
// prints numa lista só. A IA só copia o que está escrito; quem calcula a data, o sinal e os
// repetidos é este arquivo (testado em __testes__/extrato-imagem.test.ts).
import { ehDataValida, partesISO, somarDias } from "@/lib/datas"
import { normalizar } from "@/lib/importacao/comum"

import type { LeituraExtrato, MovimentoBruto } from "./tipos"

/** Como a IA devolve cada linha do print (textos copiados da tela) */
export type ItemLido = { dia: string; hora: string; nome: string; meio: string; valor: string; entrada: boolean }
/** Um print já lido. `em`: o dia em que foi tirado (é o "Hoje" dele) */
export type Print = { id: string; em: string; itens: ItemLido[] }
export type MovimentoDoPrint = MovimentoBruto & {
  /** O dia não aparecia no print: foi deduzido e precisa ser conferido */
  diaDeduzido: boolean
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

/** O sinal escrito no valor manda; sem ele, vale o que a IA viu (cor, seta, "recebido") */
const ehEntrada = (i: ItemLido) => (/^\s*\+/.test(i.valor) ? true : /^\s*(R\$\s*)?[-−–]/.test(i.valor) ? false : i.entrada)

/** No mesmo jeito do extrato em arquivo, para o app reconhecer o repetido se você importar o arquivo depois */
function descricaoDe(i: ItemLido, entrada: boolean) {
  const nome = i.nome.replace(/\s+/g, " ").replace(/\s*(\.{2,}|…)\s*$/, "").trim()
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
    p.itens.forEach((i, k) => {
      const valor = valorDoTexto(i.valor)
      if (!valor || !i.nome.trim()) {
        erros.push({ origem: `print ${n + 1}`, conteudo: `${i.nome} ${i.valor}`.trim() || "linha vazia", motivo: "não consegui ler" })
        return
      }
      const entrada = ehEntrada(i)
      const data = diaDoTexto(i.dia, p.em)
      lidos.push({ origem: `${p.id}:${k}`, data: data ?? "", descricao: descricaoDe(i, entrada), valor: entrada ? valor : -valor, idExterno: null, saldoApos: null, hora: horaDoTexto(i.hora), diaDeduzido: !data })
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
    ultimoDia = lidos.at(-1)?.data ?? ultimoDia
  })
  // Como no banco: o dia mais novo primeiro, sem mexer na ordem dentro do dia
  movimentos.sort((a, b) => b.data.localeCompare(a.data))
  return { movimentos, repetidos, erros }
}

/** Correções feitas na revisão que mudam a leitura (dia, hora e valor), por linha */
export type AjustesPrint = Record<string, { data?: string; hora?: string | null; valor?: number }>

export function leituraDosPrints(prints: Print[], ajustes: AjustesPrint, banco: string): { leitura: LeituraExtrato; deduzidos: Set<string> } {
  const { movimentos, erros } = juntarPrints(prints)
  const deduzidos = new Set(movimentos.filter((m) => m.diaDeduzido && !ajustes[m.origem]?.data).map((m) => m.origem))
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
