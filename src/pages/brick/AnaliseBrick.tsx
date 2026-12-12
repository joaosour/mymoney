// Aba Análise do Brick: gráfico de linhas (lucro, quantidade de vendas ou valor vendido) com a
// linha da meta, por dia (acumulado no mês) ou por mês; comparação com outro mês (até o mesmo dia
// quando o mês está em andamento); lucro real por mês; e o histórico de vendas em tabela
// (dias em estoque, custo, lucro e margem de cada aparelho).
import { useMemo, useState, type ReactNode } from "react"
import { ArrowDownIcon, ArrowUpIcon, TargetIcon } from "lucide-react"
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { MesNavegador } from "@/components/MesNavegador"
import { Card } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useMetas, useVendasAvulsas, type ProdutoCompleto } from "@/lib/api-brick"
import { usePrejuizos } from "@/lib/api-prejuizos"
import { acumuladoDoMes, compararMeses, diasDoMes, eventos, totalPorMes, ultimosMeses, vendasDetalhadas, type Metrica, type VendaAnalise } from "@/lib/analiseBrick"
import { ehSaida, useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { dataCurta, hojeISO, nomeCompetencia, nomeMes, partesISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const METRICAS: [Metrica, string][] = [
  ["lucro", "Lucro"],
  ["quantidade", "Vendas"],
  ["faturamento", "Valor vendido"],
]
type Eixo = "dias" | "meses"
type Comparar = "nenhum" | "anterior" | "ano" | `m:${string}`

const config = {
  atual: { label: "Atingido", color: "#34d399" },
  comparado: { label: "Comparado", color: "#a78bfa" },
  meta: { label: "Meta", color: "#fbbf24" },
} satisfies ChartConfig

function Alternar<T extends string>({ valor, opcoes, onChange }: { valor: T; opcoes: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="flex rounded-lg bg-muted/50 p-0.5">
      {opcoes.map(([v, r]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onChange(v)}
          className={cn("flex-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground", valor === v && "bg-background text-foreground shadow-sm")}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

const formatar = (m: Metrica, v: number) => (m === "quantidade" ? `${Math.round(v)} venda${Math.round(v) === 1 ? "" : "s"}` : formatarMoeda(v))
const eixoY = (m: Metrica) => (v: number) => (m === "quantidade" ? String(v) : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 10_000 ? 0 : 1).replace(".", ",")}k` : String(Math.round(v)))
const mesCurto = (m: string) => `${nomeMes(m).slice(0, 3)}/${m.slice(2, 4)}`

export function AnaliseBrick({ produtos }: { produtos: ProdutoCompleto[] }) {
  const hoje = hojeISO()
  const mesAtual = primeiroDiaDoMes(hoje)
  const [metrica, setMetrica] = useState<Metrica>("lucro")
  const [eixo, setEixo] = useState<Eixo>("dias")
  const [mes, setMes] = useState(mesAtual)
  const [comparar, setComparar] = useState<Comparar>("anterior")
  const [qtdMeses, setQtdMeses] = useState(12)

  const avulsas = useVendasAvulsas()
  const prejuizos = usePrejuizos()
  const metas = useMetas()
  const transacoes = useTransacoesEmpresa()

  const vendas = useMemo(() => vendasDetalhadas(produtos, prejuizos.data ?? []), [produtos, prejuizos.data])
  const evs = useMemo(() => eventos(vendas, avulsas.data ?? [], prejuizos.data ?? []), [vendas, avulsas.data, prejuizos.data])
  const metaDe = (m: string) => metas.data?.find((x) => x.data.slice(0, 7) === m.slice(0, 7))?.meta ?? 0

  // Mês comparado (no eixo de dias)
  const outro = comparar === "nenhum" ? null : comparar === "anterior" ? somarMeses(mes, -1) : comparar === "ano" ? somarMeses(mes, -12) : comparar.slice(2)
  const emAndamento = mes === mesAtual
  const hojeDia = partesISO(hoje).dia

  const dadosDias = useMemo(() => {
    const a = acumuladoDoMes(evs, mes, metrica, emAndamento ? hojeDia : undefined)
    // Comparado: até o mesmo dia quando o mês visto ainda não acabou
    const b = outro ? acumuladoDoMes(evs, outro, metrica, emAndamento ? hojeDia : undefined) : []
    const n = Math.max(diasDoMes(mes), outro ? diasDoMes(outro) : 0)
    return Array.from({ length: n }, (_, i) => ({ dia: i + 1, atual: a[i] ?? null, comparado: b[i] ?? null }))
  }, [evs, mes, metrica, outro, emAndamento, hojeDia])

  const meses = useMemo(() => ultimosMeses(mesAtual, qtdMeses), [mesAtual, qtdMeses])
  const dadosMeses = useMemo(() => {
    const a = totalPorMes(evs, meses, metrica)
    const b = comparar === "nenhum" ? [] : totalPorMes(evs, meses.map((m) => somarMeses(m, -12)), metrica)
    return meses.map((m, i) => ({ mes: m, atual: a[i], comparado: comparar === "nenhum" ? null : b[i], meta: metrica === "lucro" ? metaDe(m) || null : null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evs, meses, metrica, comparar, metas.data])

  const resumo = outro ? compararMeses(evs, mes, outro, metrica, hoje) : null
  const meta = metrica === "lucro" && eixo === "dias" ? metaDe(mes) : 0
  const atingido = dadosDias.filter((d) => d.atual !== null).at(-1)?.atual ?? 0

  // Lucro real por mês: lucro das vendas − prejuízos − uso pessoal do dinheiro da empresa que não voltou
  const lucroReal = useMemo(() => {
    const lucro = totalPorMes(evs, meses, "lucro") // já com os prejuízos
    const qtd = totalPorMes(evs, meses, "quantidade")
    const fat = totalPorMes(evs, meses, "faturamento")
    const prej = meses.map((m) => (prejuizos.data ?? []).filter((p) => p.data.slice(0, 7) === m.slice(0, 7)).reduce((a, p) => a + p.valor, 0))
    const saidinhas = meses.map((m) =>
      (transacoes.data ?? [])
        .filter((t) => t.uso_pessoal && t.uso_pessoal !== "corrigido" && ehSaida(t) && t.data.slice(0, 7) === m.slice(0, 7))
        .reduce((a, t) => a + t.valor, 0),
    )
    return meses
      .map((m, i) => ({ mes: m, qtd: qtd[i], fat: fat[i], bruto: lucro[i] + prej[i], prej: prej[i], saidinhas: saidinhas[i], real: lucro[i] - saidinhas[i], meta: metaDe(m) }))
      .reverse()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evs, meses, prejuizos.data, transacoes.data, metas.data])

  // Vendas da tabela: o mês visto (dias) ou os meses do gráfico (meses)
  const daTabela = eixo === "dias" ? vendas.filter((v) => v.venda.slice(0, 7) === mes.slice(0, 7)) : vendas.filter((v) => v.venda >= meses[0])

  // Meses que dá para escolher para comparar (com venda)
  const mesesComVenda = [...new Set(vendas.map((v) => v.venda.slice(0, 7) + "-01"))].filter((m) => m !== mes).sort().reverse()

  return (
    <div className="grid min-w-0 gap-3">
      <Card className="min-w-0 gap-3 px-3 py-3 sm:px-4">
        <div className="grid gap-2">
          <Alternar valor={metrica} opcoes={METRICAS} onChange={setMetrica} />
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Alternar
                valor={eixo}
                opcoes={[
                  ["dias", "Dias"],
                  ["meses", "Meses"],
                ]}
                onChange={setEixo}
              />
            </div>
            {eixo === "dias" ? (
              <MesNavegador mes={mes} onChange={(m) => setMes(primeiroDiaDoMes(m))} curto />
            ) : (
              <div className="w-44">
                <Alternar
                  valor={String(qtdMeses) as "6" | "12" | "24"}
                  opcoes={[
                    ["6", "6 meses"],
                    ["12", "12"],
                    ["24", "24"],
                  ]}
                  onChange={(v) => setQtdMeses(Number(v))}
                />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="shrink-0 text-muted-foreground">Comparar com</span>
            <Select value={eixo === "meses" ? (comparar === "nenhum" ? "nenhum" : "ano") : comparar} onValueChange={(v) => setComparar(v as Comparar)}>
              <SelectTrigger size="sm" className="h-8 min-w-0 flex-1 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start" className="max-h-72">
                <SelectItem value="nenhum">Sem comparar</SelectItem>
                {eixo === "dias" && <SelectItem value="anterior">Mês anterior ({nomeCompetencia(somarMeses(mes, -1))})</SelectItem>}
                <SelectItem value="ano">{eixo === "dias" ? `Mesmo mês do ano passado (${nomeCompetencia(somarMeses(mes, -12))})` : "Mesmos meses do ano anterior"}</SelectItem>
                {eixo === "dias" &&
                  mesesComVenda
                    .filter((m) => m !== somarMeses(mes, -1) && m !== somarMeses(mes, -12))
                    .map((m) => (
                      <SelectItem key={m} value={`m:${m}`}>
                        {nomeCompetencia(m)}
                      </SelectItem>
                    ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Resumo da comparação */}
        {eixo === "dias" && (
          <div className="grid gap-1 rounded-lg bg-muted/30 px-3 py-2 text-xs">
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-muted-foreground">
                {nomeCompetencia(mes)}
                {emAndamento && ` até dia ${hojeDia}`}
              </span>
              <strong className="text-base tabular-nums">{formatar(metrica, atingido)}</strong>
            </p>
            {resumo && outro && (
              <p className="flex items-baseline justify-between gap-2">
                <span className="text-muted-foreground">
                  {nomeCompetencia(outro)}
                  {resumo.ateDia ? ` até dia ${resumo.ateDia}` : ""}: <span className="tabular-nums">{formatar(metrica, resumo.anterior)}</span>
                </span>
                <span className={cn("flex items-center gap-0.5 font-medium tabular-nums", resumo.diferenca >= 0 ? "text-emerald-300" : "text-rose-300")}>
                  {resumo.diferenca >= 0 ? <ArrowUpIcon className="size-3" /> : <ArrowDownIcon className="size-3" />}
                  {metrica === "quantidade" ? Math.abs(resumo.diferenca) : formatarMoeda(Math.abs(resumo.diferenca))}
                  {resumo.pct !== null && ` (${resumo.pct > 0 ? "+" : ""}${resumo.pct.toLocaleString("pt-BR")}%)`}
                </span>
              </p>
            )}
            {meta > 0 && (
              <p className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <TargetIcon className="size-3 text-amber-300" /> Meta {formatarMoeda(meta)}
                </span>
                <span className={cn("tabular-nums", atingido >= meta ? "text-emerald-300" : "text-amber-200")}>
                  {atingido >= meta ? "batida" : `falta ${formatarMoeda(meta - atingido)}`} · {Math.round((atingido / meta) * 100)}%
                </span>
              </p>
            )}
            {metrica === "lucro" && !meta && <p className="text-[11px] text-muted-foreground">Sem meta para este mês (defina no Painel).</p>}
          </div>
        )}

        <ChartContainer config={config} className="aspect-auto h-56 w-full">
          <LineChart data={(eixo === "dias" ? dadosDias : dadosMeses) as Record<string, unknown>[]} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey={eixo === "dias" ? "dia" : "mes"}
              tickLine={false}
              axisLine={false}
              tickMargin={6}
              minTickGap={eixo === "dias" ? 12 : 8}
              tickFormatter={(v: number | string) => (eixo === "dias" ? String(v) : mesCurto(String(v)))}
            />
            <YAxis width={44} tickLine={false} axisLine={false} domain={[0, (max: number) => Math.max(max, meta * 1.05)]} allowDecimals={metrica !== "quantidade"} tickFormatter={eixoY(metrica)} />
            {meta > 0 && <ReferenceLine y={meta} stroke="var(--color-meta)" strokeDasharray="6 4" label={{ value: "meta", position: "insideTopLeft", fill: "#fbbf24", fontSize: 10 }} />}
            {eixo === "dias" && emAndamento && <ReferenceLine x={hojeDia} stroke="var(--border)" strokeDasharray="2 3" />}
            <ChartTooltip
              cursor={{ stroke: "var(--border)" }}
              content={({ active, payload }) => {
                const d = active ? (payload?.[0]?.payload as { dia?: number; mes?: string; atual: number | null; comparado: number | null; meta?: number | null } | undefined) : undefined
                if (!d) return null
                return (
                  <div className="grid gap-0.5 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">{eixo === "dias" ? `Até dia ${d.dia}` : nomeCompetencia(d.mes!)}</p>
                    {d.atual !== null && <p className="tabular-nums text-emerald-300">{formatar(metrica, d.atual)}</p>}
                    {d.comparado !== null && (
                      <p className="tabular-nums text-violet-300">
                        {eixo === "dias" ? nomeCompetencia(outro!) : nomeCompetencia(somarMeses(d.mes!, -12))}: {formatar(metrica, d.comparado)}
                      </p>
                    )}
                    {!!d.meta && <p className="tabular-nums text-amber-300">Meta {formatarMoeda(d.meta)}</p>}
                  </div>
                )
              }}
            />
            {eixo === "meses" && metrica === "lucro" && <Line dataKey="meta" type="stepAfter" stroke="var(--color-meta)" strokeDasharray="6 4" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />}
            {comparar !== "nenhum" && <Line dataKey="comparado" type="monotone" stroke="var(--color-comparado)" strokeWidth={1.5} strokeOpacity={0.8} dot={false} connectNulls={false} isAnimationActive={false} />}
            <Line dataKey="atual" type="monotone" stroke="var(--color-atual)" strokeWidth={2.5} dot={eixo === "meses" ? { r: 2.5 } : false} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ChartContainer>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <Legenda cor="bg-emerald-400">{eixo === "dias" ? `${nomeCompetencia(mes)} (acumulado)` : "Por mês"}</Legenda>
          {comparar !== "nenhum" && <Legenda cor="bg-violet-400">{eixo === "dias" ? nomeCompetencia(outro!) : "Ano anterior"}</Legenda>}
          {metrica === "lucro" && <Legenda cor="bg-amber-400">Meta</Legenda>}
        </div>
      </Card>

      <Card className="min-w-0 gap-2 px-3 py-3 sm:px-4">
        <p className="text-sm font-medium">Lucro real por mês</p>
        <p className="text-[11px] text-muted-foreground">Lucro das vendas − prejuízos − uso pessoal do dinheiro da empresa que não voltou.</p>
        <Tabela
          colunas={["Mês", "Vendas", "Vendido", "Lucro", "Prejuízo", "Uso pessoal", "Lucro real", "Meta"]}
          linhas={lucroReal.map((l) => [
            <span className="capitalize">{mesCurto(l.mes)}</span>,
            l.qtd,
            formatarMoeda(l.fat),
            formatarMoeda(l.bruto),
            l.prej ? <span className="text-rose-300">−{formatarMoeda(l.prej)}</span> : "—",
            l.saidinhas ? <span className="text-amber-300">−{formatarMoeda(l.saidinhas)}</span> : "—",
            <strong className={l.real < 0 ? "text-rose-300" : "text-emerald-300"}>{formatarMoeda(l.real)}</strong>,
            l.meta ? <span className={l.bruto - l.prej >= l.meta ? "text-emerald-300" : "text-muted-foreground"}>{Math.round(((l.bruto - l.prej) / l.meta) * 100)}%</span> : "—",
          ])}
        />
      </Card>

      <HistoricoVendas vendas={daTabela} titulo={eixo === "dias" ? `Vendas de ${nomeCompetencia(mes)}` : `Vendas dos últimos ${qtdMeses} meses`} />
    </div>
  )
}

function Legenda({ cor, children }: { cor: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn("h-0.5 w-3 rounded", cor)} /> {children}
    </span>
  )
}

function Tabela({ colunas, linhas, onOrdenar, ordem }: { colunas: string[]; linhas: ReactNode[][]; onOrdenar?: (i: number) => void; ordem?: { col: number; desc: boolean } }) {
  return (
    <div className="-mx-3 overflow-x-auto px-3 sm:-mx-4 sm:px-4">
      <table className="w-full min-w-max text-xs tabular-nums">
        <thead>
          <tr className="border-b text-left text-[11px] text-muted-foreground">
            {colunas.map((c, i) => (
              <th key={c} className={cn("px-1.5 py-1.5 font-medium whitespace-nowrap", i > 0 && "text-right", i === 0 && "sticky left-0 bg-card")}>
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
            <tr key={i} className="border-b border-border/40 last:border-0">
              {l.map((c, j) => (
                <td key={j} className={cn("px-1.5 py-1.5 whitespace-nowrap", j > 0 && "text-right", j === 0 && "sticky left-0 max-w-40 truncate bg-card")}>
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

function HistoricoVendas({ vendas, titulo }: { vendas: VendaAnalise[]; titulo: string }) {
  const [ordem, setOrdem] = useState({ col: 1, desc: true })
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
    <Card className="min-w-0 gap-2 px-3 py-3 sm:px-4">
      <p className="text-sm font-medium">{titulo}</p>
      {vendas.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum aparelho vendido neste período.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
            <Resumo rotulo="Aparelhos" valor={String(vendas.length)} />
            <Resumo rotulo="Média em estoque" valor={mediaDias === null ? "—" : `${mediaDias} dia${mediaDias === 1 ? "" : "s"}`} />
            <Resumo rotulo="Margem média" valor={valor > 0 ? `${((lucro / valor) * 100).toFixed(1).replace(".", ",")}%` : "—"} />
          </div>
          <Tabela
            colunas={["Aparelho", "Venda", "Dias", "Custo", "Vendido", "Lucro", "Margem"]}
            ordem={ordem}
            onOrdenar={(col) => setOrdem((o) => ({ col, desc: o.col === col ? !o.desc : col !== 0 }))}
            linhas={ordenadas.map((v) => [
              <span title={v.nome}>
                <span className="text-muted-foreground">#{v.id}</span> {v.nome}
                {v.adicionais > 0 && <span className="text-muted-foreground"> +{v.adicionais}</span>}
              </span>,
              dataCurta(v.venda),
              v.dias === null ? "—" : <span className={cn(v.dias > 30 && "text-amber-300")}>{v.dias}</span>,
              formatarMoeda(v.custo),
              formatarMoeda(v.valor),
              <span className={v.lucroReal < 0 ? "text-rose-300" : "text-emerald-300"} title={v.prejuizo ? `Lucro ${formatarMoeda(v.lucro)} − prejuízo ${formatarMoeda(v.prejuizo)}` : undefined}>
                {formatarMoeda(v.lucroReal)}
                {v.prejuizo > 0 && "*"}
              </span>,
              `${v.margem.toLocaleString("pt-BR")}%`,
            ])}
          />
          {vendas.some((v) => v.prejuizo > 0) && <p className="text-[10px] text-muted-foreground">* lucro real: já desconta o prejuízo ligado ao aparelho.</p>}
        </>
      )}
    </Card>
  )
}

function Resumo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-lg bg-muted/30 px-2 py-1.5">
      <p className="text-muted-foreground">{rotulo}</p>
      <p className="text-sm font-semibold tabular-nums">{valor}</p>
    </div>
  )
}
