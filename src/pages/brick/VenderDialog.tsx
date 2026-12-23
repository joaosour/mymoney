// Botão "Vender" do topo do Brick: pergunta se é um aparelho ou um item avulso (carregador, cabo...).
// No item avulso, escolhe da lista; o que falta ou está zerado é cadastrado ou reposto aqui mesmo.
import { useState } from "react"
import { ArrowLeftIcon, CableIcon, ChevronRightIcon, PlusIcon, SmartphoneIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useEstoqueAdicionais, useInvalidarTudo, type ItemEstoque } from "@/lib/api-brick"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { FormItem, VendaAvulsaDialog } from "./EstoqueAvulso"

type Passo = "escolha" | "itens" | "novo" | ItemEstoque
const OPCAO = "flex w-full min-w-0 items-center gap-3 rounded-xl border bg-muted/30 p-3 text-left hover:bg-muted"

export function VenderDialog({ aberto, aparelhos, onAparelho, onFechar }: { aberto: boolean; /** Quantos aparelhos dá para vender */ aparelhos: number; onAparelho: () => void; onFechar: () => void }) {
  const [vendendo, setVendendo] = useState<ItemEstoque | null>(null)
  const vender = (item: ItemEstoque) => {
    onFechar()
    setVendendo(item)
  }
  return (
    <>
      <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
        <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-sm">{aberto && <Passos aparelhos={aparelhos} onAparelho={onAparelho} onItem={vender} />}</DialogContent>
      </Dialog>
      <VendaAvulsaDialog item={vendendo} onFechar={() => setVendendo(null)} />
    </>
  )
}

function Passos({ aparelhos, onAparelho, onItem }: { aparelhos: number; onAparelho: () => void; onItem: (i: ItemEstoque) => void }) {
  const [passo, setPasso] = useState<Passo>("escolha")
  const itens = useEstoqueAdicionais()
  const invalidar = useInvalidarTudo()

  if (passo === "escolha")
    return (
      <>
        <DialogHeader>
          <DialogTitle>O que você vai vender?</DialogTitle>
          <DialogDescription>Escolha para abrir o formulário certo.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-2">
          <button type="button" className={OPCAO} onClick={onAparelho}>
            <SmartphoneIcon className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Aparelho</span>
              <span className="block text-xs text-muted-foreground">
                {aparelhos} em estoque. Dá para incluir itens junto.
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </button>
          <button type="button" className={OPCAO} onClick={() => setPasso("itens")}>
            <CableIcon className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Item avulso</span>
              <span className="block text-xs text-muted-foreground">Carregador, cabo, capa... sem aparelho.</span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </div>
      </>
    )

  if (passo !== "itens") {
    const editar = passo === "novo" ? null : passo
    return (
      <FormItem
        key={editar?.id ?? "novo"}
        item={editar}
        onFechar={() => setPasso("itens")}
        onSalvo={async (salvo) => {
          await invalidar()
          // Com estoque, segue direto para a venda; zerado, volta para a lista
          if (salvo.quantidade_estoque > 0) onItem(salvo)
        }}
      />
    )
  }

  // Os que dá para vender primeiro
  const lista = [...(itens.data ?? [])].sort((a, b) => Number(b.quantidade_estoque > 0) - Number(a.quantidade_estoque > 0))
  return (
    <>
      <DialogHeader>
        <DialogTitle>Qual item você vai vender?</DialogTitle>
        <DialogDescription>A quantidade e o valor você confirma na próxima tela.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-2">
        {itens.isLoading && <Skeleton className="h-16 rounded-xl" />}
        {itens.error && <p className="text-sm text-destructive">Não foi possível carregar os itens: {itens.error.message}</p>}
        {itens.data && lista.length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">Nenhum item cadastrado ainda.</p>}
        {lista.map((i) => {
          const tem = i.quantidade_estoque > 0
          return (
            <button key={i.id} type="button" className={OPCAO} onClick={() => (tem ? onItem(i) : setPasso(i))}>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium break-words">{i.nome}</span>
                <span className={cn("block text-xs", tem ? "text-muted-foreground" : "text-amber-300")}>{tem ? `venda ${formatarMoeda(i.preco_venda)}` : "Sem estoque: toque para informar a quantidade"}</span>
              </span>
              <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs tabular-nums", tem ? "border-green-500/40 text-green-300" : "border-red-500/40 text-red-300")}>{i.quantidade_estoque} un.</span>
            </button>
          )
        })}
        <Button variant="outline" onClick={() => setPasso("novo")}>
          <PlusIcon /> Cadastrar outro item
        </Button>
        <Button variant="ghost" onClick={() => setPasso("escolha")}>
          <ArrowLeftIcon /> Voltar
        </Button>
      </div>
    </>
  )
}
