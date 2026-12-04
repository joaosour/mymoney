// Itens avulsos do estoque (carregador, cabo, capa...): cadastro, ajuste e venda sem aparelho,
// definindo na hora a quantidade e o valor. O dinheiro recebido entra na carteira.
import { useState } from "react"
import { MinusIcon, PencilIcon, PlusIcon, ShoppingBagIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { AvisoBloqueio } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { excluirItemEstoque, salvarItemEstoque, useEstoqueAdicionais, useInvalidarTudo, venderAvulso, type ItemEstoque } from "@/lib/api-brick"
import { salvarPagamentos, type LinhaPagamento } from "@/lib/api-carteira"
import { ehDataValida, hojeISO } from "@/lib/datas"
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
      <Dialog open={!!vendendo} onOpenChange={(o) => !o && setVendendo(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-sm">{vendendo && <FormVenda item={vendendo} onFechar={() => setVendendo(null)} />}</DialogContent>
      </Dialog>
    </div>
  )
}

function FormItem({ item, onFechar, onSalvo, onExcluir }: { item: ItemEstoque | null; onFechar: () => void; onSalvo: () => Promise<unknown>; onExcluir: (i: ItemEstoque) => void }) {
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
      <AvisoBloqueio motivos={motivos} />
      <DialogFooter className="flex-row flex-wrap">
        {item && (
          <Button variant="ghost" className="mr-auto text-destructive" onClick={() => onExcluir(item)}>
            <Trash2Icon /> Excluir
          </Button>
        )}
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={motivos.some(Boolean) || salvando}
          onClick={() => {
            setSalvando(true)
            void salvarItemEstoque({ id: item?.id, nome: nome.trim(), custo: custo ?? 0, preco_venda: preco ?? 0, quantidade_estoque: qtd })
              .then(() => onSalvo())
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

function FormVenda({ item, onFechar }: { item: ItemEstoque; onFechar: () => void }) {
  const invalidar = useInvalidarTudo()
  const [qtd, setQtd] = useState(1)
  const [unit, setUnit] = useState<number | null>(item.preco_venda)
  const [data, setData] = useState(hojeISO())
  const [linhas, setLinhas] = useState<LinhaPagamento[]>([])
  const [salvando, setSalvando] = useState(false)
  const total = Math.round((unit ?? 0) * qtd * 100) / 100
  const lucro = ((unit ?? 0) - item.custo) * qtd
  const motivos = [
    !(qtd >= 1) && "a quantidade precisa ser pelo menos 1",
    qtd > item.quantidade_estoque && `só há ${item.quantidade_estoque} em estoque`,
    !(unit != null && unit > 0) && "informe o valor de venda",
    !ehDataValida(data) && "data inválida",
    ...motivosDoPagamento(linhas, total),
  ]
  return (
    <>
      <DialogHeader>
        <DialogTitle>Vender · {item.nome}</DialogTitle>
        <DialogDescription>{item.quantidade_estoque} em estoque. Defina a quantidade e o valor da venda.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-[auto_1fr] items-end gap-3">
          <div className="grid gap-1.5">
            <Label>Quantidade</Label>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon-sm" aria-label="Menos" disabled={qtd <= 1} onClick={() => setQtd((q) => q - 1)}>
                <MinusIcon />
              </Button>
              <span className="w-8 text-center text-sm tabular-nums">{qtd}</span>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Mais" disabled={qtd >= item.quantidade_estoque} onClick={() => setQtd((q) => q + 1)}>
                <PlusIcon />
              </Button>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="va-unit">Valor unitário</Label>
            <MoneyInput id="va-unit" value={unit} onValueChange={setUnit} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="va-data">Data</Label>
          <Input id="va-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <PagamentoDividido total={total} linhas={linhas} onChange={setLinhas} rotulo="Como foi pago (opcional). O que for em dinheiro entra na carteira." />
        <p className={cn("rounded-lg border px-3 py-2 text-xs", lucro >= 0 ? "text-green-300" : "text-red-300")}>
          Total {formatarMoeda(total)} · lucro {formatarMoeda(lucro)}
        </p>
      </div>
      <AvisoBloqueio motivos={motivos} />
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={motivos.some(Boolean) || salvando}
          onClick={() => {
            setSalvando(true)
            void (async () => {
              const id = await venderAvulso(item, qtd, unit!, data)
              if (linhas.length) await salvarPagamentos({ vendaAdicionalId: id }, "venda", linhas, data, `Venda avulsa: ${item.nome}`)
              await invalidar()
              toast.success("Venda avulsa registrada", { description: `${qtd}× ${item.nome} · ${formatarMoeda(total)}` })
              onFechar()
            })()
              .catch((e: Error) => toast.error("Não foi possível vender", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Registrar venda
        </Button>
      </DialogFooter>
    </>
  )
}
