// Itens avulsos do estoque (carregador, cabo, capa...): cadastro, ajuste e venda sem aparelho,
// definindo na hora a quantidade e o valor. O dinheiro recebido entra na carteira.
import { useMemo, useState } from "react"
import { MinusIcon, PencilIcon, PlusIcon, ShoppingBagIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { abrirRecebimentos } from "@/components/VendaGlobal"
import {
  editarVendaAvulsa,
  excluirItemEstoque,
  salvarItemEstoque,
  useEstoqueAdicionais,
  useInvalidarTudo,
  useProdutosBrick,
  venderAvulso,
  type DadosAvulsa,
  type ItemEstoque,
  type ProdutoBrick,
  type VendaAvulsa,
} from "@/lib/api-brick"
import { recebimentosPorData, resumoPagamentos, salvarPagamentos, type LinhaPagamento } from "@/lib/api-carteira"
import { usePagamentosBrick } from "@/lib/api-pedidos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { PagamentoDividido, motivosDoPagamento } from "./PagamentoDividido"

export function EstoqueAvulso() {
  const itens = useEstoqueAdicionais()
  const [editando, setEditando] = useState<ItemEstoque | "novo" | null>(null)
  const [vendendo, setVendendo] = useState<ItemEstoque | null>(null)
  const invalidar = useInvalidarTudo()

  if (itens.isLoading) return <Skeleton className="h-32 rounded-xl" />
  const lista = itens.data ?? []
  const valorEstoque = lista.reduce((a, i) => a + i.custo * i.quantidade_estoque, 0)

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {lista.length} item(ns) · {formatarMoeda(valorEstoque)} a custo em estoque
        </p>
        <Button size="sm" onClick={() => setEditando("novo")}>
          <PlusIcon /> Item
        </Button>
      </div>
      {lista.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">Nenhum item avulso. Cadastre carregadores, cabos, capas...</CardContent>
        </Card>
      ) : (
        lista.map((i) => (
          <Card key={i.id} className="gap-1.5 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug font-medium break-words">{i.nome}</p>
                <p className="text-xs text-muted-foreground">
                  custo {formatarMoeda(i.custo)} · venda {formatarMoeda(i.preco_venda)}
                </p>
              </div>
              <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs tabular-nums", i.quantidade_estoque > 0 ? "border-green-500/40 text-green-300" : "border-red-500/40 text-red-300")}>{i.quantidade_estoque} un.</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" disabled={i.quantidade_estoque <= 0} onClick={() => setVendendo(i)}>
                <ShoppingBagIcon /> Vender
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditando(i)}>
                <PencilIcon /> Editar
              </Button>
              {i.quantidade_estoque <= 0 && <span className="self-center text-[11px] text-amber-300">Sem estoque para vender.</span>}
            </div>
          </Card>
        ))
      )}

      <Dialog open={!!editando} onOpenChange={(o) => !o && setEditando(null)}>
        <DialogContent className="sm:max-w-sm">
          {editando && (
            <FormItem
              key={editando === "novo" ? "novo" : editando.id}
              item={editando === "novo" ? null : editando}
              onFechar={() => setEditando(null)}
              onSalvo={() => invalidar()}
              onExcluir={async (i) => {
                if (!(await perguntar({ titulo: "Excluir este item?", descricao: `${i.nome} sai do estoque de itens. As vendas já feitas continuam no histórico.`, sim: "Excluir", nao: "Cancelar" }))) return
                try {
                  await excluirItemEstoque(i.id)
                  await invalidar()
                  toast.success("Item excluído")
                  setEditando(null)
                } catch (e) {
                  toast.error("Não foi possível excluir", { description: /foreign|violates/i.test((e as Error).message) ? "Esse item já foi vendido: zere o estoque em vez de excluir." : (e as Error).message })
                }
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <VendaAvulsaDialog item={vendendo} onFechar={() => setVendendo(null)} />
    </div>
  )
}

/** Cadastro do item. `onSalvo` recebe o item gravado e roda antes de fechar; sem `onExcluir`, não mostra Excluir */
export function FormItem({ item, onFechar, onSalvo, onExcluir }: { item: ItemEstoque | null; onFechar: () => void; onSalvo: (i: ItemEstoque) => Promise<unknown>; onExcluir?: (i: ItemEstoque) => void }) {
  const [nome, setNome] = useState(item?.nome ?? "")
  const [custo, setCusto] = useState<number | null>(item?.custo ?? null)
  const [preco, setPreco] = useState<number | null>(item?.preco_venda ?? null)
  const [qtd, setQtd] = useState(item?.quantidade_estoque ?? 1)
  const [salvando, setSalvando] = useState(false)
  const motivos = [!nome.trim() && "informe o nome do item", preco == null && "informe o preço de venda"]
  return (
    <>
      <DialogHeader>
        <DialogTitle>{item ? "Editar item" : "Novo item avulso"}</DialogTitle>
        <DialogDescription>Item vendido sozinho ou junto com um aparelho.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="ia-nome">Nome *</Label>
          <Input id="ia-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Carregador 20W" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ia-custo">Custo un.</Label>
            <MoneyInput id="ia-custo" value={custo} onValueChange={setCusto} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ia-preco">Venda un. *</Label>
            <MoneyInput id="ia-preco" value={preco} onValueChange={setPreco} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label>Em estoque</Label>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon-sm" aria-label="Menos" disabled={qtd <= 0} onClick={() => setQtd((q) => q - 1)}>
              <MinusIcon />
            </Button>
            <Input className="w-20 text-center" inputMode="numeric" value={qtd} onChange={(e) => setQtd(Number(e.target.value.replace(/\D/g, "")) || 0)} />
            <Button type="button" variant="outline" size="icon-sm" aria-label="Mais" onClick={() => setQtd((q) => q + 1)}>
              <PlusIcon />
            </Button>
          </div>
        </div>
      </div>
      <DialogFooter className="flex-row flex-wrap">
        {item && onExcluir && (
          <Button variant="ghost" className="mr-auto text-destructive" onClick={() => onExcluir(item)}>
            <Trash2Icon /> Excluir
          </Button>
        )}
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            const dados = { nome: nome.trim(), custo: custo ?? 0, preco_venda: preco ?? 0, quantidade_estoque: qtd }
            void salvarItemEstoque({ id: item?.id, ...dados })
              .then((id) => onSalvo({ id, ...dados }))
              .then(() => {
                toast.success(item ? "Item atualizado" : "Item cadastrado")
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

/** Venda avulsa: nova (do estoque de itens) ou editando uma já registrada */
export function VendaAvulsaDialog({ item, venda, onFechar }: { item: ItemEstoque | null; venda?: VendaAvulsa | null; onFechar: () => void }) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-sm" onInteractOutside={(e) => e.preventDefault()}>
        {item && <FormVenda key={venda?.id ?? item.id} item={item} venda={venda ?? null} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

const SEM_REF = "__sem__"
const agoraHHMM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

function FormVenda({ item, venda, onFechar }: { item: ItemEstoque; venda: VendaAvulsa | null; onFechar: () => void }) {
  const invalidar = useInvalidarTudo()
  const produtos = useProdutosBrick()
  const pagamentos = usePagamentosBrick()
  const [qtd, setQtd] = useState(venda?.quantidade ?? 1)
  const [unit, setUnit] = useState<number | null>(venda?.preco_venda_unitario ?? item.preco_venda)
  const [data, setData] = useState(venda?.data ?? hojeISO())
  const [hora, setHora] = useState(venda?.hora ?? agoraHHMM())
  const [comprador, setComprador] = useState(venda?.comprador ?? "")
  const [contato, setContato] = useState(venda?.comprador_contato ?? "")
  const [obs, setObs] = useState(venda?.obs ?? "")
  const [refId, setRefId] = useState<string>(venda?.venda_ref_produto_id ? String(venda.venda_ref_produto_id) : SEM_REF)
  const [linhas, setLinhas] = useState<LinhaPagamento[]>([])
  const [carregouPag, setCarregouPag] = useState(!venda)
  const [salvando, setSalvando] = useState(false)
  // Editando: começa com o "como foi pago" já registrado
  if (!carregouPag && pagamentos.data) {
    setCarregouPag(true)
    setLinhas(
      pagamentos.data
        .filter((p) => p.venda_adicional_id === venda!.id && p.tipo === "venda" && !p.transacao_id && (p.metodo === "pix" || p.metodo === "cartao" || p.metodo === "dinheiro"))
        .map((p) => ({ metodo: p.metodo as LinhaPagamento["metodo"], valor: p.valor, ...(p.data && p.data.slice(0, 10) !== venda!.data ? { data: p.data.slice(0, 10) } : {}) })),
    )
  }
  const temTransacao = !!venda && (pagamentos.data ?? []).some((p) => p.venda_adicional_id === venda.id && !!p.transacao_id)
  // Vendas de iPhone (mais recentes primeiro) para puxar os dados do cliente
  const vendas = useMemo(
    () =>
      (produtos.data ?? [])
        .filter((p) => p.status === "vendido" && p.data_venda)
        .sort((a, b) => (b.data_venda ?? "").localeCompare(a.data_venda ?? ""))
        .slice(0, 40),
    [produtos.data],
  )
  const ref = vendas.find((p) => String(p.id) === refId) ?? (produtos.data ?? []).find((p) => String(p.id) === refId) ?? null
  // Na edição, o que já foi vendido nesta venda conta como disponível
  const disponivel = item.quantidade_estoque + (venda?.quantidade ?? 0)
  const total = Math.round((unit ?? 0) * qtd * 100) / 100
  const custoUnit = venda?.custo_unitario ?? item.custo
  const lucro = ((unit ?? 0) - custoUnit) * qtd
  const motivos = [
    !(qtd >= 1) && "a quantidade precisa ser pelo menos 1",
    qtd > disponivel && `só há ${disponivel} em estoque`,
    !(unit != null && unit > 0) && "informe o valor de venda",
    !ehDataValida(data) && "data inválida",
    !/^\d{2}:\d{2}$/.test(hora) && "hora inválida",
    ...motivosDoPagamento(linhas, total),
  ]

  function puxarCliente(id: string) {
    setRefId(id)
    const p = vendas.find((x) => String(x.id) === id)
    if (!p) return
    if (p.comprador) setComprador(p.comprador)
    if (p.comprador_contato) setContato(p.comprador_contato)
  }

  async function salvar() {
    setSalvando(true)
    try {
      const nome = `${qtd}× ${item.nome}`
      const dados: DadosAvulsa = {
        comprador: comprador.trim() || null,
        comprador_contato: contato.trim() || null,
        forma_pagamento: resumoPagamentos(linhas) || null,
        obs: obs.trim() || null,
        venda_ref_produto_id: ref?.id ?? null,
      }
      const id = venda ? venda.id : await venderAvulso(item, qtd, unit!, data, hora, dados)
      if (venda) await editarVendaAvulsa(venda, item, qtd, unit!, data, hora, dados)
      // "Como foi pago": o que for em dinheiro entra na carteira
      if (linhas.length || venda) await salvarPagamentos({ vendaAdicionalId: id }, "venda", linhas, data, `Venda avulsa: ${item.nome}`)
      await invalidar()
      toast.success(venda ? "Venda avulsa atualizada" : "Venda avulsa registrada", { description: `${nome} · ${formatarMoeda(total)}${dados.comprador ? ` · ${dados.comprador}` : ""}` })
      onFechar()
      // Lançar no extrato: o que não foi em dinheiro (o dinheiro já fica na carteira)
      const emDinheiro = linhas.filter((l) => l.metodo === "dinheiro").reduce((a, l) => a + l.valor, 0)
      // Um recebimento por data em que o dinheiro cai (ex.: cartão no dia útil seguinte)
      const grupos = recebimentosPorData(linhas, data, total)
      const noExtrato = Math.round(grupos.reduce((a, g) => a + g.valor, 0) * 100) / 100
      const emOutroDia = grupos.filter((g) => g.data !== data)
      if (!temTransacao && noExtrato > 0.005) {
        const sim = await perguntar({
          titulo: "Lançar no extrato?",
          descricao: `Abre a receita de ${formatarMoeda(noExtrato)} (${nome}${dados.comprador ? ` · ${dados.comprador}` : ""}) já preenchida para conferir e salvar.${emDinheiro > 0 ? ` O que foi em dinheiro (${formatarMoeda(emDinheiro)}) fica na carteira.` : ""}${
            emOutroDia.length ? ` ${emOutroDia.map((g) => `${formatarMoeda(g.valor)} cai em ${dataCurta(g.data)}`).join(", ")}: entra no extrato nessa data.` : ""
          }`,
          sim: "Lançar no extrato",
          nao: "Agora não",
        })
        if (sim)
          abrirRecebimentos({ produto: { id: -id, produto: nome, comprador: dados.comprador, categoria: null } as ProdutoBrick, hora, avulsa: { id } }, grupos, data)
      }
    } catch (e) {
      toast.error(venda ? "Não foi possível salvar" : "Não foi possível vender", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {venda ? "Editar venda" : "Vender"} · {item.nome}
        </DialogTitle>
        <DialogDescription>
          {disponivel} disponíve{disponivel === 1 ? "l" : "is"}
          {venda ? " (contando os desta venda)" : ""}. Custo {formatarMoeda(custoUnit)} cada.
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid grid-cols-[auto_1fr] items-end gap-3">
          <div className="grid gap-1.5">
            <Label>Quantidade</Label>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon-sm" aria-label="Menos" disabled={qtd <= 1} onClick={() => setQtd((q) => q - 1)}>
                <MinusIcon />
              </Button>
              <span className="w-8 text-center text-sm tabular-nums">{qtd}</span>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Mais" disabled={qtd >= disponivel} onClick={() => setQtd((q) => q + 1)}>
                <PlusIcon />
              </Button>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="va-unit">Valor unitário</Label>
            <MoneyInput id="va-unit" value={unit} onValueChange={setUnit} />
          </div>
        </div>
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="va-data">Data</Label>
            <Input id="va-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="va-hora">Hora</Label>
            <Input id="va-hora" type="time" step={60} value={hora} onChange={(e) => setHora(e.target.value)} />
          </div>
        </div>

        <section className="grid min-w-0 gap-2 rounded-xl border bg-muted/30 p-3">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Cliente</p>
          <Select value={refId} onValueChange={puxarCliente}>
            <SelectTrigger className="w-full min-w-0" aria-label="Cliente de uma venda de iPhone">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_REF}>Puxar o cliente de uma venda de iPhone…</SelectItem>
              {ref && !vendas.some((p) => p.id === ref.id) && (
                <SelectItem value={String(ref.id)}>
                  {ref.produto} · {ref.comprador ?? "sem nome"}
                </SelectItem>
              )}
              {vendas.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {dataCurta((p.data_venda ?? "").slice(0, 10))} · {p.produto} · {p.comprador ?? "sem nome"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Input value={comprador} onChange={(e) => setComprador(e.target.value)} placeholder="Nome" aria-label="Nome do cliente" />
            <Input value={contato} onChange={(e) => setContato(e.target.value)} placeholder="Contato" aria-label="Contato do cliente" />
          </div>
          {ref && <p className="text-[11px] text-muted-foreground">Fica anotado como do mesmo cliente da venda do {ref.produto} (as transações não são ligadas).</p>}
        </section>

        <PagamentoDividido total={total} linhas={linhas} onChange={setLinhas} dataVenda={data} rotulo="Forma de pagamento (opcional). O que for em dinheiro entra na carteira." />
        <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (opcional)" aria-label="Observação" />
        <p className={cn("rounded-lg border px-3 py-2 text-xs", lucro >= 0 ? "text-green-300" : "text-red-300")}>
          Total {formatarMoeda(total)} · lucro {formatarMoeda(lucro)}
        </p>
        {temTransacao && <p className="text-[11px] text-emerald-300">Já tem transação no extrato ligada. Mudou o valor? Ajuste também a transação.</p>}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando} onClickCapture={barrarSe(motivos)} onClick={() => void salvar()}>
          {venda ? "Salvar" : "Registrar venda"}
        </Button>
      </DialogFooter>
    </>
  )
}
