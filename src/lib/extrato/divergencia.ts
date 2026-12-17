// Onde está a diferença entre o banco e o app: saldo de fim de dia dos dois lados (o do app já com o
// que vai ser importado). O dia em que a diferença muda é onde falta ou sobra algo; nele, os valores
// sem par (no extrato e não no app, ou o contrário) são os suspeitos. O que entrou e saiu (0 a 0) e
// ficou de fora não conta: o banco é comparado como se não tivesse passado pela conta.
import type { MovimentoImportado } from "./tipos"

const r2 = (v: number) => Math.round(v * 100) / 100
/** Descrição do ajuste lançado pelo botão "Lançar ajuste" (conta como saldo do começo do dia) */
export const DESCRICAO_AJUSTE = "Ajuste de saldo (correção com o extrato do banco)"
const centavos = (v: number) => Math.round(v * 100)
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

/** Registro confirmado do app nesta conta (valor com sinal) */
export type RegistroApp = { id: string; data: string; valor: number; descricao: string; apelido?: string | null }

export type Suspeito =
  | { lado: "extrato"; data: string; valor: number; titulo: string; chave: string; outroDia: string | null }
  | { lado: "app"; data: string; valor: number; titulo: string; id: string; outroDia: string | null }

export type DiaDivergencia = {
  data: string
  banco: number
  app: number
  diferenca: number
  /** Quanto a diferença mudou neste dia (≠ 0: algo aconteceu aqui) */
  variacao: number
  suspeitos: Suspeito[]
}

export function analisarDivergencia(p: {
  movimentos: MovimentoImportado[]
  /** Saldo do banco no começo do primeiro dia do extrato */
  saldoInicioBanco: number
  /** Âncora do app: saldo no começo do dia `data` */
  base: { valor: number; data: string }
  /** Confirmados da conta de base.data até o fim do extrato */
  app: RegistroApp[]
  /** Último dia do extrato (padrão: o do último movimento) */
  fim?: string
}) {
  const { movimentos, base } = p
  if (!movimentos.length) return null
  const inicio = movimentos[0].data
  const fim = p.fim && p.fim > movimentos[movimentos.length - 1].data ? p.fim : movimentos[movimentos.length - 1].data
  // Começa onde os dois lados têm saldo conhecido
  const de = base.data > inicio ? base.data : inicio
  if (de > fim) return null

  // Banco sem o 0 a 0 desmarcado (como se não tivesse passado pela conta)
  const noBanco = movimentos.filter((m) => !(m.zeroAZero && !m.incluir))
  // App depois de importar: os confirmados + o que está marcado para entrar
  const noApp: { data: string; valor: number; titulo: string; id?: string; chave?: string }[] = [
    ...p.app.filter((e) => e.data >= base.data && e.data <= fim).map((e) => ({ data: e.data, valor: e.valor, titulo: e.apelido || e.descricao, id: e.id })),
    ...movimentos.filter((m) => m.incluir && m.data >= base.data).map((m) => ({ data: m.data, valor: m.valor, titulo: `${m.titulo} (vai importar)`, chave: m.chave })),
  ]

  // Saldos no começo do dia `de`
  let banco = p.saldoInicioBanco + noBanco.filter((m) => m.data < de).reduce((a, m) => a + m.valor, 0)
  // O ajuste do primeiro dia (botão "Lançar ajuste") faz parte do saldo do começo dele
  const ajusteInicial = (m: { data: string; titulo: string; id?: string }) => m.data === de && !!m.id && m.titulo === DESCRICAO_AJUSTE
  let app = base.valor + noApp.filter((m) => m.data < de || ajusteInicial(m)).reduce((a, m) => a + m.valor, 0)
  const diferencaInicial = r2(banco - app)

  // Valores sem par em cada dia (mesmo valor dos dois lados se anulam, qualquer que seja o nome)
  const semPar = new Map<string, { extrato: MovimentoImportado[]; app: typeof noApp }>()
  const datas = [...new Set([...noBanco.map((m) => m.data), ...noApp.map((m) => m.data)])].filter((d) => d >= de && d <= fim).sort()
  for (const d of datas) {
    const ext = noBanco.filter((m) => m.data === d)
    const ap = [...noApp.filter((m) => m.data === d && !ajusteInicial(m))]
    const sobra: MovimentoImportado[] = []
    for (const m of ext) {
      const i = ap.findIndex((a) => centavos(a.valor) === centavos(m.valor))
      if (i >= 0) ap.splice(i, 1)
      else sobra.push(m)
    }
    semPar.set(d, { extrato: sobra, app: ap })
  }
  // Mesmo valor sem par em outro dia (até 3 dias): lançado com a data diferente
  const outroDia = (d: string, valor: number, lado: "extrato" | "app") => {
    for (const [d2, s] of semPar) {
      if (d2 === d || Math.abs(diasEntre(d, d2)) > 3) continue
      const lista = lado === "extrato" ? s.app : s.extrato
      if (lista.some((x) => centavos(x.valor) === centavos(valor))) return d2
    }
    return null
  }

  const dias: DiaDivergencia[] = []
  let anterior = diferencaInicial
  for (const d of datas) {
    banco += noBanco.filter((m) => m.data === d).reduce((a, m) => a + m.valor, 0)
    app += noApp.filter((m) => m.data === d && !ajusteInicial(m)).reduce((a, m) => a + m.valor, 0)
    const diferenca = r2(banco - app)
    const s = semPar.get(d)!
    dias.push({
      data: d,
      banco: r2(banco),
      app: r2(app),
      diferenca,
      variacao: r2(diferenca - anterior),
      suspeitos: [
        ...s.extrato.map((m): Suspeito => ({ lado: "extrato", data: d, valor: m.valor, titulo: m.titulo, chave: m.chave, outroDia: outroDia(d, m.valor, "extrato") })),
        ...s.app.map((a): Suspeito => ({ lado: "app", data: d, valor: a.valor, titulo: a.titulo, id: a.id ?? a.chave ?? "", outroDia: outroDia(d, a.valor, "app") })),
      ],
    })
    anterior = diferenca
  }
  const final = dias.length ? dias[dias.length - 1].diferenca : diferencaInicial
  // Onde começou: o último dia em que a diferença saiu do valor que ficou até o fim
  let comecou: string | null = null
  if (Math.abs(final) >= 0.005) {
    for (let k = dias.length - 1; k >= 0; k--) {
      const antes = k > 0 ? dias[k - 1].diferenca : diferencaInicial
      if (Math.abs(antes - final) >= 0.005) {
        comecou = dias[k].data
        break
      }
    }
  }
  return { de, ate: fim, diferencaInicial, final, comecou, dias }
}

export type Divergencia = NonNullable<ReturnType<typeof analisarDivergencia>>
