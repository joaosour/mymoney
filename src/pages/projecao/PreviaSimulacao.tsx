// Prévia dentro do simulador: o pior dia do mês (negativo, ou o menor saldo) antes e depois da
// entrada que está sendo digitada, sem sair da janela.
import { useMemo, useState } from "react"
import { CreditCardIcon, FlaskConicalIcon } from "lucide-react"

import { useCartoes } from "@/lib/api"
import { useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, nomeMes, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { contasNoModo, useModo } from "@/lib/modo"
import { movimentoDaSimulacao, periodoNecessario, projetarContas, type DiaProjecao, type Movimento, type MovimentoSimulado, type Simulacao } from "@/lib/projecao"
import { nomeDe, type Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { contasDaVisao, movimentosDaVisao, type FiltroIphone } from "./visao"

type Dia = DiaProjecao<Movimento | MovimentoSimulado>
export type VisaoDaPrevia = { contaId: string | null; iphone: FiltroIphone }

const MESES_A_FRENTE = 3

export function PreviaSimulacao({
  contas,
  visao,
  outras,
  rascunho,
}: {
  /** Todas as contas */
  contas: Conta[]
  /** Mesma visão da tela de projeção (conta escolhida e filtro de iPhone) */
  visao: VisaoDaPrevia
  /** Entradas já incluídas na simulação (sem a que está sendo editada) */
  outras: Simulacao[]
  /** A entrada que está sendo digitada (null enquanto não tem valor e data) */
  rascunho: Simulacao | null
}) {
  const hoje = hojeISO()
  const { modo } = useModo()
  const cartoes = useCartoes()
  const selecionadas = useMemo(() => (visao.contaId ? contas.filter((c) => c.id === visao.contaId) : contas), [contas, visao.contaId])
  const inicio = primeiroDiaDoMes(hoje)
  const fim = somarDias(somarMeses(inicio, MESES_A_FRENTE), -1)
  const { desde, ate } = periodoNecessario(selecionadas, inicio, fim)
  const lancamentos = useLancamentos(desde, ate, visao.contaId)
  const faturas = useFaturasAPagar(desde, ate)
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null)

  const base = useMemo(() => contasDaVisao(contasNoModo(selecionadas, modo), visao.iphone), [selecionadas, modo, visao.iphone])
  const reais = useMemo(
    () => (lancamentos.data && faturas.data ? movimentosDaVisao(lancamentos.data, faturas.data, visao.iphone, cartoes.data ?? [], contas) : null),
    [lancamentos.data, faturas.data, visao.iphone, cartoes.data, contas],
  )
  const projetar = (sims: Simulacao[]): Dia[] => {
    if (!reais || base.length === 0) return []
    const movs: (Movimento | MovimentoSimulado)[] = [...reais, ...sims.map(movimentoDaSimulacao)].sort((a, b) => a.data.localeCompare(b.data))
    return projetarContas(base, movs, inicio, fim).filter((d) => d.data >= hoje && !Number.isNaN(d.saldo))
  }
  // Antes: sem a entrada que está sendo digitada. É por ela que o dia mostrado é escolhido,
  // para o dia não trocar enquanto você digita.
  const antes = useMemo(() => projetar(outras), [reais, base, outras, hoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const depois = useMemo(() => (rascunho ? projetar([...outras, rascunho]) : antes), [reais, base, outras, rascunho, antes]) // eslint-disable-line react-hooks/exhaustive-deps

  const meses = Array.from({ length: MESES_A_FRENTE }, (_, k) => somarMeses(inicio, k))
  const doMes = (dias: Dia[], mes: string) => dias.filter((d) => primeiroDiaDoMes(d.data) === mes)
  const menor = (dias: Dia[]) => dias.reduce<Dia | null>((m, d) => (!m || d.saldo < m.saldo ? d : m), null)

  if (lancamentos.isLoading || faturas.isLoading) return <p className="text-xs text-muted-foreground">Calculando a projeção…</p>
  if (antes.length === 0) return null

  // Mês mostrado: o primeiro com saldo negativo; sem negativo, o do menor saldo de hoje em diante
  const comNegativo = meses.find((m) => doMes(antes, m).some((d) => d.saldo < 0))
  const mes = mesEscolhido ?? comNegativo ?? primeiroDiaDoMes(menor(antes)!.data)
  const diasAntes = doMes(antes, mes)
  const diasDepois = doMes(depois, mes)
  const foco = menor(diasAntes)
  if (!foco) return null
  const focoDepois = diasDepois.find((d) => d.data === foco.data) ?? foco
  const negativosAntes = diasAntes.filter((d) => d.saldo < 0)
  const negativosDepois = diasDepois.filter((d) => d.saldo < 0)
  const piorDepois = menor(diasDepois)!
  const mudou = Math.abs(focoDepois.saldo - foco.saldo) > 0.005
  const foraDaVisao = !!rascunho && !base.some((c) => c.id === rascunho.contaId)
  const saldoCor = (v: number) => (v < 0 ? "text-rose-400" : "text-emerald-400")

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dashed border-violet-400/40 bg-violet-500/[0.04] p-3">
      <div className="flex items-center gap-1.5">
        {meses.map((m) => {
          const negativo = doMes(depois, m).some((d) => d.saldo < 0)
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMesEscolhido(m)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-full border px-2 py-1 text-xs capitalize",
                m === mes ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/50",
              )}
            >
              {nomeMes(m)}
              <span className={cn("size-1.5 rounded-full", negativo ? "bg-rose-400" : "bg-emerald-400")} />
            </button>
          )
        })}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            {foco.saldo < 0 ? "Pior dia no negativo" : "Menor saldo do mês"} · {dataCurta(foco.data)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {mudou ? "com esta entrada" : rascunho ? (rascunho.data > foco.data ? `a entrada cai depois (${dataCurta(rascunho.data)}): não muda este dia` : "sem mudança") : "saldo previsto"}
          </p>
        </div>
        <div className="shrink-0 text-right leading-tight">
          {mudou && <span className="block text-xs text-muted-foreground tabular-nums line-through">{formatarMoeda(foco.saldo)}</span>}
          <strong className={cn("block text-lg whitespace-nowrap tabular-nums", saldoCor(focoDepois.saldo))}>{formatarMoeda(focoDepois.saldo)}</strong>
        </div>
      </div>

      {foraDaVisao ? (
        <p className="text-[11px] text-amber-300">A conta escolhida não está na visão atual da projeção: esta entrada não muda o saldo mostrado.</p>
      ) : piorDepois.saldo < 0 ? (
        <p className="text-[11px] text-rose-300">
          Ainda falta {formatarMoeda(-piorDepois.saldo)} para o mês não ficar negativo
          {piorDepois.data !== foco.data ? ` (pior dia passa a ser ${dataCurta(piorDepois.data)})` : ""}.
        </p>
      ) : foco.saldo < 0 ? (
        <p className="text-[11px] text-emerald-300">Cobre o negativo do mês: no pior dia sobra {formatarMoeda(piorDepois.saldo)}.</p>
      ) : (
        <p className="text-[11px] text-muted-foreground">Nenhum dia negativo neste mês.</p>
      )}

      {negativosAntes.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Dias no negativo: {negativosAntes.length} (de {dataCurta(negativosAntes[0].data)} a {dataCurta(negativosAntes[negativosAntes.length - 1].data)})
          {rascunho && negativosDepois.length !== negativosAntes.length && (
            <>
              {" → "}
              <span className={negativosDepois.length === 0 ? "text-emerald-300" : "text-foreground"}>{negativosDepois.length}</span>
            </>
          )}
        </p>
      )}

      {focoDepois.movimentos.length > 0 && (
        <ul className="grid max-h-32 grid-cols-[minmax(0,1fr)] gap-1 overflow-y-auto">
          {focoDepois.movimentos.map((m) => (
            <li
              key={m.tipo === "fatura" ? m.fatura.id : m.tipo === "simulacao" ? m.sim.id : m.item.id}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs",
                m.tipo === "simulacao" && "border border-dashed border-violet-400/50 bg-violet-500/10",
              )}
            >
              {m.tipo === "simulacao" && <FlaskConicalIcon className="size-3.5 shrink-0 text-violet-300" />}
              {m.tipo === "fatura" && <CreditCardIcon className="size-3.5 shrink-0 text-orange-400" />}
              <span className="min-w-0 flex-1 truncate">
                {m.tipo === "fatura" ? `Fatura ${m.fatura.cartao_nome} (${nomeMes(m.fatura.competencia)})` : m.tipo === "simulacao" ? m.sim.nome : nomeDe(m.item)}
              </span>
              <span className={cn("shrink-0 whitespace-nowrap tabular-nums", m.entrada ? "text-emerald-400" : "text-rose-400")}>
                {m.entrada ? "+" : "−"} {formatarMoeda(m.valor)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
