import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { ChevronDownIcon, ChevronRightIcon, CreditCardIcon, FlaskConicalIcon, TrendingDownIcon, XIcon } from "lucide-react"
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts"

import { MesNavegador } from "@/components/MesNavegador"
import { useCartoes } from "@/lib/api"
import { gravarPreferencia } from "@/lib/preferencias"
import { abaAoAbrir, CHAVE_ULTIMA_ABA, type AbaProjecao } from "@/lib/prefProjecao"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { ehReservaOrcamento, useReservasOrcamento } from "@/lib/api-orcamento"
import { dataCurta, dataLonga, ehDataValida, hojeISO, nomeMes, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import {
  ehContaFlash,
  movimentoDaSimulacao,
  periodoNecessario,
  projetarContas,
  type DiaProjecao,
  type Movimento,
  type MovimentoSimulado,
  type Simulacao,
} from "@/lib/projecao"
import { nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { DetalheTransacao, linkFatura } from "@/components/transacoes"
import { gravarSimulacoes, useLimparSimulacoesVendidas, useSimulacoesSalvas } from "@/lib/simulacoesSalvas"
import { cn } from "@/lib/utils"

import { SimularVenda } from "./SimularVenda"
import { PessoalEmpresa } from "./PessoalEmpresa"
import { contasDaVisao, movimentosDaVisao, type FiltroIphone } from "./visao"

export function ProjecaoPage() {
  const contas = useContas()
  const conta = contas.data?.[0]
  if (contas.isLoading) {
    return (
      <>
        <PageHeader titulo="Projeção" descricao={DESCRICOES.projecao} semModo />
        <Skeleton className="h-64 w-full rounded-xl" />
      </>
    )
  }
  if (!conta) {
    return (
      <>
        <PageHeader titulo="Projeção" descricao={DESCRICOES.projecao} semModo />
        <Card className="border-dashed">
          <CardContent className="py-8 text-sm text-muted-foreground">
            {contas.error ? contas.error.message : "Nenhuma conta cadastrada."}
          </CardContent>
        </Card>
      </>
    )
  }
  return <ProjecaoDasContas contas={contas.data!} />
}

type Dia = DiaProjecao<Movimento | MovimentoSimulado>

const configGrafico = { saldo: { label: "Saldo", color: "var(--chart-2)" } } satisfies ChartConfig

type Aba = AbaProjecao
const CHAVE_ABA = CHAVE_ULTIMA_ABA

function ProjecaoDasContas({ contas }: { contas: Conta[] }) {
  const hoje = hojeISO()
  // Aba: a do link (?aba=), a configurada (engrenagem) ou a última usada
  const [aba, setAbaEstado] = useState<Aba>(() => abaAoAbrir(new URLSearchParams(window.location.search).get("aba")))
  const setAba = (a: Aba) => {
    setAbaEstado(a)
    gravarPreferencia(CHAVE_ABA, a)
  }
  // Flash fica fora do "Todas" (só entra se você incluir)
  const [comFlash, setComFlash] = useState(false)
  const cartoes = useCartoes()
  // Geral: sempre todas as contas somadas (um banco sozinho fica na aba Pessoal × Empresa,
  // que desconta a parte do outro uso das faturas). O total é o mesmo com ou sem repasse.
  const contaId: string | null = null
  const selecionadas = useMemo(() => contas.filter((c) => comFlash || !ehContaFlash(c)), [contas, comFlash])
  const conta = selecionadas[0]
  // Link de outra tela: /projecao?dia=aaaa-mm-dd abre o mês e rola até o dia
  const [params, setParams] = useSearchParams()
  const diaAlvo = params.get("dia")
  const [mes, setMes] = useState(diaAlvo && ehDataValida(diaAlvo) ? primeiroDiaDoMes(diaAlvo) : primeiroDiaDoMes(hoje))
  const [destaque, setDestaque] = useState<string | null>(diaAlvo)
  const [somenteConfirmados, setSomenteConfirmados] = useState(false)
  const [todosOsDias, setTodosOsDias] = useState(false)
  // iPhone no cartão é pago com a venda de iPhone: dá para tirar da conta ou ver só ele
  const [iphone, setIphone] = useState<FiltroIphone>("considerar")
  const [detalhe, setDetalhe] = useState<Transacao | null>(null)
  const navigate = useNavigate()
  const [aberto, setAberto] = useState<string | null>(null)
  // Vendas previstas (simulações): ficam salvas até você tirar; aparelho vendido sai sozinho.
  // Não viram lançamento: só entram na conta da Projeção e do aviso do Início.
  const simulacoes = useSimulacoesSalvas()
  const setSimulacoes = (f: Simulacao[] | ((l: Simulacao[]) => Simulacao[])) => gravarSimulacoes(typeof f === "function" ? f(simulacoes) : f)
  useLimparSimulacoesVendidas(simulacoes)
  const [simulando, setSimulando] = useState<Simulacao | "nova" | null>(null)
  const fimDoMes = somarDias(somarMeses(mes, 1), -1)

  // Tudo desde o saldo inicial até o fim do mês visto (o saldo depende do histórico)
  const { desde, ate } = periodoNecessario(selecionadas, mes, fimDoMes)
  // A conta inteira (sem o modo Pessoal/Empresa): o saldo do banco é um só
  const lancamentos = useLancamentos(desde, ate, contaId, { semModo: true })
  const faturas = useFaturasAPagar(desde, ate, { semModo: true })
  // Reservas do orçamento: o que falta gastar dos limites marcados (combustível, mercado...)
  const reservas = useReservasOrcamento(fimDoMes)

  const [dias, saldoReal] = useMemo((): [Dia[], Map<string, number>] => {
    if (!lancamentos.data || !faturas.data) return [[], new Map()]
    const movs: (Movimento | MovimentoSimulado)[] = [...movimentosDaVisao([...lancamentos.data, ...reservas], faturas.data, iphone, cartoes.data ?? [], contas), ...simulacoes.map(movimentoDaSimulacao)].sort(
      (a, b) => a.data.localeCompare(b.data),
    )
    const base = contasDaVisao(selecionadas, iphone)
    const previsto = projetarContas(base, movs, mes, fimDoMes, { somenteConfirmados })
    // Real: só o que já foi confirmado (sem os previstos/pendentes)
    const real = projetarContas(base, movs, mes, fimDoMes, { somenteConfirmados: true })
    return [previsto, new Map(real.map((d) => [d.data, d.saldo]))]
  }, [selecionadas, contas, cartoes.data, lancamentos.data, reservas, faturas.data, mes, fimDoMes, somenteConfirmados, iphone, simulacoes])

  const validos = dias.filter((d) => !Number.isNaN(d.saldo))
  const resumo = useMemo(() => {
    if (validos.length === 0) return null
    const primeiro = validos[0]
    const inicial = primeiro.saldo - primeiro.saldoDia
    const entradas = validos.reduce((a, d) => a + d.entradas, 0)
    const saidas = validos.reduce((a, d) => a + d.saidas, 0)
    // Menor saldo de hoje em diante (no mês atual) ou do mês inteiro (meses futuros)
    const candidatos = validos.filter((d) => d.data >= hoje)
    const base = candidatos.length > 0 ? candidatos : validos
    const minimo = base.reduce((m, d) => (d.saldo < m.saldo ? d : m), base[0])
    return { inicial, entradas, saidas, final: validos[validos.length - 1].saldo, minimo }
  }, [validos, hoje])

  const visiveis = todosOsDias ? validos : validos.filter((d) => d.movimentos.length > 0 || d.data === hoje || d.data === destaque)

  useEffect(() => {
    if (!destaque || visiveis.length === 0) return
    setAberto(destaque)
    const t = setTimeout(() => {
      document.getElementById(`dia-${destaque}`)?.scrollIntoView({ block: "center", behavior: "smooth" })
      setParams({}, { replace: true })
    }, 120)
    // o destaque some depois de alguns segundos
    const t2 = setTimeout(() => setDestaque(null), 6000)
    return () => {
      clearTimeout(t)
      clearTimeout(t2)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destaque, visiveis.length > 0])
  const rolouAoEntrar = useRef(false)
  useEffect(() => {
    if (rolouAoEntrar.current || diaAlvo || visiveis.length === 0) return
    rolouAoEntrar.current = true
    const divergente = visiveis.find((d) => {
      const r = saldoReal.get(d.data)
      return d.data <= hoje && r != null && !Number.isNaN(r) && Math.abs(r - d.saldo) >= 0.005
    })
    const alvo = divergente?.data ?? (visiveis.some((d) => d.data === hoje) ? hoje : null)
    if (!alvo) return
    setTimeout(() => document.getElementById(`dia-${alvo}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 200)
  }, [visiveis, saldoReal, diaAlvo, hoje])
  const carregando = lancamentos.isLoading || faturas.isLoading
  const erro = lancamentos.error ?? faturas.error

  return (
    <>
      <PageHeader titulo="Projeção" descricao={DESCRICOES.projecao} semModo>
        <ToggleGroup type="single" variant="outline" size="sm" value={aba} onValueChange={(v) => v && setAba(v as Aba)} className="w-full">
          <ToggleGroupItem value="banco" className="flex-1">
            Geral
          </ToggleGroupItem>
          <ToggleGroupItem value="pessoal-empresa" className="flex-1">
            Pessoal × Empresa
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <MesNavegador mes={mes} onChange={setMes} solto />
          </div>
          {aba === "banco" && (
            <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" title="Incluir as contas do Flash no total">
              Flash <Switch checked={comFlash} onCheckedChange={setComFlash} />
            </label>
          )}
        </div>
      </PageHeader>

      {aba === "pessoal-empresa" ? (
        <PessoalEmpresa
          mes={mes}
          simulacoes={simulacoes}
          onMudarSimulacoes={setSimulacoes}
          onSimularAvulsa={() => setSimulando("nova")}
          onEditarSimulacao={setSimulando}
        />
      ) : (
      <>

      <Card className="mb-4 gap-0 overflow-hidden py-0">
        {carregando ? (
          <CardContent className="p-5">
            <Skeleton className="h-48 w-full" />
          </CardContent>
        ) : erro ? (
          <CardContent className="p-5 text-sm text-destructive">{erro.message}</CardContent>
        ) : !resumo ? (
          <CardContent className="p-5 text-sm text-muted-foreground">
            A projeção começa em {dataCurta(conta.data_saldo_inicial)}, data do saldo inicial da conta.
          </CardContent>
        ) : (
          <>
            <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pt-4 pb-2">
              <Valor titulo="Saldo no início" valor={resumo.inicial} destaque />
              <div className="text-right">
                <Valor titulo="Saldo no fim" valor={resumo.final} destaque />
              </div>
              <Valor titulo="Entradas" valor={resumo.entradas} classe="text-emerald-400" />
              <div className="text-right">
                <Valor titulo="Saídas" valor={-resumo.saidas} classe="text-rose-400" />
              </div>
            </CardContent>
            <div
              className={cn(
                "mx-5 mb-3 flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
                resumo.minimo.saldo < 0 ? "bg-rose-500/10 text-rose-300" : "bg-muted text-muted-foreground",
              )}
            >
              <TrendingDownIcon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                Menor saldo: <strong className="tabular-nums">{formatarMoeda(resumo.minimo.saldo)}</strong> em{" "}
                {dataCurta(resumo.minimo.data)}
              </span>
              {/* Separado em Pessoal e Empresa, e quanto vender para cobrir */}
              <button type="button" onClick={() => setAba("pessoal-empresa")} className="shrink-0 text-xs font-medium text-primary underline-offset-2 hover:underline">
                {resumo.minimo.saldo < 0 ? "Entender e cobrir" : "Pessoal × Empresa"}
              </button>
            </div>
            <ChartContainer config={configGrafico} className="aspect-auto h-44 w-full px-2 pb-2">
              <AreaChart data={validos} margin={{ left: 4, right: 12, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillSaldo" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-saldo)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-saldo)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="data"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={6}
                  minTickGap={24}
                  tickFormatter={(d: string) => d.slice(8, 10)}
                />
                <YAxis
                  width={52}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) =>
                    Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")}k` : String(Math.round(v))
                  }
                />
                <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />
                <ChartTooltip
                  cursor={{ stroke: "var(--border)" }}
                  content={({ active, payload }) => {
                    const d = active ? (payload?.[0]?.payload as Dia | undefined) : undefined
                    if (!d) return null
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <p className="font-medium">{dataLonga(d.data)}</p>
                        <p className="tabular-nums">Saldo {formatarMoeda(d.saldo)}</p>
                        {d.saldoDia !== 0 && (
                          <p className={cn("tabular-nums", d.saldoDia > 0 ? "text-emerald-400" : "text-rose-400")}>
                            Dia {d.saldoDia > 0 ? "+" : ""}
                            {formatarMoeda(d.saldoDia)}
                          </p>
                        )}
                      </div>
                    )
                  }}
                />
                <Area
                  dataKey="saldo"
                  type="stepAfter"
                  stroke="var(--color-saldo)"
                  strokeWidth={2}
                  fill="url(#fillSaldo)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ChartContainer>
          </>
        )}
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-1">
        <div className="flex items-center gap-2">
          <Switch id="so-confirmados" checked={somenteConfirmados} onCheckedChange={setSomenteConfirmados} />
          <Label htmlFor="so-confirmados" className="font-normal">
            Só confirmados
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="todos-dias" checked={todosOsDias} onCheckedChange={setTodosOsDias} />
          <Label htmlFor="todos-dias" className="font-normal">
            Mostrar dias sem movimento
          </Label>
        </div>
        {(
          <>
            <div className="flex items-center gap-2">
              <Switch
                id="ocultar-iphone"
                checked={iphone === "ocultar"}
                onCheckedChange={(v) => setIphone(v ? "ocultar" : "considerar")}
              />
              <Label htmlFor="ocultar-iphone" className="font-normal">
                Ocultar iPhone das faturas
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="so-iphone" checked={iphone === "so"} onCheckedChange={(v) => setIphone(v ? "so" : "considerar")} />
              <Label htmlFor="so-iphone" className="font-normal">
                Só iPhone
              </Label>
            </div>
          </>
        )}
      </div>
      <div className="mb-3 grid gap-2 rounded-lg border border-dashed border-violet-400/40 bg-violet-500/5 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {simulacoes.length === 0
              ? "E se eu vender um aparelho ou receber um valor? Simule a entrada numa data."
              : `${simulacoes.length === 1 ? "1 entrada simulada" : `${simulacoes.length} entradas simuladas`}: + ${formatarMoeda(simulacoes.reduce((a, s) => a + s.valor, 0))} (fica salvo até você tirar)`}
          </p>
          {simulacoes.length > 0 && (
            <Button size="sm" variant="ghost" className="shrink-0 text-muted-foreground" onClick={() => setSimulacoes([])}>
              Limpar
            </Button>
          )}
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => setSimulando("nova")}>
            <FlaskConicalIcon />
            Simular
          </Button>
        </div>
        {simulacoes.length > 0 && (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
            {simulacoes.map((s) => (
              <li key={s.id} className="flex min-w-0 items-center gap-2 rounded-md bg-violet-500/10 py-1 pr-1 pl-2.5 text-xs">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setSimulando(s)}>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{dataCurta(s.data)}</span>
                  <span className="min-w-0 flex-1 truncate">{s.nome}</span>
                  {s.data < hoje && <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[10px] text-amber-300">data passou</span>}
                  <span className="shrink-0 whitespace-nowrap text-emerald-400 tabular-nums">+ {formatarMoeda(s.valor)}</span>
                </button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Remover simulação de ${s.nome}`}
                  onClick={() => setSimulacoes((l) => l.filter((x) => x.id !== s.id))}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
            {simulacoes.some((s) => !selecionadas.some((c) => c.id === s.contaId)) && (
              <li className="text-[11px] text-amber-300">Há simulação em uma conta que não está na visão atual: ela não entra neste saldo.</li>
            )}
            {somenteConfirmados && <li className="text-[11px] text-amber-300">“Só confirmados” está ligado: as simulações não entram no saldo.</li>}
          </ul>
        )}
      </div>
      {iphone !== "considerar" && (
        <p className="mb-3 rounded-lg bg-fuchsia-500/10 px-3 py-2 text-xs text-fuchsia-200">
          {iphone === "ocultar"
            ? "Compras de iPhone no cartão ficam fora: as faturas entram só com o resto (o iPhone é pago com a venda)."
            : "Só o que é iPhone: lançamentos com iPhone e a parte de iPhone das faturas. O saldo mostra o fluxo acumulado do iPhone, partindo de zero."}
        </p>
      )}

      {!carregando && resumo && (
        <Card className="py-0">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b px-4 py-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase sm:grid-cols-[1fr_auto_auto_auto_auto]">
            <span>Dia</span>
            <span className="hidden text-right sm:block">Entradas</span>
            <span className="hidden text-right sm:block">Saídas</span>
            <span className="text-right">Do dia</span>
            <span className="w-28 text-right leading-tight">
              Previsto
              <span className="block text-[10px] font-normal tracking-normal normal-case">real (confirmados)</span>
            </span>
          </div>
          <ul className="divide-y">
            {visiveis.map((d) => {
              const expandido = aberto === d.data
              return (
                <li
                  key={d.data}
                  id={`dia-${d.data}`}
                  className={cn(d.data === hoje && "bg-primary/5", destaque === d.data && "bg-amber-500/15 ring-1 ring-amber-500/50 ring-inset")}
                >
                  <button
                    type="button"
                    disabled={d.movimentos.length === 0}
                    onClick={() => setAberto(expandido ? null : d.data)}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 px-4 py-2.5 text-left text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]"
                  >
                    <span className="flex items-center gap-1.5">
                      {dataCurta(d.data)}
                      {d.data === hoje && <Badge className="h-4 px-1.5 text-[10px]">Hoje</Badge>}
                      {d.movimentos.length > 0 && (
                        <ChevronDownIcon
                          className={cn("size-3.5 text-muted-foreground transition-transform", expandido && "rotate-180")}
                        />
                      )}
                    </span>
                    <span className="hidden text-right text-emerald-400 tabular-nums sm:block">
                      {d.entradas ? formatarMoeda(d.entradas) : ""}
                    </span>
                    <span className="hidden text-right text-rose-400 tabular-nums sm:block">
                      {d.saidas ? formatarMoeda(d.saidas) : ""}
                    </span>
                    <span
                      className={cn(
                        "text-right whitespace-nowrap tabular-nums",
                        d.saldoDia > 0 ? "text-emerald-400" : d.saldoDia < 0 ? "text-rose-400" : "text-muted-foreground",
                      )}
                    >
                      {d.saldoDia ? `${d.saldoDia > 0 ? "+" : "−"} ${formatarMoeda(Math.abs(d.saldoDia))}` : "—"}
                    </span>
                    <span className="w-28 text-right leading-tight">
                      <span className={cn("block font-semibold tabular-nums", d.saldo < 0 && "text-rose-400")}>{formatarMoeda(d.saldo)}</span>
                      {/* Real: sem os previstos ainda não confirmados (aparece quando é diferente) */}
                      {(() => {
                        const real = saldoReal.get(d.data)
                        if (real == null || Number.isNaN(real) || Math.abs(real - d.saldo) < 0.005) return null
                        return (
                          <span className={cn("block text-[11px] tabular-nums", real < 0 ? "text-rose-300" : "text-amber-300")}>
                            real {formatarMoeda(real)}
                          </span>
                        )
                      })()}
                    </span>
                  </button>
                  {expandido && (
                    <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 px-4 pb-3">
                      {d.movimentos.map((m) => (
                        <li key={m.tipo === "fatura" ? m.fatura.id : m.tipo === "simulacao" ? m.sim.id : m.item.id} className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              m.tipo === "fatura"
                                ? navigate(linkFatura(m.fatura.cartao_id, m.fatura.competencia))
                                : m.tipo === "simulacao"
                                  ? setSimulando(m.sim)
                                  : ehReservaOrcamento(m.item)
                                    ? navigate("/orcamento")
                                    : setDetalhe(m.item)
                            }
                            className={cn(
                              "flex w-full min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted/70 active:bg-muted",
                              m.tipo === "simulacao" && "border border-dashed border-violet-400/50 bg-violet-500/10 hover:bg-violet-500/20",
                            )}
                          >
                          {m.tipo === "simulacao" && <FlaskConicalIcon className="size-3.5 shrink-0 text-violet-300" />}
                          {m.tipo === "fatura" && <CreditCardIcon className="size-3.5 shrink-0 text-orange-400" />}
                          <span className="min-w-0 flex-1 truncate">
                            {m.tipo === "fatura"
                              ? `Fatura ${m.fatura.cartao_nome} (${nomeMes(m.fatura.competencia)})`
                              : m.tipo === "simulacao"
                                ? m.sim.nome
                                : nomeDe(m.item)}
                          </span>
                          {m.tipo === "simulacao" ? (
                            <span className="shrink-0 text-[10px] text-violet-300">simulação</span>
                          ) : (
                            m.previsto && <span className="shrink-0 text-[10px] text-muted-foreground">{m.tipo === "lancamento" && ehReservaOrcamento(m.item) ? "reserva" : "previsto"}</span>
                          )}
                          <span className={cn("shrink-0 whitespace-nowrap tabular-nums", m.entrada ? "text-emerald-400" : "text-rose-400")}>
                            {m.entrada ? "+" : "−"} {formatarMoeda(m.valor)}
                          </span>
                          <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      </>
      )}
      {detalhe && <DetalheTransacao item={detalhe} onFechar={() => setDetalhe(null)} />}
      {simulando && (
        <SimularVenda
          contas={contas}
          contaPadrao={contaId ?? selecionadas[0]?.id ?? null}
          inicial={simulando === "nova" ? null : simulando}
          simuladas={simulacoes}
          visao={{ contaId, iphone, comFlash }}
          onSalvar={(s) => {
            setSimulacoes((l) => [...l.filter((x) => x.id !== s.id), s].sort((a, b) => a.data.localeCompare(b.data)))
            // leva até o dia simulado (na aba Geral)
            setMes(primeiroDiaDoMes(s.data))
            if (aba === "banco") setDestaque(s.data)
          }}
          onRemover={(id) => setSimulacoes((l) => l.filter((x) => x.id !== id))}
          onLimpar={() => setSimulacoes([])}
          onFechar={() => setSimulando(null)}
        />
      )}
    </>
  )
}

function Valor({
  titulo,
  valor,
  classe,
  destaque,
}: {
  titulo: string
  valor: number
  classe?: string
  destaque?: boolean
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p
        className={cn(
          "font-semibold tabular-nums",
          destaque ? "text-lg" : "text-base",
          valor < 0 && !classe && "text-rose-400",
          classe,
        )}
      >
        {formatarMoeda(valor)}
      </p>
    </div>
  )
}
