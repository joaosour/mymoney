// Pendências: o que estava previsto para até hoje e ainda não foi resolvido —
// lançamentos previstos (pagar/receber) e faturas vencidas sem pagamento.
import { compararCronologico } from "@/lib/hora"
import { useMemo, useSyncExternalStore } from "react"
import { useQuery } from "@tanstack/react-query"

import { useConfiguracoes } from "@/lib/api-extrato"
import { useFaturasAPagar, type FaturaAPagar } from "@/lib/api-lancamentos"
import { normalizar, SELECT_COM_FATURA } from "@/lib/api-movimentos"
import { hojeISO } from "@/lib/datas"
import { useFiltroDoModo } from "@/lib/modo"
import { supabase } from "@/lib/supabase"
import { gravarPreferencia } from "@/lib/preferencias"
import { ehEntrada, type Transacao } from "@/lib/tipos"

export type Pendencia =
  | { tipo: "lancamento"; chave: string; data: string; valor: number; entrada: boolean; item: Transacao }
  | { tipo: "fatura"; chave: string; data: string; valor: number; entrada: false; fatura: FaturaAPagar }

/** Dias de atraso (0 = vence hoje). */
export function diasDeAtraso(data: string, hoje = hojeISO()) {
  return Math.round((Date.parse(hoje) - Date.parse(data)) / 86400000)
}

export function usePendencias() {
  const hoje = hojeISO()
  const config = useConfiguracoes()
  const inicio = config.data?.dataInicio ?? "2026-10-01"
  const select = useFiltroDoModo<Transacao>()

  const lancamentos = useQuery({
    queryKey: ["lancamentos", "pendencias", inicio, hoje],
    select,
    queryFn: async () => {
      if (!supabase) return []
      const { data, error } = await supabase
        .from("transacoes")
        .select(SELECT_COM_FATURA)
        .not("conta_id", "is", null)
        .eq("status", "pendente")
        .gte("data", inicio)
        .lte("data", hoje)
        .order("data")
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar).sort(compararCronologico)
    },
  })
  const faturas = useFaturasAPagar(inicio, hoje)

  const todas = useMemo<Pendencia[]>(() => {
    const l: Pendencia[] = [
      ...(lancamentos.data ?? []).map(
        (item): Pendencia => ({ tipo: "lancamento", chave: item.id, data: item.data, valor: item.valor, entrada: ehEntrada(item.natureza), item }),
      ),
      ...(faturas.data ?? []).map(
        (fatura): Pendencia => ({ tipo: "fatura", chave: `f-${fatura.id}`, data: fatura.data_vencimento, valor: fatura.restante, entrada: false, fatura }),
      ),
    ]
    // Do mais vencido para o mais atual
    return l.sort((a, b) => a.data.localeCompare(b.data))
  }, [lancamentos.data, faturas.data])

  // Silenciadas: ficam fora dos avisos (Início, ao abrir o app) e numa seção à parte
  const chavesSilenciadas = useSilenciadas()
  const ativas = useMemo(() => todas.filter((p) => !chavesSilenciadas.includes(p.chave)), [todas, chavesSilenciadas])
  const silenciadas = useMemo(() => todas.filter((p) => chavesSilenciadas.includes(p.chave)), [todas, chavesSilenciadas])

  return {
    lista: ativas,
    silenciadas,
    carregando: lancamentos.isLoading || faturas.isLoading,
    totalSaidas: ativas.filter((p) => !p.entrada).reduce((a, p) => a + p.valor, 0),
    totalEntradas: ativas.filter((p) => p.entrada).reduce((a, p) => a + p.valor, 0),
  }
}

// ---------- Silenciar uma pendência (não avisa mais; aparece em "Silenciadas") ----------

const CHAVE_SILENCIADAS = "mymoney:pendencias-silenciadas"
const ouvintesSilencio = new Set<() => void>()
let cacheSilenciadas: { bruto: string | null; lista: string[] } = { bruto: null, lista: [] }

function lerSilenciadas(): string[] {
  try {
    const bruto = localStorage.getItem(CHAVE_SILENCIADAS)
    if (bruto !== cacheSilenciadas.bruto) cacheSilenciadas = { bruto, lista: bruto ? (JSON.parse(bruto) as string[]) : [] }
    return cacheSilenciadas.lista
  } catch {
    return []
  }
}

function gravarSilenciadas(lista: string[]) {
  gravarPreferencia(CHAVE_SILENCIADAS, lista.length ? JSON.stringify(lista) : null)
  ouvintesSilencio.forEach((f) => f())
}

export function silenciarPendencia(chave: string) {
  gravarSilenciadas([...new Set([...lerSilenciadas(), chave])])
}

export function reativarPendencia(chave: string) {
  gravarSilenciadas(lerSilenciadas().filter((c) => c !== chave))
}

export function useSilenciadas(): string[] {
  return useSyncExternalStore(
    (f) => {
      ouvintesSilencio.add(f)
      return () => ouvintesSilencio.delete(f)
    },
    lerSilenciadas,
    () => [],
  )
}

// ---------- "Lembrar mais tarde" (vale só neste aparelho) ----------

const CHAVE_ADIADO = "mymoney:pendencias-lembrar-depois"
const ouvintes = new Set<() => void>()

export function lembrarDepoisAte(): number {
  try {
    return Number(localStorage.getItem(CHAVE_ADIADO) ?? 0)
  } catch {
    return 0
  }
}

function gravar(ate: number | null) {
  try {
    gravarPreferencia(CHAVE_ADIADO, ate ? String(ate) : null)
  } catch {
    /* sem armazenamento local */
  }
  ouvintes.forEach((f) => f())
}

export type OpcaoLembrete = { rotulo: string; ate: number }

const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

/** Opções de "lembrar mais tarde", cada uma com o horário exato. */
export function opcoesDeLembrete(agora = new Date()): OpcaoLembrete[] {
  const em = (h: number) => agora.getTime() + h * 3600_000
  const hoje = (h: number) => {
    const d = new Date(agora)
    d.setHours(h, 0, 0, 0)
    return d.getTime()
  }
  const amanha = new Date(agora)
  amanha.setDate(amanha.getDate() + 1)
  amanha.setHours(8, 0, 0, 0)
  const l: OpcaoLembrete[] = [2, 3, 4].map((h) => ({ rotulo: `Daqui a ${h} horas (às ${hhmm(em(h))})`, ate: em(h) }))
  if (hoje(18) > agora.getTime() + 30 * 60_000) l.push({ rotulo: "No fim da tarde (às 18:00)", ate: hoje(18) })
  if (hoje(20) > agora.getTime() + 30 * 60_000) l.push({ rotulo: "À noite (às 20:00)", ate: hoje(20) })
  l.push({ rotulo: "Amanhã de manhã (às 08:00)", ate: amanha.getTime() })
  return l
}

export function lembrarEm(ate: number) {
  gravar(ate)
}

export function cancelarLembrete() {
  gravar(null)
}

/** Texto do lembrete marcado: "hoje às 18:00", "amanhã às 08:00"... */
export function descreverLembrete(ate: number) {
  const d = new Date(ate)
  const hoje = new Date()
  const amanha = new Date()
  amanha.setDate(hoje.getDate() + 1)
  const dia =
    d.toDateString() === hoje.toDateString()
      ? "hoje"
      : d.toDateString() === amanha.toDateString()
        ? "amanhã"
        : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
  return `${dia} às ${hhmm(ate)}`
}

/** Lembrete marcado (null se não houver ou se já passou). Atualiza sozinho. */
export function useLembrete(): number | null {
  const ate = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    lembrarDepoisAte,
    () => 0,
  )
  return ate > Date.now() ? ate : null
}
