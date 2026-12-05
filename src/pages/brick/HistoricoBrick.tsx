// Histórico de vendas do Brick: busca, período, totais e detalhe de cada venda.
import { useMemo, useState } from "react"
import { AlertOctagonIcon, ArrowLeftRightIcon, BanknoteIcon, ChevronDownIcon, PencilIcon, SearchIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cancelarVenda, excluirVendaAvulsa, totaisDaVenda, useEstoqueAdicionais, useInvalidarBrick, useInvalidarTudo, useVendasAvulsas, type ProdutoCompleto, type VendaAvulsa } from "@/lib/api-brick"
import { usePagamentosBrick } from "@/lib/api-pedidos"
import { abrirAlbum } from "@/components/Album"
import { combinaBuscaVarios, textosDaData } from "@/lib/buscaValor"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { PrejuizoDialog } from "./PrejuizoDialog"
import { Grupos, SeletorAgrupamento, agrupar, chaveData, useAgrupamento } from "./Agrupamento"
import { FiltroPeriodo, descricaoDoPeriodo, noPeriodo, periodoAtual, type Periodo } from "./FiltroPeriodo"

const diasEntre = (a: string | null, b: string | null) =>
  a && b ? Math.max(0, Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)) : null

type Item = { tipo: "aparelho"; p: ProdutoCompleto; data: string } | { tipo: "avulso"; v: VendaAvulsa; data: string }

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
    const texto = (i: Item) =>
      i.tipo === "aparelho"
        ? [i.p.produto, i.p.obsprod, i.p.obsprod2, i.p.comprador, i.p.comprador_contato, i.p.negociante, i.p.obsvenda, i.p.categoria, i.p.forma_pagamento].filter(Boolean).join(" ")
        : `${nomeItem(i.v.item_id)} avulso`
    // Com texto na busca, vale para todos os períodos
    const filtrados = q
      ? todos.filter((i) => combinaBuscaVarios(busca, [texto(i), textosDaData(i.data)], i.tipo === "aparelho" ? [totaisDaVenda(i.p).valorTotal, i.p.preco_venda_final, i.p.custo_total, totaisDaVenda(i.p).lucroTotal] : [i.v.preco_venda_unitario * i.v.quantidade]))
      : todos.filter((i) => noPeriodo(periodo, i.data))
    return { lista: filtrados.sort((a, b) => b.data.localeCompare(a.data)), buscando: !!q }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos, avulsas.data, itensEstoque.data, busca, periodo])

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
    ) : <CartaoAvulso key={`a${i.v.id}`} v={i.v} nome={nomeItem(i.v.item_id)} />

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto, IMEI, comprador, valor ou data (busca em tudo)" className="pl-9" />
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
    </div>
  )
}

function CartaoAvulso({ v, nome }: { v: VendaAvulsa; nome: string }) {
  const invalidar = useInvalidarTudo()
  return (
    <Card className="gap-0 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium break-words">
            {v.quantidade}× {nome} <span className="text-xs font-normal text-muted-foreground">avulso</span>
          </p>
          <p className="text-xs text-muted-foreground">{dataCurta(v.data)}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums">{formatarMoeda(v.preco_venda_unitario * v.quantidade)}</p>
          <p className="text-[11px] text-green-400 tabular-nums">lucro {formatarMoeda(v.lucro_unitario * v.quantidade)}</p>
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Desfazer venda avulsa"
          title="Desfazer (volta ao estoque)"
          onClick={async () => {
            if (!(await perguntar({ titulo: "Desfazer esta venda avulsa?", descricao: `${v.quantidade}× ${nome} voltam ao estoque de itens.`, sim: "Desfazer", nao: "Cancelar" }))) return
            void excluirVendaAvulsa(v)
              .then(() => invalidar())
              .then(() => toast.success("Venda avulsa desfeita"))
              .catch((e: Error) => toast.error("Não foi possível desfazer", { description: e.message }))
          }}
        >
          <Undo2Icon />
        </Button>
      </div>
    </Card>
  )
}

function CartaoVenda({ p, onEditar, onTrocar, onTransacao, temTransacao, via }: { p: ProdutoCompleto; onEditar: () => void; onTrocar: () => void; onTransacao: () => void; temTransacao: boolean; via: string }) {
  const [aberto, setAberto] = useState(false)
  const [prejuizo, setPrejuizo] = useState(false)
  const t = totaisDaVenda(p)
  const estoque = useEstoqueAdicionais()
  const invalidar = useInvalidarBrick()
  const capa = p.arquivos.find((a) => a.ehImagem)
  const dias = diasEntre(p.dtcompra, p.data_venda)
  const nomeItem = (id: number) => estoque.data?.find((i) => i.id === id)?.nome ?? `Item ${id}`
  const imei = p.obsprod?.match(/\b\d{15}\b/)?.[0] ?? null
  // Observação do aparelho sem o IMEI (que já aparece à parte)
  const obsAparelho = (imei ? (p.obsprod ?? "").replace(imei, "").replace(/imei[:\s]*/i, "") : (p.obsprod ?? "")).trim()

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
          <p className="line-clamp-2 text-sm leading-snug font-medium">{p.produto}</p>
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
        <CardContent className="grid gap-2.5 border-t px-3 py-3 text-xs">
          {/* Valores: custo → venda = lucro */}
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2">
            <Dado rotulo="Custo" valor={formatarMoeda(t.custoTotal)} />
            <Dado rotulo="Venda" valor={formatarMoeda(t.valorTotal)} />
            <Dado rotulo={`Lucro · ${t.margem.toFixed(1)}%`} valor={formatarMoeda(t.lucroTotal)} classe={t.lucroTotal >= 0 ? "text-emerald-400" : "text-rose-400"} />
          </div>
          {p.adicionais.length > 0 && (
            <div className="grid gap-0.5">
              <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                Aparelho {formatarMoeda(t.valorAparelho)} (lucro {formatarMoeda(t.lucroAparelho)}) + adicionais
              </p>
              {p.adicionais.map((a) => (
                <p key={a.id} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {a.quantidade}× {nomeItem(a.item_id)}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatarMoeda(a.preco_venda_unitario * a.quantidade)} · +{formatarMoeda(a.lucro_unitario * a.quantidade)}
                  </span>
                </p>
              ))}
            </div>
          )}
          {/* Datas */}
          <div className="grid grid-cols-3 gap-2">
            <Dado rotulo="Comprado" valor={p.dtcompra ? dataCurta(p.dtcompra.slice(0, 10)) : "—"} />
            <Dado rotulo="Vendido" valor={p.data_venda ? dataCurta(p.data_venda.slice(0, 10)) : "—"} />
            <Dado rotulo="Em estoque" valor={dias != null ? `${dias} dia${dias === 1 ? "" : "s"}` : "—"} />
          </div>
          {/* Pessoas e pagamento */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {(p.comprador || p.comprador_contato) && <Dado rotulo="Comprador" valor={[p.comprador, p.comprador_contato].filter(Boolean).join(" · ")} />}
            {p.negociante && <Dado rotulo="Negociante" valor={[p.negociante, p.negociante_contato].filter(Boolean).join(" · ")} />}
            {p.forma_pagamento && <Dado rotulo="Pagamento" valor={p.forma_pagamento} largo />}
            {imei && <Dado rotulo="IMEI" valor={imei} />}
            {p.obsprod2 && <Dado rotulo="Serial" valor={p.obsprod2} />}
          </div>
          {(p.obsvenda || obsAparelho || p.dados_exdono) && (
            <div className="grid gap-1 text-muted-foreground">
              {p.obsvenda && <p className="whitespace-pre-line"><span className="text-foreground/80">Obs. da venda:</span> {p.obsvenda}</p>}
              {obsAparelho && <p className="whitespace-pre-line"><span className="text-foreground/80">Obs. do aparelho:</span> {obsAparelho}</p>}
              {p.dados_exdono && <p className="whitespace-pre-line"><span className="text-foreground/80">Ex-dono:</span> {p.dados_exdono}</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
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
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => void desfazer()}>
              <Undo2Icon /> Desfazer venda
            </Button>
            <Button size="sm" variant="ghost" className="text-red-300" onClick={() => setPrejuizo(true)}>
              <AlertOctagonIcon /> Ressarci cliente / prejuízo
            </Button>
          </div>
        </CardContent>
      )}
      <PrejuizoDialog aberto={prejuizo} onFechar={() => setPrejuizo(false)} produtoId={p.id} tipoInicial="venda_ressarcimento" titulo={`Prejuízo · ${p.produto ?? "venda"}`} />
    </Card>
  )
}

/** Um dado com o rótulo pequeno em cima */
function Dado({ rotulo, valor, classe, largo }: { rotulo: string; valor: string; classe?: string; largo?: boolean }) {
  return (
    <div className={cn("min-w-0", largo && "col-span-2")}>
      <span className="block truncate text-[10px] text-muted-foreground">{rotulo}</span>
      <span className={cn("block font-medium break-words tabular-nums", classe)}>{valor}</span>
    </div>
  )
}
