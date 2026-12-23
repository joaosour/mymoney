// Pedidos de fornecedor do Brick: histórico, andamento (pendente, a caminho, recebido), aparelhos,
// transações ligadas e o resultado de cada pedido (lucro ou prejuízo). A lista funciona como um
// extrato: agrupada por mês ou por fornecedor, com o que ainda vai chegar (previsto) em destaque.
import { useMemo, useState } from "react"
import { CalendarClockIcon, CheckIcon, ChevronDownIcon, PackageIcon, PencilIcon, SearchIcon, TruckIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useInvalidarBrick, useProdutosBrick } from "@/lib/api-brick"
import {
  STATUS_PEDIDO,
  mudarStatusPedido,
  nomeDoItem,
  resumoDoPedido,
  totaisDoRateio,
  usePagamentosBrick,
  usePedidos,
  type Pedido,
  type ResumoPedido,
  type StatusPedido,
} from "@/lib/api-pedidos"
import { usePrejuizos } from "@/lib/api-prejuizos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, hojeISO, nomeCompetencia } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { SeloSituacao } from "./PedidoForm"
import { ResumoFinanceiro, resultadoDoPedido } from "./ResumoPedido"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

type Filtro = "todos" | "andamento" | "recebido" | "cancelado"
type Agrupar = "data" | "fornecedor"
const CHAVE_AGRUPAR = "mymoney:brick:pedidos-agrupar"

const emAndamento = (s: StatusPedido) => s === "pendente" || s === "em_transito"
/** Data que conta no extrato: a entrega (real ou prevista) ou, sem ela, a do pedido */
const dataDoPedido = (p: Pedido) => p.data_entrega_real ?? (emAndamento(p.status) ? p.data_entrega_prevista : null) ?? p.data_pedido

export function PedidosBrick({ onEditar, abrirId }: { onEditar: (id: number) => void; abrirId?: number | null }) {
  const pedidos = usePedidos()
  const produtos = useProdutosBrick()
  const pagamentos = usePagamentosBrick()
  const prejuizos = usePrejuizos()
  const [filtro, setFiltro] = useState<Filtro>("todos")
  const [busca, setBusca] = useState("")
  const [agrupar, setAgrupar] = useState<Agrupar>(() => {
    try {
      return localStorage.getItem(CHAVE_AGRUPAR) === "fornecedor" ? "fornecedor" : "data"
    } catch {
      return "data"
    }
  })
  const mapaProdutos = useMemo(() => new Map((produtos.data ?? []).map((p) => [p.id, p])), [produtos.data])

  const linhas = useMemo(
    () => (pedidos.data ?? []).map((p) => ({ pedido: p, resumo: resumoDoPedido(p, pagamentos.data ?? [], mapaProdutos, prejuizos.data ?? []) })),
    [pedidos.data, pagamentos.data, mapaProdutos, prejuizos.data],
  )
  const contagem = {
    todos: linhas.length,
    andamento: linhas.filter((l) => emAndamento(l.pedido.status)).length,
    recebido: linhas.filter((l) => l.pedido.status === "recebido").length,
    cancelado: linhas.filter((l) => l.pedido.status === "cancelado").length,
  }
  const lista = useMemo(() => {
    const q = chaveNome(busca)
    return linhas
      .filter((l) => (filtro === "todos" ? true : filtro === "andamento" ? emAndamento(l.pedido.status) : l.pedido.status === filtro))
      .filter((l) => !q || chaveNome([l.pedido.fornecedor_nome, l.pedido.codigo_rastreio, String(l.pedido.id), ...l.pedido.itens.map((i) => i.modelo)].filter(Boolean).join(" ")).includes(q))
  }, [linhas, filtro, busca])

  // Grupos do extrato: por mês (da entrega, real ou prevista) ou por fornecedor
  const grupos = useMemo(() => {
    const mapa = new Map<string, typeof lista>()
    const ordenada = [...lista].sort((a, b) => dataDoPedido(b.pedido).localeCompare(dataDoPedido(a.pedido)) || b.pedido.id - a.pedido.id)
    for (const l of ordenada) {
      const chave = agrupar === "fornecedor" ? l.pedido.fornecedor_nome?.trim() || "Fornecedor sem nome" : nomeCompetencia(dataDoPedido(l.pedido).slice(0, 7) + "-01")
      mapa.set(chave, [...(mapa.get(chave) ?? []), l])
    }
    const lista2 = [...mapa.entries()].map(([nome, itens]) => ({
      nome,
      itens,
      aparelhos: itens.reduce((a, l) => a + l.pedido.itens.length, 0),
      total: itens.reduce((a, l) => a + (l.resumo.pago || totaisDoRateio(l.pedido.itens).total), 0),
      previstos: itens.filter((l) => emAndamento(l.pedido.status)).length,
    }))
    return agrupar === "fornecedor" ? lista2.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) : lista2
  }, [lista, agrupar])

  // O que ainda vai chegar
  const aChegar = linhas.filter((l) => emAndamento(l.pedido.status))
  const hoje = hojeISO()

  if (pedidos.isLoading || produtos.isLoading || pagamentos.isLoading)
    return (
      <div className="grid gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  if (pedidos.error)
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-6 text-sm text-destructive">Não foi possível carregar os pedidos: {pedidos.error.message}</CardContent>
      </Card>
    )
  if (linhas.length === 0)
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
          <TruckIcon className="size-8" />
          Nenhum pedido de fornecedor. Toque em “Pedido” para cadastrar.
        </CardContent>
      </Card>
    )

  const filtros: [Filtro, string][] = [
    ["todos", `Todos (${contagem.todos})`],
    ["andamento", `Em andamento (${contagem.andamento})`],
    ["recebido", `Recebidos (${contagem.recebido})`],
    ["cancelado", `Cancelados (${contagem.cancelado})`],
  ]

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
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Fornecedor, rastreio, modelo..." className="pl-9" />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
        <span className="text-muted-foreground">Agrupar</span>
        <div className="grid grid-cols-2 gap-1 rounded-lg border p-0.5">
          {(
            [
              ["data", "Data"],
              ["fornecedor", "Fornecedor"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setAgrupar(v)
                try {
                  localStorage.setItem(CHAVE_AGRUPAR, v)
                } catch {
                  /* sem armazenamento */
                }
              }}
              className={cn("rounded-md px-2.5 py-1 font-medium whitespace-nowrap text-muted-foreground", agrupar === v && "bg-primary text-primary-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-indigo-400" /> previsto
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-emerald-400" /> recebido
          </span>
        </span>
      </div>
      {aChegar.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-indigo-500/40 bg-linear-to-r from-indigo-500/15 via-indigo-500/5 to-transparent px-3 py-2 text-xs">
          <CalendarClockIcon className="size-4 shrink-0 text-indigo-300" />
          <span className="min-w-0 flex-1">
            <span className="font-medium text-indigo-100">
              {aChegar.length} pedido(s) a receber · {aChegar.reduce((a, l) => a + l.pedido.itens.length, 0)} aparelho(s)
            </span>
            <span className="block text-indigo-200/80">
              {aChegar
                .map((l) => l.pedido.data_entrega_prevista)
                .filter((d): d is string => !!d)
                .sort()
                .slice(0, 1)
                .map((d) => `próxima entrega prevista ${dataCurta(d)}${d < hoje ? " (atrasada)" : ""}`)[0] ?? "sem data de entrega prevista"}
            </span>
          </span>
          <span className="shrink-0 font-semibold text-indigo-100 tabular-nums">{formatarMoeda(aChegar.reduce((a, l) => a + (l.resumo.pago || totaisDoRateio(l.pedido.itens).total), 0))}</span>
        </div>
      )}
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhum pedido neste filtro.</p>
      ) : (
        grupos.map((g) => (
          <section key={g.nome} className="grid min-w-0 grid-cols-1 gap-2">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-2 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <span className="min-w-0 break-words">{g.nome}</span>
              <span className="font-normal tracking-normal normal-case tabular-nums">
                {g.itens.length} pedido(s) · {g.aparelhos} aparelho(s){g.previstos > 0 ? ` · ${g.previstos} previsto(s)` : ""} · {formatarMoeda(g.total)}
              </span>
            </h3>
            {g.itens.map((l) => (
              <CartaoPedido key={l.pedido.id} pedido={l.pedido} resumo={l.resumo} inicialAberto={abrirId === l.pedido.id} onEditar={() => onEditar(l.pedido.id)} />
            ))}
          </section>
        ))
      )}
    </div>
  )
}

function CartaoPedido({ pedido, resumo, inicialAberto, onEditar }: { pedido: Pedido; resumo: ResumoPedido; inicialAberto: boolean; onEditar: () => void }) {
  const [aberto, setAberto] = useState(inicialAberto)
  const [verDevolvidos, setVerDevolvidos] = useState(false)
  const devolvidos = resumo.linhas.filter((l) => l.situacao === "devolvido" || l.situacao === "troca")
  const invalidar = useInvalidarBrick()
  const st = STATUS_PEDIDO[pedido.status]
  const previsto = emAndamento(pedido.status)
  const atrasado = previsto && !!pedido.data_entrega_prevista && pedido.data_entrega_prevista < hojeISO()
  const custos = totaisDoRateio(pedido.itens)
  const diferenca = Math.round((resumo.pago - custos.total) * 100) / 100

  async function mudar(status: StatusPedido) {
    try {
      await mudarStatusPedido(pedido, status)
      await invalidar()
      toast.success(status === "recebido" ? "Pedido recebido" : `Pedido: ${STATUS_PEDIDO[status].rotulo.toLowerCase()}`, {
        action: botaoDesfazer(`Pedido: ${STATUS_PEDIDO[status].rotulo.toLowerCase()}`, () => void mudarStatusPedido(pedido, pedido.status).then(() => invalidar()), `O pedido volta para “${STATUS_PEDIDO[pedido.status].rotulo.toLowerCase()}”.`),
      })
    } catch (e) {
      toast.error("Não foi possível mudar o pedido", { description: (e as Error).message })
    }
  }
  const { valor, final } = resultadoDoPedido(resumo)
  const comResultado = resumo.pago > 0

  return (
    <Card
      className={cn(
        "gap-0 overflow-hidden py-0",
        // Previsto (ainda não chegou) em destaque; recebido com a faixa verde
        atrasado
          ? "bg-linear-to-r from-amber-500/15 via-amber-500/5 to-transparent shadow-[inset_3px_0_0_0_var(--color-amber-400)]"
          : previsto
            ? "bg-linear-to-r from-indigo-500/15 via-indigo-500/5 to-transparent shadow-[inset_3px_0_0_0_var(--color-indigo-400)]"
            : pedido.status === "recebido" && "shadow-[inset_3px_0_0_0_var(--color-emerald-400)]",
      )}
    >
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="grid w-full min-w-0 grid-cols-1 gap-1.5 p-3 text-left">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <PackageIcon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{pedido.fornecedor_nome || "Fornecedor sem nome"}</p>
            <p className="truncate text-xs text-muted-foreground">
              Pedido #{pedido.id} · {dataCurta(pedido.data_pedido)}
              {pedido.data_entrega_real
                ? ` · chegou ${dataCurta(pedido.data_entrega_real)}`
                : previsto && pedido.data_entrega_prevista
                  ? ` · chega ${dataCurta(pedido.data_entrega_prevista)}${atrasado ? " (atrasado)" : " (previsto)"}`
                  : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatarMoeda(resumo.pago || custos.total)}</p>
            <span className={cn("rounded-full border px-1.5 py-px text-[10px] font-medium", st.classe)}>{st.rotulo}</span>
          </div>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
        </div>
        <p className="flex flex-wrap justify-between gap-x-3 text-[11px] text-muted-foreground">
          <span>
            {pedido.itens.length} aparelho(s)
            {resumo.emEstoque > 0 && ` · ${resumo.emEstoque} em estoque`}
            {resumo.vendidos > 0 && ` · ${resumo.vendidos} vendido(s)`}
          </span>
          {comResultado ? (
            <span className={cn("font-medium tabular-nums", valor < -0.5 ? "text-rose-400" : "text-emerald-400")}>
              {valor < -0.5 ? `${final ? "Prejuízo" : "Prejuízo previsto"} ${formatarMoeda(-valor)}` : `${final ? "Lucro" : "Lucro previsto"} ${formatarMoeda(Math.max(0, valor))}`}
            </span>
          ) : (
            <span>sem transação ligada</span>
          )}
        </p>
        {/* Só com a compra já ligada: sem transação nenhuma, o aviso acima já diz */}
        {resumo.pago > 0 && resumo.freteALigar > 0 && (
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
            <TruckIcon className="size-3.5 shrink-0" /> Falta ligar o frete ({formatarMoeda(resumo.freteALigar)} previsto)
          </p>
        )}
      </button>

      {/* Devolvidos e em troca: toque para ver quais são e o motivo */}
      {devolvidos.length > 0 && (
        <div className="grid gap-1.5 px-3 pb-3 text-xs">
          <button
            type="button"
            onClick={() => setVerDevolvidos((v) => !v)}
            aria-expanded={verDevolvidos}
            className="flex items-center gap-1.5 justify-self-start rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-1 font-medium text-red-200"
          >
            <Undo2Icon className="size-3.5" />
            {[resumo.devolvidos > 0 && `${resumo.devolvidos} devolvido(s)`, resumo.trocas > 0 && `${resumo.trocas} em troca`].filter(Boolean).join(" · ")}
            <ChevronDownIcon className={cn("size-3.5 transition-transform", verDevolvidos && "rotate-180")} />
          </button>
          {verDevolvidos && (
            <ul className="grid gap-1">
              {devolvidos.map(({ item, produto, situacao }) => (
                <li key={item.id} className={cn("grid gap-0.5 rounded-md border px-2.5 py-1.5", situacao === "troca" ? "border-amber-500/30 bg-amber-500/5" : "border-red-500/30 bg-red-500/5")}>
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 leading-snug break-words">{produto?.produto || nomeDoItem(item)}</span>
                    <SeloSituacao situacao={situacao} />
                    <span className="shrink-0 tabular-nums">{formatarMoeda(item.custo_bruto)}</span>
                  </div>
                  <p className={situacao === "troca" ? "text-amber-200" : "text-red-200"}>
                    Motivo: {item.devolucao_motivo || produto?.devolucao_motivo || "não informado"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {(item.devolvido_em ?? produto?.devolvido_em) ? `${situacao === "troca" ? "Em troca" : "Devolvido"} em ${dataCurta((item.devolvido_em ?? produto!.devolvido_em!).slice(0, 10))}` : "Sem data da devolução"}
                    {situacao === "troca"
                      ? (item.troca_prevista ?? produto?.troca_prevista)
                        ? ` · o novo chega ${dataCurta((item.troca_prevista ?? produto!.troca_prevista!).slice(0, 10))} (previsto)`
                        : " · sem data para o novo chegar"
                      : " · o fornecedor devolve o valor do aparelho"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {aberto && (
        <CardContent className="grid gap-3 border-t px-3 py-3 text-xs">
          <div className="grid gap-0.5 text-muted-foreground">
            {pedido.fornecedor_contato && <p>Contato: {pedido.fornecedor_contato}</p>}
            {pedido.codigo_rastreio && <p>Rastreio: {pedido.codigo_rastreio}</p>}
            <p>
              {pedido.data_envio ? `Enviado ${dataCurta(pedido.data_envio)}` : "Ainda não enviado"}
              {pedido.data_entrega_real ? ` · entregue ${dataCurta(pedido.data_entrega_real)}` : pedido.data_entrega_prevista ? ` · entrega prevista ${dataCurta(pedido.data_entrega_prevista)}` : ""}
            </p>
            {pedido.observacao && <p className="whitespace-pre-line">{pedido.observacao}</p>}
          </div>
          <ul className="grid gap-1">
            {resumo.linhas.map(({ item, produto, situacao }) => (
              <li key={item.id} className="grid min-w-0 gap-0.5 rounded-lg bg-muted/40 px-2.5 py-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 leading-snug break-words">{nomeDoItem(item)}</span>
                  <SeloSituacao situacao={situacao} />
                  <span className="shrink-0 font-medium tabular-nums">{formatarMoeda(item.custo_final || item.custo_bruto)}</span>
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  aparelho {formatarMoeda(item.custo_bruto)} + juros {formatarMoeda(item.juros_diluido)} = {formatarMoeda(item.custo_bruto + item.juros_diluido)} na compra · + frete {formatarMoeda(item.frete_diluido)}
                  {situacao === "vendido" && produto?.preco_venda_final != null
                    ? ` · vendido por ${formatarMoeda(produto.preco_venda_final)}`
                    : item.preco_venda_previsto > 0
                      ? ` · venda prevista ${formatarMoeda(item.preco_venda_previsto)}`
                      : ""}
                </p>
              </li>
            ))}
            {pedido.itens.length === 0 && <li className="text-muted-foreground">Sem aparelhos cadastrados neste pedido.</li>}
          </ul>
          {pedido.itens.length > 0 && (
            <div className="grid gap-1 rounded-lg border p-2.5">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Aparelhos ({pedido.itens.length})</span>
                <span className="tabular-nums">{formatarMoeda(custos.bruto)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Frete{pedido.itens.length > 1 && custos.frete > 0 ? ` (${formatarMoeda(pedido.itens[0].frete_diluido)} por aparelho)` : ""}</span>
                <span className="tabular-nums">{formatarMoeda(custos.frete)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Juros</span>
                <span className="tabular-nums">{formatarMoeda(custos.juros)}</span>
              </div>
              <div className="flex justify-between gap-3 font-medium">
                <span>Total do pedido</span>
                <span className="tabular-nums">{formatarMoeda(custos.total)}</span>
              </div>
              {resumo.pago > 0 &&
                (Math.abs(diferenca) < 0.05 ? (
                  <p className="text-emerald-400">Bate com as transações ligadas.</p>
                ) : resumo.freteALigar > 0 && Math.abs(diferenca + resumo.freteALigar) < 0.05 ? (
                  <p className="text-amber-300">
                    Transações ligadas: {formatarMoeda(resumo.pago)}. Falta só ligar o frete ({formatarMoeda(resumo.freteALigar)} previsto): ligue em Editar quando o fornecedor cobrar.
                  </p>
                ) : (
                  <p className="text-amber-300">
                    Transações ligadas: {formatarMoeda(resumo.pago)} ({diferenca > 0 ? "faltam" : "sobram"} {formatarMoeda(Math.abs(diferenca))} no pedido: ajuste frete ou juros em Editar)
                  </p>
                ))}
            </div>
          )}
          <ResumoFinanceiro r={resumo} />
          <div className="flex flex-wrap gap-1.5">
            {pedido.status === "pendente" && (
              <Button size="sm" variant="outline" onClick={() => void mudar("em_transito")}>
                <TruckIcon /> A caminho
              </Button>
            )}
            {previsto && (
              <Button size="sm" onClick={() => void mudar("recebido")}>
                <CheckIcon /> Recebido
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onEditar}>
              <PencilIcon /> Editar pedido, transações e devoluções
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
