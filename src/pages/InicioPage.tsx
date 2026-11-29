import { useMemo } from "react"
import { Link } from "react-router"
import {
  AlertTriangleIcon,
  ArrowDownRightIcon,
  BriefcaseIcon,
  CalendarClockIcon,
  CreditCardIcon,
  PieChartIcon,
  TrendingDownIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { PageHeader } from "@/components/layout/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useCartoes } from "@/lib/api"
import { useFaturasPeriodo, useGastosPeriodo } from "@/lib/api-inicio"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import {
  competenciaDaData,
  dataCurta,
  datasDaFatura,
  hojeISO,
  nomeMes,
  primeiroDiaDoMes,
  somarDias,
  somarMeses,
} from "@/lib/datas"
import { formatarMoeda, nomeDoMes } from "@/lib/format"
import { contaPagadora, movimentosDe, projetarContas } from "@/lib/projecao"
import { ehTransferencia, nomeDe, type Cartao, type Conta } from "@/lib/tipos"
import { salvarConta } from "@/components/SeletorConta"
import { cn } from "@/lib/utils"

export function InicioPage() {
  const contas = useContas()
  const conta = contas.data?.[0]

  return (
    <>
      <PageHeader titulo="Início" descricao={nomeDoMes()} />
      {contas.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !conta ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-sm text-muted-foreground">
            {contas.error ? contas.error.message : "Nenhuma conta cadastrada."}
          </CardContent>
        </Card>
      ) : (
        <Painel contas={contas.data!} />
      )}
    </>
  )
}

function Painel({ contas }: { contas: Conta[] }) {
  const hoje = hojeISO()
  const inicioMes = primeiroDiaDoMes(hoje)
  const fimMes = somarDias(somarMeses(inicioMes, 1), -1)
  const horizonte = somarDias(hoje, 30)
  const ate = horizonte > fimMes ? horizonte : fimMes
  const desde = contas.reduce((m, c) => (c.data_saldo_inicial < m ? c.data_saldo_inicial : m), inicioMes)

  const lancamentos = useLancamentos(desde, ate)
  const faturasAPagar = useFaturasAPagar(desde, ate)
  const cartoes = useCartoes()
  // Até 24 meses à frente: as parcelas futuras também ocupam o limite do cartão
  const faturas = useFaturasPeriodo(somarMeses(inicioMes, -2), somarMeses(inicioMes, 24))
  const gastos = useGastosPeriodo(inicioMes, fimMes)

  const indicadores = useMemo(() => {
    if (!lancamentos.data || !faturasAPagar.data) return null
    const movs = movimentosDe(lancamentos.data, faturasAPagar.data, contaPagadora(cartoes.data ?? [], contas))
    const dia = (d: string, opcoes?: { somenteConfirmados?: boolean }) =>
      projetarContas(contas, movs, d, d, opcoes)[0]?.saldo ?? NaN
    const proximos = projetarContas(contas, movs, hoje, horizonte)
    // Saldo confirmado de hoje em cada conta (ex.: Nubank pessoal x Mercado Pago)
    const porConta = contas.map((c) => ({
      conta: c,
      saldo: projetarContas([c], movs, hoje, hoje, { somenteConfirmados: true })[0]?.saldo ?? NaN,
    }))
    const semTransf = (m: (typeof movs)[number]) => !(m.tipo === "lancamento" && ehTransferencia(m.item.natureza))
    const menor = proximos.reduce((m, d) => (d.saldo < m.saldo ? d : m), proximos[0])
    const doMes = movs.filter((m) => m.data >= inicioMes && m.data <= fimMes && semTransf(m))
    const atrasados = lancamentos.data.filter((l) => l.status === "pendente" && l.data < hoje)
    const vencendo = movs
      .filter((m) => m.previsto && m.data >= hoje && m.data <= somarDias(hoje, 10))
      .sort((a, b) => a.data.localeCompare(b.data))
    return {
      saldoHoje: dia(hoje, { somenteConfirmados: true }),
      saldoPrevistoHoje: dia(hoje),
      saldoFimMes: dia(fimMes),
      receitasMes: doMes.filter((m) => m.entrada).reduce((a, m) => a + m.valor, 0),
      saidasMes: doMes.filter((m) => !m.entrada).reduce((a, m) => a + m.valor, 0),
      menor,
      atrasados,
      vencendo,
      porConta,
    }
  }, [lancamentos.data, faturasAPagar.data, cartoes.data, contas, hoje, horizonte, inicioMes, fimMes])

  const resumoGastos = useMemo(() => {
    if (!gastos.data) return null
    const sinal = (g: { natureza: string; valor: number }) => (g.natureza === "estorno" ? -g.valor : g.valor)
    const total = gastos.data.reduce((a, g) => a + sinal(g), 0)
    const empresa = gastos.data.filter((g) => g.entidade === "empresa").reduce((a, g) => a + sinal(g), 0)
    const noCartao = gastos.data.filter((g) => g.noCartao).reduce((a, g) => a + sinal(g), 0)
    const porCategoria = new Map<string, number>()
    for (const g of gastos.data) {
      const nome = g.categoria ?? "Sem categoria"
      porCategoria.set(nome, (porCategoria.get(nome) ?? 0) + sinal(g))
    }
    const ordenadas = [...porCategoria.entries()].filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1])
    const topo = ordenadas.slice(0, 6)
    const resto = ordenadas.slice(6).reduce((a, [, v]) => a + v, 0)
    if (resto > 0.005) topo.push(["Outras", resto])
    return { total, empresa, noCartao, categorias: topo }
  }, [gastos.data])

  const carregando = !indicadores

  return (
    <div className="grid grid-cols-1 gap-4">
      {/* Indicadores principais */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador
          titulo="Saldo hoje"
          icon={WalletIcon}
          valor={indicadores?.saldoHoje}
          carregando={carregando}
          detalhe={indicadores ? `com previstos: ${formatarMoeda(indicadores.saldoPrevistoHoje)}` : ""}
        />
        <Indicador
          titulo={`Fim de ${nomeMes(hoje)}`}
          icon={CalendarClockIcon}
          valor={indicadores?.saldoFimMes}
          carregando={carregando}
          detalhe="saldo previsto"
        />
        <Indicador
          titulo="Gastos do mês"
          icon={ArrowDownRightIcon}
          valor={resumoGastos?.total}
          carregando={!resumoGastos}
          classeValor="text-rose-400"
          detalhe={resumoGastos ? `${formatarMoeda(resumoGastos.noCartao)} no cartão` : ""}
        />
        <Indicador
          titulo="Empresa no mês"
          icon={BriefcaseIcon}
          valor={resumoGastos?.empresa}
          carregando={!resumoGastos}
          classeValor="text-sky-400"
          detalhe="gastos marcados como empresa"
        />
      </div>

      {indicadores && contas.length > 1 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {indicadores.porConta.map(({ conta: c, saldo }) => (
            <Link
              key={c.id}
              to="/extrato"
              onClick={() => salvarConta(c.id)}
              className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted/30"
            >
              <BancoLogo banco={c.banco} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.nome}</p>
                <p className="text-xs text-muted-foreground">{c.entidade_padrao === "empresa" ? "uso profissional" : "uso pessoal"} · saldo hoje</p>
              </div>
              <span className={cn("font-semibold whitespace-nowrap tabular-nums", saldo < 0 && "text-rose-400")}>
                {Number.isNaN(saldo) ? "—" : formatarMoeda(saldo)}
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Alertas */}
      {indicadores && (indicadores.atrasados.length > 0 || indicadores.menor.saldo < 0) && (
        <div className="grid gap-2">
          {indicadores.menor.saldo < 0 && (
            <Alerta icon={TrendingDownIcon} cor="rose">
              O saldo fica negativo nos próximos 30 dias: chega a <strong>{formatarMoeda(indicadores.menor.saldo)}</strong> em{" "}
              {dataCurta(indicadores.menor.data)}. <Link to="/projecao" className="underline underline-offset-4">Ver projeção</Link>
            </Alerta>
          )}
          {indicadores.atrasados.length > 0 && (
            <Alerta icon={AlertTriangleIcon} cor="amber">
              {indicadores.atrasados.length} lançamento{indicadores.atrasados.length > 1 ? "s" : ""} previsto
              {indicadores.atrasados.length > 1 ? "s" : ""} com data passada (
              {formatarMoeda(indicadores.atrasados.reduce((a, l) => a + l.valor, 0))}). Confirme ou ajuste em{" "}
              <Link to="/lancamentos" className="underline underline-offset-4">Lançamentos</Link>.
            </Alerta>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Cartões */}
        <Card className="gap-3">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <CreditCardIcon className="size-4 text-muted-foreground" /> Cartões
            </CardTitle>
            <Link to="/faturas" className="text-xs text-muted-foreground hover:text-foreground">
              Ver faturas
            </Link>
          </CardHeader>
          <CardContent className="grid gap-3">
            {cartoes.isLoading || faturas.isLoading ? (
              <Skeleton className="h-16" />
            ) : (cartoes.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum cartão cadastrado.</p>
            ) : (
              cartoes.data!.map((c) => <ResumoCartao key={c.id} cartao={c} faturas={faturas.data ?? []} hoje={hoje} />)
            )}
          </CardContent>
        </Card>

        {/* Próximos vencimentos */}
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <CalendarClockIcon className="size-4 text-muted-foreground" /> Próximos 10 dias
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!indicadores ? (
              <Skeleton className="h-24" />
            ) : indicadores.vencendo.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada previsto para os próximos dias.</p>
            ) : (
              <ul className="grid gap-1.5">
                {indicadores.vencendo.slice(0, 8).map((m) => (
                  <li
                    key={m.tipo === "fatura" ? m.fatura.id : m.item.id}
                    className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm"
                  >
                    <span className="w-11 shrink-0 text-xs text-muted-foreground tabular-nums">{dataCurta(m.data)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {m.tipo === "fatura" ? `Fatura ${m.fatura.cartao_nome}` : nomeDe(m.item)}
                    </span>
                    <span className={cn("shrink-0 tabular-nums", m.entrada ? "text-emerald-400" : "text-rose-400")}>
                      {m.entrada ? "+" : "−"} {formatarMoeda(m.valor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Gastos por categoria */}
      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <PieChartIcon className="size-4 text-muted-foreground" /> Gastos de {nomeMes(hoje)} por categoria
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!resumoGastos ? (
            <Skeleton className="h-32" />
          ) : resumoGastos.categorias.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
          ) : (
            <ul className="grid gap-2.5">
              {resumoGastos.categorias.map(([nome, valor]) => {
                const pct = resumoGastos.total > 0 ? (valor / resumoGastos.total) * 100 : 0
                return (
                  <li key={nome} className="grid gap-1">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate">{nome}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatarMoeda(valor)} <span className="text-xs text-muted-foreground">{Math.round(pct)}%</span>
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-rose-400/80" style={{ width: `${Math.max(pct, 1)}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Indicador({
  titulo,
  icon: Icon,
  valor,
  detalhe,
  carregando,
  classeValor,
}: {
  titulo: string
  icon: LucideIcon
  valor: number | undefined
  detalhe: string
  carregando: boolean
  classeValor?: string
}) {
  return (
    <Card className="gap-2">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium text-muted-foreground">{titulo}</CardTitle>
        <Icon className="size-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        {carregando ? (
          <Skeleton className="h-7 w-28" />
        ) : (
          <p
            className={cn(
              "text-xl font-semibold whitespace-nowrap tabular-nums sm:text-2xl",
              valor != null && valor < 0 ? "text-rose-400" : classeValor,
            )}
          >
            {formatarMoeda(valor)}
          </p>
        )}
        <p className="truncate text-xs text-muted-foreground">{detalhe}</p>
      </CardContent>
    </Card>
  )
}

function Alerta({ icon: Icon, cor, children }: { icon: LucideIcon; cor: "rose" | "amber"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl px-4 py-3 text-sm",
        cor === "rose" ? "bg-rose-500/10 text-rose-200" : "bg-amber-500/10 text-amber-200",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <p>{children}</p>
    </div>
  )
}

function ResumoCartao({
  cartao,
  faturas,
  hoje,
}: {
  cartao: Cartao
  faturas: { cartao_id: string; competencia: string; total_fatura: number; total_pago: number; status: string; data_vencimento: string }[]
  hoje: string
}) {
  const competenciaAberta = competenciaDaData(hoje, cartao.dia_fechamento)
  const doCartao = faturas.filter((f) => f.cartao_id === cartao.id)
  const aberta = doCartao.find((f) => f.competencia === competenciaAberta)
  // Fatura fechada ainda não paga (vence antes da aberta)
  const aPagar = doCartao.find(
    (f) => f.competencia < competenciaAberta && f.status !== "paga" && f.total_fatura - f.total_pago > 0.005,
  )
  const { vencimento } = datasDaFatura(competenciaAberta, cartao.dia_fechamento, cartao.dia_vencimento)
  const emAberto = doCartao.filter((f) => f.status !== "paga").reduce((a, f) => a + f.total_fatura - f.total_pago, 0)
  const uso = cartao.limite ? Math.min(100, (emAberto / cartao.limite) * 100) : null

  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-3">
        <BancoLogo banco={cartao.banco} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{cartao.nome}</p>
          <p className="text-xs text-muted-foreground">
            fatura aberta · vence {dataCurta(vencimento)}
          </p>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">{formatarMoeda(aberta?.total_fatura ?? 0)}</span>
      </div>
      {aPagar && (
        <p className="text-xs text-amber-400">
          Fatura de {nomeMes(aPagar.competencia)} fechada: {formatarMoeda(aPagar.total_fatura - aPagar.total_pago)} a pagar até{" "}
          {dataCurta(aPagar.data_vencimento)}
        </p>
      )}
      {uso != null && (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", uso > 80 ? "bg-rose-500" : uso > 50 ? "bg-amber-500" : "bg-sky-500")}
              style={{ width: `${uso}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {Math.round(uso)}% do limite de {formatarMoeda(cartao.limite)} em faturas não pagas
          </p>
        </div>
      )}
    </div>
  )
}
