// Brick: painel (faturamento, lucro, estoque e meta), investimentos (compras da empresa e quanto já
// voltou), estoque de aparelhos (cadastrar, editar, devolver, vender), histórico de vendas e pedidos
// de fornecedor. Dados reais de public.produtos, public.pedidos e das transações do MyMoney.
import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router"
import { ChevronDownIcon, FileTextIcon, LayoutDashboardIcon, ImageOffIcon, PencilIcon, PlusIcon, SearchIcon, ShoppingBagIcon, SmartphoneIcon, TruckIcon, Undo2Icon, WrenchIcon } from "lucide-react"

import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_BRICK, emEstoque, podeVender, totaisDaVenda, trocarAparelhoDaVenda, useInvalidarBrick, useProdutosBrick, type ProdutoBrick, type ProdutoCompleto, type StatusBrick } from "@/lib/api-brick"
import { toast } from "sonner"
import { perguntar } from "@/components/Pergunta"
import { abrirTransacaoDaVenda } from "@/components/VendaGlobal"
import { teveManutencao, useCustosAdicionais } from "@/lib/api-custos-adicionais"
import { CustosAdicionaisDialog, SeloManutencao } from "./CustosAdicionais"
import { nomeDoItem, usePedidos, type Pedido, type PedidoItem } from "@/lib/api-pedidos"
import { LinhasDetalhe, linhasDaVenda } from "./DetalhesVenda"
import { EscolherProdutos } from "./EscolherProdutos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { DESCRICOES } from "@/navigation"
import { areaDeRolagem } from "@/lib/rolagem"
import { cn } from "@/lib/utils"

import { abrirAlbum } from "@/components/Album"
import { EstoqueAvulso } from "./EstoqueAvulso"
import { centralizarMarcado } from "@/lib/trilho"

import { AnaliseBrick } from "./AnaliseBrick"
import { DevolucoesBrick } from "./DevolucoesBrick"
import { HistoricoBrick } from "./HistoricoBrick"
import { InteressadosBrick } from "./InteressadosBrick"
import { InvestimentosBrick, type CompraParaCadastro } from "./InvestimentosBrick"
import { PainelBrick } from "./PainelBrick"
import { PedidoDialog } from "./PedidoForm"
import { PedidosBrick } from "./PedidosBrick"
import { ProdutoDialog } from "./ProdutoForm"
import { VendaDialog } from "./VendaForm"
import { CalculadoraBrick } from "./CalculadoraBrick"

type Aba = "painel" | "analise" | "calculadora" | "investimentos" | "estoque" | "produtos" | "vendas" | "pedidos" | "devolucoes" | "interessados"
const ABAS: [Aba, string][] = [
  ["painel", "Painel"],
  ["analise", "Análise"],
  ["calculadora", "Calculadora"],
  ["investimentos", "Investimentos"],
  ["estoque", "Estoque"],
  ["produtos", "Produtos"],
  ["vendas", "Vendas"],
  ["pedidos", "Pedidos"],
  ["devolucoes", "Devoluções"],
  ["interessados", "Interessados"],
]
type FiltroEstoque = "estoque" | StatusBrick | "todos"

/** Onde o Brick estava: a aba aberta e a rolagem de cada aba (vale enquanto o app está aberto) */
const memoria: { aba: Aba | null; rolagem: Partial<Record<Aba, number>> } = { aba: null, rolagem: {} }
// A aba também fica guardada na sessão: se o celular recarregar o app (ao voltar de outro aplicativo), ele reabre nela
const ABA_SALVA = "mymoney:brick-aba"
const lerAbaSalva = () => {
  try {
    return sessionStorage.getItem(ABA_SALVA)
  } catch {
    return null
  }
}

export function BrickPage() {
  const produtos = useProdutosBrick()
  const [params] = useSearchParams()
  const abaDaUrl = ABAS.find(([v]) => v === params.get("aba"))?.[0]
  const [aba, setAba] = useState<Aba>(() => abaDaUrl ?? memoria.aba ?? ABAS.find(([v]) => v === lerAbaSalva())?.[0] ?? "painel")
  // Guarda a posição de cada aba e volta para ela ao reabrir o Brick ou trocar de aba
  const abaAtual = useRef(aba)
  const voltando = useRef(false)
  useEffect(() => {
    const area = areaDeRolagem()
    // Só guarda enquanto esta tela é a atual (ao sair, o app rola para o topo antes de desmontar)
    const aoRolar = () => {
      if (!voltando.current && window.location.pathname === "/brick") memoria.rolagem[abaAtual.current] = area?.scrollTop ?? 0
    }
    const aoRetocar = (e: Event) => {
      if ((e as CustomEvent<string>).detail === "/brick") memoria.rolagem[abaAtual.current] = 0
    }
    area?.addEventListener("scroll", aoRolar, { passive: true })
    window.addEventListener("mymoney:aba-retocada", aoRetocar)
    return () => {
      area?.removeEventListener("scroll", aoRolar)
      window.removeEventListener("mymoney:aba-retocada", aoRetocar)
    }
  }, [])
  useEffect(() => {
    abaAtual.current = aba
    memoria.aba = aba
    try {
      sessionStorage.setItem(ABA_SALVA, aba)
    } catch {
      /* sem armazenamento: vale só enquanto o app está aberto */
    }
    const area = areaDeRolagem()
    const y = memoria.rolagem[aba] ?? 0
    if (!area) return
    // A lista ainda pode estar carregando (mais curta que a posição guardada): repõe algumas vezes,
    // até a pessoa tocar na tela
    voltando.current = true
    const repor = () => {
      if (voltando.current && Math.abs(area.scrollTop - y) > 1) area.scrollTop = y
    }
    const parar = () => {
      voltando.current = false
    }
    const tempos = [0, 60, 200, 450, 800].map((t) => setTimeout(repor, t))
    const fim = setTimeout(parar, 900)
    area.addEventListener("touchstart", parar, { passive: true })
    area.addEventListener("wheel", parar, { passive: true })
    return () => {
      tempos.forEach(clearTimeout)
      clearTimeout(fim)
      parar()
      area.removeEventListener("touchstart", parar)
      area.removeEventListener("wheel", parar)
    }
  }, [aba])
  // A aba atual sempre à vista no trilho: ao entrar (sem animação) e quando ela muda por outro caminho
  // (ex.: o cartão "Voltando do fornecedor" leva para Devoluções)
  const trilhoAbas = useRef<HTMLDivElement>(null)
  const primeiraVez = useRef(true)
  useEffect(() => {
    const suave = !primeiraVez.current
    primeiraVez.current = false
    const quadro = requestAnimationFrame(() => centralizarMarcado(trilhoAbas.current, suave))
    return () => cancelAnimationFrame(quadro)
  }, [aba])
  const [organizando, setOrganizando] = useState(false)
  const [subEstoque, setSubEstoque] = useState<"aparelhos" | "avulsos">("aparelhos")
  const [produtoDialog, setProdutoDialog] = useState<{ editar: ProdutoCompleto | null; status?: StatusBrick; compra?: CompraParaCadastro; travado?: boolean; situacao?: boolean } | null>(null)
  const [vendaDialog, setVendaDialog] = useState<{ produto: ProdutoBrick | null; travado?: boolean } | null>(null)
  const [pedidoDialog, setPedidoDialog] = useState<{ id: number | null } | null>(null)
  const [pedidoAberto, setPedidoAberto] = useState<number | null>(null)
  // Venda registrada com o aparelho errado: escolher o aparelho certo
  const [trocando, setTrocando] = useState<ProdutoCompleto | null>(null)
  const invalidar = useInvalidarBrick()
  const lista = produtos.data ?? []

  async function trocarAparelho(antigo: ProdutoCompleto, novoId: number) {
    const novo = lista.find((p) => p.id === novoId)
    if (!novo) return
    const venda = antigo.preco_venda_final ?? 0
    const ok = await perguntar({
      titulo: "Trocar o aparelho desta venda?",
      descricao: `A venda de ${formatarMoeda(venda)}${antigo.comprador ? ` para ${antigo.comprador}` : ""} passa de “${antigo.produto}” para “${novo.produto}”. Lucro do aparelho: ${formatarMoeda(venda - (antigo.custo_total ?? 0))} → ${formatarMoeda(venda - (novo.custo_total ?? 0))}. “${antigo.produto}” volta para o estoque como disponível.`,
      sim: "Trocar aparelho",
      nao: "Cancelar",
    })
    if (!ok) return
    try {
      const desfazer = await trocarAparelhoDaVenda(antigo, novo)
      await invalidar()
      setTrocando(null)
      toast.success("Aparelho da venda trocado", {
        description: `${antigo.produto} → ${novo.produto}`,
        action: { label: "Desfazer", onClick: () => void desfazer().then(() => invalidar()) },
      })
    } catch (e) {
      toast.error("Não foi possível trocar o aparelho", { description: (e as Error).message })
    }
  }

  return (
    <>
      <PageHeader
        titulo="Brick"
        descricao={DESCRICOES.brick}
        acoes={
          <>
            {aba === "pedidos" ? (
              <Button size="sm" onClick={() => setPedidoDialog({ id: null })}>
                <TruckIcon /> Pedido
              </Button>
            ) : (
              <>
                {aba === "painel" && !organizando && (
                  <Button size="icon-sm" variant="outline" className="size-8" onClick={() => setOrganizando(true)} aria-label="Organizar o painel" title="Organizar o painel">
                    <LayoutDashboardIcon />
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setVendaDialog({ produto: null })}>
                  <ShoppingBagIcon /> Vender
                </Button>
                <Button size="sm" onClick={() => setProdutoDialog({ editar: null })}>
                  <PlusIcon /> Produto
                </Button>
              </>
            )}
          </>
        }
      >
        <div ref={trilhoAbas} className="trilho -mx-1 flex gap-1 rounded-xl border p-1">
          {ABAS.map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => setAba(v)}
              className={cn("flex-1 shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground", aba === v && "bg-primary text-primary-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
      </PageHeader>

      {aba === "pedidos" ? (
        <PedidosBrick abrirId={pedidoAberto} onEditar={(id) => setPedidoDialog({ id })} />
      ) : aba === "investimentos" ? (
        <InvestimentosBrick
          onCadastrar={(compra) => setProdutoDialog({ editar: null, compra })}
          onVerPedido={(id) => {
            setPedidoAberto(id)
            setAba("pedidos")
          }}
        />
      ) : produtos.isLoading ? (
        <div className="grid gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : produtos.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">Não foi possível carregar o Brick: {produtos.error.message}</CardContent>
        </Card>
      ) : aba === "painel" ? (
        <PainelBrick produtos={lista} organizando={organizando} onConcluirOrganizar={() => setOrganizando(false)} onAbrirDevolucoes={() => setAba("devolucoes")} onEditarProduto={(p) => setProdutoDialog({ editar: p, travado: true })} onEditarVenda={(p) => setVendaDialog({ produto: p, travado: true })} />
      ) : aba === "analise" ? (
        <AnaliseBrick produtos={lista} onAbrirVenda={(p) => setVendaDialog({ produto: p, travado: true })} onAbrirProduto={(p) => setProdutoDialog({ editar: p, travado: true })} />
      ) : aba === "calculadora" ? (
        <CalculadoraBrick produtos={lista} />
      ) : aba === "interessados" ? (
        <InteressadosBrick produtos={lista} />
      ) : aba === "devolucoes" ? (
        <DevolucoesBrick
          produtos={lista}
          onVerPedido={(id) => {
            setPedidoAberto(id)
            setAba("pedidos")
          }}
          onAbrirProduto={(p) => setProdutoDialog({ editar: p, travado: true })}
        />
      ) : aba === "vendas" ? (
        <HistoricoBrick
          produtos={lista}
          onEditarVenda={(p) => setVendaDialog({ produto: p, travado: true })}
          onTrocarAparelho={setTrocando}
          onLancarTransacao={(p) => abrirTransacaoDaVenda({ produto: p, valor: totaisDaVenda(p).valorTotal, data: (p.data_venda ?? "").slice(0, 10) || hojeISO() })}
        />
      ) : aba === "produtos" ? (
        // Todos os aparelhos cadastrados, em qualquer status (vendido, devolvido, em pedido...)
        <Estoque
          modo="produtos"
          produtos={lista}
          onVerPedido={(id) => {
            setPedidoAberto(id)
            setAba("pedidos")
          }}
          onEditar={(p) => setProdutoDialog({ editar: p, travado: true })}
          onDevolver={(p) => setProdutoDialog({ editar: p, status: "devolvido" })}
          onStatus={(p) => setProdutoDialog({ editar: p, situacao: true })}
          onVender={(p) => setVendaDialog({ produto: p })}
        />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
            {(
              [
                ["aparelhos", "Aparelhos"],
                ["avulsos", "Itens avulsos"],
              ] as const
            ).map(([v, r]) => (
              <button key={v} type="button" onClick={() => setSubEstoque(v)} className={cn("rounded-lg py-1.5 text-sm font-medium text-muted-foreground", subEstoque === v && "bg-primary text-primary-foreground")}>
                {r}
              </button>
            ))}
          </div>
          {subEstoque === "avulsos" ? (
            <EstoqueAvulso />
          ) : (
            <Estoque
              modo="estoque"
              produtos={lista}
              onVerPedido={(id) => {
                setPedidoAberto(id)
                setAba("pedidos")
              }}
              onEditar={(p) => setProdutoDialog({ editar: p, travado: true })}
              onDevolver={(p) => setProdutoDialog({ editar: p, status: "devolvido" })}
              onStatus={(p) => setProdutoDialog({ editar: p, situacao: true })}
              onVender={(p) => setVendaDialog({ produto: p })}
            />
          )}
        </div>
      )}

      <ProdutoDialog
        aberto={!!produtoDialog}
        editar={produtoDialog?.editar ?? null}
        statusInicial={produtoDialog?.status}
        compraInicial={produtoDialog?.compra}
        travado={produtoDialog?.travado}
        irParaSituacao={produtoDialog?.situacao}
        onFechar={() => setProdutoDialog(null)}
        onVenderAgora={(p) => setVendaDialog({ produto: p })}
      />
      <EscolherProdutos
        aberto={!!trocando}
        unico
        titulo="Trocar o aparelho da venda"
        descricao={trocando ? `Venda de ${formatarMoeda(trocando.preco_venda_final ?? 0)}${trocando.comprador ? ` para ${trocando.comprador}` : ""}, registrada em “${trocando.produto}”. Escolha o aparelho certo: o resto da venda continua igual.` : ""}
        produtos={lista.filter((p) => podeVender(p.status) && p.id !== trocando?.id)}
        onConfirmar={([id]) => (trocando ? trocarAparelho(trocando, id) : undefined)}
        onFechar={() => setTrocando(null)}
      />
      <VendaDialog
        aberto={!!vendaDialog}
        produto={vendaDialog?.produto ?? null}
        travado={vendaDialog?.travado}
        onTrocarAparelho={(p) => setTrocando(lista.find((x) => x.id === p.id) ?? null)}
        onFechar={() => setVendaDialog(null)}
      />
      <PedidoDialog
        aberto={!!pedidoDialog}
        pedidoId={pedidoDialog?.id ?? null}
        onFechar={() => setPedidoDialog(null)}
        onCriado={(id) => setPedidoDialog({ id })}
      />
    </>
  )
}

const ORDEM: Record<string, number> = { disponivel: 0, reservado: 1, em_consignacao: 2, em_troca: 3, devolvido: 4, vendido: 5 }

/** modo "estoque": só o que está em estoque. modo "produtos": tudo o que foi cadastrado, do mais novo para o mais antigo. */
function Estoque({
  modo,
  produtos: todos,
  onVerPedido,
  onEditar,
  onDevolver,
  onStatus,
  onVender,
}: {
  modo: "estoque" | "produtos"
  produtos: ProdutoCompleto[]
  onVerPedido: (id: number) => void
  onEditar: (p: ProdutoCompleto) => void
  onDevolver: (p: ProdutoCompleto) => void
  onStatus: (p: ProdutoCompleto) => void
  onVender: (p: ProdutoCompleto) => void
}) {
  const soEstoque = modo === "estoque"
  const produtos = useMemo(() => (soEstoque ? todos.filter((p) => emEstoque(p.status)) : todos), [todos, soEstoque])
  const [filtro, setFiltro] = useState<FiltroEstoque>(soEstoque ? "estoque" : "todos")
  const [busca, setBusca] = useState("")
  // Pedido de fornecedor em que cada aparelho veio
  const pedidos = usePedidos()
  const pedidoDoProduto = useMemo(() => {
    const m = new Map<number, { pedido: Pedido; item: PedidoItem }>()
    for (const pedido of pedidos.data ?? []) for (const item of pedido.itens) if (item.produto_id) m.set(item.produto_id, { pedido, item })
    return m
  }, [pedidos.data])
  const contagem = useMemo(() => {
    const c: Record<string, number> = {}
    for (const p of produtos) c[p.status ?? "sem"] = (c[p.status ?? "sem"] ?? 0) + 1
    return c
  }, [produtos])
  const qtdEstoque = produtos.filter((p) => emEstoque(p.status)).length
  const lista = useMemo(() => {
    const q = chaveNome(busca)
    return produtos
      .filter((p) => (filtro === "todos" ? true : filtro === "estoque" ? emEstoque(p.status) : p.status === filtro))
      .filter((p) => !q || chaveNome([p.produto, p.obsprod, p.obsprod2, p.categoria, p.dados_exdono, p.negociante, p.comprador].filter(Boolean).join(" ")).includes(q))
      .sort((a, b) =>
        soEstoque
          ? (ORDEM[a.status ?? ""] ?? 9) - (ORDEM[b.status ?? ""] ?? 9) || (b.dtcompra ?? "").localeCompare(a.dtcompra ?? "")
          : (b.dtcompra ?? "").localeCompare(a.dtcompra ?? "") || b.id - a.id,
      )
  }, [produtos, filtro, busca, soEstoque])

  const porStatus = (["disponivel", "reservado", "em_consignacao", "em_manutencao", "em_troca", "devolvido", "vendido"] as StatusBrick[])
    .filter((s) => contagem[s])
    .map((s): [FiltroEstoque, string] => [s, `${STATUS_BRICK[s].rotulo} (${contagem[s]})`])
  const filtros: [FiltroEstoque, string][] = soEstoque
    ? [["estoque", `Em estoque (${qtdEstoque})`], ...porStatus]
    : [["todos", `Todos (${produtos.length})`], ["estoque", `Em estoque (${qtdEstoque})`], ...porStatus]

  if (todos.length === 0)
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
          <SmartphoneIcon className="size-8" />
          Nenhum aparelho cadastrado. Toque em “Produto” para cadastrar.
        </CardContent>
      </Card>
    )

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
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
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto, IMEI, serial..." className="pl-9" />
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {soEstoque && produtos.length === 0 ? "Nada em estoque agora. Os vendidos e devolvidos estão na aba Produtos." : "Nenhum aparelho com esse filtro."}
        </p>
      ) : (
        lista.map((p) => <CartaoProduto key={p.id} p={p} noPedido={pedidoDoProduto.get(p.id)} onVerPedido={onVerPedido} onEditar={() => onEditar(p)} onDevolver={() => onDevolver(p)} onStatus={() => onStatus(p)} onVender={() => onVender(p)} />)
      )}
    </div>
  )
}

function SeloStatus({ status }: { status: string | null }) {
  const s = STATUS_BRICK[status as StatusBrick]
  return (
    <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", s?.classe ?? "border-border text-muted-foreground")}>
      {s?.rotulo ?? status ?? "Sem status"}
    </span>
  )
}

function CartaoProduto({
  p,
  noPedido,
  onVerPedido,
  onEditar,
  onDevolver,
  onStatus,
  onVender,
}: {
  p: ProdutoCompleto
  noPedido?: { pedido: Pedido; item: PedidoItem }
  onVerPedido: (id: number) => void
  onEditar: () => void
  onDevolver: () => void
  onStatus: () => void
  onVender: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const [custos, setCustos] = useState(false)
  const historicoCustos = useCustosAdicionais()
  const manutencao = teveManutencao(p, historicoCustos.data?.get(p.id))
  const fotos = p.arquivos.filter((a) => a.ehImagem)
  const documentos = p.arquivos.filter((a) => !a.ehImagem)
  const capa = fotos[0]
  const vendido = p.status === "vendido"

  return (
    <Card className="min-w-0 gap-0 overflow-hidden py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex w-full min-w-0 items-center gap-3 p-3 text-left">
        <span
          role={capa ? "button" : undefined}
          aria-label={capa ? "Abrir fotos" : undefined}
          onClick={capa ? (e) => { e.stopPropagation(); abrirAlbum(p.arquivos, p.arquivos.indexOf(capa), p.produto ?? "Fotos") } : undefined}
          className="block size-14 shrink-0 overflow-hidden rounded-lg bg-muted"
        >
          {capa ? (
            <img src={capa.url} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-muted-foreground">
              <ImageOffIcon className="size-5" />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-start gap-1.5 text-sm leading-snug font-medium break-words">
            <span className="min-w-0">{p.produto || "Aparelho sem nome"}</span>
            {manutencao && <SeloManutencao />}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {[p.categoria, vendido && p.data_venda ? `vendido ${dataCurta(p.data_venda.slice(0, 10))}` : p.dtcompra ? `comprado ${dataCurta(p.dtcompra.slice(0, 10))}` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <SeloStatus status={p.status} />
            {p.arquivos.length > 0 && (
              <span className="text-[11px] text-muted-foreground">
                {fotos.length > 0 && `${fotos.length} foto${fotos.length > 1 ? "s" : ""}`}
                {fotos.length > 0 && documentos.length > 0 && " · "}
                {documentos.length > 0 && `${documentos.length} doc.`}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums">{formatarMoeda((vendido ? p.preco_venda_final : p.preco_venda) ?? 0)}</p>
          <p className="text-[10px] text-muted-foreground">{vendido ? "venda" : "previsto"}</p>
        </div>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>

      {aberto && (
        <div className="grid min-w-0 grid-cols-1 gap-3 border-t p-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <span className="block text-muted-foreground">Custo total</span>
              <span className="font-medium tabular-nums">{formatarMoeda(p.custo_total ?? 0)}</span>
            </div>
            <div>
              <span className="block text-muted-foreground">{vendido ? "Venda" : "Previsto"}</span>
              <span className="font-medium tabular-nums">{formatarMoeda((vendido ? p.preco_venda_final : p.preco_venda) ?? 0)}</span>
            </div>
            <div>
              <span className="block text-muted-foreground">{vendido ? "Lucro" : "Lucro previsto"}</span>
              <span className="font-medium text-emerald-400 tabular-nums">
                {formatarMoeda(vendido ? totaisDaVenda(p).lucroAparelho : (p.preco_venda ?? 0) - (p.custo_total ?? 0))}
              </span>
            </div>
          </div>
          {p.custo_adicional ? (
            <button type="button" onClick={() => setCustos(true)} className="text-left text-muted-foreground underline-offset-2 hover:underline">
              Custo adicional {formatarMoeda(p.custo_adicional)}
              {p.desc_adicional ? ` (${p.desc_adicional})` : ""} · ver histórico
            </button>
          ) : null}
          {noPedido && (
            <button type="button" onClick={() => onVerPedido(noPedido.pedido.id)} className="grid gap-0.5 rounded-md border border-sky-500/30 bg-sky-500/5 px-2 py-1.5 text-left text-sky-100">
              <span className="flex items-center gap-1.5 font-medium">
                <TruckIcon className="size-3.5 shrink-0" /> Pedido #{noPedido.pedido.id}
                {noPedido.pedido.fornecedor_nome ? ` · ${noPedido.pedido.fornecedor_nome}` : ""}
              </span>
              <span className="text-[11px] text-sky-200/80 tabular-nums">
                {nomeDoItem(noPedido.item)}: aparelho {formatarMoeda(noPedido.item.custo_bruto)} + juros {formatarMoeda(noPedido.item.juros_diluido)} ={" "}
                {formatarMoeda(noPedido.item.custo_bruto + noPedido.item.juros_diluido)} na compra · + frete {formatarMoeda(noPedido.item.frete_diluido)} = {formatarMoeda(noPedido.item.custo_final)}
              </span>
            </button>
          )}
          {vendido && (
            <div className="grid gap-1 rounded-lg border border-green-500/30 bg-green-500/10 p-2.5">
              <p className="text-[11px] font-semibold tracking-wide text-green-300 uppercase">Venda</p>
              <LinhasDetalhe
                classeRotulo="text-green-200/70"
                linhas={[
                  ["Valor", <span key="v" className="font-medium tabular-nums">{formatarMoeda(p.preco_venda_final ?? 0)}</span>],
                  p.adicionais.length > 0 && ["Com adicionais", `${formatarMoeda(totaisDaVenda(p).valorTotal)} (${p.adicionais.reduce((a, x) => a + x.quantidade, 0)} item(ns) junto)`],
                  ...linhasDaVenda(p).filter((l) => l[0] !== "Comprado em"),
                ]}
              />
            </div>
          )}
          {(p.status === "devolvido" || p.status === "em_troca") && (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-amber-200">
              {p.status === "em_troca" ? "Em troca" : "Devolvido"}{p.troca_prevista ? ` (chega ${dataCurta(p.troca_prevista.slice(0, 10))})` : ""}{p.devolvido_em ? ` em ${dataCurta(p.devolvido_em.slice(0, 10))}` : ""}
              {p.devolucao_motivo ? `: ${p.devolucao_motivo}` : ""}
            </p>
          )}
          {(p.obsprod || p.obsprod2 || p.dados_exdono) && (
            <div className="grid gap-0.5 text-muted-foreground">
              {p.obsprod && <p className="whitespace-pre-line">{p.obsprod}</p>}
              {p.obsprod2 && <p>Serial: {p.obsprod2}</p>}
              {p.dados_exdono && <p className="whitespace-pre-line">Ex-dono: {p.dados_exdono}</p>}
            </div>
          )}
          {fotos.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
              {fotos.map((f) => (
                <button key={f.id} type="button" onClick={() => abrirAlbum(p.arquivos, p.arquivos.indexOf(f), p.produto ?? "Fotos")} className="aspect-square overflow-hidden rounded-md bg-muted">
                  <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
          {documentos.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {documentos.map((d, i) => (
                <button key={d.id} type="button" onClick={() => abrirAlbum(p.arquivos, p.arquivos.indexOf(d), p.produto ?? "Documentos")} className="flex items-center gap-1 rounded-md border px-2 py-1 text-muted-foreground hover:bg-muted/50">
                  <FileTextIcon className="size-3.5" /> Documento {documentos.length > 1 ? i + 1 : ""}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {podeVender(p.status) && (
              <Button size="sm" onClick={onVender}>
                <ShoppingBagIcon /> Vender
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onEditar}>
              <PencilIcon /> Editar cadastro
            </Button>
            <Button size="sm" variant="outline" onClick={onStatus}>
              <PencilIcon /> Status
            </Button>
            <Button size="sm" variant="outline" onClick={() => setCustos(true)}>
              <WrenchIcon /> Custos adicionais
            </Button>
            {emEstoque(p.status) && (
              <Button size="sm" variant="ghost" className="text-amber-300" onClick={onDevolver}>
                <Undo2Icon /> Devolver
              </Button>
            )}
          </div>
        </div>
      )}
      <CustosAdicionaisDialog produto={custos ? p : null} onFechar={() => setCustos(false)} />
    </Card>
  )
}
