import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { ChevronLeftIcon, ChevronRightIcon, CreditCardIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { MesNavegador } from "@/components/MesNavegador"
import { BotaoIrParaFatura, DetalheTransacao, LinhaTransacao, linkFatura, valorComSinal } from "@/components/transacoes"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCartoes } from "@/lib/api"
import { useFaturasPeriodo } from "@/lib/api-inicio"
import { useTransacoesPeriodo } from "@/lib/api-movimentos"
import { totalNoModo } from "@/lib/composicao"
import { dataLonga, hojeISO, nomeMes, partesISO, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { useModo } from "@/lib/modo"
import { ehTransferencia, type FaturaResumo, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Visao = "mes" | "dia" | "lista"
const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"]

const diaDaSemana = (iso: string) => {
  const { ano, mes, dia } = partesISO(iso)
  return new Date(ano, mes - 1, dia).getDay()
}

type Dia = {
  data: string
  itens: Transacao[]
  faturas: FaturaResumo[]
  entradas: number
  saidas: number
  noCartao: number
}

/** Calendário: mês com indicadores, dia a dia e lista. Toque abre o detalhe. */
export function CalendarioPage() {
  const navigate = useNavigate()
  const hoje = hojeISO()
  const { modo } = useModo()
  const [visao, setVisao] = useState<Visao>("mes")
  const [mes, setMes] = useState(primeiroDiaDoMes(hoje))
  const [selecionado, setSelecionado] = useState(hoje)
  const [aberto, setAberto] = useState<Transacao | null>(null)
  const fimMes = somarDias(somarMeses(mes, 1), -1)

  const transacoes = useTransacoesPeriodo(mes, fimMes)
  const faturas = useFaturasPeriodo(somarMeses(mes, -1), somarMeses(mes, 1))
  const cartoes = useCartoes()

  const dias = useMemo(() => {
    const mapa = new Map<string, Dia>()
    for (let d = mes; d <= fimMes; d = somarDias(d, 1))
      mapa.set(d, { data: d, itens: [], faturas: [], entradas: 0, saidas: 0, noCartao: 0 })
    // No calendário vale a data da compra / do lançamento
    for (const t of transacoes.data ?? []) {
      const dia = mapa.get(t.data)
      if (!dia) continue
      dia.itens.push(t)
      if (ehTransferencia(t.natureza) || t.natureza === "pagamento_fatura") continue
      const v = valorComSinal(t)
      if (t.cartao_id) dia.noCartao += -v
      else if (v > 0) dia.entradas += v
      else dia.saidas += -v
    }
    for (const f of faturas.data ?? []) {
      const dia = mapa.get(f.data_vencimento)
      if (dia && totalNoModo(f, modo) > 0.005) dia.faturas.push(f)
    }
    return mapa
  }, [transacoes.data, faturas.data, mes, fimMes, modo])

  const carregando = transacoes.isLoading || faturas.isLoading
  const doDia = dias.get(selecionado)

  function irParaDia(d: string) {
    setSelecionado(d)
    const m = primeiroDiaDoMes(d)
    if (m !== mes) setMes(m)
  }

  // Grade: começa no domingo da 1ª semana
  const inicioGrade = somarDias(mes, -diaDaSemana(mes))
  const celulas: string[] = []
  for (let d = inicioGrade; celulas.length < 42; d = somarDias(d, 1)) {
    celulas.push(d)
    if (celulas.length % 7 === 0 && d >= fimMes) break
  }

  const listaDoDia = (d: Dia | undefined) =>
    !d || (d.itens.length === 0 && d.faturas.length === 0) ? (
      <p className="py-6 text-center text-sm text-muted-foreground">Nada neste dia.</p>
    ) : (
      <ul className="-mx-2 grid">
        {d.faturas.map((f) => {
          const cartao = cartoes.data?.find((c) => c.id === f.cartao_id)
          return (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => navigate(linkFatura(f.cartao_id, f.competencia))}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/50"
              >
                <BancoLogo banco={cartao?.banco} de={cartao?.id} tamanho="sm" className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">Fatura {f.cartao_nome}</span>
                  <span className="flex items-center gap-1 text-xs text-orange-400">
                    <CreditCardIcon className="size-3" /> vence hoje · {nomeMes(f.competencia)}
                    {f.status === "paga" && <span className="text-emerald-400"> · paga</span>}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-medium text-rose-400 tabular-nums">− {formatarMoeda(totalNoModo(f, modo))}</span>
              </button>
            </li>
          )
        })}
        {d.itens.map((t) => (
          <LinhaTransacao key={t.id} item={t} onAbrir={setAberto} acao={<BotaoIrParaFatura item={t} />} />
        ))}
      </ul>
    )

  const resumoDia = (d: Dia | undefined) =>
    d && (
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-lg bg-muted/40 py-1.5">
          <p className="text-muted-foreground">Entradas</p>
          <p className="font-medium text-emerald-400 tabular-nums">{formatarMoeda(d.entradas)}</p>
        </div>
        <div className="rounded-lg bg-muted/40 py-1.5">
          <p className="text-muted-foreground">Saídas</p>
          <p className="font-medium text-rose-400 tabular-nums">{formatarMoeda(d.saidas)}</p>
        </div>
        <div className="rounded-lg bg-muted/40 py-1.5">
          <p className="text-muted-foreground">No cartão</p>
          <p className="font-medium text-violet-400 tabular-nums">{formatarMoeda(d.noCartao)}</p>
        </div>
      </div>
    )

  return (
    <>
      <PageHeader titulo="Calendário" descricao={DESCRICOES.calendario}>
        <ToggleGroup type="single" variant="outline" size="sm" value={visao} onValueChange={(v) => v && setVisao(v as Visao)} className="w-full">
          <ToggleGroupItem value="mes" className="flex-1">
            Mês
          </ToggleGroupItem>
          <ToggleGroupItem value="dia" className="flex-1">
            Dia a dia
          </ToggleGroupItem>
          <ToggleGroupItem value="lista" className="flex-1">
            Lista
          </ToggleGroupItem>
        </ToggleGroup>
        {visao === "dia" ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border bg-card/60 px-1 py-0.5">
            <Button variant="ghost" size="icon-sm" aria-label="Dia anterior" onClick={() => irParaDia(somarDias(selecionado, -1))}>
              <ChevronLeftIcon />
            </Button>
            <button type="button" className="text-sm font-semibold" onClick={() => irParaDia(hoje)} title="Ir para hoje">
              {dataLonga(selecionado)}
              {selecionado === hoje && <span className="ml-1.5 text-xs font-normal text-primary">hoje</span>}
            </button>
            <Button variant="ghost" size="icon-sm" aria-label="Próximo dia" onClick={() => irParaDia(somarDias(selecionado, 1))}>
              <ChevronRightIcon />
            </Button>
          </div>
        ) : (
          <MesNavegador
            mes={mes}
            onChange={(m) => {
              setMes(m)
              setSelecionado(m === primeiroDiaDoMes(hoje) ? hoje : m)
            }}
            solto
          />
        )}
      </PageHeader>

      {carregando ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : visao === "mes" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <Card className="gap-0 py-3">
            <CardContent className="px-2 sm:px-4">
              <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground">
                {SEMANA.map((s, i) => (
                  <span key={i}>{s}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {celulas.map((d) => {
                  const dia = dias.get(d)
                  const fora = !dia
                  const temFatura = !!dia?.faturas.length
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => irParaDia(d)}
                      aria-label={dataLonga(d)}
                      aria-pressed={d === selecionado}
                      className={cn(
                        "flex aspect-square min-w-0 flex-col items-center justify-start gap-0.5 rounded-lg border border-transparent pt-1 text-sm transition-colors sm:aspect-[4/3]",
                        fora ? "text-muted-foreground/40" : "hover:bg-muted/50",
                        d === hoje && "border-primary/50",
                        d === selecionado && "bg-accent",
                      )}
                    >
                      <span className={cn("tabular-nums", d === hoje && "font-semibold text-primary")}>{partesISO(d).dia}</span>
                      {dia && (
                        <span className="flex h-1.5 items-center gap-0.5">
                          {dia.entradas > 0 && <span className="size-1.5 rounded-full bg-emerald-400" />}
                          {dia.saidas > 0 && <span className="size-1.5 rounded-full bg-rose-400" />}
                          {dia.noCartao > 0 && <span className="size-1.5 rounded-full bg-violet-400" />}
                          {temFatura && <span className="size-1.5 rounded-full bg-orange-400" />}
                        </span>
                      )}
                      {dia && (dia.entradas || dia.saidas) ? (
                        <span
                          className={cn(
                            "hidden w-full truncate px-0.5 text-[10px] tabular-nums sm:block",
                            dia.entradas - dia.saidas >= 0 ? "text-emerald-400" : "text-rose-400",
                          )}
                        >
                          {Math.round(dia.entradas - dia.saidas).toLocaleString("pt-BR")}
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
              <div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <Legenda cor="bg-emerald-400">Entrada</Legenda>
                <Legenda cor="bg-rose-400">Saída</Legenda>
                <Legenda cor="bg-violet-400">Cartão</Legenda>
                <Legenda cor="bg-orange-400">Fatura vence</Legenda>
              </div>
            </CardContent>
          </Card>
          <Card className="gap-3 py-4">
            <CardContent className="grid gap-3 px-4">
              <p className="text-sm font-medium">{dataLonga(selecionado)}</p>
              {resumoDia(doDia)}
              {listaDoDia(doDia)}
            </CardContent>
          </Card>
        </div>
      ) : visao === "dia" ? (
        <Card className="gap-3 py-4">
          <CardContent className="grid gap-3 px-4">
            {resumoDia(doDia)}
            {listaDoDia(doDia)}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {[...dias.values()].filter((d) => d.itens.length || d.faturas.length).length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">Nada neste mês.</p>
          )}
          {[...dias.values()]
            .filter((d) => d.itens.length || d.faturas.length)
            .map((d) => (
              <section key={d.data}>
                <h3
                  className={cn(
                    "mb-1 flex items-baseline justify-between gap-2 px-1 text-sm font-medium",
                    d.data === hoje && "text-primary",
                  )}
                >
                  <span>
                    {dataLonga(d.data)}
                    {d.data === hoje && " · hoje"}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">
                    {d.entradas > 0 && <span className="text-emerald-400">+{formatarMoeda(d.entradas)} </span>}
                    {d.saidas > 0 && <span className="text-rose-400">−{formatarMoeda(d.saidas)}</span>}
                  </span>
                </h3>
                <Card className="py-1">
                  <CardContent className="px-3">{listaDoDia(d)}</CardContent>
                </Card>
              </section>
            ))}
        </div>
      )}

      {aberto && <DetalheTransacao item={aberto} onFechar={() => setAberto(null)} />}
    </>
  )
}

function Legenda({ cor, children }: { cor: string; children: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn("size-2 rounded-full", cor)} /> {children}
    </span>
  )
}
