// Histórico de vendas do Brick: busca, período, totais e detalhe de cada venda.
import { useMemo, useState } from "react"
import { AlertOctagonIcon, ArrowLeftRightIcon, PackageXIcon, BanknoteIcon, ChevronDownIcon, PencilIcon, SearchIcon, Undo2Icon, WrenchIcon } from "lucide-react"
import { toast } from "sonner"

import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cancelarVenda, excluirVendaAvulsa, totaisDaVenda, useEstoqueAdicionais, useInvalidarBrick, useInvalidarTudo, useVendasAvulsas, type ItemEstoque, type ProdutoBrick, type ProdutoCompleto, type VendaAvulsa } from "@/lib/api-brick"
import { abrirRecebimentos } from "@/components/VendaGlobal"
import { recebimentosPorData, type LinhaPagamento } from "@/lib/api-carteira"
import { nomeDoItem, usePagamentosBrick, usePedidos } from "@/lib/api-pedidos"
import { abrirAlbum } from "@/components/Album"
import { combinaBuscaVarios, textosDaData } from "@/lib/buscaValor"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { LinhasDetalhe, ResultadoVenda, diasEntre, linhasDaVenda, linhasDoAparelho } from "./DetalhesVenda"
import { PerdasDoAparelho } from "./PerdasBrick"
import { PrejuizoDialog } from "./PrejuizoDialog"
import { DevolucaoClienteDialog } from "./DevolucaoCliente"
import { VendaAvulsaDialog } from "./EstoqueAvulso"
import { CustosAdicionaisDialog, SeloManutencao } from "./CustosAdicionais"
import { teveManutencao, useCustosAdicionais } from "@/lib/api-custos-adicionais"
import { Grupos, SeletorAgrupamento, agrupar, chaveData, useAgrupamento } from "./Agrupamento"
import { FiltroPeriodo, descricaoDoPeriodo, noPeriodo, periodoAtual, type Periodo } from "./FiltroPeriodo"


type Item = { tipo: "aparelho"; p: ProdutoCompleto; data: string } | { tipo: "avulso"; v: VendaAvulsa; data: string }

const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "")

const NOMES_PAG: Record<string, string> = { dinheiro: "Dinheiro", pix: "Pix", cartao: "Cartão", misto: "Misto", nenhum: "Não detalhado" }
const OPCOES_AGRUPAR: [string, string][] = [
  ["nenhum", "Sem agrupar"],
  ["data", "Data"],
  ["pagamento", "Pagamento"],
]

export function HistoricoBrick({
  produtos,
  onEditarVenda,
  onTrocarAparelho,
  onLancarTransacao,
}: {
  produtos: ProdutoCompleto[]
  onEditarVenda: (p: ProdutoCompleto) => void
  /** Venda registrada com o aparelho errado: troca só o aparelho */
  onTrocarAparelho: (p: ProdutoCompleto) => void
  /** Lançar (e ligar) a transação do recebimento desta venda */
  onLancarTransacao: (p: ProdutoCompleto) => void
}) {
  const [busca, setBusca] = useState("")
  const [periodo, setPeriodo] = useState<Periodo>(periodoAtual)
  const [agrupamento, setAgrupamento] = useAgrupamento("vendas")
  const avulsas = useVendasAvulsas()
  const itensEstoque = useEstoqueAdicionais()
  const pagamentos = usePagamentosBrick()
  const pedidos = usePedidos()
  const [editandoAvulsa, setEditandoAvulsa] = useState<{ item: ItemEstoque; v: VendaAvulsa } | null>(null)
  const nomeItem = (id: number) => itensEstoque.data?.find((i) => i.id === id)?.nome ?? `Item ${id}`

  const viaDe = (p: ProdutoCompleto) => {
    const metodos = new Set((pagamentos.data ?? []).filter((x) => x.produto_id === p.id && x.tipo === "venda" && x.metodo).map((x) => x.metodo as string))
    if (metodos.size === 0 && p.forma_pagamento) {
      // Venda antiga, sem detalhe: tenta ler a anotação
      const f = chaveNome(p.forma_pagamento)
      if (f.includes("pix")) metodos.add("pix")
      if (f.includes("cart")) metodos.add("cartao")
      if (f.includes("dinheiro") || f.includes("especie")) metodos.add("dinheiro")
    }
    return metodos.size === 0 ? "nenhum" : metodos.size > 1 ? "misto" : [...metodos][0]
  }

  const { lista, buscando } = useMemo(() => {
    const q = chaveNome(busca)
    const todos: Item[] = [
      ...produtos.filter((p) => p.status === "vendido").map((p): Item => ({ tipo: "aparelho", p, data: (p.data_venda ?? "").slice(0, 10) })),
      ...(avulsas.data ?? []).map((v): Item => ({ tipo: "avulso", v, data: v.data })),
    ]
    // Pedido de fornecedor de cada aparelho (fornecedor, contato, item, número do pedido)
    const doPedido = new Map<number, string>()
    for (const pd of pedidos.data ?? [])
      for (const it of pd.itens)
        if (it.produto_id) doPedido.set(it.produto_id, [`pedido#${pd.id};`, pd.fornecedor_nome, pd.fornecedor_contato, soDigitos(pd.fornecedor_contato), nomeDoItem(it), pd.observacao, textosDaData(pd.data_pedido)].filter(Boolean).join(" "))
    // Tudo o que se sabe do aparelho: o produto, quem comprou, de quem veio, o pedido, a venda e os adicionais
    const texto = (i: Item) => {
      if (i.tipo !== "aparelho") {
        const v = i.v
        const ref = v.venda_ref_produto_id ? produtos.find((p) => p.id === v.venda_ref_produto_id) : null
        return [`${nomeItem(v.item_id)} avulso`, v.comprador, v.comprador_contato, soDigitos(v.comprador_contato), v.forma_pagamento, v.obs, ref?.produto].filter(Boolean).join(" ")
      }
      const p = i.p
      return [
        p.produto, p.categoria, p.obsprod, p.obsprod2, p.desc_adicional, `#${p.id}`,
        p.comprador, p.comprador_contato, soDigitos(p.comprador_contato), p.comprador_endereco, p.obsvenda, p.forma_pagamento, NOMES_PAG[viaDe(p)],
        p.negociante, p.negociante_contato, soDigitos(p.negociante_contato), p.dados_exdono, p.vendedor_endereco,
        doPedido.get(p.id),
        ...p.adicionais.map((a) => nomeItem(a.item_id)),
        textosDaData(p.dtcompra), textosDaData(p.devolvido_em), p.devolucao_motivo,
      ].filter(Boolean).join(" ")
    }
    const valores = (i: Item) =>
      i.tipo === "aparelho"
        ? [totaisDaVenda(i.p).valorTotal, i.p.preco_venda_final, i.p.preco_venda, i.p.custo_total, i.p.custo, i.p.custo_adicional, totaisDaVenda(i.p).lucroTotal, totaisDaVenda(i.p).lucroAparelho]
        : [i.v.preco_venda_unitario * i.v.quantidade]
    // Cada palavra digitada precisa aparecer em algum lugar ("iphone 13 henrique", "carva 87%")
    // "pedido #1" ou "pedido 1" vira um termo só, que acha exatamente o pedido 1 (e não o 12)
    const termos = busca.replace(/r\$\s*/gi, "").replace(/pedido\s*#?\s*(\d+)/gi, "pedido#$1;").split(/\s+/).filter(Boolean)
    // Com texto na busca, vale para todos os períodos
    const filtrados = q
      ? todos.filter((i) => {
          const t = [texto(i), textosDaData(i.data)]
          const v = valores(i)
          return termos.every((termo) => combinaBuscaVarios(termo, t, v))
        })
      : todos.filter((i) => noPeriodo(periodo, i.data))
    return { lista: filtrados.sort((a, b) => b.data.localeCompare(a.data)), buscando: !!q }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos, avulsas.data, itensEstoque.data, pedidos.data, pagamentos.data, busca, periodo])

  const valorDe = (i: Item) => (i.tipo === "aparelho" ? totaisDaVenda(i.p).valorTotal : i.v.preco_venda_unitario * i.v.quantidade)
  const lucroDe = (i: Item) => (i.tipo === "aparelho" ? totaisDaVenda(i.p).lucroTotal : i.v.lucro_unitario * i.v.quantidade)
  const totais = useMemo(() => ({ faturamento: lista.reduce((a, i) => a + valorDe(i), 0), lucro: lista.reduce((a, i) => a + lucroDe(i), 0) }), [lista])
  const grupos = useMemo(() => {
    if (agrupamento === "data") return agrupar(lista, (i) => chaveData(i.data), valorDe, true)
    if (agrupamento === "pagamento") return agrupar(lista, (i) => { const v = i.tipo === "aparelho" ? viaDe(i.p) : "nenhum"; return { id: v, rotulo: NOMES_PAG[v] ?? v } }, valorDe)
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, agrupamento, pagamentos.data])

  const comTransacao = useMemo(() => new Set((pagamentos.data ?? []).filter((x) => x.tipo === "venda" && x.produto_id && x.transacao_id).map((x) => x.produto_id!)), [pagamentos.data])
  const renderItem = (i: Item) =>
    i.tipo === "aparelho" ? (
      <CartaoVenda
        key={`p${i.p.id}`}
        p={i.p}
        via={viaDe(i.p)}
        temTransacao={comTransacao.has(i.p.id)}
        onEditar={() => onEditarVenda(i.p)}
        onTrocar={() => onTrocarAparelho(i.p)}
        onTransacao={() => onLancarTransacao(i.p)}
      />
    ) : (
      <CartaoAvulso
        key={`a${i.v.id}`}
        v={i.v}
        nome={nomeItem(i.v.item_id)}
        temTransacao={(pagamentos.data ?? []).some((x) => x.venda_adicional_id === i.v.id && !!x.transacao_id)}
        linhas={(pagamentos.data ?? [])
          .filter((x) => x.venda_adicional_id === i.v.id && x.tipo === "venda" && !x.transacao_id && (x.metodo === "pix" || x.metodo === "cartao" || x.metodo === "dinheiro"))
          .map((x) => ({ metodo: x.metodo as LinhaPagamento["metodo"], valor: x.valor, data: x.data?.slice(0, 10) }))}
        ref_={i.v.venda_ref_produto_id ? (produtos.find((p) => p.id === i.v.venda_ref_produto_id) ?? null) : null}
        onEditar={() => {
          const item = itensEstoque.data?.find((x) => x.id === i.v.item_id)
          if (item) setEditandoAvulsa({ item, v: i.v })
          else toast.error("O item desta venda não está mais no estoque de itens")
        }}
      />
    )

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto, IMEI, comprador, fornecedor, pedido, valor, data..." className="pl-9" />
        </div>
        {buscando ? (
          <p className="rounded-lg bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">Buscando em todos os períodos. Limpe a busca para voltar ao filtro: {descricaoDoPeriodo(periodo)}.</p>
        ) : (
          <FiltroPeriodo periodo={periodo} onChange={setPeriodo} />
        )}
        <SeletorAgrupamento valor={agrupamento} opcoes={OPCOES_AGRUPAR} onChange={setAgrupamento} />
      </div>
      <Card className="grid min-w-0 grid-cols-3 gap-2 px-3 py-3 text-xs sm:px-4">
        <div className="min-w-0">
          <span className="block truncate text-muted-foreground">Vendas</span>
          <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold tabular-nums">{lista.length}</span>
        </div>
        <div className="min-w-0">
          <span className="block truncate text-muted-foreground">Faturamento</span>
          <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold tabular-nums">{formatarMoeda(totais.faturamento)}</span>
        </div>
        <div className="min-w-0">
          <span className="block truncate text-muted-foreground">Lucro</span>
          <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold text-green-400 tabular-nums">{formatarMoeda(totais.lucro)}</span>
        </div>
      </Card>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma venda {buscando ? "com essa busca" : "neste período"}.</p>
      ) : grupos ? (
        <Grupos grupos={grupos} render={renderItem} />
      ) : (
        lista.map(renderItem)
      )}
      <VendaAvulsaDialog item={editandoAvulsa?.item ?? null} venda={editandoAvulsa?.v} onFechar={() => setEditandoAvulsa(null)} />
    </div>
  )
}

function CartaoAvulso({
  v,
  nome,
  temTransacao,
  linhas,
  ref_,
  onEditar,
}: {
  v: VendaAvulsa
  nome: string
  temTransacao: boolean
  /** Como foi pago (com a data em que cada parte cai) */
  linhas: LinhaPagamento[]
  ref_: ProdutoCompleto | null
  onEditar: () => void
}) {
  const invalidar = useInvalidarTudo()
  const total = v.preco_venda_unitario * v.quantidade
  return (
    <Card className="gap-1.5 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium break-words">
            {v.quantidade}× {nome} <span className="text-xs font-normal text-muted-foreground">avulso</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {dataCurta(v.data)}
            {v.hora && v.hora !== "12:00" ? ` ${v.hora}` : ""}
            {v.comprador ? ` · ${v.comprador}` : ""}
          </p>
          <p className="flex min-w-0 flex-wrap gap-1 text-[10px]">
            {v.forma_pagamento && <span className="rounded border px-1 py-px text-muted-foreground">{v.forma_pagamento}</span>}
            {temTransacao && <span className="rounded border border-emerald-500/40 px-1 py-px text-emerald-300">transação ligada</span>}
            {ref_ && <span className="rounded border border-sky-500/40 px-1 py-px text-sky-300">cliente do {ref_.produto}</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums">{formatarMoeda(total)}</p>
          <p className="text-[11px] text-green-400 tabular-nums">lucro {formatarMoeda(v.lucro_unitario * v.quantidade)}</p>
        </div>
      </div>
      {v.obs && <p className="text-[11px] break-words text-muted-foreground">{v.obs}</p>}
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="outline" className="h-7 px-2" onClick={onEditar}>
          <PencilIcon /> Editar
        </Button>
        {!temTransacao && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2"
            onClick={() =>
              recebimentosPorData(linhas, v.data, total).length === 0
                ? toast.info("Foi tudo em dinheiro: fica na carteira, não vai para o extrato")
                : abrirRecebimentos(
                {
                  produto: { id: -v.id, produto: `${v.quantidade}× ${nome}`, comprador: v.comprador, categoria: null } as ProdutoBrick,
                  hora: v.hora && v.hora !== "12:00" ? v.hora : undefined,
                  avulsa: { id: v.id },
                },
                recebimentosPorData(linhas, v.data, total),
                v.data,
              )
            }
          >
            <BanknoteIcon /> Lançar no extrato
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-muted-foreground"
          onClick={async () => {
            if (!(await perguntar({ titulo: "Desfazer esta venda avulsa?", descricao: `${v.quantidade}× ${nome} voltam ao estoque de itens.${temTransacao ? " A transação do extrato continua lá (exclua por lá se quiser)." : ""}`, sim: "Desfazer", nao: "Cancelar" }))) return
            void excluirVendaAvulsa(v)
              .then(() => invalidar())
              .then(() => toast.success("Venda avulsa desfeita"))
              .catch((e: Error) => toast.error("Não foi possível desfazer", { description: e.message }))
          }}
        >
          <Undo2Icon /> Desfazer
        </Button>
      </div>
    </Card>
  )
}

function CartaoVenda({ p, onEditar, onTrocar, onTransacao, temTransacao, via }: { p: ProdutoCompleto; onEditar: () => void; onTrocar: () => void; onTransacao: () => void; temTransacao: boolean; via: string }) {
  const [aberto, setAberto] = useState(false)
  const [prejuizo, setPrejuizo] = useState(false)
  const [devolveu, setDevolveu] = useState(false)
  const [custos, setCustos] = useState(false)
  const historicoCustos = useCustosAdicionais()
  const manutencao = teveManutencao(p, historicoCustos.data?.get(p.id))
  const t = totaisDaVenda(p)
  const invalidar = useInvalidarBrick()
  const capa = p.arquivos.find((a) => a.ehImagem)
  const dias = diasEntre(p.dtcompra, p.data_venda)

  async function desfazer() {
    const ok = await perguntar({
      titulo: "Desfazer esta venda?",
      descricao: `${p.produto} volta para o estoque como disponível${p.adicionais.length ? " e os adicionais voltam para o estoque de adicionais" : ""}. Os dados do comprador ficam guardados.`,
      sim: "Desfazer venda",
      nao: "Cancelar",
    })
    if (!ok) return
    try {
      await cancelarVenda(p)
      await invalidar()
      toast.success("Venda desfeita", { description: `${p.produto} voltou para o estoque` })
    } catch (e) {
      toast.error("Não foi possível desfazer", { description: (e as Error).message })
    }
  }

  return (
    <Card className="min-w-0 gap-0 overflow-hidden py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex w-full min-w-0 items-center gap-3 p-3 text-left">
        {capa ? (
          <span
            role="button"
            tabIndex={0}
            aria-label="Abrir fotos"
            onClick={(e) => {
              e.stopPropagation()
              abrirAlbum(p.arquivos, p.arquivos.indexOf(capa), p.produto ?? "Fotos")
            }}
            className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted"
          >
            <img src={capa.url} alt="" loading="lazy" className="size-full object-cover" />
          </span>
        ) : (
          <div className="size-12 shrink-0 rounded-lg bg-muted" />
        )}
        <div className="grid min-w-0 flex-1 gap-0.5">
          {/* 1ª linha: o aparelho (até 2 linhas) */}
          <p className="flex items-start gap-1.5 text-sm leading-snug font-medium">
            <span className="line-clamp-2 min-w-0">{p.produto}</span>
            {manutencao && <SeloManutencao />}
          </p>
          {/* 2ª linha: quando · para quem */}
          <p className="truncate text-xs text-muted-foreground">
            {p.data_venda ? dataCurta(p.data_venda.slice(0, 10)) : "sem data"}
            {p.comprador ? ` · ${p.comprador}` : ""}
          </p>
          {/* 3ª linha: etiquetas curtas (pagamento, dias em estoque, transação) */}
          <p className="flex min-w-0 flex-wrap gap-1 text-[10px]">
            <span className="rounded border px-1 py-px text-muted-foreground">{NOMES_PAG[via] ?? via}</span>
            {dias != null && <span className="rounded border px-1 py-px text-muted-foreground">{dias}d em estoque</span>}
            {temTransacao && <span className="rounded border border-emerald-500/40 px-1 py-px text-emerald-300">transação ligada</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums">{formatarMoeda(t.valorTotal)}</p>
          <p className={cn("text-[11px] tabular-nums", t.lucroTotal >= 0 ? "text-emerald-400" : "text-rose-400")}>+{formatarMoeda(t.lucroTotal)}</p>
          <p className="text-[10px] text-muted-foreground tabular-nums">{t.margem.toFixed(0)}%</p>
        </div>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <CardContent className="grid min-w-0 gap-3 border-t px-3 py-3 text-xs">
          <ResultadoVenda p={p} />
          <PerdasDoAparelho p={p} />
          <LinhasDetalhe linhas={linhasDaVenda(p)} />
          {linhasDoAparelho(p).some((l) => l[1]) && (
            <div className="grid gap-1.5 border-t pt-3">
              <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Aparelho</p>
              <LinhasDetalhe linhas={linhasDoAparelho(p)} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5 border-t pt-3 [&>button]:min-w-0">
            <Button size="sm" variant="outline" onClick={onEditar}>
              <PencilIcon /> Editar venda
            </Button>
            <Button size="sm" variant="outline" onClick={onTrocar}>
              <ArrowLeftRightIcon /> Trocar aparelho
            </Button>
            {!temTransacao && (
              <Button size="sm" variant="outline" onClick={onTransacao}>
                <BanknoteIcon /> Lançar transação
              </Button>
            )}
            <Button size="sm" variant="ghost" className={cn("text-muted-foreground", temTransacao && "col-span-2")} onClick={() => void desfazer()}>
              <Undo2Icon /> Desfazer venda
            </Button>
            <Button size="sm" variant="outline" className="col-span-2" onClick={() => setCustos(true)}>
              <WrenchIcon /> Custos adicionais{p.custo_adicional ? ` (${formatarMoeda(p.custo_adicional)})` : ""}
            </Button>
            <Button size="sm" variant="outline" className="col-span-2 border-orange-500/40 text-orange-300" onClick={() => setDevolveu(true)}>
              <PackageXIcon /> Cliente devolveu (defeito, troca ou reembolso)
            </Button>
            <Button size="sm" variant="ghost" className="col-span-2 text-red-300" onClick={() => setPrejuizo(true)}>
              <AlertOctagonIcon /> Registrar ressarcimento ou prejuízo
            </Button>
          </div>
        </CardContent>
      )}
      <DevolucaoClienteDialog produto={devolveu ? p : null} onFechar={() => setDevolveu(false)} />
      <CustosAdicionaisDialog produto={custos ? p : null} onFechar={() => setCustos(false)} />
      <PrejuizoDialog aberto={prejuizo} onFechar={() => setPrejuizo(false)} produtoId={p.id} tipoInicial="venda_ressarcimento" titulo={`Prejuízo · ${p.produto ?? "venda"}`} />
    </Card>
  )
}
