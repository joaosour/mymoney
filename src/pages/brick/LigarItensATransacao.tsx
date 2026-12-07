// Depois de escolher a transação da compra: quais aparelhos do pedido ela pagou, com a conferência
// do total. A transação do cartão costuma ter só aparelho + juros (o frete é pago à parte), então a
// soma comparada é a de aparelho + juros; se ela bater só somando o frete, a tela avisa.
import { useState } from "react"
import { CheckIcon, TriangleAlertIcon } from "lucide-react"

import { NomeTransacao } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { nomeDoItem, type Pedido, type PedidoItem } from "@/lib/api-pedidos"
import type { Transacao } from "@/lib/tipos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const r2 = (v: number) => Math.round(v * 100) / 100
/** Diferença de centavos do rateio não conta */
const TOLERANCIA = 0.05

export type CompraEscolhida = { principal: Transacao; total: number }

/** Aparelho + juros: o que a transação do cartão costuma cobrar por aparelho */
export const semFrete = (i: Pick<PedidoItem, "custo_bruto" | "juros_diluido">) => r2(i.custo_bruto + i.juros_diluido)

export function LigarItensATransacao({
  pedido,
  compra,
  itemInicial,
  onFechar,
  onConfirmar,
}: {
  pedido: Pedido
  compra: CompraEscolhida | null
  itemInicial: number | null
  onFechar: () => void
  onConfirmar: (ids: number[]) => void
}) {
  return (
    <Dialog open={!!compra} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        {compra && <Conteudo key={compra.principal.id} pedido={pedido} compra={compra} itemInicial={itemInicial} onFechar={onFechar} onConfirmar={onConfirmar} />}
      </DialogContent>
    </Dialog>
  )
}

function Conteudo({ pedido, compra, itemInicial, onFechar, onConfirmar }: { pedido: Pedido; compra: CompraEscolhida; itemInicial: number | null; onFechar: () => void; onConfirmar: (ids: number[]) => void }) {
  const [marcados, setMarcados] = useState<Set<number>>(
    () => new Set(pedido.itens.filter((i) => i.id === itemInicial || i.compra_transacao_id === compra.principal.id).map((i) => i.id)),
  )
  const alternar = (id: number) =>
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const escolhidos = pedido.itens.filter((i) => marcados.has(i.id))
  const somaSemFrete = r2(escolhidos.reduce((a, i) => a + semFrete(i), 0))
  const somaFrete = r2(escolhidos.reduce((a, i) => a + i.frete_diluido, 0))
  const somaComFrete = r2(somaSemFrete + somaFrete)
  const total = r2(Math.abs(compra.total))
  const bateSemFrete = Math.abs(total - somaSemFrete) <= TOLERANCIA
  const bateComFrete = !bateSemFrete && somaFrete > 0 && Math.abs(total - somaComFrete) <= TOLERANCIA
  const diferenca = r2(total - somaSemFrete)
  const todos = pedido.itens.length > 0 && marcados.size === pedido.itens.length

  return (
    <>
      <DialogHeader>
        <DialogTitle>Quais aparelhos esta transação pagou?</DialogTitle>
        <DialogDescription>Marque os aparelhos do pedido #{pedido.id} que estão nesta transação. O frete é ligado à parte, em “Transações do pedido”.</DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-sm">
        <span className="min-w-0 flex-1">
          <NomeTransacao t={compra.principal} />
          <span className="block text-xs text-muted-foreground">{dataCurta(compra.principal.data)} · total da transação (parcelada vale pelo total)</span>
        </span>
        <span className="shrink-0 font-semibold tabular-nums">{formatarMoeda(total)}</span>
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>Aparelhos do pedido</span>
          <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setMarcados(todos ? new Set() : new Set(pedido.itens.map((i) => i.id)))}>
            {todos ? "Desmarcar todos" : "Marcar todos"}
          </button>
        </div>
        <ul className="grid gap-1.5">
          {pedido.itens.map((i) => {
            const emOutra = !!i.compra_transacao_id && i.compra_transacao_id !== compra.principal.id
            return (
              <li key={i.id}>
                <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs", marcados.has(i.id) && "border-primary/60 bg-primary/5")}>
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={marcados.has(i.id)} onChange={() => alternar(i.id)} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="text-sm leading-snug">{nomeDoItem(i)}</span>
                    <span className="text-muted-foreground tabular-nums">
                      aparelho {formatarMoeda(i.custo_bruto)} + juros {formatarMoeda(i.juros_diluido)}
                    </span>
                    {emOutra && <span className="text-amber-300">Já ligado a outra transação: se marcar, passa para esta.</span>}
                  </span>
                  <span className="shrink-0 text-sm font-medium tabular-nums">{formatarMoeda(semFrete(i))}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="grid gap-1 rounded-lg border p-2.5 text-xs">
        <p className="flex justify-between gap-2">
          <span className="text-muted-foreground">
            {marcados.size} aparelho(s) marcado(s) · aparelho + juros
          </span>
          <span className="shrink-0 font-medium tabular-nums">{formatarMoeda(somaSemFrete)}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span className="text-muted-foreground">Total da transação</span>
          <span className="shrink-0 font-medium tabular-nums">{formatarMoeda(total)}</span>
        </p>
        {somaFrete > 0 && (
          <p className="flex justify-between gap-2 text-muted-foreground">
            <span>Frete desses aparelhos (fora desta conta)</span>
            <span className="shrink-0 tabular-nums">{formatarMoeda(somaFrete)}</span>
          </p>
        )}
        {marcados.size === 0 ? (
          <p className="border-t pt-1.5 text-muted-foreground">Marque pelo menos um aparelho.</p>
        ) : bateSemFrete ? (
          <p className="flex items-start gap-1.5 border-t pt-1.5 font-medium text-emerald-400">
            <CheckIcon className="mt-px size-3.5 shrink-0" /> Bate: a transação é exatamente aparelho + juros dos marcados.
          </p>
        ) : bateComFrete ? (
          <p className="flex items-start gap-1.5 border-t pt-1.5 font-medium text-emerald-400">
            <CheckIcon className="mt-px size-3.5 shrink-0" /> Bate somando o frete ({formatarMoeda(somaComFrete)}): esta transação já inclui o frete desses aparelhos.
          </p>
        ) : (
          <p className="flex items-start gap-1.5 border-t pt-1.5 font-medium text-amber-300">
            <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
            <span>
              {diferenca > 0
                ? `Não bate: sobram ${formatarMoeda(diferenca)} na transação. Falta marcar algum aparelho, ou os juros do pedido estão menores que os cobrados.`
                : `Não bate: os aparelhos marcados passam ${formatarMoeda(-diferenca)} da transação. Há aparelho a mais, ou os juros do pedido estão maiores que os cobrados.`}
            </span>
          </p>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={marcados.size === 0} onClick={() => onConfirmar([...marcados])}>
          Ligar {marcados.size || ""} aparelho{marcados.size === 1 ? "" : "s"}
        </Button>
      </DialogFooter>
    </>
  )
}
