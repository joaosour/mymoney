// Aba Análise do Brick: compara um mês com outro (lucro, quantidade de vendas ou valor vendido),
// por dia (acumulado) ou mês a mês; com a opção de comparar só até o dia de hoje (o mês atual ainda
// não acabou). Abaixo: lucro real por mês (toque abre o que entrou na conta, com acesso a cada
// registro) e as vendas do mês em tabela (dias em estoque, custo, lucro e margem).
import { useMemo, useState, type ReactNode } from "react"
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon, TargetIcon } from "lucide-react"
import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { PainelTransacoes, type ConteudoPainel } from "@/components/transacoes"
import { Card } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { totaisDaVenda, useMetas, useVendasAvulsas, type ProdutoCompleto } from "@/lib/api-brick"
import { useCustosAdicionais } from "@/lib/api-custos-adicionais"
import { usePrejuizos } from "@/lib/api-prejuizos"
import { acumuladoDoMes, compararMeses, diasDoMes, eventos, mesesDaOperacao, totalPorMes, vendasDetalhadas, type Metrica, type VendaAnalise } from "@/lib/analiseBrick"
import { ehSaida, useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { dataCurta, hojeISO, nomeCompetencia, nomeMes, partesISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { perdasDe, somarPerdas } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"

import { ListaPerdas, menos } from "./PerdasBrick"

const METRICAS: [Metrica, string][] = [
  ["lucro", "Lucro"],
  ["quantidade", "Vendas"],
  ["faturamento", "Valor vendido"],
]
type Eixo = "dias" | "meses"
const SEM = "nenhum"
type LinhaPainel = NonNullable<ConteudoPainel["linhas"]>[number]

const COR_A = "#34d399"
const COR_B = "#a78bfa"
const COR_META = "#fbbf24"
const config = {
  atual: { label: "Mês", color: COR_A },
  comparado: { label: "Comparado", color: COR_B },
  meta: { label: "Meta", color: COR_META },
} satisfies ChartConfig

/** Fundo sólido das tabelas (a 1ª coluna fixa usa o mesmo, para nada aparecer por trás dela) */
const FUNDO_TABELA = "[--fundo-tabela:oklch(0.17_0.008_265)]"

function Alternar<T extends string>({ valor, opcoes, onChange }: { valor: T; opcoes: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="grid auto-cols-fr grid-flow-col rounded-lg bg-black/30 p-0.5 ring-1 ring-white/5">
      {opcoes.map(([v, r]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onChange(v)}
          className={cn(
            "rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors",
            valor === v && "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30",
          )}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

const formatar = (m: Metrica, v: number) => (m === "quantidade" ? `${Math.round(v)} venda${Math.round(v) === 1 ? "" : "s"}` : formatarMoeda(v))
/** 1.543 → "1,5k" (rótulos do gráfico) */
const compacto = (m: Metrica, v: number) =>
  m === "quantidade" ? String(Math.round(v)) : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 10_000 ? 0 : 1).replace(".", ",")}k` : String(Math.round(v))
const mesCurto = (m: string) => `${nomeMes(m).slice(0, 3)}/${m.slice(2, 4)}`
const mesNome = (m: string) => `${nomeMes(m).charAt(0).toUpperCase()}${nomeMes(m).slice(1, 3)} ${m.slice(0, 4)}`

/** Rótulo pequeno só num ponto (o último de cada linha, na visão por dias) */
function rotuloNoPonto(indice: number, cor: string, metrica: Metrica) {
  function Rotulo(p: { x?: number | string; y?: number | string; index?: number; value?: unknown }) {
    if (p.index !== indice || p.value == null) return null
    return (
      <text x={Number(p.x)} y={Number(p.y) - 7} textAnchor="end" fontSize={9} fontWeight={600} fill={cor}>
        {compacto(metrica, Number(p.value))}
      </text>
    )
  }
  return Rotulo
}

export function AnaliseBrick({
  produtos,
  onAbrirVenda,
  onAbrirProduto,
}: {
  produtos: ProdutoCompleto[]
  onAbrirVenda?: (p: ProdutoCompleto) => void
  onAbrirProduto?: (p: ProdutoCompleto) => void
}) {
  const hoje = hojeISO()
  const mesAtual = primeiroDiaDoMes(hoje)
  const hojeDia = partesISO(hoje).dia
  const [metrica, setMetrica] = useState<Metrica>("lucro")
  const [eixo, setEixo] = useState<Eixo>("dias")
  const [mes, setMes] = useState(mesAtual)
  const [outro, setOutro] = useState<string>(somarMeses(mesAtual, -1))
  const [ateHoje, setAteHoje] = useState(true)
  const [aberto, setAberto] = useState<string | null>(null)

  const avulsas = useVendasAvulsas()
  const prejuizos = usePrejuizos()
  const custos = useCustosAdicionais()
  const metas = useMetas()
  const transacoes = useTransacoesEmpresa()

  const vendas = useMemo(() => vendasDetalhadas(produtos, prejuizos.data ?? []), [produtos, prejuizos.data])
  const evs = useMemo(() => eventos(vendas, avulsas.data ?? [], prejuizos.data ?? []), [vendas, avulsas.data, prejuizos.data])
  const metaDe = (m: string) => metas.data?.find((x) => x.data.slice(0, 7) === m.slice(0, 7))?.meta ?? 0
  const meses = useMemo(() => mesesDaOperacao(evs, mesAtual), [evs, mesAtual])
  const comparado = outro === SEM ? null : outro
  const ateDia = ateHoje ? hojeDia : undefined

  // Por dia: acumulado de cada mês (o mês atual para em hoje; o comparado segue o "até hoje")
  const dadosDias = useMemo(() => {
    const a = acumuladoDoMes(evs, mes, metrica, mes === mesAtual ? hojeDia : ateDia)
    const b = comparado ? acumuladoDoMes(evs, comparado, metrica, ateDia) : []
    const n = Math.max(diasDoMes(mes), comparado ? diasDoMes(comparado) : 0)
    return Array.from({ length: n }, (_, i) => ({ dia: i + 1, atual: a[i] ?? null, comparado: b[i] ?? null }))
  }, [evs, mes, metrica, comparado, ateDia, mesAtual, hojeDia])
  const ultimoA = dadosDias.findLastIndex((d) => d.atual !== null)
  const ultimoB = dadosDias.findLastIndex((d) => d.comparado !== null)

  // Mês a mês: total de cada mês da operação; os dois meses escolhidos em destaque
  const dadosMeses = useMemo(() => {
    const t = totalPorMes(evs, meses, metrica)
    return meses.map((m, i) => ({ mes: m, atual: t[i], meta: metrica === "lucro" ? metaDe(m) || null : null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evs, meses, metrica, metas.data])

  const resumo = compararMeses(evs, mes, comparado ?? mes, metrica, ateDia)
  const metaMes = metrica === "lucro" ? metaDe(mes) : 0
  // A meta é do mês inteiro: compara com o que o mês já fez (sem o corte do "até hoje")
  const feitoNoMes = compararMeses(evs, mes, mes, metrica).atual

  // Lucro real por mês: lucro das vendas − prejuízos − uso pessoal do dinheiro da empresa que não voltou
  const lucroReal = useMemo(() => {
    const lucro = totalPorMes(evs, meses, "lucro") // já com os prejuízos
    const qtd = totalPorMes(evs, meses, "quantidade")
    return meses
      .map((m, i) => {
        const prej = (prejuizos.data ?? []).filter((p) => p.data.slice(0, 7) === m.slice(0, 7)).reduce((a, p) => a + p.valor, 0)
        const saidinhas = (transacoes.data ?? [])
          .filter((t) => t.uso_pessoal && t.uso_pessoal !== "corrigido" && ehSaida(t) && t.data.slice(0, 7) === m.slice(0, 7))
          .reduce((a, t) => a + t.valor, 0)
        return { mes: m, qtd: qtd[i], bruto: lucro[i] + prej, prej, saidinhas, real: lucro[i] - saidinhas, meta: metaDe(m) }
      })
      .reverse()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evs, meses, prejuizos.data, transacoes.data, metas.data])

  const opcoesMes = [...meses].reverse()
  const domMax = (max: number) => Math.max(max, eixo === "dias" ? metaMes * 1.05 : 0)

  return (
    <div className="grid min-w-0 gap-3">
      <Card className="min-w-0 gap-3 bg-linear-to-b from-emerald-500/[0.07] via-card to-card px-3 py-3 ring-emerald-400/10 sm:px-4">
        {/* Botões: o que ver, como ver e quais meses */}
        <div className="grid gap-2 rounded-xl bg-black/20 p-2 ring-1 ring-white/5">
          <Alternar valor={metrica} opcoes={METRICAS} onChange={setMetrica} />
          <Alternar
            valor={eixo}
            opcoes={[
              ["dias", "Dia a dia"],
              ["meses", "Mês a mês"],
            ]}
            onChange={setEixo}
          />
          <div className="grid grid-cols-2 gap-2">
            <EscolherMes rotulo="Mês" valor={mes} meses={opcoesMes} onChange={setMes} cor="bg-emerald-400" />
            <EscolherMes rotulo="Comparar com" valor={outro} meses={opcoesMes.filter((m) => m !== mes)} onChange={setOutro} cor="bg-violet-400" comNenhum />
          </div>
          <label className="flex items-center justify-between gap-3 rounded-lg px-1 py-0.5 text-xs">
            <span className="min-w-0">
              <span className="block font-medium">Só até o dia {hojeDia}</span>
              <span className="block text-[11px] text-muted-foreground">{ateHoje ? "Os dois meses até o mesmo dia de hoje" : "Os meses inteiros"}</span>
            </span>
            <Switch checked={ateHoje} onCheckedChange={setAteHoje} />
          </label>
        </div>

        {/* Números: mesmo tamanho em todos os blocos */}
        <div className={cn("grid gap-2", comparado ? "grid-cols-2" : "grid-cols-1")}>
          <Kpi rotulo={mesNome(mes)} detalhe={ateDia ? `até dia ${ateDia}` : "mês inteiro"} cor="text-emerald-300" ponto="bg-emerald-400">
            {formatar(metrica, resumo.atual)}
          </Kpi>
          {comparado && (
            <>
              <Kpi rotulo={mesNome(comparado)} detalhe={ateDia ? `até dia ${ateDia}` : "mês inteiro"} cor="text-violet-300" ponto="bg-violet-400">
                {formatar(metrica, resumo.anterior)}
              </Kpi>
              <Kpi
                largo
                rotulo="Diferença"
                detalhe={resumo.pct === null ? "—" : `${resumo.pct > 0 ? "+" : ""}${resumo.pct.toLocaleString("pt-BR")}%`}
                cor={resumo.diferenca >= 0 ? "text-emerald-300" : "text-rose-300"}
                icone={resumo.diferenca >= 0 ? <ArrowUpIcon className="size-3" /> : <ArrowDownIcon className="size-3" />}
              >
                {metrica === "quantidade" ? String(Math.abs(resumo.diferenca)) : formatarMoeda(Math.abs(resumo.diferenca))}
              </Kpi>
            </>
          )}
        </div>
        {metrica === "lucro" &&
          (metaMes > 0 ? (
            <div className="grid gap-1.5 rounded-lg bg-amber-500/[0.06] px-3 py-2 ring-1 ring-amber-400/15">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-amber-200">
                  <TargetIcon className="size-3.5" /> Meta <span className="tabular-nums">{formatarMoeda(metaMes)}</span>
                </span>
                <span className={cn("font-semibold tabular-nums", feitoNoMes >= metaMes ? "text-emerald-300" : "text-amber-200")}>{Math.round((feitoNoMes / metaMes) * 100)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-black/30">
                <div className={cn("h-full rounded-full", feitoNoMes >= metaMes ? "bg-emerald-400" : "bg-amber-400")} style={{ width: `${Math.min(100, (feitoNoMes / metaMes) * 100)}%` }} />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums">Feito no mês {formatarMoeda(feitoNoMes)}</span>
                <span className="tabular-nums">{feitoNoMes >= metaMes ? "Meta batida" : `Falta ${formatarMoeda(metaMes - feitoNoMes)}`}</span>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">Sem meta de lucro para {mesNome(mes)} (defina no Painel).</p>
          ))}

        <div className="rounded-xl bg-black/20 px-1 pt-2 ring-1 ring-white/5">
          <ChartContainer config={config} className="aspect-auto h-56 w-full">
            {eixo === "dias" ? (
              <LineChart data={dadosDias} margin={{ left: 0, right: 10, top: 16, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.4} />
                <XAxis dataKey="dia" tickLine={false} axisLine={false} tickMargin={6} minTickGap={12} />
                <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={metrica !== "quantidade"} tickFormatter={(v: number) => compacto(metrica, v)} domain={[0, domMax]} />
                {metaMes > 0 && <ReferenceLine y={metaMes} stroke={COR_META} strokeDasharray="6 4" strokeOpacity={0.8} />}
                {ateDia && <ReferenceLine x={ateDia} stroke="var(--border)" strokeDasharray="2 3" />}
                <ChartTooltip cursor={{ stroke: "var(--border)" }} content={(p) => <Dica {...p} metrica={metrica} titulo={(d) => `Até dia ${d.dia}`} mes={mes} outro={comparado} />} />
                {comparado && (
                  <Line dataKey="comparado" type="monotone" stroke={COR_B} strokeWidth={1.75} dot={false} connectNulls={false} isAnimationActive={false}>
                    <LabelList dataKey="comparado" content={rotuloNoPonto(ultimoB, COR_B, metrica)} />
                  </Line>
                )}
                <Line dataKey="atual" type="monotone" stroke={COR_A} strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive={false}>
                  <LabelList dataKey="atual" content={rotuloNoPonto(ultimoA, COR_A, metrica)} />
                </Line>
              </LineChart>
            ) : (
              <LineChart data={dadosMeses} margin={{ left: 0, right: 14, top: 18, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.4} />
                <XAxis dataKey="mes" tickLine={false} axisLine={false} tickMargin={6} minTickGap={4} tickFormatter={(v: string) => mesCurto(v)} />
                <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={metrica !== "quantidade"} tickFormatter={(v: number) => compacto(metrica, v)} />
                <ChartTooltip cursor={{ stroke: "var(--border)" }} content={(p) => <Dica {...p} metrica={metrica} titulo={(d) => nomeCompetencia(d.mes!)} />} />
                {metrica === "lucro" && <Line dataKey="meta" type="stepAfter" stroke={COR_META} strokeDasharray="6 4" strokeWidth={1.5} strokeOpacity={0.8} dot={false} connectNulls isAnimationActive={false} />}
                <Line
                  dataKey="atual"
                  type="monotone"
                  stroke={COR_A}
                  strokeWidth={2.5}
                  isAnimationActive={false}
                  // Os dois meses escolhidos ganham ponto maior, na cor de cada um
                  dot={(p: { cx?: number; cy?: number; index?: number }) => {
                    const m = dadosMeses[p.index ?? -1]?.mes
                    const cor = m === mes ? COR_A : m === comparado ? COR_B : null
                    return <circle key={p.index} cx={p.cx} cy={p.cy} r={cor ? 4.5 : 2.5} fill={cor ?? COR_A} stroke={cor ? "var(--background)" : "none"} strokeWidth={1.5} />
                  }}
                >
                  <LabelList dataKey="atual" position="top" offset={8} fontSize={9} fill="var(--muted-foreground)" formatter={(v: unknown) => compacto(metrica, Number(v))} />
                </Line>
              </LineChart>
            )}
          </ChartContainer>
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 pt-1 pb-2 text-[11px] text-muted-foreground">
            {eixo === "dias" ? (
              <>
                <Legenda cor="bg-emerald-400">{mesNome(mes)} (acumulado)</Legenda>
                {comparado && <Legenda cor="bg-violet-400">{mesNome(comparado)}</Legenda>}
              </>
            ) : (
              <>
                <Legenda cor="bg-emerald-400">Total de cada mês</Legenda>
                <Legenda cor="bg-emerald-400" ponto>
                  {mesNome(mes)}
                </Legenda>
                {comparado && (
                  <Legenda cor="bg-violet-400" ponto>
                    {mesNome(comparado)}
                  </Legenda>
                )}
              </>
            )}
            {metrica === "lucro" && <Legenda cor="bg-amber-400">Meta</Legenda>}
          </div>
        </div>
      </Card>

      <Card className="min-w-0 gap-2 bg-linear-to-b from-sky-500/[0.07] via-card to-card px-3 py-3 ring-sky-400/10 sm:px-4">
        <p className="text-sm font-medium">Lucro real por mês</p>
        <p className="text-[11px] text-muted-foreground">Lucro das vendas − prejuízos − uso pessoal do dinheiro da empresa que não voltou. Toque num mês para ver o que entrou na conta.</p>
        <Tabela
          colunas={["Mês", "Vendas", "Lucro", "Custos extras*", "Prejuízo", "Uso pessoal", "Lucro real", "Meta"]}
          onLinha={(i) => setAberto(lucroReal[i].mes)}
          linhas={lucroReal.map((l) => [
            <span key="m" className="flex items-center gap-1 font-medium">
              {mesCurto(l.mes)} <ChevronRightIcon className="size-3 text-muted-foreground" />
            </span>,
            l.qtd,
            formatarMoeda(l.bruto),
            extrasDoMes(l.mes) ? <span className="text-orange-300">{formatarMoeda(extrasDoMes(l.mes))}</span> : "—",
            l.prej ? <span className="text-rose-300">−{formatarMoeda(l.prej)}</span> : "—",
            l.saidinhas ? <span className="text-amber-300">−{formatarMoeda(l.saidinhas)}</span> : "—",
            <strong key="r" className={l.real < 0 ? "text-rose-300" : "text-emerald-300"}>
              {formatarMoeda(l.real)}
            </strong>,
            l.meta ? <span className={l.bruto - l.prej >= l.meta ? "text-emerald-300" : "text-muted-foreground"}>{Math.round(((l.bruto - l.prej) / l.meta) * 100)}%</span> : "—",
          ])}
        />
        <p className="text-[10px] text-muted-foreground">* manutenção, peças e outros custos dos aparelhos vendidos: o lucro já está sem eles.</p>
      </Card>

      <HistoricoVendas
        vendas={vendas.filter((v) => v.venda.slice(0, 7) === mes.slice(0, 7))}
        titulo={`Vendas de ${nomeCompetencia(mes)}`}
        mes={nomeCompetencia(mes)}
        produtos={produtos}
        onAbrirVenda={onAbrirVenda}
        onAbrirProduto={onAbrirProduto}
      />

      <PainelTransacoes conteudo={aberto ? conteudoDoMes(aberto) : null} onFechar={() => setAberto(null)} />
    </div>
  )

  /** Custos extras dos vendidos e prejuízos do mês, item por item */
  function perdasDoMes(m: string) {
    const k = m.slice(0, 7)
    return perdasDe(
      produtos.filter((p) => p.status === "vendido" && p.data_venda?.slice(0, 7) === k),
      custos.data,
      (prejuizos.data ?? []).filter((p) => p.data.slice(0, 7) === k),
    )
  }
  function extrasDoMes(m: string) {
    return somarPerdas(perdasDoMes(m)).custos
  }

  /** O que entrou no lucro real do mês: vendas, avulsas, prejuízos e o uso pessoal (registros abrem para editar) */
  function conteudoDoMes(m: string): ConteudoPainel {
    const l = lucroReal.find((x) => x.mes === m)!
    const k = m.slice(0, 7)
    const doMes = vendas.filter((v) => v.venda.slice(0, 7) === k)
    const avulsasMes = (avulsas.data ?? []).filter((a) => a.data.slice(0, 7) === k)
    const perdas = perdasDoMes(m)
    const soma = somarPerdas(perdas)
    const uso = (transacoes.data ?? []).filter((t) => t.uso_pessoal && ehSaida(t) && t.data.slice(0, 7) === k)
    const somaUso = (s: string) => uso.filter((t) => t.uso_pessoal === s).reduce((a, t) => a + t.valor, 0)
    const lucroAvulsas = avulsasMes.reduce((a, x) => a + x.lucro_unitario * x.quantidade, 0)
    return {
      titulo: `Lucro real · ${nomeCompetencia(m)}`,
      subtitulo: "Vendas, prejuízos e uso pessoal do mês",
      explicacao: (
        <>
          O uso pessoal são saídas do dinheiro da empresa marcadas como pessoais. “A repor”, “ignorado” e “permitido” abatem do lucro real; “corrigido” (já voltou
          para a empresa) e “já resolvido” (acertado por fora, sem lançamento) não. Toque num registro para ver ou corrigir; Voltar traz de volta para cá.
        </>
      ),
      // Só as linhas com valor (as zeradas só poluem)
      linhas: ([
        ...(soma.custos
          ? [
              { rotulo: "Vendas sem os custos extras", valor: l.bruto + soma.custos },
              { rotulo: "Manutenção e peças", valor: -soma.manutencao, classe: "text-orange-300" },
              { rotulo: "Outros custos extras", valor: -soma.outros, classe: "text-amber-200" },
            ]
          : []),
        { rotulo: "Lucro das vendas", valor: l.bruto },
        { rotulo: "Prejuízos", valor: -l.prej, classe: "text-rose-300" },
        { rotulo: "Uso pessoal · a repor", valor: -somaUso("pendente"), classe: "text-amber-300" },
        { rotulo: "Uso pessoal · ignorado", valor: -somaUso("ignorado"), classe: "text-amber-300" },
        { rotulo: "Uso pessoal · permitido", valor: -somaUso("permitido"), classe: "text-amber-300" },
        { rotulo: "Corrigido ou resolvido (fora da conta)", valor: somaUso("corrigido"), classe: "text-muted-foreground" },
      ] as LinhaPainel[])
        .filter((x) => x.rotulo === "Lucro das vendas" || Math.abs(Number(x.valor)) > 0.005)
        .concat({ rotulo: "Lucro real", valor: l.real, destaque: true, classe: l.real < 0 ? "text-rose-300" : "text-emerald-300" }),
      extra: (
        <div className="mb-4 grid gap-1.5">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Vendido no mês · {doMes.length} aparelho{doMes.length === 1 ? "" : "s"}
            {avulsasMes.length ? ` + ${avulsasMes.length} avulsa${avulsasMes.length > 1 ? "s" : ""}` : ""}
          </p>
          {doMes.length === 0 && avulsasMes.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma venda.</p>}
          <ul className="grid gap-1">
            {doMes.map((v) => {
              const p = produtos.find((x) => x.id === v.id)
              return (
                <li key={v.id}>
                  <button
                    type="button"
                    disabled={!onAbrirVenda || !p}
                    onClick={() => p && onAbrirVenda?.(p)}
                    className="flex w-full items-center gap-2 rounded-lg bg-emerald-500/[0.06] px-2.5 py-2 text-left text-xs ring-1 ring-emerald-400/10 enabled:hover:bg-emerald-500/10"
                  >
                    <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{dataCurta(v.venda)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="text-muted-foreground">#{v.id}</span> {v.nome}
                    </span>
                    <span className="shrink-0 text-emerald-300 tabular-nums">+{formatarMoeda(p ? totaisDaVenda(p).lucroTotal : v.lucro)}</span>
                    {onAbrirVenda && <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />}
                  </button>
                </li>
              )
            })}
            {avulsasMes.length > 0 && (
              <li className="flex items-center gap-2 rounded-lg bg-emerald-500/[0.04] px-2.5 py-2 text-xs">
                <span className="min-w-0 flex-1">Vendas avulsas de adicionais ({avulsasMes.reduce((a, x) => a + x.quantidade, 0)} un.)</span>
                <span className="text-emerald-300 tabular-nums">+{formatarMoeda(lucroAvulsas)}</span>
              </li>
            )}
          </ul>
          {perdas.length > 0 && (
            <div className="mt-3 grid gap-2">
              <p className="flex justify-between gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Custos extras e prejuízos <span className="text-rose-300 tabular-nums">{menos(soma.total)}</span>
              </p>
              <ListaPerdas perdas={perdas} produtos={produtos} />
            </div>
          )}
          <p className="mt-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Uso pessoal do dinheiro da empresa</p>
        </div>
      ),
      itens: uso,
      vazio: "Nenhum uso pessoal neste mês.",
    }
  }
}

function EscolherMes({ rotulo, valor, meses, onChange, cor, comNenhum }: { rotulo: string; valor: string; meses: string[]; onChange: (v: string) => void; cor: string; comNenhum?: boolean }) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="flex items-center gap-1.5 px-0.5 text-[11px] text-muted-foreground">
        <span className={cn("size-2 rounded-full", cor)} /> {rotulo}
      </span>
      <Select value={valor} onValueChange={onChange}>
        <SelectTrigger size="sm" className="h-8 w-full min-w-0 bg-black/20 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-h-72">
          {comNenhum && <SelectItem value={SEM}>Sem comparar</SelectItem>}
          {meses.map((m) => (
            <SelectItem key={m} value={m}>
              {nomeCompetencia(m)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}

function Kpi({ rotulo, detalhe, cor, ponto, icone, largo, children }: { rotulo: string; detalhe: string; cor: string; ponto?: string; icone?: ReactNode; largo?: boolean; children: ReactNode }) {
  // `largo`: ocupa a linha toda, com rótulo, valor e detalhe lado a lado (mesmos tamanhos de letra)
  if (largo)
    return (
      <div className="col-span-full flex min-w-0 items-center gap-2 rounded-lg bg-black/20 px-2.5 py-2 ring-1 ring-white/5">
        <span className="text-[11px] text-muted-foreground">{rotulo}</span>
        <span className={cn("ml-auto flex items-center gap-0.5 text-sm font-semibold tabular-nums", cor)}>
          {icone}
          {children}
        </span>
        <span className={cn("rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] tabular-nums", cor)}>{detalhe}</span>
      </div>
    )
  return (
    <div className="grid min-w-0 gap-0.5 rounded-lg bg-black/20 px-2.5 py-2 ring-1 ring-white/5">
      <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
        {ponto && <span className={cn("size-2 shrink-0 rounded-full", ponto)} />}
        <span className="truncate">{rotulo}</span>
      </span>
      <span className={cn("flex min-w-0 items-center gap-0.5 truncate text-sm font-semibold tabular-nums", cor)}>
        {icone}
        <span className="truncate">{children}</span>
      </span>
      <span className="truncate text-[11px] text-muted-foreground">{detalhe}</span>
    </div>
  )
}

type PontoDica = { dia?: number; mes?: string; atual: number | null; comparado?: number | null; meta?: number | null }
function Dica({
  active,
  payload,
  metrica,
  titulo,
  mes,
  outro,
}: {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
  metrica: Metrica
  titulo: (d: PontoDica) => string
  mes?: string
  outro?: string | null
}) {
  const d = active ? (payload?.[0]?.payload as PontoDica | undefined) : undefined
  if (!d) return null
  return (
    <div className="grid gap-0.5 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium">{titulo(d)}</p>
      {d.atual !== null && (
        <p className="text-emerald-300 tabular-nums">
          {mes ? `${mesNome(mes)}: ` : ""}
          {formatar(metrica, d.atual)}
        </p>
      )}
      {d.comparado != null && outro && (
        <p className="text-violet-300 tabular-nums">
          {mesNome(outro)}: {formatar(metrica, d.comparado)}
        </p>
      )}
      {!!d.meta && <p className="text-amber-300 tabular-nums">Meta {formatarMoeda(d.meta)}</p>}
    </div>
  )
}

function Legenda({ cor, ponto, children }: { cor: string; ponto?: boolean; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn(ponto ? "size-2 rounded-full" : "h-0.5 w-3 rounded", cor)} /> {children}
    </span>
  )
}

function Tabela({
  colunas,
  linhas,
  onOrdenar,
  ordem,
  onLinha,
}: {
  colunas: string[]
  linhas: ReactNode[][]
  onOrdenar?: (i: number) => void
  ordem?: { col: number; desc: boolean }
  onLinha?: (i: number) => void
}) {
  // Rolagem só dentro do quadro (sem margem lateral): a 1ª coluna fica fixa com fundo sólido,
  // então o que rola não aparece por trás nem ao lado dela
  return (
    <div className={cn("overflow-x-auto rounded-lg bg-(--fundo-tabela) ring-1 ring-white/5", FUNDO_TABELA)}>
      <table className="w-full min-w-max border-separate border-spacing-0 text-xs tabular-nums">
        <thead>
          <tr className="text-left text-[11px] text-muted-foreground">
            {colunas.map((c, i) => (
              <th
                key={c}
                className={cn(
                  "border-b border-white/10 px-2 py-2 font-medium whitespace-nowrap",
                  i > 0 && "text-right",
                  i === 0 && "sticky left-0 z-10 bg-(--fundo-tabela) shadow-[6px_0_6px_-6px_rgba(0,0,0,0.8)]",
                )}
              >
                {onOrdenar ? (
                  <button type="button" onClick={() => onOrdenar(i)} className={cn("inline-flex items-center gap-0.5", ordem?.col === i && "text-foreground")}>
                    {c}
                    {ordem?.col === i && (ordem.desc ? <ArrowDownIcon className="size-3" /> : <ArrowUpIcon className="size-3" />)}
                  </button>
                ) : (
                  c
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i} onClick={onLinha ? () => onLinha(i) : undefined} className={cn("group", onLinha && "cursor-pointer")}>
              {l.map((c, j) => (
                <td
                  key={j}
                  className={cn(
                    "border-b border-white/5 px-2 py-2 whitespace-nowrap group-last:border-0",
                    onLinha && "group-hover:bg-white/[0.03]",
                    j > 0 && "text-right",
                    j === 0 && "sticky left-0 z-10 max-w-40 truncate bg-(--fundo-tabela) shadow-[6px_0_6px_-6px_rgba(0,0,0,0.8)]",
                  )}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const CHAVES_ORDEM: ((v: VendaAnalise) => number | string)[] = [(v) => v.nome, (v) => v.venda, (v) => v.dias ?? -1, (v) => v.custo, (v) => v.valor, (v) => v.lucroReal, (v) => v.margem]

type PainelVendas = "aparelhos" | "estoque" | "margem"

function HistoricoVendas({
  vendas,
  titulo,
  mes,
  produtos,
  onAbrirVenda,
  onAbrirProduto,
}: {
  vendas: VendaAnalise[]
  titulo: string
  mes: string
  produtos: ProdutoCompleto[]
  onAbrirVenda?: (p: ProdutoCompleto) => void
  onAbrirProduto?: (p: ProdutoCompleto) => void
}) {
  const [ordem, setOrdem] = useState({ col: 1, desc: true })
  const [painel, setPainel] = useState<PainelVendas | null>(null)
  const produtoDe = (id: number) => produtos.find((p) => p.id === id)
  const abrirVenda = (id: number) => {
    const p = produtoDe(id)
    if (p && onAbrirVenda) onAbrirVenda(p)
  }
  const ordenadas = useMemo(() => {
    const k = CHAVES_ORDEM[ordem.col]
    return [...vendas].sort((a, b) => {
      const x = k(a)
      const y = k(b)
      const c = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)
      return ordem.desc ? -c : c
    })
  }, [vendas, ordem])
  const comDias = vendas.filter((v) => v.dias !== null)
  const mediaDias = comDias.length ? Math.round(comDias.reduce((a, v) => a + v.dias!, 0) / comDias.length) : null
  const valor = vendas.reduce((a, v) => a + v.valor, 0)
  const lucro = vendas.reduce((a, v) => a + v.lucroReal, 0)

  return (
    <Card className="min-w-0 gap-2 bg-linear-to-b from-violet-500/[0.07] via-card to-card px-3 py-3 ring-violet-400/10 sm:px-4">
      <p className="text-sm font-medium">{titulo}</p>
      {vendas.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum aparelho vendido neste mês.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <KpiBotao onClick={() => setPainel("aparelhos")} rotulo="Aparelhos" detalhe="vendidos">
              {String(vendas.length)}
            </KpiBotao>
            <KpiBotao onClick={() => setPainel("estoque")} rotulo="Em estoque" detalhe="média até vender">
              {mediaDias === null ? "—" : `${mediaDias} dia${mediaDias === 1 ? "" : "s"}`}
            </KpiBotao>
            <KpiBotao onClick={() => setPainel("margem")} rotulo="Margem" detalhe="média">
              {valor > 0 ? `${((lucro / valor) * 100).toFixed(1).replace(".", ",")}%` : "—"}
            </KpiBotao>
          </div>
          <Tabela
            colunas={["Aparelho", "Venda", "Dias", "Custo", "Vendido", "Lucro", "Margem"]}
            ordem={ordem}
            onOrdenar={(col) => setOrdem((o) => ({ col, desc: o.col === col ? !o.desc : col !== 0 }))}
            onLinha={onAbrirVenda ? (i) => abrirVenda(ordenadas[i].id) : undefined}
            linhas={ordenadas.map((v) => [
              <span key="n" title={v.nome}>
                <span className="text-muted-foreground">#{v.id}</span> {v.nome}
                {v.adicionais > 0 && <span className="text-muted-foreground"> +{v.adicionais}</span>}
              </span>,
              dataCurta(v.venda),
              v.dias === null ? "—" : <span className={cn(v.dias > 30 && "text-amber-300")}>{v.dias}</span>,
              formatarMoeda(v.custo),
              formatarMoeda(v.valor),
              <span key="l" className={v.lucroReal < 0 ? "text-rose-300" : "text-emerald-300"} title={v.prejuizo ? `Lucro ${formatarMoeda(v.lucro)} − prejuízo ${formatarMoeda(v.prejuizo)}` : undefined}>
                {formatarMoeda(v.lucroReal)}
                {v.prejuizo > 0 && "*"}
              </span>,
              `${v.margem.toLocaleString("pt-BR")}%`,
            ])}
          />
          {vendas.some((v) => v.prejuizo > 0) && <p className="text-[10px] text-muted-foreground">* lucro real: já desconta o prejuízo ligado ao aparelho.</p>}
          <p className="text-[10px] text-muted-foreground">Toque numa linha para abrir a venda, ou num quadro para ver a lista.</p>
        </>
      )}
      <PainelTransacoes conteudo={painel ? conteudoVendas(painel) : null} onFechar={() => setPainel(null)} />
    </Card>
  )

  /** Listas dos quadros: vendidos no mês, dias em estoque (e o que ainda está disponível) e margem */
  function conteudoVendas(qual: PainelVendas): ConteudoPainel {
    const disponiveis = produtos
      .filter((p) => p.status === "disponivel" || p.status === "reservado" || p.status === "em_consignacao")
      .map((p) => ({ p, dias: p.dtcompra ? Math.max(0, Math.round((Date.parse(hojeISO()) - Date.parse(p.dtcompra.slice(0, 10))) / 864e5)) : null }))
      .sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1))
    const lista =
      qual === "estoque" ? [...vendas].sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1)) : qual === "margem" ? [...vendas].sort((a, b) => b.margem - a.margem) : [...vendas].sort((a, b) => b.venda.localeCompare(a.venda))
    const valorDe = (v: VendaAnalise) =>
      qual === "estoque" ? (v.dias === null ? "—" : `${v.dias} dia${v.dias === 1 ? "" : "s"}`) : qual === "margem" ? `${v.margem.toLocaleString("pt-BR")}%` : formatarMoeda(v.lucroReal)
    return {
      titulo: qual === "aparelhos" ? `Vendidos · ${mes}` : qual === "estoque" ? `Dias em estoque · ${mes}` : `Margem · ${mes}`,
      subtitulo: qual === "estoque" ? "Do mais demorado para o mais rápido, e o que ainda está à venda" : "Toque para abrir a venda",
      linhas: [
        { rotulo: "Aparelhos vendidos", valor: String(vendas.length) },
        ...(qual === "estoque" ? [{ rotulo: "Média até vender", valor: mediaDias === null ? "—" : `${mediaDias} dias` }, { rotulo: "Disponíveis agora", valor: String(disponiveis.length) }] : []),
        ...(qual === "margem" ? [{ rotulo: "Vendido", valor: valor }, { rotulo: "Lucro real", valor: lucro, classe: "text-emerald-300" }] : []),
        ...(qual === "aparelhos" ? [{ rotulo: "Vendido", valor: valor }, { rotulo: "Lucro real", valor: lucro, classe: "text-emerald-300" }] : []),
      ],
      extra: (
        <div className="grid gap-1.5">
          <ul className="grid gap-1">
            {lista.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  disabled={!onAbrirVenda || !produtoDe(v.id)}
                  onClick={() => abrirVenda(v.id)}
                  className="flex w-full items-center gap-2 rounded-lg bg-violet-500/[0.06] px-2.5 py-2 text-left text-xs ring-1 ring-violet-400/10 enabled:hover:bg-violet-500/10"
                >
                  <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{dataCurta(v.venda)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-muted-foreground">#{v.id}</span> {v.nome}
                  </span>
                  <span className={cn("shrink-0 tabular-nums", qual === "estoque" && (v.dias ?? 0) > 30 && "text-amber-300")}>{valorDe(v)}</span>
                  <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          {qual === "estoque" && (
            <>
              <p className="mt-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Ainda à venda · {disponiveis.length}</p>
              {disponiveis.length === 0 && <p className="text-xs text-muted-foreground">Nenhum aparelho disponível.</p>}
              <ul className="grid gap-1">
                {disponiveis.map(({ p, dias }) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={!onAbrirProduto}
                      onClick={() => onAbrirProduto?.(p)}
                      className="flex w-full items-center gap-2 rounded-lg bg-emerald-500/[0.06] px-2.5 py-2 text-left text-xs ring-1 ring-emerald-400/10 enabled:hover:bg-emerald-500/10"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        <span className="text-muted-foreground">#{p.id}</span> {p.produto ?? `Aparelho #${p.id}`}
                      </span>
                      <span className={cn("shrink-0 tabular-nums", (dias ?? 0) > 30 && "text-amber-300")}>{dias === null ? "—" : `${dias} dia${dias === 1 ? "" : "s"}`}</span>
                      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ),
      itens: [],
      vazio: null,
    }
  }
}

/** Quadro de número que abre uma lista ao tocar */
function KpiBotao({ rotulo, detalhe, onClick, children }: { rotulo: string; detalhe: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="relative min-w-0 rounded-lg text-left transition-transform hover:brightness-125 active:scale-[0.98]">
      <Kpi rotulo={rotulo} detalhe={detalhe} cor="text-foreground">
        {children}
      </Kpi>
      <ChevronRightIcon className="absolute top-2 right-1.5 size-3.5 text-muted-foreground" />
    </button>
  )
}
