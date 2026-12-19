// Painel do Brick: faturamento, lucro, quantidade vendida, investimento, estoque e meta do período.
// O período é um mês (o atual por padrão), vários meses ou todos. A meta é comparada com o LUCRO
// (aparelhos + adicionais), como no Brick original.
import { useMemo, useState, type ReactNode } from "react"
import { BoxIcon, ChevronRightIcon, CircleDollarSignIcon, PackageIcon, PencilIcon, TargetIcon, Trash2Icon, TrendingUpIcon, TrophyIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { emEstoque, excluirMeta, salvarMeta, totaisDaVenda, useInvalidarBrick, useMetas, useVendasAvulsas, type ProdutoCompleto, type VendaAvulsa } from "@/lib/api-brick"
import { useCustosAdicionais } from "@/lib/api-custos-adicionais"
import { usePrejuizos, type Prejuizo } from "@/lib/api-prejuizos"
import { hojeISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { perdasDe, somarPerdas } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"
import { LayoutBlocos, bloco, type SpecLayout } from "@/pages/inicio/Layout"

import { FiltroPeriodo, descricaoDoPeriodo, noPeriodo, periodoAtual, type Periodo } from "./FiltroPeriodo"
import { ResultadoReal } from "./ResultadoReal"
import { CartoesCapital } from "./CapitalBrick"
import { DetalheCard, type QualCard } from "./DetalheCard"
import { menos } from "./PerdasBrick"
import { SaldoCompras } from "./SaldoCompras"

const nomeMesCurto = (mes: string) =>
  new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")

/** 12.345 → "12k"; 1.250 → "1,3k" (para caber em cima das barras) */
function compacto(v: number) {
  const a = Math.abs(v)
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(".", ",")}M`
  if (a >= 1000) return `${(v / 1000).toFixed(a >= 10_000 ? 0 : 1).replace(".", ",")}k`
  return String(Math.round(v))
}

/** Números de um período (vendas pela data da venda, compras pela data da compra) */
export type Extras = { avulsas: VendaAvulsa[]; prejuizos: Prejuizo[] }
export function numerosDoPeriodo(produtos: ProdutoCompleto[], periodo: Periodo, extras: Extras = { avulsas: [], prejuizos: [] }) {
  const avulsas = extras.avulsas.filter((v) => noPeriodo(periodo, v.data))
  const prejuizos = extras.prejuizos.filter((p) => noPeriodo(periodo, p.data))
  const avFat = avulsas.reduce((a, v) => a + v.preco_venda_unitario * v.quantidade, 0)
  const avLucro = avulsas.reduce((a, v) => a + v.lucro_unitario * v.quantidade, 0)
  const prejuizo = prejuizos.reduce((a, p) => a + p.valor, 0)
  const vendidos = produtos.filter((p) => p.status === "vendido" && noPeriodo(periodo, p.data_venda))
  const t = vendidos.map(totaisDaVenda)
  const soma = (f: (x: ReturnType<typeof totaisDaVenda>) => number) => t.reduce((a, x) => a + f(x), 0)
  const comprados = produtos.filter((p) => noPeriodo(periodo, p.dtcompra))
  return {
    qtdAparelhos: vendidos.length,
    qtdAdicionais: soma((x) => x.qtdAdic) + avulsas.reduce((a, v) => a + v.quantidade, 0),
    faturamentoAparelhos: soma((x) => x.valorAparelho),
    faturamentoAdicionais: soma((x) => x.valorAdic) + avFat,
    faturamento: soma((x) => x.valorTotal) + avFat,
    lucroAparelhos: soma((x) => x.lucroAparelho),
    lucroAdicionais: soma((x) => x.lucroAdic) + avLucro,
    lucroBruto: soma((x) => x.lucroTotal) + avLucro,
    prejuizo,
    /** Lucro já descontado dos prejuízos (é o que conta para a meta) */
    lucro: soma((x) => x.lucroTotal) + avLucro - prejuizo,
    qtdComprados: comprados.length,
    investido: comprados.reduce((a, p) => a + (p.custo_total ?? 0), 0),
    // Registros por trás dos números (para o detalhe de cada card)
    listaVendidos: vendidos,
    listaAvulsas: avulsas,
    listaPrejuizos: prejuizos,
    listaComprados: comprados,
  }
}
const numerosDoMes = (produtos: ProdutoCompleto[], mes: string, extras?: Extras) => numerosDoPeriodo(produtos, { modo: "um", meses: [mes] }, extras)

/** Meses mostrados no gráfico: do primeiro ao último do período (no mínimo 6, até 36) */
function mesesDoGrafico(periodo: Periodo, produtos: ProdutoCompleto[]) {
  const atual = primeiroDiaDoMes(hojeISO())
  let fim = atual
  let inicio = somarMeses(atual, -5)
  if (periodo.modo === "todos") {
    const datas = produtos.flatMap((p) => [p.dtcompra, p.status === "vendido" ? p.data_venda : null]).filter((d): d is string => !!d)
    const primeiro = datas.reduce((a, d) => (d < a ? d : a), atual)
    inicio = primeiroDiaDoMes(primeiro)
  } else {
    const ordenados = [...periodo.meses].sort()
    fim = ordenados.at(-1)!
    inicio = ordenados[0] < somarMeses(fim, -5) ? ordenados[0] : somarMeses(fim, -5)
  }
  if (inicio < somarMeses(fim, -35)) inicio = somarMeses(fim, -35)
  const meses: string[] = []
  for (let m = primeiroDiaDoMes(inicio); m <= fim; m = somarMeses(m, 1)) meses.push(m)
  return meses
}

function Indicador({ titulo, valor, linhas, icon: Icon, classe, destaque, onClick }: { titulo: string; valor: string; linhas: string[]; icon: LucideIcon; classe?: string; /** Faixa com toque próprio (ex.: custos e prejuízos) */ destaque?: ReactNode; onClick?: () => void }) {
  return (
    <Card
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => onClick && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className={cn("min-w-0 gap-1 px-3 py-3 sm:px-4", onClick && "cursor-pointer transition-colors hover:bg-muted/40 active:scale-[0.99]")}
    >
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">{titulo}</span> <Icon className="size-4 shrink-0" />
      </p>
      <p className={cn("truncate text-base font-semibold tracking-tight tabular-nums sm:text-lg", classe)}>{valor}</p>
      {linhas.map((l) => (
        <p key={l} className="text-[11px] leading-snug break-words text-muted-foreground">
          {l}
        </p>
      ))}
      {destaque}
      {onClick && <p className="text-[10px] text-primary/80">Toque para ver os registros</p>}
    </Card>
  )
}

/** Blocos do painel que dá para reorganizar (como na tela de Início) */
export const SPEC_BRICK: SpecLayout = {
  chave: "layout_brick",
  campo: "layoutBrick",
  local: "mymoney:layout-brick",
  nomes: {
    capital: "Capital em Brick",
    voltando: "Voltando do fornecedor",
    saldo: "Saldo para compras",
    meta: "Meta de lucro e lucro real",
    faturamento: "Faturamento",
    lucro: "Lucro",
    vendidos: "Vendidos",
    investido: "Investido",
    estoque: "Estoque agora",
    grafico: "Gráfico dos meses",
  },
  padrao: [
    bloco("capital"),
    bloco("voltando"),
    bloco("saldo"),
    bloco("meta"),
    bloco("faturamento", "metade"),
    bloco("lucro", "metade"),
    bloco("vendidos", "metade"),
    bloco("investido", "metade"),
    bloco("estoque"),
    bloco("grafico"),
  ],
}

export function PainelBrick({ produtos, organizando = false, onConcluirOrganizar, onAbrirDevolucoes, onEditarProduto, onEditarVenda }: { produtos: ProdutoCompleto[]; organizando?: boolean; onConcluirOrganizar?: () => void; onAbrirDevolucoes?: () => void; onEditarProduto?: (p: ProdutoCompleto) => void; onEditarVenda?: (p: ProdutoCompleto) => void }) {
  const [periodo, setPeriodo] = useState<Periodo>(periodoAtual)
  const metas = useMetas()
  const [editandoMeta, setEditandoMeta] = useState(false)
  const [listaMetas, setListaMetas] = useState(false)
  // Card aberto (detalhe com os registros por trás do número)
  const [detalhe, setDetalhe] = useState<QualCard | null>(null)
  const avulsas = useVendasAvulsas()
  const prejuizos = usePrejuizos()
  const extras = useMemo<Extras>(() => ({ avulsas: avulsas.data ?? [], prejuizos: prejuizos.data ?? [] }), [avulsas.data, prejuizos.data])
  const m = useMemo(() => numerosDoPeriodo(produtos, periodo, extras), [produtos, periodo, extras])
  const custos = useCustosAdicionais()
  const perdas = useMemo(() => perdasDe(m.listaVendidos, custos.data, m.listaPrejuizos), [m, custos.data])
  const somaPerdas = somarPerdas(perdas)
  const estoque = useMemo(() => {
    const e = produtos.filter((p) => emEstoque(p.status))
    const custo = e.reduce((a, p) => a + (p.custo_total ?? 0), 0)
    const previsto = e.reduce((a, p) => a + (p.preco_venda ?? 0), 0)
    return { qtd: e.length, custo, previsto, lucroEstimado: previsto - custo }
  }, [produtos])
  const umMes = periodo.modo === "um" ? periodo.meses[0] : null
  const metasDoPeriodo = (metas.data ?? []).filter((x) => noPeriodo(periodo, x.data))
  const metaMes = umMes ? metasDoPeriodo[0] : undefined
  const totalMeta = metasDoPeriodo.reduce((a, x) => a + x.meta, 0)
  const temMeta = totalMeta > 0
  const pct = temMeta ? Math.round((m.lucro / totalMeta) * 100) : 0
  /** O lucro que teria sido sem os custos extras e os prejuízos */
  const lucroSemPerdas = m.lucro + somaPerdas.total
  const batida = temMeta && m.lucro >= totalMeta
  const mesesGrafico = useMemo(() => mesesDoGrafico(periodo, produtos), [periodo, produtos])
  const grafico = useMemo(
    () =>
      mesesGrafico.map((x) => ({
        mes: x,
        ...numerosDoMes(produtos, x, extras),
        meta: metas.data?.find((mm) => mm.data.slice(0, 7) === x.slice(0, 7))?.meta ?? 0,
      })),
    [produtos, mesesGrafico, metas.data, extras],
  )
  const maior = Math.max(1, ...grafico.map((s) => Math.max(s.faturamento, s.meta)))
  const rotuloPeriodo = periodo.modo === "um" ? "mês" : "período"

  const blocos: Record<string, ReactNode> = {
    capital: <CartoesCapital produtos={produtos} qual="capital" onAbrirProduto={onEditarProduto} onAbrirVenda={onEditarVenda} />,
    voltando: <CartoesCapital produtos={produtos} qual="voltando" onAbrirDevolucoes={onAbrirDevolucoes} />,
    saldo: <SaldoCompras />,
    // Meta (comparada com o lucro); em vários meses, a soma das metas
    meta: (
      <Card className={cn("min-w-0 gap-2 px-4 py-3", batida ? "meta-batida" : temMeta && "meta-destaque")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {batida ? <TrophyIcon className="size-4 text-emerald-400" /> : <TargetIcon className={cn("size-4", temMeta ? "text-violet-300" : "text-muted-foreground")} />} Meta de lucro {umMes ? "do mês" : "do período"}
            {batida && <span className="rounded-full border border-emerald-400/40 bg-emerald-400/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">Meta batida</span>}
          </p>
          <div className="flex gap-1">
            {umMes && (
              <Button variant="ghost" size="sm" className="h-7" onClick={() => setEditandoMeta(true)}>
                <PencilIcon /> {metaMes ? "Alterar" : "Definir"}
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-7" onClick={() => setListaMetas(true)}>
              Metas
            </Button>
          </div>
        </div>
        {temMeta ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className={cn("font-semibold tracking-tight tabular-nums", batida ? "text-2xl text-emerald-300" : "text-xl")}>
                {formatarMoeda(m.lucro)} <span className="text-sm font-normal text-muted-foreground">de {formatarMoeda(totalMeta)}</span>
              </p>
              <span className={cn("font-semibold tabular-nums", batida ? "text-base text-emerald-300" : "text-sm text-violet-300")}>{pct}%</span>
            </div>
            {/* Barra com um brilho que passa sem parar; batida, o preenchimento vira um degradê em movimento */}
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={cn("meta-barra h-full rounded-full transition-[width] duration-700", batida ? "meta-barra-batida" : "meta-barra-andando")} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">
              {batida ? (
                <span className="font-medium text-emerald-300">{m.lucro - totalMeta > 0.005 ? `${formatarMoeda(m.lucro - totalMeta)} acima da meta.` : "Meta batida em cheio."}</span>
              ) : (
                `Faltam ${formatarMoeda(totalMeta - m.lucro)}.`
              )}{" "}
              Conta o lucro dos aparelhos e dos adicionais (como no Brick)
              {umMes ? "." : `; soma das metas de ${metasDoPeriodo.length} mês(es).`}
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Sem meta {umMes ? "para este mês" : "neste período"}.</p>
        )}
        {/* Quanto teria sido sem as perdas: toque mostra as vendas e o que tirou do lucro */}
        {perdas.length > 0 && (
          <button
            type="button"
            onClick={() => setDetalhe("semPerdas")}
            className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-left transition-colors hover:bg-sky-500/20 active:bg-sky-500/20"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-sky-200">Sem prejuízos e custos adicionais, seria</span>
              <span className="block text-base font-semibold tracking-tight tabular-nums">
                {formatarMoeda(lucroSemPerdas)}
                {temMeta && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{Math.round((lucroSemPerdas / totalMeta) * 100)}% da meta</span>}
              </span>
              <span className="block text-[11px] text-muted-foreground">
                Saíram <span className="text-rose-300 tabular-nums">{formatarMoeda(somaPerdas.total)}</span> · toque para ver as vendas e o que descontou
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}
        {/* Lucro real no mesmo cartão: é a mesma leitura (lucro do período), já com as perdas */}
        <ResultadoReal embutido periodo={periodo} lucroBruto={m.lucroBruto} prejuizo={m.prejuizo} perdas={perdas} produtos={produtos} />
      </Card>
    ),
    faturamento: (
      <Indicador
          titulo="Faturamento"
          valor={formatarMoeda(m.faturamento)}
          icon={CircleDollarSignIcon}
          linhas={[`Aparelhos ${formatarMoeda(m.faturamentoAparelhos)}`, `Adicionais ${formatarMoeda(m.faturamentoAdicionais)}`]}
          onClick={() => setDetalhe("faturamento")}
        />
    ),
    lucro: (
      <Indicador
          titulo="Lucro"
          valor={formatarMoeda(m.lucro)}
          icon={TrendingUpIcon}
          classe={m.lucro > 0 ? "text-emerald-400" : undefined}
          linhas={[`Aparelhos ${formatarMoeda(m.lucroAparelhos)}`, `Adicionais ${formatarMoeda(m.lucroAdicionais)}`]}
          destaque={
            perdas.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setDetalhe("perdas")
                }}
                onKeyDown={(e) => e.stopPropagation()}
                className="my-0.5 grid gap-0.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-left text-[11px] leading-snug transition-colors hover:bg-rose-500/20"
              >
                {somaPerdas.custos !== 0 && (
                  <span className="flex flex-wrap justify-between gap-x-2 text-orange-200">
                    <span>Custos extras</span>
                    <span className="font-semibold tabular-nums">{menos(somaPerdas.custos)}</span>
                  </span>
                )}
                {somaPerdas.prejuizo > 0 && (
                  <span className="flex flex-wrap justify-between gap-x-2 text-rose-300">
                    <span>Prejuízos</span>
                    <span className="font-semibold tabular-nums">{menos(somaPerdas.prejuizo)}</span>
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">Já descontados · ver</span>
              </button>
            )
          }
          onClick={() => setDetalhe("lucro")}
        />
    ),
    vendidos: (
      <Indicador
          titulo={`Vendidos no ${rotuloPeriodo}`}
          valor={`${m.qtdAparelhos} aparelho${m.qtdAparelhos === 1 ? "" : "s"}`}
          icon={PackageIcon}
          linhas={[`${m.qtdAdicionais} adicional(is)`, m.faturamento > 0 ? `Margem ${((m.lucro / m.faturamento) * 100).toFixed(1)}%` : "—"]}
          onClick={() => setDetalhe("vendidos")}
        />
    ),
    investido: (
      <Indicador
          titulo={`Investido no ${rotuloPeriodo}`}
          valor={formatarMoeda(m.investido)}
          icon={BoxIcon}
          linhas={[`Custo total de ${m.qtdComprados} comprado(s) em ${descricaoDoPeriodo(periodo)}`, "Inclui custos adicionais e devolvidos"]}
          onClick={() => setDetalhe("investido")}
        />
    ),
    estoque: (
      <Card
        role="button"
        tabIndex={0}
        onClick={() => setDetalhe("estoque")}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setDetalhe("estoque"))}
        className="min-w-0 cursor-pointer gap-1.5 px-3.5 py-3 transition-colors hover:bg-muted/40 sm:px-4"
      >
        <p className="flex items-center justify-between gap-2 text-sm font-medium">
          Estoque agora <span className="text-[10px] font-normal text-primary/80">Toque para ver</span>
        </p>
        <p className="text-xs text-muted-foreground">Disponíveis, reservados e em consignação ({estoque.qtd} aparelho{estoque.qtd === 1 ? "" : "s"}). Devolvidos e vendidos ficam fora.</p>
        <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">A custo</span>
            <span className="block truncate font-medium tabular-nums">{formatarMoeda(estoque.custo)}</span>
          </div>
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">Preço previsto</span>
            <span className="block truncate font-medium tabular-nums">{formatarMoeda(estoque.previsto)}</span>
          </div>
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">Lucro estimado</span>
            <span className="block truncate font-medium text-emerald-400 tabular-nums">{formatarMoeda(estoque.lucroEstimado)}</span>
          </div>
        </div>
      </Card>
    ),
    // Faturamento (barra), lucro (parte verde) e meta (traço), com os valores; só mostra, não filtra
    grafico: (
      <Card className="gap-2 px-4 py-3">
        <p className="text-sm font-medium">{mesesGrafico.length > 6 ? `${mesesGrafico.length} meses` : "Últimos 6 meses"}</p>
        <div className="overflow-x-auto pb-1">
          <div className={cn("flex h-48 items-end gap-2", mesesGrafico.length > 6 && "w-max")}>
            {grafico.map((s, i) => {
              const alvura = (s.faturamento / maior) * 85
              const dentro = noPeriodo(periodo, s.mes)
              return (
                <div key={s.mes} className={cn("flex h-full flex-1 flex-col items-center justify-end gap-1", mesesGrafico.length > 6 ? "w-14" : "min-w-0")}>
                  <div className="relative flex w-full flex-1 items-end">
                    {s.faturamento > 0 && (
                      <span className="absolute inset-x-0 z-10 text-center text-[10px] leading-none font-medium tabular-nums" style={{ bottom: `calc(${alvura}% + 3px)` }} title={`Faturamento ${formatarMoeda(s.faturamento)}`}>
                        {compacto(s.faturamento)}
                      </span>
                    )}
                    <div className={cn("relative w-full rounded-t-md bg-muted", dentro && "ring-1 ring-primary")} style={{ height: `${alvura}%` }}>
                      <div className="absolute inset-x-0 bottom-0 rounded-t-md bg-emerald-500/70" style={{ height: s.faturamento > 0 ? `${Math.max(0, Math.min(100, (s.lucro / s.faturamento) * 100))}%` : 0 }} />
                    </div>
                    {s.meta > 0 && <div className="absolute inset-x-0 border-t-2 border-dashed border-amber-300" style={{ bottom: `${(s.meta / maior) * 85}%` }} />}
                  </div>
                  <span className={cn("text-[10px] text-muted-foreground", dentro && "font-semibold text-foreground")}>
                    {nomeMesCurto(s.mes)}
                    {(i === 0 || s.mes.slice(5, 7) === "01") && <span className="opacity-70"> {s.mes.slice(2, 4)}</span>}
                  </span>
                  <span className={cn("text-[10px] leading-none tabular-nums", s.lucro < 0 ? "text-rose-400" : s.lucro > 0 ? "text-emerald-400" : "text-muted-foreground")} title={`Lucro ${formatarMoeda(s.lucro)}`}>
                    {s.faturamento > 0 || s.lucro !== 0 ? compacto(s.lucro) : "–"}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">Barra e número em cima: faturamento · verde e número embaixo: lucro · traço: meta. Meses do período escolhido ficam destacados.</p>
      </Card>
    ),
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <FiltroPeriodo periodo={periodo} onChange={setPeriodo} />
      <LayoutBlocos spec={SPEC_BRICK} blocos={blocos} organizando={organizando} onConcluir={() => onConcluirOrganizar?.()} />
      <DetalheCard
        qual={detalhe}
        periodo={descricaoDoPeriodo(periodo)}
        vendidos={m.listaVendidos}
        avulsas={m.listaAvulsas}
        perdas={perdas}
        produtos={produtos}
        comprados={m.listaComprados}
        estoque={produtos.filter((p) => emEstoque(p.status))}
        onFechar={() => setDetalhe(null)}
        onAbrirProduto={
          onEditarProduto &&
          ((p) => {
            setDetalhe(null)
            onEditarProduto(p)
          })
        }
        onAbrirVenda={
          onEditarVenda &&
          ((p) => {
            setDetalhe(null)
            onEditarVenda(p)
          })
        }
      />

      <MetaDialog aberto={editandoMeta} mes={umMes ?? primeiroDiaDoMes(hojeISO())} valorAtual={metaMes?.meta ?? null} onFechar={() => setEditandoMeta(false)} />
      <ListaMetasDialog aberto={listaMetas} onFechar={() => setListaMetas(false)} />
    </div>
  )
}

function MetaDialog({ aberto, mes, valorAtual, onFechar }: { aberto: boolean; mes: string; valorAtual: number | null; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{aberto && <FormMeta mesInicial={mes} valorAtual={valorAtual} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormMeta({ mesInicial, valorAtual, onFechar }: { mesInicial: string; valorAtual: number | null; onFechar: () => void }) {
  const invalidar = useInvalidarBrick()
  const [mes, setMes] = useState(mesInicial.slice(0, 7))
  const [valor, setValor] = useState<number | null>(valorAtual)
  const [salvando, setSalvando] = useState(false)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Meta do mês</DialogTitle>
        <DialogDescription>Uma meta por mês. Ela é comparada com o lucro (aparelhos + adicionais). Salvar outra no mesmo mês substitui.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="meta-mes">Mês</Label>
          <Input id="meta-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meta-valor">Valor da meta</Label>
          <MoneyInput id="meta-valor" value={valor} onValueChange={setValor} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={!valor || valor <= 0 || !mes || salvando}
          onClick={() => {
            setSalvando(true)
            void salvarMeta(mes, valor!)
              .then(() => invalidar())
              .then(() => {
                toast.success("Meta salva")
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Salvar
        </Button>
      </DialogFooter>
    </>
  )
}

function ListaMetasDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const metas = useMetas()
  const invalidar = useInvalidarBrick()
  const [editando, setEditando] = useState<{ mes: string; valor: number } | null>(null)
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Metas</DialogTitle>
          <DialogDescription>Meta de lucro de cada mês.</DialogDescription>
        </DialogHeader>
        {(metas.data?.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma meta cadastrada.</p>
        ) : (
          <ul className="grid gap-1">
            {metas.data!.map((mt) => (
              <li key={mt.id} className="flex items-center gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
                <span className="flex-1">
                  {mt.data.slice(5, 7)}/{mt.data.slice(0, 4)}
                </span>
                <span className="tabular-nums">{formatarMoeda(mt.meta)}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Editar meta" onClick={() => setEditando({ mes: mt.data, valor: mt.meta })}>
                  <PencilIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Excluir meta"
                  onClick={async () => {
                    if (!(await perguntar({ titulo: "Excluir esta meta?", descricao: `${mt.data.slice(5, 7)}/${mt.data.slice(0, 4)} · ${formatarMoeda(mt.meta)}`, sim: "Excluir", nao: "Cancelar" }))) return
                    void excluirMeta(mt.id)
                      .then(() => invalidar())
                      .then(() => toast.success("Meta excluída"))
                      .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
                  }}
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setEditando({ mes: primeiroDiaDoMes(hojeISO()), valor: 0 })}>
            Nova meta
          </Button>
        </DialogFooter>
        <MetaDialog aberto={!!editando} mes={editando?.mes ?? hojeISO()} valorAtual={editando?.valor || null} onFechar={() => setEditando(null)} />
      </DialogContent>
    </Dialog>
  )
}
