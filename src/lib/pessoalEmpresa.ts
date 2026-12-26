// Pessoal × Empresa: banco pessoal e banco da empresa lado a lado, dia a dia. Cada saída tem
// dono (pessoal ou empresa); o que um banco paga do outro uso vira repasse no mesmo dia, e um
// alerta aparece quando um banco não dá conta da sua parte. Usado na Projeção e no Início.
import { useMemo } from "react"

import { useCartoes } from "@/lib/api"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { useReservasOrcamento } from "@/lib/api-orcamento"
import { somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ehEmpresa } from "@/lib/modo"
import { contaPagadora, ehContaFlash, movimentosDe, periodoNecessario, projetar, type Movimento, type Simulacao } from "@/lib/projecao"
import { ehTransferencia, nomeDe, type Conta } from "@/lib/tipos"

export type Uso = "pessoal" | "empresa"
/** Etiqueta das transferências criadas pelo botão "Registrar repasse" */
export const ETIQUETA_REPASSE = "repasse"
/** Repasse feito em outro dia: "repasse:AAAA-MM-DD" guarda o dia do gasto que ele cobre */
export const etiquetasDoRepasse = (alvo: string) => [ETIQUETA_REPASSE, `${ETIQUETA_REPASSE}:${alvo}`]
/** Dia do gasto que o repasse cobre (sem a etiqueta, o dia da própria transferência) */
export const alvoDoRepasse = (t: { data: string; etiquetas?: string[] | null }) =>
  (t.etiquetas ?? []).map((e) => e.match(/^repasse:(\d{4}-\d{2}-\d{2})$/)?.[1]).find(Boolean) ?? t.data
export const r2 = (v: number) => Math.round(v * 100) / 100
export const outroUso = (u: Uso): Uso => (u === "pessoal" ? "empresa" : "pessoal")

/** Um pedaço de movimento num banco, com o uso a que pertence (fatura vira duas partes) */
export type Parte = { chave: string; nome: string; valor: number; entrada: boolean; uso: Uso; previsto: boolean; fatura: boolean; detalhe?: string }
export type Repasse = { de: Uso; valor: number; motivos: string[] }
/** Entrada simulada (venda de aparelho ou valor avulso), no banco da conta escolhida */
export type Entrada = { chave: string; nome: string; valor: number; data: string; contaId: string; aparelho: boolean }
export type Alerta = { uso: Uso; falta: number; porque: string; dicas: string[] }
export type DiaSim = {
  data: string
  partes: Record<Uso, Parte[]>
  repasses: Repasse[]
  /** Repasse já registrado como transferência nesse dia (> 0: empresa → pessoal) */
  repasseRegistrado: number
  entradas: Entrada[]
  contas: Record<Uso, string>
  saldo: Record<Uso, number>
  alertas: Alerta[]
}

/** Divide um movimento do banco em partes por uso (fatura: parte pessoal e parte da empresa) */
export function partesDe(m: Movimento, usoDoBanco: Uso): Parte[] {
  if (m.tipo === "fatura") {
    const f = m.fatura
    const empresa = r2(Math.min(m.valor, Math.max(0, f.composicao?.empresa ?? 0)))
    const pessoal = r2(m.valor - empresa)
    const nome = `Fatura ${f.cartao_nome}`
    const iphone = f.composicao?.iphone ?? 0
    return [
      pessoal > 0.005 && { chave: `${f.id}-p`, nome, valor: pessoal, entrada: false, uso: "pessoal" as Uso, previsto: true, fatura: true, detalhe: empresa > 0.005 ? "parte pessoal" : undefined },
      empresa > 0.005 && { chave: `${f.id}-e`, nome, valor: empresa, entrada: false, uso: "empresa" as Uso, previsto: true, fatura: true, detalhe: `parte da empresa${iphone > 0.005 ? ` (iPhone ${formatarMoeda(iphone)})` : ""}` },
    ].filter(Boolean) as Parte[]
  }
  const t = m.item
  // Transferência entre as suas contas não tem dono: é só dinheiro mudando de banco
  const uso: Uso = ehTransferencia(t.natureza) ? usoDoBanco : ehEmpresa(t) ? "empresa" : "pessoal"
  return [{ chave: t.id, nome: nomeDe(t), valor: m.valor, entrada: m.entrada, uso, previsto: m.previsto, fatura: false }]
}


/**
 * O que ainda falta repassar, tirando o já registrado no mesmo sentido. O registrado nunca vira uma
 * "devolução": quando a fatura é paga ela sai da lista e sobra só o repasse, que já cumpriu o papel.
 */
export function descontarRegistrado(devido: number, registrado: number) {
  if (devido > 0 && registrado > 0) return r2(Math.max(0, devido - registrado))
  if (devido < 0 && registrado < 0) return r2(Math.min(0, devido - registrado))
  return devido
}

/** Simulações da Projeção → entradas da conta do Pessoal × Empresa */
export const entradasDe = (simulacoes: Simulacao[]): Entrada[] =>
  simulacoes.map((s) => ({ chave: s.id, nome: s.nome, valor: s.valor, data: s.data, contaId: s.contaId, aparelho: s.origem !== "avulsa" }))

/** Dia a dia dos dois bancos, com repasses da parte do outro uso, vendas e alertas */
export function simular(movs: Movimento[], banco: Record<Uso, Conta>, hoje: string, fim: string, comRepasse: boolean, entradas: Entrada[]): DiaSim[] {
  const usoDoBanco = (contaId: string | null): Uso | null => (contaId === banco.pessoal.id ? "pessoal" : contaId === banco.empresa.id ? "empresa" : null)
  // Saldo antes de hoje de cada banco (o mesmo cálculo da Projeção)
  const saldo = {} as Record<Uso, number>
  for (const u of ["pessoal", "empresa"] as Uso[]) {
    const p = projetar(banco[u], movs.filter((m) => m.contaId === banco[u].id), hoje, hoje)[0]
    saldo[u] = Number.isNaN(p?.saldo) ? 0 : r2(p.saldo - p.saldoDia)
  }
  const dias: DiaSim[] = []
  for (let d = hoje; d <= fim; d = somarDias(d, 1)) {
    const partes: Record<Uso, Parte[]> = { pessoal: [], empresa: [] }
    const deve: Record<Uso, { valor: number; motivos: string[] }> = { pessoal: { valor: 0, motivos: [] }, empresa: { valor: 0, motivos: [] } }
    for (const m of movs) {
      if (m.data !== d) continue
      const u = usoDoBanco(m.contaId)
      if (!u) continue
      for (const p of partesDe(m, u)) {
        partes[u].push(p)
        saldo[u] += p.entrada ? p.valor : -p.valor
        // Parte do outro uso: o banco dono acerta no mesmo dia (paga a saída / recebe a entrada)
        if (comRepasse && p.uso !== u) {
          const v = p.entrada ? -p.valor : p.valor
          deve[p.uso].valor += v
          deve[p.uso].motivos.push(p.nome)
        }
      }
    }
    // Repasse já registrado para esse dia (mesmo que feito antes): o dinheiro já anda
    // pelos lançamentos, então sai da conta do repasse automático (não conta duas vezes)
    let registrado = 0 // > 0: empresa → pessoal
    for (const m of movs) {
      if (m.tipo !== "lancamento" || m.item.natureza !== "transferencia_saida" || !(m.item.etiquetas ?? []).includes(ETIQUETA_REPASSE) || alvoDoRepasse(m.item) !== d) continue
      const u = usoDoBanco(m.contaId)
      if (u) registrado += u === "empresa" ? m.valor : -m.valor
    }
    // Repasse líquido entre os dois bancos
    const devido = r2(deve.empresa.valor - deve.pessoal.valor) // > 0: empresa manda para o pessoal
    const liquido = comRepasse ? descontarRegistrado(devido, r2(registrado)) : 0
    const repasses: Repasse[] = []
    if (Math.abs(liquido) > 0.005) {
      const de: Uso = liquido > 0 ? "empresa" : "pessoal"
      repasses.push({ de, valor: Math.abs(liquido), motivos: [...deve.empresa.motivos, ...deve.pessoal.motivos] })
      saldo[de] -= Math.abs(liquido)
      saldo[outroUso(de)] += Math.abs(liquido)
    }
    const doDia = entradas.filter((v) => v.data === d)
    for (const v of doDia) {
      const u = usoDoBanco(v.contaId)
      if (u) saldo[u] += v.valor
    }
    saldo.pessoal = r2(saldo.pessoal)
    saldo.empresa = r2(saldo.empresa)

    // Alerta: banco negativo num dia em que ele pagou algo (ou mandou repasse)
    const alertas: Alerta[] = []
    for (const u of ["pessoal", "empresa"] as Uso[]) {
      if (saldo[u] >= -0.005) continue
      const pagou = partes[u].some((p) => !p.entrada) || repasses.some((r) => r.de === u)
      if (!pagou) continue
      const r = repasses.find((x) => x.de === u)
      const maior = [...partes[u]].filter((p) => !p.entrada).sort((a, b) => b.valor - a.valor)[0]
      const porque = r
        ? `A parte ${u === "empresa" ? "da empresa" : "pessoal"} que está no ${banco[outroUso(u)].nome} (${formatarMoeda(r.valor)}: ${[...new Set(r.motivos)].join(", ")}) é maior que o saldo do ${banco[u].nome}.`
        : `As saídas do dia${maior ? ` (maior: ${maior.nome}, ${formatarMoeda(maior.valor)})` : ""} passam do saldo do ${banco[u].nome}.`
      const dicas: string[] = []
      const outro = outroUso(u)
      if (saldo[outro] > 0.005)
        dicas.push(`Dá para usar ${formatarMoeda(Math.min(saldo[outro], -saldo[u]))} do saldo do ${banco[outro].nome}${saldo[outro] >= -saldo[u] ? " (cobre tudo)" : " (não cobre tudo)"}.`)
      if (u === "empresa") dicas.push("Marque aparelhos em “Venda prevista” (ou toque em Sugerir) para ver se a venda cobre.")
      else if (saldo[outro] <= 0.005) dicas.push("Sem sobra no outro banco: vai precisar de dinheiro de fora ou de vendas que sobrem para a empresa.")
      alertas.push({ uso: u, falta: r2(-saldo[u]), porque, dicas })
    }
    dias.push({ data: d, partes, repasses, repasseRegistrado: r2(registrado), entradas: doDia, contas: { pessoal: banco.pessoal.id, empresa: banco.empresa.id }, saldo: { ...saldo }, alertas })
  }
  return dias
}


export type Falta = { data: string; falta: number }
/**
 * Quando falta dinheiro no banco: o primeiro dia e o pior dia do período. São coisas diferentes: a
 * falta do primeiro dia pode ser pequena e crescer depois. `pior` é null quando não passa da primeira.
 */
export function faltasDoBanco(dias: Pick<DiaSim, "data" | "saldo">[], u: Uso): { primeira: Falta; pior: Falta | null } | null {
  const primeiro = dias.find((d) => d.saldo[u] < -0.005)
  if (!primeiro) return null
  const pior = dias.reduce((m, d) => (d.saldo[u] < m.saldo[u] - 0.005 ? d : m), primeiro)
  const falta = (d: Pick<DiaSim, "data" | "saldo">): Falta => ({ data: d.data, falta: r2(-d.saldo[u]) })
  return { primeira: falta(primeiro), pior: pior === primeiro ? null : falta(pior) }
}

/** Banco de cada uso: o escolhido, ou o primeiro (sem Flash) com aquele uso padrão */
export function bancosPadrao(contas: Conta[], escolha: Partial<Record<Uso, string>> = {}): Record<Uso, Conta | undefined> {
  const candidatas = contas.filter((c) => !ehContaFlash(c))
  return {
    pessoal: candidatas.find((c) => c.id === escolha.pessoal) ?? candidatas.find((c) => c.entidade_padrao === "pessoal") ?? candidatas[0],
    empresa: candidatas.find((c) => c.id === escolha.empresa) ?? candidatas.find((c) => c.entidade_padrao === "empresa") ?? candidatas[1],
  }
}

export type ResumoUso = {
  banco: Conta
  menor: { data: string; saldo: number }
  /** Contando as vendas previstas salvas: ainda falta? (null = sem vendas previstas) */
  comVendas: { cobre: boolean; total: number } | null
  /** Primeiro dia em que o banco não dá conta da sua parte */
  alerta: (Alerta & { data: string }) | null
}

/** Resumo do Pessoal × Empresa de hoje até `fim` (com repasses, sem simulações), para o Início */
export function useResumoPessoalEmpresa(hoje: string, fim: string, simulacoes: Simulacao[] = []) {
  const contas = useContas()
  const cartoes = useCartoes()
  const todas = useMemo(() => contas.data ?? [], [contas.data])
  const { desde, ate } = periodoNecessario(todas, hoje, fim)
  const lancamentos = useLancamentos(desde, ate, null, { semModo: true })
  const faturas = useFaturasAPagar(desde, ate, { semModo: true })
  const reservas = useReservasOrcamento(fim)
  return useMemo(() => {
    const banco = bancosPadrao(todas)
    if (!lancamentos.data || !faturas.data || !banco.pessoal || !banco.empresa || banco.pessoal.id === banco.empresa.id) return null
    const movs = movimentosDe([...lancamentos.data, ...reservas], faturas.data, contaPagadora(cartoes.data ?? [], todas))
    const dias = simular(movs, banco as Record<Uso, Conta>, hoje, fim, true, [])
    // As vendas previstas não mudam o alerta (ainda não aconteceram); só dizem se cobririam
    const entradas = entradasDe(simulacoes).filter((e) => e.data >= hoje && e.data <= fim)
    const comVendas = entradas.length ? simular(movs, banco as Record<Uso, Conta>, hoje, fim, true, entradas) : null
    const resumo = {} as Record<Uso, ResumoUso>
    for (const u of ["pessoal", "empresa"] as Uso[]) {
      const menor = dias.reduce((m, d) => (d.saldo[u] < m.saldo ? { data: d.data, saldo: d.saldo[u] } : m), { data: hoje, saldo: Number.POSITIVE_INFINITY })
      const dia = dias.find((d) => d.alertas.some((a) => a.uso === u))
      const alerta = dia ? { ...dia.alertas.find((a) => a.uso === u)!, data: dia.data } : null
      const total = r2(entradas.filter((e) => e.contaId === banco[u]!.id).reduce((a, e) => a + e.valor, 0))
      resumo[u] = { banco: banco[u]!, menor, alerta, comVendas: comVendas ? { cobre: !comVendas.some((d) => d.alertas.some((a) => a.uso === u)), total } : null }
    }
    return resumo
  }, [lancamentos.data, reservas, faturas.data, cartoes.data, todas, hoje, fim, simulacoes])
}
