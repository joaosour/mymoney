import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import {
  BoxIcon,
  CreditCardIcon,
  DatabaseIcon,
  HandCoinsIcon,
  PackageCheckIcon,
  PlusIcon,
  SmartphoneIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react"

import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { BotaoIrParaFatura, LinhaTransacao, linkFatura, PainelTransacoes, type ConteudoPainel } from "@/components/transacoes"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { lucroDe, NOMES_FORMA, TabelaAusente, useAparelhos, type Aparelho } from "@/lib/api-empresa"
import { useTransacoesIphone } from "@/lib/api-movimentos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { AparelhoDialog, custoDaTransacao } from "./AparelhoDialog"

type Filtro = "todos" | "estoque" | "vendido" | "pix" | "cartao"

const r2 = (v: number) => Math.round(v * 100) / 100

export function EmpresaPage() {
  const navigate = useNavigate()
  const aparelhos = useAparelhos()
  const iphone = useTransacoesIphone()
  const [filtro, setFiltro] = useState<Filtro>("todos")
  const [aba, setAba] = useState<"aparelhos" | "sem-cadastro">("aparelhos")
  const [editando, setEditando] = useState<{ aparelho: Aparelho | null; compra: Transacao | null } | null>(null)
  const [painel, setPainel] = useState<ConteudoPainel | null>(null)
  const semTabela = aparelhos.error instanceof TabelaAusente

  const lista = useMemo(() => aparelhos.data ?? [], [aparelhos.data])
  const todasIphone = useMemo(() => iphone.data ?? [], [iphone.data])

  // Compras de iPhone (saídas) e entradas (vendas recebidas)
  const comprasIphone = useMemo(
    () =>
      todasIphone.filter(
        (t) =>
          (t.cartao_id && t.natureza === "despesa") ||
          (t.conta_id && (t.natureza === "despesa" || t.natureza === "transferencia_saida")),
      ),
    [todasIphone],
  )
  // Uma parcelada aparece uma vez (a 1ª parcela representa a compra)
  const comprasUnicas = useMemo(() => {
    const vistos = new Set<string>()
    return comprasIphone.filter((t) => {
      const k = t.parcelamento_id ?? t.id
      if (vistos.has(k)) return false
      vistos.add(k)
      return true
    })
  }, [comprasIphone])
  const vinculadas = useMemo(() => new Set(lista.map((a) => a.compra_transacao_id).filter(Boolean)), [lista])
  const comprasLivres = comprasUnicas.filter((t) => !vinculadas.has(t.id))

  const resumo = useMemo(() => {
    const vendidos = lista.filter((a) => a.status === "vendido")
    const estoque = lista.filter((a) => a.status === "estoque")
    const soma = (l: Aparelho[], f: (a: Aparelho) => number) => r2(l.reduce((a, x) => a + f(x), 0))
    const lucro = soma(vendidos, (a) => lucroDe(a) ?? 0)
    const custoVendidos = soma(vendidos, (a) => a.custo)
    return {
      investido: soma(lista, (a) => a.custo),
      estoque,
      custoEstoque: soma(estoque, (a) => a.custo),
      vendidos,
      faturamento: soma(vendidos, (a) => a.valor_venda ?? 0),
      lucro,
      margem: custoVendidos > 0 ? (lucro / custoVendidos) * 100 : null,
      porForma: (["pix", "cartao", "dinheiro", "outro"] as const)
        .map((f) => ({ forma: f, qtd: lista.filter((a) => a.forma_compra === f).length, valor: soma(lista.filter((a) => a.forma_compra === f), (a) => a.custo) }))
        .filter((x) => x.qtd > 0),
      porOrigem: (["fornecedor", "cliente"] as const).map((o) => ({
        origem: o,
        qtd: lista.filter((a) => a.origem === o).length,
        valor: soma(lista.filter((a) => a.origem === o), (a) => a.custo),
      })),
    }
  }, [lista])

  // Pelas transações (funciona mesmo sem aparelhos cadastrados)
  const pelasTransacoes = useMemo(() => {
    const cartao = comprasUnicas.filter((t) => t.cartao_id)
    const pix = comprasUnicas.filter((t) => t.conta_id)
    return {
      cartao,
      pix,
      totalCartao: r2(cartao.reduce((a, t) => a + custoDaTransacao(t, todasIphone), 0)),
      totalPix: r2(pix.reduce((a, t) => a + t.valor, 0)),
    }
  }, [comprasUnicas, todasIphone])

  const visiveis = lista.filter((a) =>
    filtro === "todos" ? true : filtro === "estoque" || filtro === "vendido" ? a.status === filtro : a.forma_compra === filtro,
  )
  const transacaoDe = (id: string | null) => (id ? todasIphone.find((t) => t.id === id) : undefined)

  return (
    <>
      <PageHeader
        titulo="Empresa" descricao={DESCRICOES.empresa}
        acoes={
          <Button onClick={() => setEditando({ aparelho: null, compra: null })} disabled={semTabela}>
            <PlusIcon /> Aparelho
          </Button>
        }
      >
        <ToggleGroup type="single" variant="outline" size="sm" value={aba} onValueChange={(v) => v && setAba(v as typeof aba)} className="w-full">
          <ToggleGroupItem value="aparelhos" className="flex-1">
            Aparelhos ({lista.length})
          </ToggleGroupItem>
          <ToggleGroupItem value="sem-cadastro" className="flex-1">
            Compras sem aparelho ({comprasLivres.length})
          </ToggleGroupItem>
        </ToggleGroup>
      </PageHeader>

      {semTabela && (
        <Card className="mb-4 border-amber-500/40">
          <CardContent className="flex min-w-0 gap-3 py-4 text-sm">
            <DatabaseIcon className="mt-0.5 size-5 shrink-0 text-amber-400" />
            <p className="min-w-0">
              Falta criar a tabela de aparelhos no Supabase: rode o arquivo{" "}
              <code className="rounded bg-muted px-1 text-xs break-all">supabase/migrations/20261130000100_aparelhos.sql</code> no SQL Editor. Enquanto
              isso, os números abaixo vêm só das transações com iPhone.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Indicadores */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {semTabela || lista.length === 0 ? (
          <>
            <Kpi
              titulo="Comprado no cartão"
              icon={CreditCardIcon}
              valor={pelasTransacoes.totalCartao}
              detalhe={`${pelasTransacoes.cartao.length} compra(s)`}
              onClick={() =>
                setPainel({
                  titulo: "iPhone comprado no cartão",
                  explicacao: <>Compras com iPhone no cartão. Parceladas contam pelo total.</>,
                  itens: todasIphone.filter((t) => t.cartao_id && t.natureza === "despesa"),
                })
              }
            />
            <Kpi
              titulo="Comprado no Pix"
              icon={HandCoinsIcon}
              valor={pelasTransacoes.totalPix}
              detalhe={`${pelasTransacoes.pix.length} saída(s)`}
              onClick={() => setPainel({ titulo: "iPhone pago no Pix / conta", itens: pelasTransacoes.pix })}
            />
          </>
        ) : (
          <>
            <Kpi
              titulo="Investido"
              icon={BoxIcon}
              valor={resumo.investido}
              detalhe={`${lista.length} aparelho(s)`}
              onClick={() => setFiltro("todos")}
            />
            <Kpi
              titulo="Em estoque"
              icon={PackageCheckIcon}
              valor={resumo.custoEstoque}
              detalhe={`${resumo.estoque.length} aparelho(s) a vender`}
              onClick={() => setFiltro("estoque")}
            />
            <Kpi
              titulo="Vendido"
              icon={HandCoinsIcon}
              valor={resumo.faturamento}
              detalhe={`${resumo.vendidos.length} aparelho(s)`}
              onClick={() => setFiltro("vendido")}
            />
            <Kpi
              titulo="Lucro"
              icon={TrendingUpIcon}
              valor={resumo.lucro}
              classe={resumo.lucro >= 0 ? "text-emerald-400" : "text-rose-400"}
              detalhe={resumo.margem == null ? "nenhuma venda ainda" : `margem ${Math.round(resumo.margem)}% sobre o custo`}
              onClick={() => setFiltro("vendido")}
            />
          </>
        )}
      </div>

      {lista.length > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Distribuicao
            titulo="Como foi pago"
            itens={resumo.porForma.map((f) => ({
              rotulo: f.forma === "cartao" ? "Cartão de crédito" : NOMES_FORMA[f.forma],
              qtd: f.qtd,
              valor: f.valor,
              onClick: () => setFiltro(f.forma === "pix" || f.forma === "cartao" ? f.forma : "todos"),
            }))}
          />
          <Distribuicao
            titulo="Comprado de"
            itens={resumo.porOrigem.map((o) => ({ rotulo: o.origem === "fornecedor" ? "Fornecedor" : "Cliente", qtd: o.qtd, valor: o.valor }))}
          />
        </div>
      )}

      {aba === "aparelhos" ? (
        <Card className="gap-3">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <SmartphoneIcon className="size-4 text-muted-foreground" /> Aparelhos
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="trilho -mx-6 px-6">
              <ToggleGroup type="single" variant="outline" size="sm" value={filtro} onValueChange={(v) => v && setFiltro(v as Filtro)} className="w-max">
                <ToggleGroupItem value="todos">Todos</ToggleGroupItem>
                <ToggleGroupItem value="estoque">Em estoque</ToggleGroupItem>
                <ToggleGroupItem value="vendido">Vendidos</ToggleGroupItem>
                <ToggleGroupItem value="pix">Pix</ToggleGroupItem>
                <ToggleGroupItem value="cartao">Cartão</ToggleGroupItem>
              </ToggleGroup>
            </div>
            {aparelhos.isLoading ? (
              <Skeleton className="h-32" />
            ) : semTabela ? (
              <p className="text-sm text-muted-foreground">Disponível depois de criar a tabela de aparelhos.</p>
            ) : visiveis.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                {lista.length === 0
                  ? "Nenhum aparelho cadastrado. Cadastre a partir das compras com iPhone (aba ao lado) ou pelo botão “Aparelho”."
                  : "Nenhum aparelho neste filtro."}
              </p>
            ) : (
              <ul className="grid gap-2">
                {visiveis.map((a) => {
                  const lucro = lucroDe(a)
                  const compra = transacaoDe(a.compra_transacao_id)
                  return (
                    <li key={a.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditando({ aparelho: a, compra: null })}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-muted/40 active:bg-muted/60"
                      >
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg",
                            a.status === "vendido" ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400",
                          )}
                        >
                          <SmartphoneIcon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{a.modelo}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {a.origem === "fornecedor" ? "Fornecedor" : "Cliente"}
                            {a.contraparte ? ` ${a.contraparte}` : ""} · {a.forma_compra === "cartao" ? "Cartão" : NOMES_FORMA[a.forma_compra]} ·{" "}
                            {dataCurta(a.data_compra)}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-0.5">
                          <span className="text-sm tabular-nums">{formatarMoeda(a.custo)}</span>
                          {lucro != null ? (
                            <span className={cn("text-xs tabular-nums", lucro >= 0 ? "text-emerald-400" : "text-rose-400")}>
                              {lucro >= 0 ? "+" : "−"} {formatarMoeda(Math.abs(lucro))}
                            </span>
                          ) : (
                            <Badge variant="outline" className="h-4 border-amber-500/40 px-1.5 text-[10px] text-amber-400">
                              estoque
                            </Badge>
                          )}
                        </span>
                      </button>
                      {compra?.cartao_id && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Abrir fatura da compra"
                          className="text-muted-foreground"
                          onClick={() => navigate(linkFatura(compra.cartao_id!, compra.fatura?.competencia))}
                        >
                          <CreditCardIcon />
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Compras com iPhone ainda sem aparelho</CardTitle>
            <p className="text-xs text-muted-foreground">
              Transações com a etiqueta ou categoria iPhone. Toque em “Cadastrar” para registrar o aparelho (fornecedor ou cliente, custo e venda).
            </p>
          </CardHeader>
          <CardContent>
            {iphone.isLoading ? (
              <Skeleton className="h-32" />
            ) : comprasLivres.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Todas as compras de iPhone já têm aparelho.</p>
            ) : (
              <ul className="-mx-2 grid">
                {comprasLivres.map((t) => (
                  <LinhaTransacao
                    key={t.id}
                    item={t}
                    mostrarData
                    onAbrir={(x) => setPainel({ titulo: "Compra de iPhone", itens: [x] })}
                    acao={
                      <>
                        <BotaoIrParaFatura item={t} />
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={semTabela}
                          onClick={() => setEditando({ aparelho: null, compra: t })}
                        >
                          Cadastrar
                        </Button>
                      </>
                    }
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <AparelhoDialog
        aberto={!!editando}
        aparelho={editando?.aparelho ?? null}
        compraInicial={editando?.compra ?? null}
        comprasLivres={comprasLivres}
        todasIphone={todasIphone}
        onFechar={() => setEditando(null)}
      />
      <PainelTransacoes conteudo={painel} onFechar={() => setPainel(null)} />
    </>
  )
}

function Kpi({
  titulo,
  icon: Icon,
  valor,
  detalhe,
  classe,
  onClick,
}: {
  titulo: string
  icon: LucideIcon
  valor: number
  detalhe: string
  classe?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 rounded-xl border bg-card px-3.5 py-3 text-left transition-colors hover:bg-muted/30 active:bg-muted/50"
    >
      <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span className="truncate">{titulo}</span>
        <Icon className="size-4 shrink-0" />
      </span>
      <span className={cn("truncate text-[clamp(1rem,4.6vw,1.5rem)] font-semibold tabular-nums", classe)}>{formatarMoeda(valor)}</span>
      <span className="truncate text-xs text-muted-foreground">{detalhe}</span>
    </button>
  )
}

function Distribuicao({
  titulo,
  itens,
}: {
  titulo: string
  itens: { rotulo: string; qtd: number; valor: number; onClick?: () => void }[]
}) {
  const total = itens.reduce((a, i) => a + i.valor, 0) || 1
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 px-4">
        {itens.map((i) => (
          <button
            key={i.rotulo}
            type="button"
            onClick={i.onClick}
            disabled={!i.onClick}
            className="grid gap-1 rounded-md text-left disabled:cursor-default"
          >
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate">
                {i.rotulo} <span className="text-xs text-muted-foreground">({i.qtd})</span>
              </span>
              <span className="tabular-nums">{formatarMoeda(i.valor)}</span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-[#3987e5]" style={{ width: `${Math.max(2, (i.valor / total) * 100)}%` }} />
            </span>
          </button>
        ))}
      </CardContent>
    </Card>
  )
}
