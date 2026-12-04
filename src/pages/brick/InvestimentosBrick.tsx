// Investimentos do Brick: cada compra da empresa (extrato ou cartão) com os aparelhos ligados a ela
// e uma barra de progresso do quanto já voltou. Também mostra os aparelhos ainda sem transação.
import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { ChevronDownIcon, CreditCardIcon, ExternalLinkIcon, LandmarkIcon, LinkIcon, PlusIcon, SearchIcon, Unlink2Icon } from "lucide-react"
import { toast } from "sonner"

import { BotaoIrParaFatura, DetalheTransacao } from "@/components/transacoes"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_BRICK, atualizarProduto, emEstoque, useInvalidarBrick, type ProdutoCompleto, type StatusBrick } from "@/lib/api-brick"
import { calcularInvestimentos, useInvestimentos, type Investimento } from "@/lib/brick-investimentos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { EscolherProdutos } from "./EscolherProdutos"
import { EscolherTransacao } from "./EscolherTransacao"
import { SaldoCompras } from "./SaldoCompras"

type Filtro = "pendentes" | "quitados" | "todos"

/** Dados para abrir o cadastro de aparelho já ligado a uma compra */
export type CompraParaCadastro = { transacaoId: string; data: string; nome: string; custoSugerido: number }

export function InvestimentosBrick({ onCadastrar, onVerPedido }: { onCadastrar: (c: CompraParaCadastro) => void; onVerPedido: (pedidoId: number) => void }) {
  const { carregando, erro, dados } = useInvestimentos()
  const [filtro, setFiltro] = useState<Filtro>("pendentes")
  const [busca, setBusca] = useState("")
  const invalidar = useInvalidarBrick()
  const [ligandoProduto, setLigandoProduto] = useState<ProdutoCompleto | null>(null)

  const investimentos = useMemo(() => (dados ? calcularInvestimentos(dados.transacoes, dados.produtos, dados.pedidos, dados.pagamentos) : []), [dados])
  const totais = useMemo(() => {
    const valor = investimentos.reduce((a, i) => a + i.valor, 0)
    const retornado = investimentos.reduce((a, i) => a + Math.min(i.retornado, i.valor), 0)
    return { valor, retornado, falta: investimentos.filter((i) => !i.quitado).reduce((a, i) => a + i.falta, 0) }
  }, [investimentos])
  const contagem = { pendentes: investimentos.filter((i) => !i.quitado).length, quitados: investimentos.filter((i) => i.quitado).length }
  const lista = useMemo(() => {
    const q = chaveNome(busca)
    return investimentos
      .filter((i) => (filtro === "todos" ? true : filtro === "quitados" ? i.quitado : !i.quitado))
      .filter((i) => !q || chaveNome([nomeDe(i.compra.principal), ...i.produtos.map((p) => p.produto)].filter(Boolean).join(" ")).includes(q))
  }, [investimentos, filtro, busca])

  // Aparelhos que não entraram em nenhuma compra
  const ligados = useMemo(() => new Set(investimentos.flatMap((i) => i.produtos.map((p) => p.id))), [investimentos])
  const semTransacao = useMemo(() => (dados?.produtos ?? []).filter((p) => !ligados.has(p.id)), [dados, ligados])

  if (carregando)
    return (
      <div className="grid gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  if (erro || !dados)
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-6 text-sm text-destructive">Não foi possível carregar os investimentos: {erro?.message}</CardContent>
      </Card>
    )

  const filtros: [Filtro, string][] = [
    ["pendentes", `Pendentes (${contagem.pendentes})`],
    ["quitados", `Quitados (${contagem.quitados})`],
    ["todos", `Todos (${investimentos.length})`],
  ]

  return (
    <div className="grid min-w-0 gap-3">
      <SaldoCompras />
      <div className="grid grid-cols-3 gap-2">
        <Resumo titulo="Investido" valor={totais.valor} />
        <Resumo titulo="Já voltou" valor={totais.retornado} classe="text-emerald-400" />
        <Resumo titulo="A recuperar" valor={totais.falta} classe={totais.falta > 0 ? "text-amber-300" : undefined} />
      </div>

      <div className="trilho -mx-4 flex gap-1.5 px-4 md:mx-0 md:px-0">
        {filtros.map(([v, r]) => (
          <button
            key={v}
            type="button"
            onClick={() => setFiltro(v)}
            className={cn(
              "shrink-0 rounded-lg border border-dashed px-3 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground",
              filtro === v && "border-solid border-primary bg-primary text-primary-foreground",
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Compra ou aparelho..." className="pl-9" />
      </div>
      <Legenda />

      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {investimentos.length === 0 ? "Nenhuma compra da empresa encontrada. Marque transações como Empresa ou com a etiqueta iPhone." : "Nenhum investimento neste filtro."}
        </p>
      ) : (
        lista.map((i) => <CartaoInvestimento key={i.compra.chave} inv={i} todosProdutos={dados.produtos} onCadastrar={onCadastrar} onVerPedido={onVerPedido} />)
      )}

      <SemTransacao produtos={semTransacao} onLigar={setLigandoProduto} />

      <EscolherTransacao
        aberto={!!ligandoProduto}
        titulo="Transação da compra"
        descricao={ligandoProduto ? `Em qual compra “${ligandoProduto.produto}” foi comprado?` : undefined}
        sentido="saida"
        onFechar={() => setLigandoProduto(null)}
        onEscolher={(c) => {
          const alvo = ligandoProduto
          setLigandoProduto(null)
          if (!alvo) return
          void atualizarProduto(alvo.id, { compra_transacao_id: c.principal.id })
            .then(() => invalidar())
            .then(() => toast.success("Aparelho ligado à compra", { description: `${alvo.produto} → ${nomeDe(c.principal)}` }))
            .catch((e: Error) => toast.error("Não foi possível ligar", { description: e.message }))
        }}
      />
    </div>
  )
}

function Resumo({ titulo, valor, classe }: { titulo: string; valor: number; classe?: string }) {
  return (
    <Card className="gap-0.5 px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{titulo}</p>
      <p className={cn("truncate text-sm font-semibold tabular-nums", classe)}>{formatarMoeda(valor)}</p>
    </Card>
  )
}

function Legenda() {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1">
        <i className="size-2 rounded-full bg-emerald-500" /> vendido
      </span>
      <span className="flex items-center gap-1">
        <i className="size-2 rounded-full bg-sky-500" /> em estoque
      </span>
      <span className="flex items-center gap-1">
        <i className="size-2 rounded-full bg-rose-500" /> devolvido
      </span>
      <span className="flex items-center gap-1">
        <i className="size-2 rounded-full bg-muted-foreground/40" /> sem aparelho ligado (ou juros/frete)
      </span>
    </p>
  )
}

export function BarraInvestimento({ inv, className }: { inv: Pick<Investimento, "vendido" | "estoque" | "devolvido" | "semAparelho">; className?: string }) {
  const base = inv.vendido + inv.estoque + inv.devolvido + inv.semAparelho || 1
  const pct = (v: number) => `${(v / base) * 100}%`
  return (
    <div
      className={cn("flex h-2.5 overflow-hidden rounded-full bg-muted", className)}
      role="img"
      aria-label={`Vendido ${pct(inv.vendido)}, em estoque ${pct(inv.estoque)}, devolvido ${pct(inv.devolvido)}`}
    >
      <div className="h-full bg-emerald-500" style={{ width: pct(inv.vendido) }} />
      <div className="h-full bg-sky-500" style={{ width: pct(inv.estoque) }} />
      <div className="h-full bg-rose-500" style={{ width: pct(inv.devolvido) }} />
    </div>
  )
}

function CartaoInvestimento({
  inv,
  todosProdutos,
  onCadastrar,
  onVerPedido,
}: {
  inv: Investimento
  todosProdutos: ProdutoCompleto[]
  onCadastrar: (c: CompraParaCadastro) => void
  onVerPedido: (pedidoId: number) => void
}) {
  const t = inv.compra.principal
  const navigate = useNavigate()
  const invalidar = useInvalidarBrick()
  const [aberto, setAberto] = useState(false)
  const [ligando, setLigando] = useState(false)
  const [ver, setVer] = useState<Transacao | null>(null)
  const livres = todosProdutos.filter((p) => !p.compra_transacao_id && !inv.produtos.some((x) => x.id === p.id))
  const resultado = inv.retornado - inv.valor
  const semEstoque = inv.produtos.length > 0 && inv.qtd.estoque === 0

  async function ligar(ids: number[]) {
    try {
      for (const id of ids) await atualizarProduto(id, { compra_transacao_id: t.id })
      await invalidar()
      toast.success(`${ids.length} aparelho(s) ligado(s) à compra`)
      setLigando(false)
    } catch (e) {
      toast.error("Não foi possível ligar", { description: (e as Error).message })
    }
  }
  async function desligar(p: ProdutoCompleto) {
    try {
      await atualizarProduto(p.id, { compra_transacao_id: null })
      await invalidar()
      toast.success("Aparelho desligado da compra", { description: p.produto ?? undefined })
    } catch (e) {
      toast.error("Não foi possível desligar", { description: (e as Error).message })
    }
  }

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="grid min-w-0 gap-2 p-3 text-left">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            {t.cartao_id ? <CreditCardIcon className="size-4" /> : <LandmarkIcon className="size-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{nomeDe(t)}</p>
            <p className="truncate text-xs text-muted-foreground">
              {dataCurta(t.data)}
              {inv.compra.parcelas.length > 1 ? ` · ${inv.compra.parcelas.length}x` : ""}
              {inv.pedidoId ? ` · pedido #${inv.pedidoId}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatarMoeda(inv.valor)}</p>
            <span
              className={cn(
                "rounded-full border px-1.5 py-px text-[10px] font-medium",
                inv.quitado ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-amber-500/40 bg-amber-500/10 text-amber-300",
              )}
            >
              {inv.quitado ? "Quitado" : "Pendente"}
            </span>
          </div>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
        </div>
        <BarraInvestimento inv={inv} />
        <p className="flex flex-wrap justify-between gap-x-3 text-[11px] text-muted-foreground">
          <span>
            {inv.produtos.length === 0
              ? "Nenhum aparelho ligado"
              : [inv.qtd.vendidos && `${inv.qtd.vendidos} vendido(s)`, inv.qtd.estoque && `${inv.qtd.estoque} em estoque`, inv.qtd.devolvidos && `${inv.qtd.devolvidos} devolvido(s)`].filter(Boolean).join(" · ")}
          </span>
          <span className={cn("tabular-nums", inv.quitado ? "text-emerald-400" : semEstoque ? "text-rose-400" : "")}>
            {inv.quitado
              ? `Voltou ${formatarMoeda(inv.retornado)}${resultado > 0.5 ? ` · lucro ${formatarMoeda(resultado)}` : ""}`
              : `Voltou ${formatarMoeda(inv.retornado)} · falta ${formatarMoeda(inv.falta)}${semEstoque ? " (sem estoque)" : ""}`}
          </span>
        </p>
      </button>

      {aberto && (
        <CardContent className="grid gap-3 border-t px-3 py-3 text-xs">
          {inv.produtos.length > 0 ? (
            <ul className="grid gap-1.5">
              {inv.produtos.map((p) => {
                const st = STATUS_BRICK[p.status as StatusBrick]
                return (
                  <li key={p.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug break-words">{p.produto}</span>
                      <span className="text-muted-foreground">
                        <span className={cn("mr-1.5 rounded-full border px-1.5 py-px text-[10px]", st?.classe)}>{st?.rotulo ?? p.status}</span>
                        custo {formatarMoeda(p.custo_total ?? 0)}
                        {p.status === "vendido" && ` · vendido por ${formatarMoeda(p.preco_venda_final ?? 0)}`}
                        {emEstoque(p.status) && ` · previsto ${formatarMoeda(p.preco_venda ?? 0)}`}
                        {!p.compra_transacao_id && " · via pedido"}
                      </span>
                    </span>
                    {p.compra_transacao_id && (
                      <Button variant="ghost" size="icon-sm" aria-label="Desligar da compra" title="Desligar da compra" onClick={() => void desligar(p)}>
                        <Unlink2Icon />
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground">Ligue os aparelhos que foram comprados nesta transação para acompanhar o retorno.</p>
          )}
          {inv.semAparelho > 0.5 && inv.produtos.length > 0 && (
            <p className="text-muted-foreground">{formatarMoeda(inv.semAparelho)} desta compra não estão em nenhum aparelho (aparelho ainda não cadastrado, juros ou frete).</p>
          )}
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => setLigando(true)} disabled={livres.length === 0}>
              <LinkIcon /> Ligar aparelhos
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onCadastrar({ transacaoId: t.id, data: t.data, nome: nomeDe(t), custoSugerido: Math.max(0, Math.round(inv.valor - inv.produtos.reduce((a, p) => a + (p.custo_total ?? 0), 0))) })}
            >
              <PlusIcon /> Cadastrar aparelho
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setVer(t)}>
              <ExternalLinkIcon /> Ver transação
            </Button>
            {t.cartao_id ? (
              <BotaoIrParaFatura item={t} />
            ) : (
              <Button size="sm" variant="ghost" onClick={() => navigate(`/extrato?conta=${t.conta_id}&mes=${t.data.slice(0, 7)}-01&destaque=${t.id}`)}>
                Extrato
              </Button>
            )}
            {inv.pedidoId && (
              <Button size="sm" variant="ghost" onClick={() => onVerPedido(inv.pedidoId!)}>
                Pedido #{inv.pedidoId}
              </Button>
            )}
          </div>
        </CardContent>
      )}

      <EscolherProdutos
        aberto={ligando}
        titulo="Ligar aparelhos à compra"
        descricao={`${nomeDe(t)} · ${formatarMoeda(inv.valor)}. Escolha os aparelhos comprados nesta transação.`}
        produtos={livres}
        onConfirmar={ligar}
        onFechar={() => setLigando(false)}
      />
      {ver && <DetalheTransacao item={ver} onFechar={() => setVer(null)} />}
    </Card>
  )
}

function SemTransacao({ produtos, onLigar }: { produtos: ProdutoCompleto[]; onLigar: (p: ProdutoCompleto) => void }) {
  const [aberto, setAberto] = useState(false)
  const [comVendidos, setComVendidos] = useState(false)
  const lista = produtos.filter((p) => comVendidos || p.status !== "vendido")
  return (
    <Card className="gap-0 py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex items-center justify-between gap-2 p-3 text-left">
        <span>
          <span className="block text-sm font-medium">Aparelhos sem transação ligada ({produtos.length})</span>
          <span className="block text-xs text-muted-foreground">Ligue cada aparelho à compra que o originou para fechar o controle do investimento.</span>
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <CardContent className="grid gap-2 border-t px-3 py-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={comVendidos} onChange={(e) => setComVendidos(e.target.checked)} /> Incluir já vendidos
          </label>
          {lista.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nada pendente aqui.</p>
          ) : (
            <ul className="grid gap-1.5">
              {lista.map((p) => (
                <li key={p.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs">
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug break-words">{p.produto}</span>
                    <span className="text-muted-foreground">
                      {STATUS_BRICK[p.status as StatusBrick]?.rotulo ?? p.status} · custo {formatarMoeda(p.custo_total ?? 0)}
                      {p.dtcompra ? ` · ${dataCurta(p.dtcompra.slice(0, 10))}` : ""}
                    </span>
                  </span>
                  <Button size="sm" variant="outline" className="h-7" onClick={() => onLigar(p)}>
                    <LinkIcon /> Ligar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      )}
    </Card>
  )
}
