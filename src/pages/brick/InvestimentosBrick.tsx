// Investimentos do Brick: cada compra da empresa (extrato ou cartão) com os aparelhos ligados a ela
// e uma barra de progresso do quanto já voltou. Também controla o "uso pessoal via empresa" e a
// cobertura das trocas que ainda vão chegar.
import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { BanknoteIcon, ChevronDownIcon, CreditCardIcon, EyeOffIcon, ExternalLinkIcon, LandmarkIcon, LinkIcon, PlusIcon, SearchIcon, Undo2Icon, Unlink2Icon, UserIcon } from "lucide-react"
import { toast } from "sonner"

import { NomeTransacao, combinaTransacao } from "@/components/Pecas"
import { BotaoIrParaFatura, DetalheTransacao } from "@/components/transacoes"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_BRICK, atualizarProduto, emEstoque, useInvalidarBrick, useInvalidarTudo, type ProdutoCompleto, type StatusBrick } from "@/lib/api-brick"
import { usePedidos } from "@/lib/api-pedidos"
import { valoresNaCompra } from "@/lib/brick-investimentos"
import { desfazerResolucao, resolverSemLancamento } from "@/lib/resolucao"
import { calcularInvestimentos, agruparCompras, ehSaida, lancarCorrecaoUsoPessoal, marcarUsoPessoal, ocultarDosInvestimentos, useInvestimentos, type Compra, type Investimento } from "@/lib/brick-investimentos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, dataLonga } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { CabecalhoGrupo, Grupos, SeletorAgrupamento, agrupar, chaveData, useAgrupamento } from "./Agrupamento"
import { CorrecaoDialog } from "./CorrecaoDialog"
import { EscolherProdutos } from "./EscolherProdutos"
import { EscolherTransacao } from "./EscolherTransacao"
import { SaldoCompras, useSaldoCompras } from "./SaldoCompras"

type Filtro = "pendentes" | "quitados" | "todos" | "pessoal"

/** Dados para abrir o cadastro de aparelho já ligado a uma compra */
export type CompraParaCadastro = { transacaoId: string; data: string; nome: string; custoSugerido: number }

const OPCOES_AGRUPAR: [string, string][] = [
  ["nenhum", "Sem agrupar"],
  ["data", "Data"],
  ["via", "Cartão / Pix"],
  ["fornecedor", "Fornecedor"],
]

export function InvestimentosBrick({ onCadastrar, onVerPedido }: { onCadastrar: (c: CompraParaCadastro) => void; onVerPedido: (pedidoId: number) => void }) {
  const { carregando, erro, dados } = useInvestimentos()
  const [filtro, setFiltro] = useState<Filtro>("pendentes")
  const [busca, setBusca] = useState("")
  const [agrupamento, setAgrupamento] = useAgrupamento("investimentos")
  const invalidar = useInvalidarBrick()
  const [ligandoProduto, setLigandoProduto] = useState<ProdutoCompleto | null>(null)

  const investimentos = useMemo(() => (dados ? calcularInvestimentos(dados.transacoes, dados.produtos, dados.pedidos, dados.pagamentos) : []), [dados])
  const pessoais = useMemo(() => agruparCompras((dados?.transacoes ?? []).filter((t) => t.uso_pessoal && ehSaida(t))), [dados])
  const ocultas = useMemo(() => agruparCompras((dados?.transacoes ?? []).filter((t) => t.brick_ignorar && !t.uso_pessoal && ehSaida(t))), [dados])
  const totais = useMemo(() => {
    const valor = investimentos.reduce((a, i) => a + i.valor, 0)
    const retornado = investimentos.reduce((a, i) => a + Math.min(i.retornado, i.valor), 0)
    return { valor, retornado, falta: investimentos.filter((i) => !i.quitado).reduce((a, i) => a + i.falta, 0) }
  }, [investimentos])
  const contagem = { pendentes: investimentos.filter((i) => !i.quitado).length, quitados: investimentos.filter((i) => i.quitado).length }

  const fornecedorDe = (i: Investimento) => {
    const ped = i.pedidoId ? dados?.pedidos.find((p) => p.id === i.pedidoId) : undefined
    return ped?.fornecedor_nome || i.produtos.find((p) => p.negociante)?.negociante || "Sem fornecedor"
  }
  const lista = useMemo(() => {
    return investimentos
      .filter((i) => (filtro === "todos" ? true : filtro === "quitados" ? i.quitado : !i.quitado))
      .filter((i) => combinaTransacao(busca, i.compra.principal, i.compra.total, chaveNome) || i.produtos.some((p) => chaveNome(p.produto ?? "").includes(chaveNome(busca))))
  }, [investimentos, filtro, busca])
  const grupos = useMemo(() => {
    if (agrupamento === "data") return agrupar(lista, (i) => chaveData(i.compra.principal.data), (i) => i.valor, true)
    if (agrupamento === "via") return agrupar(lista, (i) => (i.compra.principal.cartao_id ? { id: "1", rotulo: "Cartão" } : { id: "2", rotulo: "Pix / conta" }), (i) => i.valor)
    if (agrupamento === "fornecedor") return agrupar(lista, (i) => ({ id: fornecedorDe(i), rotulo: fornecedorDe(i) }), (i) => i.valor)
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, agrupamento, dados])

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
    ["pessoal", `Uso pessoal (${pessoais.length})`],
  ]

  const renderCartao = (i: Investimento) => <CartaoInvestimento key={i.compra.chave} inv={i} todosProdutos={dados.produtos} onCadastrar={onCadastrar} onVerPedido={onVerPedido} />

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <SaldoCompras />
      <div className="grid grid-cols-3 gap-2">
        <Resumo titulo="Investido" valor={totais.valor} />
        <Resumo titulo="Já voltou" valor={totais.retornado} classe="text-green-400" />
        <Resumo titulo="A recuperar" valor={totais.falta} classe={totais.falta > 0 ? "text-amber-300" : undefined} />
      </div>
      <CoberturaTrocas investimentos={investimentos} produtos={dados.produtos} />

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

      {filtro === "pessoal" ? (
        <UsoPessoal pessoais={pessoais} ocultas={ocultas} busca={busca} onBusca={setBusca} />
      ) : (
        <>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, descrição original, valor ou aparelho..." className="pl-9" />
          </div>
          <SeletorAgrupamento valor={agrupamento} opcoes={OPCOES_AGRUPAR} onChange={setAgrupamento} />
          <Legenda />
          {lista.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {investimentos.length === 0 ? "Nenhuma compra da empresa encontrada. Marque transações como Empresa ou com a etiqueta iPhone." : "Nenhum investimento neste filtro."}
            </p>
          ) : grupos ? (
            <Grupos grupos={grupos} render={renderCartao} />
          ) : (
            lista.map(renderCartao)
          )}
          <SemTransacao produtos={semTransacao} onLigar={setLigandoProduto} />
        </>
      )}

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
    <Card className="min-w-0 gap-0.5 px-2 py-2 sm:px-3 sm:py-2.5">
      <p className="truncate text-[11px] text-muted-foreground">{titulo}</p>
      <p className={cn("truncate text-[clamp(0.6875rem,3.1vw,0.875rem)] font-semibold tabular-nums", classe)}>{formatarMoeda(valor)}</p>
    </Card>
  )
}

/** Cores bem distintas: verde, azul, roxo, âmbar, vermelho e cinza */
export const COR_BARRA = { vendido: "bg-green-500", estoque: "bg-blue-600", caminho: "bg-violet-400", troca: "bg-amber-400", devolvido: "bg-red-600", sem: "bg-zinc-500/60" }

function Legenda() {
  const item = (cor: string, texto: string) => (
    <span className="flex items-center gap-1">
      <i className={cn("size-2.5 rounded-sm", cor)} /> {texto}
    </span>
  )
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      {item(COR_BARRA.vendido, "vendido")}
      {item(COR_BARRA.estoque, "em estoque")}
      {item(COR_BARRA.caminho, "a caminho")}
      {item(COR_BARRA.troca, "em troca")}
      {item(COR_BARRA.devolvido, "devolvido")}
      {item(COR_BARRA.sem, "sem aparelho (ou juros/frete)")}
    </p>
  )
}

export function BarraInvestimento({ inv, className }: { inv: Pick<Investimento, "vendido" | "estoque" | "devolvido" | "semAparelho"> & { troca?: number; aCaminho?: number }; className?: string }) {
  const troca = inv.troca ?? 0
  const caminho = inv.aCaminho ?? 0
  const base = inv.vendido + inv.estoque + caminho + troca + inv.devolvido + inv.semAparelho || 1
  const pct = (v: number) => `${(v / base) * 100}%`
  const segmentos: [number, string][] = [
    [inv.vendido, COR_BARRA.vendido],
    [inv.estoque, COR_BARRA.estoque],
    [caminho, COR_BARRA.caminho],
    [troca, COR_BARRA.troca],
    [inv.devolvido, COR_BARRA.devolvido],
  ]
  return (
    <div
      className={cn("flex h-3 gap-px overflow-hidden rounded-full bg-zinc-500/25", className)}
      role="img"
      aria-label={`Vendido ${pct(inv.vendido)}, em estoque ${pct(inv.estoque)}, a caminho ${pct(caminho)}, em troca ${pct(troca)}, devolvido ${pct(inv.devolvido)}`}
    >
      {segmentos.map(([v, cor]) => v > 0 && <div key={cor} className={cn("h-full", cor)} style={{ width: pct(v) }} />)}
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
  const invalidarTudo = useInvalidarTudo()
  const [aberto, setAberto] = useState(false)
  const [ligando, setLigando] = useState(false)
  const [ver, setVer] = useState<Transacao | null>(null)
  const livres = todosProdutos.filter((p) => !p.compra_transacao_id && !inv.produtos.some((x) => x.id === p.id))
  // Aparelho de pedido: na transação da compra entra aparelho + juros; o frete é pago à parte
  const pedidos = usePedidos()
  const naCompra = useMemo(() => valoresNaCompra(pedidos.data ?? []), [pedidos.data])
  const valorNaCompra = (p: ProdutoCompleto) => {
    const v = naCompra(p)
    return v.nota ? { valor: v.valor, nota: v.nota } : undefined
  }
  const jaLigado = inv.produtos.reduce((a, p) => a + naCompra(p).valor, 0)
  const resultado = inv.retornado - inv.valor
  const semEstoque = inv.produtos.length > 0 && inv.qtd.estoque === 0 && inv.qtd.trocas === 0 && inv.qtd.aCaminho === 0
  const ids = inv.compra.parcelas.map((x) => x.id)

  async function marcar(fn: () => Promise<void>, ok: string) {
    try {
      await fn()
      await invalidarTudo()
      toast.success(ok, { description: `${nomeDe(t)} · ${formatarMoeda(inv.naTransacao)}` })
    } catch (e) {
      toast.error("Não foi possível marcar", { description: (e as Error).message })
    }
  }
  async function ligar(pids: number[]) {
    try {
      for (const id of pids) await atualizarProduto(id, { compra_transacao_id: t.id })
      await invalidar()
      toast.success(`${pids.length} aparelho(s) ligado(s) à compra`)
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
    <Card className="min-w-0 gap-0 overflow-hidden py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="grid w-full min-w-0 grid-cols-1 gap-2 p-3 text-left">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">{t.cartao_id ? <CreditCardIcon className="size-4" /> : <LandmarkIcon className="size-4" />}</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              <NomeTransacao t={t} />
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {dataCurta(t.data)}
              {inv.compra.parcelas.length > 1 ? ` · ${inv.compra.parcelas.length}x` : ""}
              {t.categoria ? ` · ${t.categoria.nome}` : ""}
              {inv.pedidoId ? ` · pedido #${inv.pedidoId}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatarMoeda(inv.valor)}</p>
            {inv.porFora > 0 && <p className="text-[10px] text-muted-foreground tabular-nums">{formatarMoeda(inv.naTransacao)} + {formatarMoeda(inv.porFora)} por fora</p>}
            <span className={cn("rounded-full border px-1.5 py-px text-[10px] font-medium", inv.quitado ? "border-green-500/40 bg-green-500/10 text-green-300" : "border-amber-500/40 bg-amber-500/10 text-amber-300")}>
              {inv.quitado ? "Quitado" : "Pendente"}
            </span>
          </div>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
        </div>
        <BarraInvestimento inv={inv} />
        <p className="flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          <span>
            {inv.produtos.length === 0 && inv.qtd.aCaminho === 0
              ? "Nenhum aparelho ligado"
              : [inv.qtd.vendidos && `${inv.qtd.vendidos} vendido(s)`, inv.qtd.estoque && `${inv.qtd.estoque} em estoque`, inv.qtd.aCaminho && `${inv.qtd.aCaminho} a caminho`, inv.qtd.trocas && `${inv.qtd.trocas} em troca`, inv.qtd.devolvidos && `${inv.qtd.devolvidos} devolvido(s)`].filter(Boolean).join(" · ")}
          </span>
          <span className={cn("tabular-nums", inv.quitado ? "text-green-400" : semEstoque ? "text-rose-400" : "")}>
            {inv.quitado ? `Voltou ${formatarMoeda(inv.retornado)}${resultado > 0.5 ? ` · lucro ${formatarMoeda(resultado)}` : ""}` : `Voltou ${formatarMoeda(inv.retornado)} · falta ${formatarMoeda(inv.falta)}${semEstoque ? " (sem estoque)" : ""}`}
          </span>
        </p>
      </button>

      {/* Atalhos sem expandir: gasto pessoal feito com o dinheiro da empresa, ou algo que não é investimento */}
      {inv.produtos.length === 0 && inv.qtd.aCaminho === 0 && (
        // Os três sempre na mesma linha: dividem a largura e o texto quebra dentro do botão se precisar
        <div className="grid grid-cols-[1fr_1fr_1.25fr] gap-1 border-t px-2 py-1.5">
          <Button size="sm" variant="outline" className="h-auto min-h-7 min-w-0 gap-1 px-1.5 py-1 text-[11px] leading-tight whitespace-normal [&_svg]:size-3.5" onClick={() => void marcar(() => marcarUsoPessoal(ids, "pendente"), "Marcado como uso pessoal")}>
            <UserIcon /> Uso pessoal
          </Button>
          <Button size="sm" variant="outline" className="h-auto min-h-7 min-w-0 gap-1 px-1.5 py-1 text-[11px] leading-tight whitespace-normal text-blue-300 [&_svg]:size-3.5" onClick={() => void marcar(() => marcarUsoPessoal(ids, "permitido"), "Marcado como uso pessoal permitido")}>
            <UserIcon /> Permitido
          </Button>
          <Button size="sm" variant="outline" className="h-auto min-h-7 min-w-0 gap-1 border-dashed px-1.5 py-1 text-[11px] leading-tight whitespace-normal text-muted-foreground [&_svg]:size-3.5" onClick={() => void marcar(() => ocultarDosInvestimentos(ids, true), "Escondido dos investimentos")}>
            <EyeOffIcon /> Não é investimento
          </Button>
        </div>
      )}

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
                        na compra {formatarMoeda(naCompra(p).valor)}
                        {Math.abs((p.custo_total ?? 0) - naCompra(p).valor) > 0.5 && ` · custo total ${formatarMoeda(p.custo_total ?? 0)}`}
                        {p.status === "vendido" && ` · vendido por ${formatarMoeda(p.preco_venda_final ?? 0)}`}
                        {(emEstoque(p.status) || p.status === "em_troca") && ` · previsto ${formatarMoeda(p.preco_venda ?? 0)}`}
                        {p.status === "em_troca" && p.troca_prevista && ` · chega ${dataCurta(p.troca_prevista)}`}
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
          {inv.qtd.aCaminho > 0 && (
            <p className="flex items-center gap-1.5 rounded-lg bg-violet-500/10 px-2.5 py-2 text-violet-200">
              <i className={cn("size-2.5 shrink-0 rounded-sm", COR_BARRA.caminho)} />
              <span className="min-w-0 flex-1">
                {inv.qtd.aCaminho} aparelho(s) a caminho{inv.pedidoId ? ` · pedido #${inv.pedidoId}` : ""}: ainda não chegaram do fornecedor
              </span>
              <span className="shrink-0 tabular-nums">{formatarMoeda(inv.aCaminho)}</span>
            </p>
          )}
          {inv.porFora > 0 && (
            <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-muted-foreground">
              Os aparelhos custaram <strong className="text-foreground tabular-nums">{formatarMoeda(inv.valor)}</strong>: {formatarMoeda(inv.naTransacao)} nesta transação e{" "}
              <strong className="text-foreground tabular-nums">{formatarMoeda(inv.porFora)}</strong> pagos por fora (dinheiro na mão ou outra forma). O investimento conta o total, sem mexer na carteira.
            </p>
          )}
          {inv.semAparelho > 0.5 && inv.produtos.length > 0 && (
            <p className="text-muted-foreground">{formatarMoeda(inv.semAparelho)} desta compra não estão em nenhum aparelho (aparelho ainda não cadastrado, juros ou frete).</p>
          )}
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => setLigando(true)} disabled={livres.length === 0}>
              <LinkIcon /> Ligar aparelhos
            </Button>
            <Button size="sm" variant="outline" onClick={() => onCadastrar({ transacaoId: t.id, data: t.data, nome: nomeDe(t), custoSugerido: Math.max(0, Math.round((inv.naTransacao - jaLigado) * 100) / 100) })}>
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
            {inv.produtos.length > 0 && (
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => void marcar(() => marcarUsoPessoal(ids, "pendente"), "Marcado como uso pessoal")}>
                <UserIcon /> Uso pessoal
              </Button>
            )}
          </div>
        </CardContent>
      )}

      <EscolherProdutos
        aberto={ligando}
        titulo="Ligar aparelhos à compra"
        descricao={`${nomeDe(t)} · ${formatarMoeda(inv.naTransacao)}. Escolha os aparelhos comprados nesta transação.`}
        cabecalho={<CabecalhoCompra t={t} valor={inv.naTransacao} parcelas={inv.compra.parcelas.length} />}
        produtos={livres}
        valorNaCompra={valorNaCompra}
        alvo={Math.round((inv.naTransacao - jaLigado) * 100) / 100}
        onConfirmar={ligar}
        onFechar={() => setLigando(false)}
      />
      {ver && <DetalheTransacao item={ver} onFechar={() => setVer(null)} />}
    </Card>
  )
}

/** Para quem foi o Pix, tirado da descrição do extrato ("Transferência enviada pelo Pix - FULANO - ...") */
function destinatarioPix(desc: string) {
  const m = desc.match(/pix\s*-\s*(.+?)\s+-\s/i) ?? desc.match(/pix\s*-\s*(.+)$/i)
  return m?.[1]?.trim() || null
}

/** Topo da tela de ligar aparelhos: o valor da compra, para quem foi e quando */
function CabecalhoCompra({ t, valor, parcelas }: { t: Transacao; valor: number; parcelas: number }) {
  const para = t.cartao_id ? null : destinatarioPix(t.descricao)
  const personalizado = !!t.apelido?.trim() && t.apelido.trim() !== t.descricao
  return (
    <div className="grid min-w-0 gap-1 rounded-xl border bg-muted/40 px-3 py-2.5 text-xs">
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-lg font-semibold tabular-nums">{formatarMoeda(valor)}</span>
        <span className="text-muted-foreground">{t.cartao_id ? `no cartão${parcelas > 1 ? ` · ${parcelas}x` : ""}` : "Pix / conta"}</span>
      </p>
      <p className="min-w-0 break-words">
        <span className="text-muted-foreground">{t.cartao_id ? "Compra: " : "Para: "}</span>
        <strong className="font-medium">{para ?? nomeDe(t)}</strong>
      </p>
      <p>
        <span className="text-muted-foreground">Data: </span>
        {dataLonga(t.data)}
        {t.hora ? ` às ${t.hora.slice(0, 5)}` : ""}
      </p>
      {(personalizado || para) && <p className="truncate text-[10px] text-muted-foreground">{personalizado ? `${nomeDe(t)} · ${t.descricao}` : t.descricao}</p>}
    </div>
  )
}

/** Trocas que ainda vão chegar: dá para cobrir o valor da compra (fatura) com o saldo ou vendendo o estoque? */
function CoberturaTrocas({ investimentos, produtos }: { investimentos: Investimento[]; produtos: ProdutoCompleto[] }) {
  const saldo = useSaldoCompras()
  const linhas = investimentos
    .filter((i) => i.qtd.trocas > 0)
    .map((i) => {
      const emTroca = i.produtos.filter((p) => p.status === "em_troca")
      const valor = Math.min(i.valor, emTroca.reduce((a, p) => a + (p.custo_total ?? 0), 0))
      const chegada = emTroca.map((p) => p.troca_prevista).filter((x): x is string => !!x).sort().at(-1) ?? null
      const venc = i.compra.principal.fatura?.data_vencimento ?? null
      const paga = i.compra.principal.fatura?.status === "paga"
      return { i, valor, chegada, venc, paga, qtd: emTroca.length }
    })
  if (!linhas.length) return null
  const total = linhas.filter((l) => !l.paga).reduce((a, l) => a + l.valor, 0)
  const estoquePrevisto = produtos.filter((p) => emEstoque(p.status)).reduce((a, p) => a + (p.preco_venda ?? 0), 0)
  const comSaldo = saldo.total - total
  const comEstoque = saldo.total + estoquePrevisto - total

  const veredito = (v: number) => (v >= 0 ? <span className="text-green-400">cobre, sobra {formatarMoeda(v)}</span> : <span className="text-rose-400">não cobre, faltam {formatarMoeda(-v)}</span>)
  return (
    <Card className="gap-2 border-amber-500/30 px-4 py-3">
      <p className="text-sm font-medium">Cobertura das trocas a chegar</p>
      <p className="text-xs text-muted-foreground">Aparelhos devolvidos que o fornecedor vai trocar: a compra continua a pagar até o novo chegar e ser vendido.</p>
      <ul className="grid gap-1 text-xs">
        {linhas.map((l) => (
          <li key={l.i.compra.chave} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="min-w-0 truncate">
              <NomeTransacao t={l.i.compra.principal} className="inline" />
            </span>
            <span className="text-muted-foreground tabular-nums">
              {l.qtd}× {formatarMoeda(l.valor)}
              {l.venc ? ` · ${l.paga ? "fatura paga" : `vence ${dataCurta(l.venc)}`}` : ""}
              {l.chegada ? ` · chega ${dataCurta(l.chegada)}` : " · sem data"}
              {l.venc && l.chegada && l.chegada > l.venc && !l.paga && <span className="text-rose-400"> (depois do vencimento)</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid gap-0.5 rounded-lg bg-muted/40 px-3 py-2 text-xs">
        <p className="flex min-w-0 flex-wrap justify-between gap-x-2">
          <span className="text-muted-foreground">A cobrir (compras das trocas)</span>
          <span className="tabular-nums">{formatarMoeda(total)}</span>
        </p>
        <p className="flex min-w-0 flex-wrap justify-between gap-x-2">
          <span className="text-muted-foreground">Só com o saldo de hoje ({formatarMoeda(saldo.total)})</span>
          <span className="tabular-nums">{veredito(comSaldo)}</span>
        </p>
        <p className="flex min-w-0 flex-wrap justify-between gap-x-2">
          <span className="text-muted-foreground">Saldo + vendendo o estoque ({formatarMoeda(estoquePrevisto)} previsto)</span>
          <span className="tabular-nums">{veredito(comEstoque)}</span>
        </p>
      </div>
    </Card>
  )
}

/** Gastos pessoais feitos com o dinheiro da empresa: totais, lista por data e como foram resolvidos */
function UsoPessoal({ pessoais: todasMarcadas, ocultas, busca, onBusca }: { pessoais: Compra[]; ocultas: Compra[]; busca: string; onBusca: (v: string) => void }) {
  const invalidarTudo = useInvalidarTudo()
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [correcao, setCorrecao] = useState<Compra[] | null>(null)
  const pessoais = todasMarcadas.filter((c) => c.principal.uso_pessoal !== "permitido")
  const permitidas = todasMarcadas.filter((c) => c.principal.uso_pessoal === "permitido").filter((c) => combinaTransacao(busca, c.principal, c.total, chaveNome))
  const totalPermitido = todasMarcadas.filter((c) => c.principal.uso_pessoal === "permitido").reduce((a, c) => a + c.total, 0)
  const gruposPermitidas = agrupar(permitidas, (c) => chaveData(c.principal.data), (c) => c.total, true)
  const lista = pessoais.filter((c) => combinaTransacao(busca, c.principal, c.total, chaveNome))
  const status = (c: Compra) => c.principal.uso_pessoal ?? "pendente"
  const soma = (s: string) => pessoais.filter((c) => status(c) === s).reduce((a, c) => a + c.total, 0)
  const pendente = soma("pendente")
  const corrigido = soma("corrigido")
  const ignorado = soma("ignorado")
  const grupos = agrupar(lista, (c) => chaveData(c.principal.data), (c) => c.total, true)

  async function resolvido(c: Compra) {
    try {
      for (const t of c.parcelas) await resolverSemLancamento(t)
      await invalidarTudo()
      toast.success("Marcado como já resolvido", { description: `${nomeDe(c.principal)} · ${formatarMoeda(c.total)} · não abate mais do lucro real` })
    } catch (e) {
      toast.error("Não foi possível atualizar", { description: (e as Error).message })
    }
  }
  const rotulo = (c: Compra, s: string) => (s === "pendente" ? "A repor" : s === "corrigido" ? (c.principal.uso_pessoal_correcao_id ? "Corrigido" : "Resolvido") : "Ignorado")

  async function acao(c: Compra, s: Transacao["uso_pessoal"], ok: string) {
    try {
      // Resolvido/corrigido voltando: desfaz também o "fora dos gastos" e a ligação com a volta
      if (s === "pendente" && c.principal.uso_pessoal === "corrigido") for (const t of c.parcelas) await desfazerResolucao(t)
      else await marcarUsoPessoal(c.parcelas.map((x) => x.id), s)
      await invalidarTudo()
      toast.success(ok, { description: `${nomeDe(c.principal)} · ${formatarMoeda(c.total)}` })
    } catch (e) {
      toast.error("Não foi possível atualizar", { description: (e as Error).message })
    }
  }
  const pendentes = lista.filter((c) => status(c) === "pendente")
  const selecionadas = pendentes.filter((c) => marcadas.includes(c.chave))

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <Card className="min-w-0 gap-2 px-3.5 py-3 sm:px-4">
        <p className="text-sm font-medium">Uso pessoal via empresa</p>
        <p className="text-xs text-muted-foreground">Saídas da empresa que na verdade foram gasto seu. Corrija mandando o valor de volta, marque “já resolvido” se já acertou por fora (sem lançamento) ou ignore, mas fica o controle.</p>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">A repor</span>
            <span className={cn("block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold tabular-nums", pendente > 0 && "text-amber-300")}>{formatarMoeda(pendente)}</span>
          </div>
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">Corrigido</span>
            <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold text-green-400 tabular-nums">{formatarMoeda(corrigido)}</span>
          </div>
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">Ignorado</span>
            <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold tabular-nums">{formatarMoeda(ignorado)}</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Total usado: <strong className="text-foreground tabular-nums">{formatarMoeda(pendente + corrigido + ignorado)}</strong> em {pessoais.length} saída(s)
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" disabled={!pendentes.length} onClick={() => setMarcadas(pendentes.length === selecionadas.length ? [] : pendentes.map((c) => c.chave))}>
            {pendentes.length && pendentes.length === selecionadas.length ? "Desmarcar" : "Marcar"} pendentes ({pendentes.length})
          </Button>
          <Button size="sm" variant="outline" disabled={!selecionadas.length} onClick={() => setCorrecao(selecionadas)}>
            <BanknoteIcon /> Lançar correção {selecionadas.length ? `(${formatarMoeda(selecionadas.reduce((a, c) => a + c.total, 0))})` : ""}
          </Button>
        </div>
        {!selecionadas.length && pendentes.length > 0 && <p className="text-[11px] text-amber-300">Marque as saídas pendentes para lançar a correção.</p>}
      </Card>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => onBusca(e.target.value)} placeholder="Nome, descrição original ou valor..." className="pl-9" />
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma saída marcada como uso pessoal. Use o botão “Uso pessoal” nos investimentos.</p>
      ) : (
        grupos.map((g) => (
          <section key={g.id} className="grid min-w-0 grid-cols-1 gap-1.5">
            <CabecalhoGrupo rotulo={g.rotulo} total={g.total} qtd={g.itens.length} />
            {g.itens.map((c) => {
              const s = status(c)
              const marcado = marcadas.includes(c.chave)
              return (
                <Card key={c.chave} className="gap-1.5 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {s === "pendente" && (
                      <input type="checkbox" className="size-4 shrink-0" checked={marcado} onChange={() => setMarcadas((l) => (marcado ? l.filter((x) => x !== c.chave) : [...l, c.chave]))} aria-label="Marcar" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <NomeTransacao t={c.principal} />
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {dataCurta(c.principal.data)}
                        {c.principal.categoria ? ` · ${c.principal.categoria.nome}` : " · sem categoria"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums">{formatarMoeda(c.total)}</p>
                      <span className={cn("rounded-full border px-1.5 py-px text-[10px]", s === "pendente" ? "border-amber-500/40 text-amber-300" : s === "corrigido" ? "border-green-500/40 text-green-300" : "border-border text-muted-foreground")}>
                        {rotulo(c, s)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {s === "pendente" && (
                      <>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setCorrecao([c])}>
                          <BanknoteIcon /> Corrigir
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-emerald-300" onClick={() => void resolvido(c)}>
                          Já resolvido
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void acao(c, "ignorado", "Ignorado (continua no controle)")}>
                          Ignorar
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-blue-300" onClick={() => void acao(c, "permitido", "Marcado como uso pessoal permitido")}>
                          Permitido
                        </Button>
                      </>
                    )}
                    {s !== "pendente" && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void acao(c, "pendente", "Voltou para a repor")}>
                        <Undo2Icon /> Voltar para a repor
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => void acao(c, null, "Não é mais uso pessoal")}>
                      Não é uso pessoal
                    </Button>
                  </div>
                </Card>
              )
            })}
          </section>
        ))
      )}

      {ocultas.length > 0 && <Ocultas ocultas={ocultas} />}

      <Card className="gap-2 border-blue-500/30 px-4 py-3">
        <p className="text-sm font-medium">Uso pessoal permitido</p>
        <p className="text-xs text-muted-foreground">Valores pequenos que você tira da empresa de propósito (ex.: oferta, uma bênção por causa das vendas). Ficam à parte, sem precisar repor.</p>
        <p className="text-xs text-muted-foreground">
          Total permitido: <strong className="text-base text-foreground tabular-nums">{formatarMoeda(totalPermitido)}</strong> em {todasMarcadas.length - pessoais.length} saída(s)
        </p>
      </Card>
      {gruposPermitidas.map((g) => (
        <section key={g.id} className="grid min-w-0 grid-cols-1 gap-1.5">
          <CabecalhoGrupo rotulo={g.rotulo} total={g.total} qtd={g.itens.length} />
          {g.itens.map((c) => (
            <Card key={c.chave} className="gap-1.5 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <NomeTransacao t={c.principal} />
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {dataCurta(c.principal.data)}
                    {c.principal.categoria ? ` · ${c.principal.categoria.nome}` : " · sem categoria"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums">{formatarMoeda(c.total)}</p>
                  <span className="rounded-full border border-blue-500/40 px-1.5 py-px text-[10px] text-blue-300">Permitido</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" className="h-7 text-xs text-emerald-300" onClick={() => void resolvido(c)}>
                  Já resolvido
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void acao(c, "pendente", "Voltou para a repor")}>
                  <Undo2Icon /> Tratar como a repor
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => void acao(c, null, "Não é mais uso pessoal")}>
                  Não é uso pessoal
                </Button>
              </div>
            </Card>
          ))}
        </section>
      ))}

      <CorrecaoDialog
        compras={correcao}
        onFechar={() => setCorrecao(null)}
        onFeito={() => {
          setMarcadas([])
          setCorrecao(null)
        }}
        lancar={lancarCorrecaoUsoPessoal}
      />
    </div>
  )
}

function Ocultas({ ocultas }: { ocultas: Compra[] }) {
  const [aberto, setAberto] = useState(false)
  const invalidarTudo = useInvalidarTudo()
  return (
    <Card className="min-w-0 gap-0 py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex w-full min-w-0 items-center justify-between gap-2 p-3 text-left text-sm font-medium">
        Escondidas dos investimentos ({ocultas.length})
        <ChevronDownIcon className={cn("size-4 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <CardContent className="grid gap-1.5 border-t px-3 py-3">
          {ocultas.map((c) => (
            <div key={c.chave} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs">
              <span className="min-w-0 flex-1">
                <NomeTransacao t={c.principal} />
                <span className="text-muted-foreground">{dataCurta(c.principal.data)}</span>
              </span>
              <span className="tabular-nums">{formatarMoeda(c.total)}</span>
              <Button size="sm" variant="ghost" className="h-7" onClick={() => void ocultarDosInvestimentos(c.parcelas.map((x) => x.id), false).then(() => invalidarTudo())}>
                Mostrar
              </Button>
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  )
}

function SemTransacao({ produtos, onLigar }: { produtos: ProdutoCompleto[]; onLigar: (p: ProdutoCompleto) => void }) {
  const [aberto, setAberto] = useState(false)
  const [comVendidos, setComVendidos] = useState(false)
  const lista = produtos.filter((p) => comVendidos || p.status !== "vendido")
  return (
    <Card className="min-w-0 gap-0 py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex w-full min-w-0 items-center justify-between gap-2 p-3 text-left">
        <span className="min-w-0 flex-1">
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
