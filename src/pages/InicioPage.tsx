import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { useTrocasEmAberto } from "@/lib/trocas"
import { useEmprestimos } from "@/lib/emprestimos"
import { acharCarteira } from "@/components/TrocaRegistro"
import { ArrowLeftRightIcon, BanknoteIcon, SaveIcon, HandCoinsIcon } from "lucide-react"
import { useConfiguracoes, useSalvarConfiguracao, type OrigemRecentes } from "@/lib/api-extrato"
import { Link, useNavigate } from "react-router"
import {
  AlertTriangleIcon,
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  BriefcaseIcon,
  CalendarClockIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronRightIcon as SetaIcon,
  CreditCardIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  ZapIcon,
  PieChartIcon,
  SmartphoneIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { prepararTeclado } from "@/lib/rolagem"
import { salvarConta } from "@/components/SeletorConta"
import {
  BotaoIrParaFatura,
  DetalheTransacao,
  LinhaTransacao,
  linkFatura,
  PainelTransacoes,
  type ConteudoPainel,
} from "@/components/transacoes"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useCartoes, useRaizesDeCategoria } from "@/lib/api"
import { useFaturasPeriodo } from "@/lib/api-inicio"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import {
  compras,
  dataEfetiva,
  ehIphone,
  useMovimentosRecentes,
  useTransacoesIphone,
  useTransacoesPeriodo,
} from "@/lib/api-movimentos"
import {
  competenciaDaData,
  dataCurta,
  dataLonga,
  datasDaFatura,
  hojeISO,
  nomeCompetencia,
  nomeMes,
  primeiroDiaDoMes,
  somarDias,
  somarMeses,
} from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { contaPagadora, movimentosDe, periodoNecessario, projetarContas, type Movimento } from "@/lib/projecao"
import { ehEntrada, ehTransferencia, nomeDe, type Cartao, type Conta, type FaturaResumo, type Transacao } from "@/lib/tipos"
import { contasNoModo, ehEmpresa, useModo, type Modo } from "@/lib/modo"
import { faturaQuitada, restanteNoModo, totalNoModo } from "@/lib/composicao"
import { cn } from "@/lib/utils"
import { FaixaPendencias } from "@/components/FaixaPendencias"
import { diferenca, useConferencia } from "@/lib/conferencia"
import { usePendencias } from "@/lib/api-pendencias"
import { LayoutInicio, type IdBloco } from "./inicio/Layout"

const AdicaoRapida = lazy(() => import("@/components/AdicaoRapida").then((m) => ({ default: m.AdicaoRapida })))
const SEM_SUB = "Sem subcategoria"
const DonutCategorias = lazy(() => import("./inicio/Graficos").then((m) => ({ default: m.DonutCategorias })))
const BarrasMeses = lazy(() => import("./inicio/Graficos").then((m) => ({ default: m.BarrasMeses })))
const BarrasIphone = lazy(() => import("./inicio/Graficos").then((m) => ({ default: m.BarrasIphone })))

export function InicioPage() {
  const contas = useContas()
  const conta = contas.data?.[0]
  const [organizando, setOrganizando] = useState(false)
  const [rapido, setRapido] = useState(false)

  return (
    <>
      <PageHeader
        titulo="Início"
        descricao={DESCRICOES.inicio}
        acoes={
          !organizando && (
            <>
              <Button variant="outline" size="icon" onClick={() => setOrganizando(true)} aria-label="Organizar a tela" title="Organizar a tela">
                <LayoutDashboardIcon />
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  prepararTeclado()
                  setRapido(true)
                }}
              >
                <ZapIcon /> Rápido
              </Button>
              <ChaveAbrirRapida />
            </>
          )
        }
      />
      {rapido && (
        <Suspense fallback={null}>
          <AdicaoRapida aberto={rapido} onFechar={() => setRapido(false)} />
        </Suspense>
      )}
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
        <Painel contas={contas.data!} organizando={organizando} onConcluirOrganizar={() => setOrganizando(false)} />
      )}
    </>
  )
}

// ---------- Regras de soma ----------

/** Gasto (positivo) ou estorno (negativo) — conta e cartão. Transferências e pagamento de fatura não são gasto. */
function gastoDe(t: Transacao) {
  if (t.natureza === "despesa") return t.valor
  if (t.natureza === "estorno") return -t.valor
  return 0
}
/** Entrada de dinheiro de verdade numa conta (sem transferência entre contas próprias). */
function entradaDe(t: Transacao) {
  return t.conta_id && ehEntrada(t.natureza) && !ehTransferencia(t.natureza) ? t.valor : 0
}
const soma = (l: Transacao[], f: (t: Transacao) => number) => l.reduce((a, t) => a + f(t), 0)

function Painel({
  contas: todasContas,
  organizando,
  onConcluirOrganizar,
}: {
  contas: Conta[]
  organizando: boolean
  onConcluirOrganizar: () => void
}) {
  const pendencias = usePendencias()
  const navigate = useNavigate()
  const { modo } = useModo()
  const contas = useMemo(() => contasNoModo(todasContas, modo), [todasContas, modo])
  const hoje = hojeISO()
  const inicioMes = primeiroDiaDoMes(hoje)
  const fimMes = somarDias(somarMeses(inicioMes, 1), -1)
  const horizonte = somarDias(hoje, 30)
  const { desde, ate } = periodoNecessario(contas, inicioMes, horizonte > fimMes ? horizonte : fimMes)
  const inicio6 = somarMeses(inicioMes, -5)

  const lancamentos = useLancamentos(desde, ate)
  const faturasAPagar = useFaturasAPagar(desde, ate)
  const cartoes = useCartoes()
  // Até 24 meses à frente: as parcelas futuras também ocupam o limite do cartão
  const faturas = useFaturasPeriodo(somarMeses(inicioMes, -2), somarMeses(inicioMes, 24))
  const seisMeses = useTransacoesPeriodo(inicio6, fimMes)
  const trocas = useTrocasEmAberto()
  const emprestimos = useEmprestimos()
  const acertoPendente = useMemo(() => {
    const p = (emprestimos.data ?? []).filter((e) => e.status === "pendente" && e.falta > 0.005)
    return { n: p.length, falta: p.reduce((a, e) => a + e.falta, 0) }
  }, [emprestimos.data])
  // Análises (gastos, receitas, categorias, meses) sem as trocas/empréstimos
  const semTrocas = useMemo(() => seisMeses.data?.filter((t) => !t.troca), [seisMeses.data])
  const iphone = useTransacoesIphone()

  const [painelId, setPainelId] = useState<string | null>(null)
  const [aberto, setAberto] = useState<Transacao | null>(null)

  // Categoria mãe (Alimentação › Feira conta em Alimentação)
  const raizDe = useRaizesDeCategoria()
  const nomeRaiz = useCallback((t: Transacao) => raizDe(t.categoria_id)?.nome ?? t.categoria?.nome ?? "Sem categoria", [raizDe])
  // Subcategoria do registro (ou "Sem subcategoria" quando está direto na categoria)
  const nomeSub = useCallback(
    (t: Transacao) => {
      const raiz = raizDe(t.categoria_id)
      return raiz && t.categoria?.nome && raiz.nome !== t.categoria.nome ? t.categoria.nome : SEM_SUB
    },
    [raizDe],
  )

  const doMes = useMemo(
    () => (semTrocas ?? []).filter((t) => dataEfetiva(t) >= inicioMes && dataEfetiva(t) <= fimMes),
    [semTrocas, inicioMes, fimMes],
  )

  // ---------- Saldo e projeção ----------
  const indicadores = useMemo(() => {
    if (!lancamentos.data || !faturasAPagar.data) return null
    const movs = movimentosDe(lancamentos.data, faturasAPagar.data, contaPagadora(cartoes.data ?? [], contas))
    const dia = (d: string, opcoes?: { somenteConfirmados?: boolean }) => projetarContas(contas, movs, d, d, opcoes)[0]?.saldo ?? NaN
    const proximos = projetarContas(contas, movs, hoje, horizonte)
    const porConta = contas.map((c) => ({
      conta: c,
      saldo: projetarContas([c], movs, hoje, hoje, { somenteConfirmados: true })[0]?.saldo ?? NaN,
    }))
    const ancora = new Map(contas.map((c) => [c.id, c.data_saldo_inicial]))
    // O que falta acontecer até o fim do mês (previstos atrasados entram; antes da âncora, não)
    const restantes = movs.filter(
      (m) =>
        m.data <= fimMes &&
        m.data >= (ancora.get(m.contaId ?? "") ?? "") &&
        (m.data > hoje || m.previsto),
    )
    const menor = proximos.reduce((m, d) => (d.saldo < m.saldo ? d : m), proximos[0])
    // Primeiro dia (a partir de hoje) em que o saldo fica negativo
    const primeiroNegativo = proximos.find((d) => d.saldo < 0) ?? null
    const atrasados = lancamentos.data.filter((l) => l.status === "pendente" && l.data < hoje && l.data >= (ancora.get(l.conta_id ?? "") ?? ""))
    const vencendo = movs
      .filter((m) => m.previsto && m.data >= hoje && m.data <= somarDias(hoje, 15))
      .sort((a, b) => a.data.localeCompare(b.data))
    return {
      saldoHoje: dia(hoje, { somenteConfirmados: true }),
      saldoPrevistoHoje: dia(hoje),
      saldoFimMes: dia(fimMes),
      restantes,
      menor,
      primeiroNegativo,
      atrasados,
      vencendo,
      porConta,
    }
  }, [lancamentos.data, faturasAPagar.data, cartoes.data, contas, hoje, horizonte, fimMes])

  // ---------- Gastos do mês ----------
  const gastos = useMemo(() => {
    if (!semTrocas) return null
    const doGasto = doMes.filter((t) => gastoDe(t) !== 0)
    const total = soma(doGasto, gastoDe)
    const empresa = doGasto.filter((t) => ehEmpresa(t))
    const porCategoria = new Map<string, number>()
    for (const t of doGasto) {
      const nome = nomeRaiz(t)
      porCategoria.set(nome, (porCategoria.get(nome) ?? 0) + gastoDe(t))
    }
    // Todas as categorias com registro no mês (sem juntar em "Outras"), da maior para a menor
    const ordenadas = [...porCategoria.entries()].filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1])
    const topo = ordenadas.map(([nome, valor]) => ({ nome, valor }))
    const outras: [string, number][] = []
    return {
      itens: doGasto,
      total,
      noCartao: soma(doGasto.filter((t) => t.cartao_id), gastoDe),
      naConta: soma(doGasto.filter((t) => t.conta_id), gastoDe),
      estornos: soma(doGasto.filter((t) => t.natureza === "estorno"), (t) => t.valor),
      empresa,
      totalEmpresa: soma(empresa, gastoDe),
      categorias: topo,
      nomesOutras: new Set(outras.map(([n]) => n)),
      receitas: doMes.filter((t) => entradaDe(t) !== 0),
      totalReceitas: soma(doMes, entradaDe),
    }
  }, [semTrocas, doMes, nomeRaiz])

  // ---------- Últimos 6 meses ----------
  const meses = useMemo(() => {
    if (!semTrocas) return null
    const lista = Array.from({ length: 6 }, (_, i) => {
      const mes = somarMeses(inicio6, i)
      const fim = somarDias(somarMeses(mes, 1), -1)
      const itens = semTrocas.filter((t) => dataEfetiva(t) >= mes && dataEfetiva(t) <= fim)
      return {
        mes,
        rotulo: nomeMes(mes).slice(0, 3),
        entradas: Math.round(soma(itens, entradaDe) * 100) / 100,
        saidas: Math.max(0, Math.round(soma(itens, gastoDe) * 100) / 100),
        itens: itens.filter((t) => entradaDe(t) !== 0 || gastoDe(t) !== 0),
      }
    })
    // Meses antes do primeiro movimento (antes do app começar) não aparecem
    const primeiro = lista.findIndex((m) => m.itens.length > 0)
    return primeiro <= 0 ? lista : lista.slice(Math.min(primeiro, lista.length - 2))
  }, [semTrocas, inicio6])

  // ---------- iPhone ----------
  const resumoIphone = useMemo(() => {
    if (!iphone.data) return null
    const todos = iphone.data
    const noCartao = todos.filter((t) => t.cartao_id && t.natureza === "despesa")
    const pix = todos.filter((t) => t.conta_id && (t.natureza === "despesa" || t.natureza === "transferencia_saida"))
    const vendas = todos.filter((t) => t.conta_id && (t.natureza === "receita" || t.natureza === "transferencia_entrada"))
    const comprasCartao = compras(noCartao)
    const aPagar = noCartao.filter((t) => t.fatura?.status !== "paga")
    // Faturas ainda não pagas que têm iPhone, com o vencimento
    const porFatura = new Map<string, { faturaId: string; cartaoId: string; competencia: string; vencimento: string; valor: number; itens: Transacao[] }>()
    for (const t of aPagar) {
      if (!t.fatura) continue
      const f = porFatura.get(t.fatura.id) ?? {
        faturaId: t.fatura.id,
        cartaoId: t.cartao_id!,
        competencia: t.fatura.competencia,
        vencimento: t.fatura.data_vencimento,
        valor: 0,
        itens: [],
      }
      f.valor += t.valor
      f.itens.push(t)
      porFatura.set(t.fatura.id, f)
    }
    const porCartao = new Map<string, { cartaoId: string; compras: number; total: number; aPagar: number; itens: Transacao[] }>()
    for (const c of comprasCartao) {
      const id = c.principal.cartao_id!
      const g = porCartao.get(id) ?? { cartaoId: id, compras: 0, total: 0, aPagar: 0, itens: [] }
      g.compras++
      g.total += c.total
      g.itens.push(...c.parcelas)
      g.aPagar += c.parcelas.filter((p) => p.fatura?.status !== "paga").reduce((a, p) => a + p.valor, 0)
      porCartao.set(id, g)
    }
    const graf = Array.from({ length: 6 }, (_, i) => {
      const mes = somarMeses(inicio6, i)
      const fim = somarDias(somarMeses(mes, 1), -1)
      const no = (t: Transacao) => t.data >= mes && t.data <= fim
      return {
        mes,
        rotulo: nomeMes(mes).slice(0, 3),
        // compra no cartão conta pelo valor total, no mês da compra
        cartao: Math.round(comprasCartao.filter((c) => no(c.principal)).reduce((a, c) => a + c.total, 0) * 100) / 100,
        pix: Math.round(soma(pix.filter(no), (t) => t.valor) * 100) / 100,
      }
    }).filter((_, i, l) => l.slice(0, i + 1).some((x) => x.cartao || x.pix) || i >= l.length - 2)
    return {
      todos,
      noCartao,
      comprasCartao,
      totalCartao: comprasCartao.reduce((a, c) => a + c.total, 0),
      aPagar,
      totalAPagar: soma(aPagar, (t) => t.valor),
      pix,
      totalPix: soma(pix, (t) => t.valor),
      vendas,
      totalVendas: soma(vendas, (t) => t.valor),
      faturas: [...porFatura.values()].sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
      porCartao: [...porCartao.values()].sort((a, b) => b.total - a.total),
      graf,
    }
  }, [iphone.data, inicio6])

  const nomeCartao = (id: string) => cartoes.data?.find((c) => c.id === id)?.nome ?? "Cartão"
  const cartaoDe = (id: string) => cartoes.data?.find((c) => c.id === id)

  // ---------- Painéis "de onde vem este número" ----------
  const painel = useMemo((): ConteudoPainel | null => {
    if (!painelId) return null
    const [tipo, chave] = painelId.split("|")
    if (tipo === "saldo" && indicadores) {
      const confirmadosMes = (lancamentos.data ?? []).filter((t) => t.status === "pago" && t.data >= inicioMes && t.data <= hoje)
      return {
        titulo: "Saldo hoje",
        subtitulo: "Só o que já aconteceu nas contas",
        explicacao: (
          <>
            Saldo informado de cada conta (a âncora, em Configurações) mais tudo o que foi <strong>confirmado</strong> até hoje.
            Previstos não entram; com eles o saldo seria {formatarMoeda(indicadores.saldoPrevistoHoje)}.
          </>
        ),
        linhas: [
          ...indicadores.porConta.map(({ conta, saldo }) => ({ rotulo: conta.nome, valor: saldo })),
          { rotulo: "Total", valor: indicadores.saldoHoje, destaque: true },
        ],
        itens: confirmadosMes,
        vazio: "Nenhum movimento confirmado neste mês.",
      }
    }
    if (tipo === "fim" && indicadores) {
      const r = indicadores.restantes
      const ent = r.filter((m) => m.entrada).reduce((a, m) => a + m.valor, 0)
      const fat = r.filter((m) => m.tipo === "fatura")
      const sai = r.filter((m) => !m.entrada && m.tipo !== "fatura").reduce((a, m) => a + m.valor, 0)
      return {
        titulo: `Saldo no fim de ${nomeMes(hoje)}`,
        subtitulo: "Saldo de hoje + o que ainda vai acontecer",
        explicacao: (
          <>
            Parte do saldo confirmado de hoje e soma os previstos até {dataCurta(fimMes)} (inclusive os atrasados ainda não
            confirmados) e as faturas de cartão que vencem no mês.
          </>
        ),
        linhas: [
          { rotulo: "Saldo confirmado hoje", valor: indicadores.saldoHoje },
          { rotulo: "Entradas previstas", valor: ent, classe: "text-emerald-400" },
          { rotulo: "Saídas previstas", valor: -sai, classe: "text-rose-400" },
          ...fat.map((m) => ({
            rotulo: m.tipo === "fatura" ? `Fatura ${m.fatura.cartao_nome} · vence ${dataCurta(m.data)}` : "",
            valor: -m.valor,
            classe: "text-rose-400",
          })),
          { rotulo: "Saldo no fim do mês", valor: indicadores.saldoFimMes, destaque: true },
        ],
        itens: r.flatMap((m) => (m.tipo === "lancamento" ? [m.item] : [])),
        vazio: "Nenhum lançamento previsto até o fim do mês.",
      }
    }
    if (tipo === "gastos" && gastos) {
      return {
        titulo: `Gastos de ${nomeMes(hoje)}`,
        subtitulo: "Conta + cartão, menos estornos",
        explicacao: (
          <>
            Despesas lançadas nas contas e compras no cartão com data no mês (para o cartão vale a data de processamento).
            Pagamento de fatura e transferências entre suas contas não entram, para não contar duas vezes.
          </>
        ),
        linhas: [
          { rotulo: "Nas contas", valor: gastos.naConta },
          { rotulo: "No cartão", valor: gastos.noCartao + gastos.estornos },
          { rotulo: "Estornos", valor: -gastos.estornos, classe: "text-emerald-400" },
          { rotulo: "Total de gastos", valor: gastos.total, destaque: true },
        ],
        itens: gastos.itens,
      }
    }
    if (tipo === "receitas" && gastos) {
      return {
        titulo: `Receitas de ${nomeMes(hoje)}`,
        subtitulo: "Entradas nas contas no mês",
        explicacao: <>Receitas lançadas nas contas no mês. Transferências entre suas contas e estornos de cartão não entram.</>,
        linhas: [{ rotulo: "Total de receitas", valor: gastos.totalReceitas, destaque: true, classe: "text-emerald-400" }],
        itens: gastos.receitas,
        vazio: "Nenhuma receita neste mês.",
      }
    }
    if (tipo === "empresa" && gastos) {
      return {
        titulo: `Empresa em ${nomeMes(hoje)}`,
        subtitulo: "Gastos marcados como Empresa",
        explicacao: <>Mesma regra dos gastos do mês, só com o que está marcado como <strong>Empresa</strong> (pessoal fica de fora).</>,
        linhas: [{ rotulo: "Total empresa", valor: gastos.totalEmpresa, destaque: true }],
        itens: gastos.empresa,
        vazio: "Nada marcado como empresa neste mês.",
      }
    }
    if (tipo === "sub" && gastos) {
      // Uma subcategoria (ou "Sem subcategoria") dentro da categoria `chave`
      const sub = painelId.split("|")[2]
      const itens = gastos.itens.filter((t) => nomeRaiz(t) === chave && nomeSub(t) === sub)
      const total = soma(itens, gastoDe)
      return {
        titulo: sub === SEM_SUB ? `${chave} (sem subcategoria)` : `${chave} › ${sub}`,
        subtitulo: `Subcategoria · ${nomeMes(hoje)}`,
        linhas: [{ rotulo: "Total", valor: total, destaque: true }],
        itens,
      }
    }
    if (tipo === "cat" && gastos) {
      const itens = gastos.itens.filter((t) =>
        chave === "Outras" ? gastos.nomesOutras.has(nomeRaiz(t)) : nomeRaiz(t) === chave,
      )
      const total = soma(itens, gastoDe)
      // Subcategorias da categoria (todas com registro no mês), com %
      const porSub = new Map<string, number>()
      for (const t of itens) porSub.set(nomeSub(t), (porSub.get(nomeSub(t)) ?? 0) + gastoDe(t))
      const subs = [...porSub.entries()].filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]).map(([nome, valor]) => ({ nome, valor }))
      return {
        extra:
          subs.length > 1 || (subs.length === 1 && subs[0].nome !== SEM_SUB) ? (
            <div className="mb-4 rounded-xl border p-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Subcategorias de {chave}</p>
              <Suspense fallback={<Skeleton className="h-48" />}>
                <DonutCategorias dados={subs} total={total} onSelecionar={(n) => setPainelId(`sub|${chave}|${n}`)} />
              </Suspense>
            </div>
          ) : undefined,
        titulo: chave,
        subtitulo: `Categoria · ${nomeMes(hoje)}`,
        explicacao: (
          <>
            {formatarMoeda(total)} de {formatarMoeda(gastos.total)} gastos no mês (
            {gastos.total > 0 ? Math.round((total / gastos.total) * 100) : 0}%). Estornos da categoria já descontados.
          </>
        ),
        linhas: [{ rotulo: "Total da categoria", valor: total, destaque: true }],
        itens,
      }
    }
    if (tipo === "mes" && meses) {
      const m = meses.find((x) => x.mes === chave)
      if (!m) return null
      return {
        titulo: nomeCompetencia(m.mes),
        subtitulo: "Entradas e saídas do mês",
        explicacao: <>Entradas: receitas nas contas (sem transferências). Saídas: despesas nas contas e compras no cartão, menos estornos.</>,
        linhas: [
          { rotulo: "Entradas", valor: m.entradas, classe: "text-emerald-400" },
          { rotulo: "Saídas", valor: -m.saidas, classe: "text-rose-400" },
          { rotulo: "Resultado", valor: m.entradas - m.saidas, destaque: true },
        ],
        itens: m.itens,
      }
    }
    if (tipo === "iphone-cartao" && resumoIphone) {
      return {
        titulo: "iPhones no cartão",
        subtitulo: `${resumoIphone.comprasCartao.length} compra(s) · ${formatarMoeda(resumoIphone.totalCartao)}`,
        explicacao: (
          <>
            Compras no cartão com a etiqueta <strong>iPhone</strong>. Uma compra parcelada conta uma vez, pelo total. Ainda falta pagar{" "}
            {formatarMoeda(resumoIphone.totalAPagar)} em faturas não pagas.
          </>
        ),
        linhas: resumoIphone.porCartao.map((c) => ({ rotulo: `${nomeCartao(c.cartaoId)} (${c.compras})`, valor: c.total })),
        itens: resumoIphone.noCartao,
      }
    }
    if (tipo === "iphone-cartao-um" && resumoIphone) {
      const c = resumoIphone.porCartao.find((x) => x.cartaoId === chave)
      if (!c) return null
      return {
        titulo: `iPhone no ${nomeCartao(c.cartaoId)}`,
        subtitulo: `${c.compras} compra(s) · ${formatarMoeda(c.total)}`,
        linhas: [
          { rotulo: "Total comprado", valor: c.total },
          { rotulo: "Já pago (faturas pagas)", valor: c.total - c.aPagar },
          { rotulo: "A pagar", valor: c.aPagar, destaque: true },
        ],
        itens: c.itens,
      }
    }
    if (tipo === "iphone-fatura" && resumoIphone) {
      const f = resumoIphone.faturas.find((x) => x.faturaId === chave)
      if (!f) return null
      return {
        titulo: `iPhone na fatura ${nomeCartao(f.cartaoId)}`,
        subtitulo: `${nomeCompetencia(f.competencia)} · vence ${dataCurta(f.vencimento)}`,
        explicacao: (
          <>
            Esta fatura vence em <strong>{dataCurta(f.vencimento)}</strong> e tem {formatarMoeda(f.valor)} em compras de iPhone (parcelas do
            mês incluídas). <Link to={linkFatura(f.cartaoId, f.competencia)} className="underline underline-offset-4">Abrir a fatura</Link>
          </>
        ),
        linhas: [{ rotulo: "iPhone nesta fatura", valor: f.valor, destaque: true }],
        itens: f.itens,
      }
    }
    if (tipo === "iphone-pix" && resumoIphone) {
      return {
        titulo: "iPhone no Pix / conta",
        subtitulo: `${resumoIphone.pix.length} saída(s) · ${formatarMoeda(resumoIphone.totalPix)}`,
        explicacao: <>Saídas das contas (Pix, débito, transferência) com a etiqueta iPhone.</>,
        itens: resumoIphone.pix,
      }
    }
    if (tipo === "iphone-vendas" && resumoIphone) {
      return {
        titulo: "Recebido de iPhone",
        subtitulo: `${resumoIphone.vendas.length} entrada(s) · ${formatarMoeda(resumoIphone.totalVendas)}`,
        explicacao: <>Entradas nas contas com a etiqueta iPhone (vendas recebidas).</>,
        itens: resumoIphone.vendas,
      }
    }
    if (tipo === "iphone-mes" && resumoIphone) {
      const fim = somarDias(somarMeses(chave, 1), -1)
      const itens = resumoIphone.todos.filter(
        (t) => t.data >= chave && t.data <= fim && (t.natureza === "despesa" || t.natureza === "transferencia_saida"),
      )
      return { titulo: `iPhone em ${nomeCompetencia(chave)}`, subtitulo: "Compras do mês (cartão e Pix)", itens }
    }
    if (tipo === "atrasados" && indicadores) {
      return {
        titulo: "Previstos atrasados",
        subtitulo: "Data já passou e ainda não foram confirmados",
        explicacao: <>Abra cada um para confirmar (situação “pago”), mudar a data ou excluir.</>,
        itens: indicadores.atrasados,
      }
    }
    return null
  }, [painelId, indicadores, gastos, meses, resumoIphone, lancamentos.data, inicioMes, hoje, fimMes, cartoes.data, nomeSub])

  const carregando = !indicadores

  // Cada bloco da tela; a ordem, o tamanho e quais aparecem vêm da organização salva
  const blocos: Record<IdBloco, ReactNode> = {
    indicadores: (
      <>
      {/* Indicadores principais: tocar explica o número */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador
          titulo="Saldo hoje"
          icon={WalletIcon}
          valor={indicadores?.saldoHoje}
          carregando={carregando}
          detalhe={indicadores ? `com previstos: ${formatarMoeda(indicadores.saldoPrevistoHoje)}` : ""}
          onClick={() => setPainelId("saldo")}
        />
        <Indicador
          titulo={`Fim de ${nomeMes(hoje)}`}
          icon={CalendarClockIcon}
          valor={indicadores?.saldoFimMes}
          carregando={carregando}
          detalhe="saldo previsto"
          onClick={() => setPainelId("fim")}
        />
        {modo === "pessoal" ? (
          <Indicador
            titulo="Receitas do mês"
            icon={ArrowUpRightIcon}
            valor={gastos?.totalReceitas}
            carregando={!gastos}
            classeValor="text-emerald-400"
            detalhe={gastos ? `${gastos.receitas.length} entrada${gastos.receitas.length === 1 ? "" : "s"}` : ""}
            onClick={() => setPainelId("receitas")}
          />
        ) : (
          <Indicador
            titulo="Empresa no mês"
            icon={BriefcaseIcon}
            valor={gastos?.totalEmpresa}
            carregando={!gastos}
            classeValor="text-sky-400"
            detalhe="gastos de empresa e iPhone"
            onClick={() => setPainelId("empresa")}
          />
        )}
        <Indicador
          titulo="Gastos do mês"
          icon={ArrowDownRightIcon}
          valor={gastos?.total}
          carregando={!gastos}
          classeValor="text-rose-400"
          detalhe={gastos ? `${formatarMoeda(gastos.noCartao)} no cartão` : ""}
          onClick={() => setPainelId("gastos")}
        />
      </div>
      </>
    ),
    contas: (
      <>
      {indicadores && contas.length > 1 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {indicadores.porConta.map(({ conta: c, saldo }) => (
            <Link
              key={c.id}
              to="/extrato"
              onClick={() => salvarConta(c.id)}
              className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted/30 active:bg-muted/50"
            >
              <BancoLogo banco={c.banco} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.nome}</p>
                <p className="text-xs text-muted-foreground">
                  {c.entidade_padrao === "empresa" ? "uso profissional" : "uso pessoal"} · saldo hoje
                </p>
              </div>
              <span className="grid justify-items-end">
                <span className={cn("font-semibold whitespace-nowrap tabular-nums", saldo < 0 && "text-rose-400")}>
                  {Number.isNaN(saldo) ? "—" : formatarMoeda(saldo)}
                </span>
                <SeloBanco contaId={c.id} />
              </span>
              <SetaIcon className="size-4 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
      {/* Carteira (dinheiro em espécie): sempre aparece, mesmo zerada ou antes de existir */}
      {indicadores && !acharCarteira(todasContas) && (
        <button
          type="button"
          onClick={() => toast("Carteira (dinheiro)", { description: "Abra um Pix enviado e toque em “Virou dinheiro na carteira”: a conta é criada e o valor entra aqui." })}
          className="mt-2 flex w-full items-center gap-3 rounded-xl border border-dashed bg-card px-4 py-3 text-left"
        >
          <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
            <BanknoteIcon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Carteira (dinheiro)</span>
            <span className="block text-xs text-muted-foreground">dinheiro em espécie · saldo hoje</span>
          </span>
          <span className="font-semibold tabular-nums">{formatarMoeda(0)}</span>
        </button>
      )}
      </>
    ),
    alertas: (
      <>
      {/* Trocas/empréstimos que ainda não voltaram (ou não foram devolvidos) */}
      {trocas.data && trocas.data.abertas > 0 && (
        <button
          type="button"
          onClick={() => navigate("/extrato?filtro=trocas")}
          className="flex w-full items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-left text-sm text-sky-100"
        >
          <ArrowLeftRightIcon className="size-4 shrink-0 text-sky-300" />
          <span className="min-w-0 flex-1">
            Trocas em aberto ({trocas.data.abertas}):
            {trocas.data.aReceber > 0.005 && (
              <>
                {" "}
                a receber <strong className="tabular-nums">{formatarMoeda(trocas.data.aReceber)}</strong>
              </>
            )}
            {trocas.data.aReceber > 0.005 && trocas.data.aDevolver > 0.005 && " ·"}
            {trocas.data.aDevolver > 0.005 && (
              <>
                {" "}
                a devolver <strong className="tabular-nums">{formatarMoeda(trocas.data.aDevolver)}</strong>
              </>
            )}
          </span>
          <SetaIcon className="size-4 shrink-0 text-sky-300" />
        </button>
      )}
      {/* Acerto de contas: empréstimos pendentes (quem deve a quem) */}
      {acertoPendente.n > 0 && (
        <button
          type="button"
          onClick={() => navigate("/acerto")}
          className="flex w-full items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-left text-sm text-sky-100"
        >
          <HandCoinsIcon className="size-4 shrink-0 text-sky-300" />
          <span className="min-w-0 flex-1">
            Acerto de contas ({acertoPendente.n}): falta voltar <strong className="tabular-nums">{formatarMoeda(acertoPendente.falta)}</strong>
          </span>
          <SetaIcon className="size-4 shrink-0 text-sky-300" />
        </button>
      )}
      {/* Alertas */}
      {indicadores && (indicadores.atrasados.length > 0 || !!indicadores.primeiroNegativo) && (
        <div className="grid gap-2">
          {indicadores.primeiroNegativo && (
            <Alerta icon={TrendingDownIcon} cor="rose" onClick={() => navigate(`/projecao?dia=${indicadores.primeiroNegativo!.data}`)}>
              {/* Datas e valores levam direto ao dia na Projeção */}
              {indicadores.primeiroNegativo.data === hoje ? "O saldo já está negativo hoje" : (
                <>
                  O saldo fica negativo em{" "}
                  <LinkDia dia={indicadores.primeiroNegativo.data}>{dataLonga(indicadores.primeiroNegativo.data)}</LinkDia>
                </>
              )}{" "}
              (<LinkDia dia={indicadores.primeiroNegativo.data}>{formatarMoeda(indicadores.primeiroNegativo.saldo)}</LinkDia>)
              {indicadores.menor.data !== indicadores.primeiroNegativo.data && (
                <>
                  {" "}
                  e chega a <LinkDia dia={indicadores.menor.data}>{formatarMoeda(indicadores.menor.saldo)}</LinkDia> em{" "}
                  <LinkDia dia={indicadores.menor.data}>{dataCurta(indicadores.menor.data)}</LinkDia>
                </>
              )}
              . Toque para ver na projeção.
            </Alerta>
          )}
          {indicadores.atrasados.length > 0 && (
            <Alerta icon={AlertTriangleIcon} cor="amber" onClick={() => setPainelId("atrasados")}>
              {indicadores.atrasados.length} lançamento{indicadores.atrasados.length > 1 ? "s" : ""} previsto
              {indicadores.atrasados.length > 1 ? "s" : ""} com data passada (
              {formatarMoeda(indicadores.atrasados.reduce((a, l) => a + l.valor, 0))}). Toque para revisar.
            </Alerta>
          )}
        </div>
      )}
      </>
    ),
    meses: (
      <>
      {/* Entradas x saídas */}
      <Secao titulo="Entradas e saídas por mês" icon={TrendingUpIcon} acao={<span className="text-xs text-muted-foreground">toque num mês</span>}>
        {!meses ? (
          <Skeleton className="h-48" />
        ) : (
          <Suspense fallback={<Skeleton className="h-48" />}>
            <BarrasMeses dados={meses} onSelecionar={(m) => setPainelId(`mes|${m}`)} />
          </Suspense>
        )}
      </Secao>
      </>
    ),
    cartoes: (
      <>
        {/* Cartões: tocar abre a fatura do cartão */}
        <Secao titulo="Cartões" icon={CreditCardIcon} acao={<Link to="/faturas" className="text-xs text-muted-foreground hover:text-foreground">Ver faturas</Link>}>
          {cartoes.isLoading || faturas.isLoading ? (
            <Skeleton className="h-16" />
          ) : (cartoes.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum cartão cadastrado.</p>
          ) : (
            <div className="grid gap-2">
              {cartoes.data!.map((c) => (
                <ResumoCartao key={c.id} cartao={c} faturas={faturas.data ?? []} hoje={hoje} modo={modo} />
              ))}
            </div>
          )}
        </Secao>
      </>
    ),
    proximos: (
      <>
        {/* Próximos vencimentos (10 ou 15 dias, com páginas) */}
        <ProximosDias
          itens={indicadores?.vencendo ?? null}
          hoje={hoje}
          onAbrir={(m) => (m.tipo === "fatura" ? navigate(linkFatura(m.fatura.cartao_id, m.fatura.competencia)) : setAberto(m.item))}
        />
      </>
    ),
    categorias: (
      <>
      {/* Gastos por categoria */}
      <Secao titulo={`Gastos de ${nomeMes(hoje)} por categoria`} icon={PieChartIcon}>
        {!gastos ? (
          <Skeleton className="h-48" />
        ) : gastos.categorias.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
        ) : (
          <Suspense fallback={<Skeleton className="h-48" />}>
            <DonutCategorias dados={gastos.categorias} total={gastos.total} onSelecionar={(n) => setPainelId(`cat|${n}`)} />
          </Suspense>
        )}
      </Secao>
      </>
    ),
    iphone: (
      <>
      {/* iPhone (é da empresa: some no modo Pessoal) */}
      {modo !== "pessoal" && <Secao
        titulo="iPhone"
        icon={SmartphoneIcon}
        acao={<Link to="/empresa" className="text-xs text-muted-foreground hover:text-foreground">Gestão da empresa</Link>}
      >
        {!resumoIphone ? (
          <Skeleton className="h-40" />
        ) : resumoIphone.todos.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma transação com a etiqueta iPhone ainda. Marque compras e vendas com a etiqueta para vê-las aqui.
          </p>
        ) : (
          <div className="grid gap-4">
            <div className="grid grid-cols-3 gap-2">
              <Mini
                titulo="No cartão"
                valor={resumoIphone.totalCartao}
                detalhe={`${resumoIphone.comprasCartao.length} compra${resumoIphone.comprasCartao.length === 1 ? "" : "s"}`}
                onClick={() => setPainelId("iphone-cartao")}
              />
              <Mini
                titulo="Pix / conta"
                valor={resumoIphone.totalPix}
                detalhe={`${resumoIphone.pix.length} saída${resumoIphone.pix.length === 1 ? "" : "s"}`}
                onClick={() => setPainelId("iphone-pix")}
              />
              <Mini
                titulo="Recebido"
                valor={resumoIphone.totalVendas}
                detalhe={`${resumoIphone.vendas.length} entrada${resumoIphone.vendas.length === 1 ? "" : "s"}`}
                classe="text-emerald-400"
                onClick={() => setPainelId("iphone-vendas")}
              />
            </div>

            {resumoIphone.porCartao.length > 0 && (
              <div className="grid gap-1.5">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Por cartão</p>
                {resumoIphone.porCartao.map((c) => {
                  const max = resumoIphone.porCartao[0].total || 1
                  const cartao = cartaoDe(c.cartaoId)
                  return (
                    <button
                      key={c.cartaoId}
                      type="button"
                      onClick={() => setPainelId(`iphone-cartao-um|${c.cartaoId}`)}
                      className="grid gap-1.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/50 active:bg-muted"
                    >
                      <span className="flex items-center gap-2.5 text-sm">
                        <BancoLogo banco={cartao?.banco} tamanho="sm" className="size-7" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{cartao?.nome ?? "Cartão"}</span>
                          <span className="block text-xs text-muted-foreground">
                            {c.compras} compra{c.compras > 1 ? "s" : ""} · a pagar {formatarMoeda(c.aPagar)}
                          </span>
                        </span>
                        <span className="font-medium tabular-nums">{formatarMoeda(c.total)}</span>
                      </span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-[#d55181]" style={{ width: `${Math.max(2, (c.total / max) * 100)}%` }} />
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {resumoIphone.faturas.length > 0 && (
              <div className="grid gap-1.5">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Faturas a pagar com iPhone</p>
                <ul className="grid gap-1.5">
                  {resumoIphone.faturas.map((f) => {
                    const cartao = cartaoDe(f.cartaoId)
                    const dias = Math.round((Date.parse(f.vencimento) - Date.parse(hoje)) / 86400000)
                    return (
                      <li key={f.faturaId} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPainelId(`iphone-fatura|${f.faturaId}`)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/70"
                        >
                          <BancoLogo banco={cartao?.banco} tamanho="sm" className="size-7" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">
                              {cartao?.nome} · {nomeMes(f.competencia).slice(0, 3)}
                            </span>
                            <span className={cn("block text-xs", dias < 0 ? "text-rose-400" : dias <= 7 ? "text-amber-400" : "text-muted-foreground")}>
                              vence {dataCurta(f.vencimento)}
                              {dias < 0 ? ` · venceu há ${-dias} dia${dias === -1 ? "" : "s"}` : dias === 0 ? " · hoje" : ` · em ${dias} dia${dias === 1 ? "" : "s"}`}
                            </span>
                          </span>
                          <span className="shrink-0 font-medium tabular-nums">{formatarMoeda(f.valor)}</span>
                        </button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Abrir fatura"
                          className="text-muted-foreground"
                          onClick={() => navigate(linkFatura(f.cartaoId, f.competencia))}
                        >
                          <CreditCardIcon />
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            <div>
              <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Compras por mês</p>
              <Suspense fallback={<Skeleton className="h-40" />}>
                <BarrasIphone dados={resumoIphone.graf} onSelecionar={(m) => setPainelId(`iphone-mes|${m}`)} />
              </Suspense>
            </div>
          </div>
        )}
      </Secao>}
      </>
    ),
    recentes: (
      <>
      <MovimentosRecentes hoje={hoje} onAbrir={setAberto} />
      </>
    ),
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {/* Pendências: sempre no topo (não entra na organização) */}
      <FaixaPendencias itens={pendencias.lista} carregando={pendencias.carregando} />
      <LayoutInicio blocos={blocos} organizando={organizando} onConcluir={onConcluirOrganizar} />
      <PainelTransacoes conteudo={painel} onFechar={() => setPainelId(null)} />
      {aberto && <DetalheTransacao item={aberto} onFechar={() => setAberto(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------------------

function MovimentosRecentes({ hoje, onAbrir }: { hoje: string; onAbrir: (t: Transacao) => void }) {
  const config = useConfiguracoes()
  const salvarConfig = useSalvarConfiguracao()
  const padrao: OrigemRecentes = config.data?.origemRecentes ?? "conta"
  const [escolhida, setEscolhida] = useState<OrigemRecentes | null>(null)
  const origem = escolhida ?? padrao
  const [pagina, setPagina] = useState(0)
  const porPagina = 10
  const consulta = useMovimentosRecentes(hoje, pagina, porPagina, origem)
  const total = consulta.data?.total ?? 0
  const paginas = Math.max(1, Math.ceil(total / porPagina))

  return (
    <Secao titulo="Movimentações recentes" icon={HistoryIcon} acao={<span className="text-xs text-muted-foreground tabular-nums">{total} no total</span>}>
      {/* Conta | Cartão | Tudo; mudou do padrão → botão de salvar */}
      <div className="mb-2 flex items-center gap-1.5">
        <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg border p-0.5">
          {(
            [
              ["conta", "Conta"],
              ["cartao", "Cartão"],
              ["tudo", "Tudo"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setEscolhida(v)
                setPagina(0)
              }}
              className={cn("rounded-md py-1 text-xs font-medium text-muted-foreground", origem === v && "bg-accent text-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
        {origem !== padrao && (
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Salvar como padrão"
            title="Salvar como padrão"
            className="border-sky-500/50 text-sky-300"
            disabled={salvarConfig.isPending}
            onClick={() =>
              salvarConfig
                .mutateAsync({ chave: "movimentos_origem", valor: origem })
                .then(() => {
                  setEscolhida(null)
                  toast.success("Padrão salvo", { description: "As movimentações recentes vão abrir sempre assim." })
                })
                .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
            }
          >
            <SaveIcon />
          </Button>
        )}
      </div>
      {consulta.isLoading ? (
        <Skeleton className="h-64" />
      ) : (consulta.data?.itens.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma movimentação ainda.</p>
      ) : (
        <>
          <ul className={cn("-mx-2 grid max-h-[26rem] overflow-y-auto overscroll-contain", consulta.isFetching && "opacity-60")}>
            {consulta.data!.itens.map((t) => (
              <LinhaTransacao key={t.id} item={t} onAbrir={onAbrir} mostrarData acao={<BotaoIrParaFatura item={t} />} />
            ))}
          </ul>
          <Paginas pagina={pagina} paginas={paginas} onMudar={setPagina} />
        </>
      )}
    </Secao>
  )
}

/** Anteriores / página x de y / mais antigas */
function Paginas({ pagina, paginas, onMudar, rotulos = ["Anteriores", "Mais antigas"] }: { pagina: number; paginas: number; onMudar: (p: number) => void; rotulos?: [string, string] }) {
  if (paginas <= 1) return null
  return (
    <div className="mt-2 flex items-center justify-between border-t pt-2">
      <Button variant="ghost" size="sm" disabled={pagina === 0} onClick={() => onMudar(pagina - 1)}>
        <ChevronLeftIcon /> {rotulos[0]}
      </Button>
      <span className="text-xs text-muted-foreground tabular-nums">
        {pagina + 1} de {paginas}
      </span>
      <Button variant="ghost" size="sm" disabled={pagina >= paginas - 1} onClick={() => onMudar(pagina + 1)}>
        {rotulos[1]} <ChevronRightIcon />
      </Button>
    </div>
  )
}

/** Próximos vencimentos: 10 ou 15 dias, 8 por página */
function ProximosDias({ itens, hoje, onAbrir }: { itens: Movimento[] | null; hoje: string; onAbrir: (m: Movimento) => void }) {
  const [dias, setDias] = useState<10 | 15>(10)
  const [pagina, setPagina] = useState(0)
  const porPagina = 8
  const lista = (itens ?? []).filter((m) => m.data <= somarDias(hoje, dias))
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina))
  const pag = Math.min(pagina, paginas - 1)
  return (
    <Secao
      titulo={`Próximos ${dias} dias`}
      icon={CalendarClockIcon}
      acao={
        <div className="grid grid-cols-2 gap-0.5 rounded-lg border p-0.5">
          {([10, 15] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDias(d)
                setPagina(0)
              }}
              className={cn("rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground", dias === d && "bg-accent text-foreground")}
            >
              {d} dias
            </button>
          ))}
        </div>
      }
    >
      {!itens ? (
        <Skeleton className="h-24" />
      ) : lista.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada previsto para os próximos {dias} dias.</p>
      ) : (
        <>
          <ul className="grid min-w-0 grid-cols-1 gap-1.5">
            {lista.slice(pag * porPagina, (pag + 1) * porPagina).map((m) => (
              <ItemProximo key={m.tipo === "fatura" ? m.fatura.id : m.item.id} m={m} onClick={() => onAbrir(m)} />
            ))}
          </ul>
          <Paginas pagina={pag} paginas={paginas} onMudar={setPagina} rotulos={["Antes", "Depois"]} />
        </>
      )}
    </Secao>
  )
}

function Secao({ titulo, icon: Icon, acao, children }: { titulo: string; icon: LucideIcon; acao?: ReactNode; children: ReactNode }) {
  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Icon className="size-4 text-muted-foreground" /> {titulo}
        </CardTitle>
        {acao}
      </CardHeader>
      <CardContent className="min-w-0">{children}</CardContent>
    </Card>
  )
}

function Indicador({
  titulo,
  icon: Icon,
  valor,
  detalhe,
  carregando,
  classeValor,
  bloqueado,
  onClick,
}: {
  titulo: string
  icon: LucideIcon
  valor: number | undefined
  detalhe: string
  carregando: boolean
  classeValor?: string
  /** Fora do modo atual: aparece apagado e não abre */
  bloqueado?: boolean
  onClick: () => void
}) {
  if (bloqueado) {
    return (
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dashed px-3.5 py-3.5 opacity-50 select-none">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium text-muted-foreground">{titulo}</span>
          <Icon className="size-4 text-muted-foreground" />
        </span>
        <span className="text-[clamp(1rem,4.6vw,1.5rem)] font-semibold tracking-widest text-muted-foreground">••••</span>
        <span className="truncate text-xs text-muted-foreground">{detalhe}</span>
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={carregando}
      className="group grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card px-3.5 py-3.5 text-left shadow-xs transition-colors hover:bg-muted/30 active:bg-muted/50"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium text-muted-foreground">{titulo}</span>
        <Icon className="size-4 text-muted-foreground" />
      </span>
      {carregando ? (
        <Skeleton className="h-7 w-28" />
      ) : (
        <span
          className={cn(
            "truncate text-[clamp(1rem,4.6vw,1.5rem)] font-semibold tabular-nums",
            valor != null && valor < 0 ? "text-rose-400" : classeValor,
          )}
        >
          {formatarMoeda(valor)}
        </span>
      )}
      <span className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
        <span className="truncate">{detalhe}</span>
        <SetaIcon className="size-3.5 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  )
}

function Mini({
  titulo,
  valor,
  detalhe,
  classe,
  onClick,
}: {
  titulo: string
  valor: number
  detalhe: string
  classe?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors hover:bg-muted/40 active:bg-muted/60"
    >
      <span className="truncate text-[11px] text-muted-foreground">{titulo}</span>
      <span className={cn("truncate text-sm font-semibold tabular-nums", classe)}>{formatarMoeda(valor)}</span>
      <span className="truncate text-[11px] text-muted-foreground">{detalhe}</span>
    </button>
  )
}

/** Trecho do alerta que leva ao dia na Projeção. */
function LinkDia({ dia, children }: { dia: string; children: ReactNode }) {
  const navigate = useNavigate()
  return (
    <strong
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation()
        navigate(`/projecao?dia=${dia}`)
      }}
      className="cursor-pointer underline decoration-dotted underline-offset-2"
    >
      {children}
    </strong>
  )
}

function Alerta({
  icon: Icon,
  cor,
  children,
  onClick,
}: {
  icon: LucideIcon
  cor: "rose" | "amber"
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-start gap-2 rounded-xl px-4 py-3 text-left text-sm transition-opacity hover:opacity-90",
        cor === "rose" ? "bg-rose-500/10 text-rose-200" : "bg-amber-500/10 text-amber-200",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </button>
  )
}

function ItemProximo({ m, onClick }: { m: Movimento; onClick: () => void }) {
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onClick}
        className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/70"
      >
        <span className="min-w-0">
          <span className="flex min-w-0 items-center gap-1.5">
            {m.tipo === "fatura" && <CreditCardIcon className="size-3.5 shrink-0 text-orange-400" />}
            <span className="truncate">{m.tipo === "fatura" ? `Fatura ${m.fatura.cartao_nome}` : nomeDe(m.item)}</span>
          </span>
          <span className="block truncate text-xs text-muted-foreground tabular-nums">
            {dataCurta(m.data)}
            {m.tipo === "lancamento" && ehIphone(m.item) && <span className="text-fuchsia-400"> · iPhone</span>}
          </span>
        </span>
        <span className={cn("text-right whitespace-nowrap tabular-nums", m.entrada ? "text-emerald-400" : "text-rose-400")}>
          {m.entrada ? "+" : "−"} {formatarMoeda(m.valor)}
        </span>
      </button>
    </li>
  )
}

function ResumoCartao({
  cartao,
  faturas,
  hoje,
  modo,
}: {
  cartao: Cartao
  faturas: FaturaResumo[]
  hoje: string
  modo: Modo
}) {
  const competenciaAberta = competenciaDaData(hoje, cartao.dia_fechamento)
  const doCartao = faturas.filter((f) => f.cartao_id === cartao.id)
  const aberta = doCartao.find((f) => f.competencia === competenciaAberta)
  // Fatura fechada ainda não paga (vence antes da aberta)
  const aPagar = doCartao.find(
    (f) => f.competencia < competenciaAberta && !faturaQuitada(f) && restanteNoModo(f, modo) > 0.005,
  )
  const { vencimento } = datasDaFatura(competenciaAberta, cartao.dia_fechamento, cartao.dia_vencimento)
  const emAberto = doCartao.filter((f) => !faturaQuitada(f)).reduce((a, f) => a + restanteNoModo(f, modo), 0)
  const uso = cartao.limite ? Math.min(100, (emAberto / cartao.limite) * 100) : null

  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <Link to={linkFatura(cartao.id, competenciaAberta)} className="-m-1 flex items-center gap-3 rounded-md p-1 hover:bg-muted/40">
        <BancoLogo banco={cartao.banco} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{cartao.nome}</p>
          <p className="text-xs text-muted-foreground">fatura aberta · vence {dataCurta(aberta?.data_vencimento ?? vencimento)}</p>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">{formatarMoeda(aberta ? totalNoModo(aberta, modo) : 0)}</span>
        <SetaIcon className="size-4 shrink-0 text-muted-foreground" />
      </Link>
      {aPagar && (
        <Link to={linkFatura(cartao.id, aPagar.competencia)} className="text-xs text-amber-400 underline-offset-4 hover:underline">
          Fatura de {nomeMes(aPagar.competencia)} fechada: {formatarMoeda(restanteNoModo(aPagar, modo))} a pagar até{" "}
          {dataCurta(aPagar.data_vencimento)}
        </Link>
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
            {modo !== "tudo" && ` (parte ${modo === "pessoal" ? "pessoal" : "da empresa"})`}
          </p>
        </div>
      )}
    </div>
  )
}

/** Conferência com o banco no cartão da conta: "bate" ou a diferença (toque abre a conferência). */
function SeloBanco({ contaId }: { contaId: string }) {
  const navigate = useNavigate()
  const { contas } = useConferencia()
  const item = contas?.find((i) => i.conta.id === contaId)
  const dif = item ? diferenca(item) : null
  if (dif === null) return null
  const bate = Math.abs(dif) < 0.005
  return (
    <span
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        navigate("/conferencia")
      }}
      className={cn("text-[11px] whitespace-nowrap tabular-nums", bate ? "text-emerald-400" : "text-amber-300")}
    >
      {bate ? "✓ bate com o banco" : `banco ${dif > 0 ? "+" : "−"}${formatarMoeda(Math.abs(dif))}`}
    </span>
  )
}

/** Liga/desliga a adição rápida abrindo junto com o app (lembra se era conta ou cartão). */
function ChaveAbrirRapida() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const cfg = config.data?.adicaoRapida
  const ligado = !!cfg && cfg.abrir !== "nao"
  const mudar = (v: boolean) => {
    if (!cfg) return
    let anterior: "conta" | "cartao" = "conta"
    try {
      anterior = (localStorage.getItem("mymoney:abrir-rapida-modo") as "conta" | "cartao" | null) ?? "conta"
      if (cfg.abrir !== "nao") localStorage.setItem("mymoney:abrir-rapida-modo", cfg.abrir)
    } catch {
      /* sem armazenamento local */
    }
    salvar
      .mutateAsync({ chave: "adicao_rapida", valor: { ...cfg, abrir: v ? anterior : "nao" } })
      .then(() => toast.success(v ? "A adição rápida vai abrir junto com o app" : "O app abre direto no Início"))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: (e as Error).message }))
  }
  return (
    <label
      className="flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[11px] leading-tight text-muted-foreground"
      title="Abrir a adição rápida junto com o app"
    >
      <span className="text-right">
        Abrir
        <br />
        com o app
      </span>
      <Switch checked={ligado} disabled={!cfg || salvar.isPending} onCheckedChange={mudar} aria-label="Abrir a adição rápida junto com o app" />
    </label>
  )
}
