// Datas sempre como string ISO "AAAA-MM-DD" (mesmo formato do Postgres `date`),
// para não sofrer com fuso horário.

export function hojeISO() {
  const d = new Date()
  return montarISO(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

function montarISO(ano: number, mes: number, dia: number) {
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`
}

export function partesISO(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split("-").map(Number)
  return { ano, mes, dia }
}

function ultimoDiaDoMes(ano: number, mes: number) {
  return new Date(ano, mes, 0).getDate()
}

/** Dia `dia` no mês informado, limitado ao último dia do mês (igual a fn_data_no_mes). */
export function diaNoMes(ano: number, mes: number, dia: number) {
  return montarISO(ano, mes, Math.min(dia, ultimoDiaDoMes(ano, mes)))
}

/** Soma meses mantendo o dia (limitado ao fim do mês). */
export function somarMeses(iso: string, meses: number) {
  const { ano, mes, dia } = partesISO(iso)
  const total = ano * 12 + (mes - 1) + meses
  return diaNoMes(Math.floor(total / 12), (total % 12) + 1, dia)
}

export function somarDias(iso: string, dias: number) {
  const { ano, mes, dia } = partesISO(iso)
  const d = new Date(ano, mes - 1, dia + dias)
  return montarISO(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

export function primeiroDiaDoMes(iso: string) {
  const { ano, mes } = partesISO(iso)
  return montarISO(ano, mes, 1)
}

/**
 * Competência (1º dia do mês em que a fatura fecha) de uma compra.
 * Mesma regra de fn_obter_fatura: antes do fechamento -> fatura do mês;
 * no dia do fechamento ou depois -> fatura do mês seguinte.
 */
export function competenciaDaData(iso: string, diaFechamento: number) {
  // Data inválida (campo de data incompleto): usa hoje, para a tela não quebrar
  if (!ehDataValida(iso)) iso = hojeISO()
  const { ano, mes } = partesISO(iso)
  const fechamento = diaNoMes(ano, mes, diaFechamento)
  return iso >= fechamento ? somarMeses(montarISO(ano, mes, 1), 1) : montarISO(ano, mes, 1)
}

export function datasDaFatura(competencia: string, diaFechamento: number, diaVencimento: number) {
  const { ano, mes } = partesISO(competencia)
  const fechamento = diaNoMes(ano, mes, diaFechamento)
  let vencimento = diaNoMes(ano, mes, diaVencimento)
  if (vencimento <= fechamento) {
    const seguinte = partesISO(somarMeses(competencia, 1))
    vencimento = diaNoMes(seguinte.ano, seguinte.mes, diaVencimento)
  }
  return { fechamento, vencimento }
}

/** Uma data qualquer que cai dentro da fatura da competência (véspera do fechamento). */
export function dataDentroDaFatura(competencia: string, diaFechamento: number) {
  const { ano, mes } = partesISO(competencia)
  return somarDias(diaNoMes(ano, mes, diaFechamento), -1)
}

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
]

/**
 * Data ISO completa e plausível. Um <input type="date"> com a data incompleta
 * (ex.: o usuário apagou o dia) entrega "", e isso não pode derrubar os cálculos.
 */
export function ehDataValida(iso: string | null | undefined): iso is string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const { ano, mes, dia } = partesISO(iso)
  return ano >= 1900 && ano <= 2200 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= ultimoDiaDoMes(ano, mes)
}

export function nomeCompetencia(competencia: string) {
  if (!ehDataValida(competencia)) return "—"
  const { ano, mes } = partesISO(competencia)
  return `${MESES[mes - 1].charAt(0).toUpperCase()}${MESES[mes - 1].slice(1)} ${ano}`
}

export function nomeMes(competencia: string) {
  if (!ehDataValida(competencia)) return "—"
  return MESES[partesISO(competencia).mes - 1]
}

export function dataCurta(iso: string) {
  if (!ehDataValida(iso)) return "—"
  const { mes, dia } = partesISO(iso)
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`
}

/** "sáb, 29 nov." — data com o mês abreviado (sobra espaço para a hora) */
export function dataMedia(iso: string) {
  if (!ehDataValida(iso)) return "—"
  const { ano, mes, dia } = partesISO(iso)
  const semana = new Date(ano, mes - 1, dia).toLocaleDateString("pt-BR", { weekday: "short" })
  return `${semana.replace(".", "")}, ${dia} ${MESES[mes - 1].slice(0, 3)}.`
}

export function dataLonga(iso: string) {
  if (!ehDataValida(iso)) return "—"
  const { ano, mes, dia } = partesISO(iso)
  const semana = new Date(ano, mes - 1, dia).toLocaleDateString("pt-BR", { weekday: "short" })
  return `${semana.replace(".", "")}, ${dia} de ${MESES[mes - 1]}`
}

/** Próximo dia útil (pula sábado e domingo) */
export function proximoDiaUtil(iso: string) {
  let d = somarDias(iso, 1)
  for (;;) {
    const dia = new Date(`${d}T12:00:00`).getDay()
    if (dia !== 0 && dia !== 6) return d
    d = somarDias(d, 1)
  }
}
