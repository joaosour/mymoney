// Pedidos de fornecedor do Brick: histórico, andamento (pendente, a caminho, recebido), aparelhos,
// transações ligadas e o resultado de cada pedido (lucro ou prejuízo).
import { useMemo, useState } from "react"
import { ChevronDownIcon, PackageIcon, PencilIcon, SearchIcon, TruckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useProdutosBrick } from "@/lib/api-brick"
import { STATUS_PEDIDO, nomeDoItem, resumoDoPedido, usePagamentosBrick, usePedidos, type Pedido, type ResumoPedido, type StatusPedido } from "@/lib/api-pedidos"
import { usePrejuizos } from "@/lib/api-prejuizos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { SeloSituacao } from "./PedidoForm"
import { ResumoFinanceiro, resultadoDoPedido } from "./ResumoPedido"

type Filtro = "todos" | "andamento" | "recebido" | "cancelado"

export function PedidosBrick({ onEditar, abrirId }: { onEditar: (id: number) => void; abrirId?: number | null }) {
  const pedidos = usePedidos()
  const produtos = useProdutosBrick()
  const pagamentos = usePagamentosBrick()
  const prejuizos = usePrejuizos()
  const [filtro, setFiltro] = useState<Filtro>("todos")
  const [busca, setBusca] = useState("")
  const mapaProdutos = useMemo(() => new Map((produtos.data ?? []).map((p) => [p.id, p])), [produtos.data])

  const linhas = useMemo(
    () => (pedidos.data ?? []).map((p) => ({ pedido: p, resumo: resumoDoPedido(p, pagamentos.data ?? [], mapaProdutos, prejuizos.data ?? []) })),
    [pedidos.data, pagamentos.data, mapaProdutos],
  )
  const emAndamento = (s: StatusPedido) => s === "pendente" || s === "em_transito"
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
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhum pedido neste filtro.</p>
      ) : (
        lista.map((l) => <CartaoPedido key={l.pedido.id} pedido={l.pedido} resumo={l.resumo} inicialAberto={abrirId === l.pedido.id} onEditar={() => onEditar(l.pedido.id)} />)
      )}
    </div>
  )
}

function CartaoPedido({ pedido, resumo, inicialAberto, onEditar }: { pedido: Pedido; resumo: ResumoPedido; inicialAberto: boolean; onEditar: () => void }) {
  const [aberto, setAberto] = useState(inicialAberto)
  const st = STATUS_PEDIDO[pedido.status]
  const { valor, final } = resultadoDoPedido(resumo)
  const comResultado = resumo.pago > 0

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="grid w-full min-w-0 grid-cols-1 gap-1.5 p-3 text-left">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <PackageIcon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{pedido.fornecedor_nome || "Fornecedor sem nome"}</p>
            <p className="truncate text-xs text-muted-foreground">
              Pedido #{pedido.id} · {dataCurta(pedido.data_pedido)}
              {pedido.codigo_rastreio ? ` · ${pedido.codigo_rastreio}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatarMoeda(resumo.pago || resumo.bruto)}</p>
            <span className={cn("rounded-full border px-1.5 py-px text-[10px] font-medium", st.classe)}>{st.rotulo}</span>
          </div>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
        </div>
        <p className="flex flex-wrap justify-between gap-x-3 text-[11px] text-muted-foreground">
          <span>
            {pedido.itens.length} aparelho(s)
            {resumo.emEstoque > 0 && ` · ${resumo.emEstoque} em estoque`}
            {resumo.vendidos > 0 && ` · ${resumo.vendidos} vendido(s)`}
            {resumo.trocas > 0 && ` · ${resumo.trocas} em troca`}
            {resumo.trocas > 0 && ` · ${resumo.trocas} em troca`}
            {resumo.devolvidos > 0 && ` · ${resumo.devolvidos} devolvido(s)`}
          </span>
          {comResultado ? (
            <span className={cn("font-medium tabular-nums", valor < -0.5 ? "text-rose-400" : "text-emerald-400")}>
              {valor < -0.5 ? `${final ? "Prejuízo" : "Prejuízo previsto"} ${formatarMoeda(-valor)}` : `${final ? "Lucro" : "Lucro previsto"} ${formatarMoeda(Math.max(0, valor))}`}
            </span>
          ) : (
            <span>sem transação ligada</span>
          )}
        </p>
      </button>

      {aberto && (
        <CardContent className="grid gap-3 border-t px-3 py-3 text-xs">
          <div className="grid gap-0.5 text-muted-foreground">
            {pedido.fornecedor_contato && <p>Contato: {pedido.fornecedor_contato}</p>}
            <p>
              {pedido.data_envio ? `Enviado ${dataCurta(pedido.data_envio)}` : "Ainda não enviado"}
              {pedido.data_entrega_real ? ` · entregue ${dataCurta(pedido.data_entrega_real)}` : pedido.data_entrega_prevista ? ` · entrega prevista ${dataCurta(pedido.data_entrega_prevista)}` : ""}
            </p>
            {pedido.observacao && <p className="whitespace-pre-line">{pedido.observacao}</p>}
          </div>
          <ul className="grid gap-1">
            {resumo.linhas.map(({ item, situacao }) => (
              <li key={item.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 leading-snug break-words">{nomeDoItem(item)}</span>
                <SeloSituacao situacao={situacao} />
                <span className="shrink-0 tabular-nums">{formatarMoeda(item.custo_bruto)}</span>
              </li>
            ))}
            {pedido.itens.length === 0 && <li className="text-muted-foreground">Sem aparelhos cadastrados neste pedido.</li>}
          </ul>
          <ResumoFinanceiro r={resumo} />
          <div>
            <Button size="sm" variant="outline" onClick={onEditar}>
              <PencilIcon /> Editar pedido, transações e devoluções
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
