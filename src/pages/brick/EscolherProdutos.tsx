// Escolher vários aparelhos do estoque para ligar a uma transação de compra.
import { useMemo, useState, type ReactNode } from "react"
import { CheckIcon, SearchIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { STATUS_BRICK, type ProdutoCompleto, type StatusBrick } from "@/lib/api-brick"
import { combinaBuscaVarios, textosDaData } from "@/lib/buscaValor"
import { barrarSe } from "@/components/Pecas"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export function EscolherProdutos({
  aberto,
  titulo,
  descricao,
  cabecalho,
  produtos,
  unico,
  rotuloConfirmar,
  valorNaCompra,
  alvo,
  onConfirmar,
  onFechar,
}: {
  aberto: boolean
  titulo: string
  descricao: string
  /** Texto do botão que confirma (padrão: "Ligar") */
  rotuloConfirmar?: string
  /** Bloco no topo (ex.: o Pix da compra: valor, para quem e quando) */
  cabecalho?: ReactNode
  /** Aparelhos que podem ser escolhidos */
  produtos: ProdutoCompleto[]
  /** Escolher só um aparelho */
  unico?: boolean
  /**
   * Valor do aparelho NA COMPRA (aparelho + juros, sem o frete, que é pago em outra transação),
   * quando ele veio de um pedido. Sem isso, a lista mostra o custo total.
   */
  valorNaCompra?: (p: ProdutoCompleto) => { valor: number; nota: string } | undefined
  /** Quanto falta ligar nesta transação: a lista diz se os escolhidos batem com esse valor */
  alvo?: number
  onConfirmar: (ids: number[]) => Promise<void> | void
  onFechar: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex flex-col gap-3 overflow-hidden sm:max-h-tela sm:max-w-md">
        {aberto && <Corpo titulo={titulo} descricao={descricao} cabecalho={cabecalho} produtos={produtos} unico={unico} rotuloConfirmar={rotuloConfirmar} valorNaCompra={valorNaCompra} alvo={alvo} onConfirmar={onConfirmar} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function Corpo({
  titulo,
  descricao,
  cabecalho,
  produtos,
  unico,
  rotuloConfirmar,
  valorNaCompra,
  alvo,
  onConfirmar,
  onFechar,
}: {
  titulo: string
  descricao: string
  rotuloConfirmar?: string
  cabecalho?: ReactNode
  produtos: ProdutoCompleto[]
  unico?: boolean
  valorNaCompra?: (p: ProdutoCompleto) => { valor: number; nota: string } | undefined
  alvo?: number
  onConfirmar: (ids: number[]) => Promise<void> | void
  onFechar: () => void
}) {
  const [busca, setBusca] = useState("")
  const [marcados, setMarcados] = useState<number[]>([])
  const [salvando, setSalvando] = useState(false)
  const lista = useMemo(() => {
    // Nome, IMEI/serial, categoria, fornecedor, data da compra e valores (custo, preço previsto e de venda)
    return produtos.filter((p) =>
      combinaBuscaVarios(
        busca,
        [p.produto, p.obsprod, p.obsprod2, p.categoria, p.negociante, p.comprador, textosDaData(p.dtcompra), textosDaData(p.data_venda)],
        [p.custo_total, p.custo, p.preco_venda, p.preco_venda_final, valorNaCompra?.(p)?.valor],
      ),
    )
  }, [produtos, busca, valorNaCompra])
  const alternar = (id: number) => setMarcados((l) => (l.includes(id) ? l.filter((x) => x !== id) : unico ? [id] : [...l, id]))
  const valorDe = (p: ProdutoCompleto) => valorNaCompra?.(p)?.valor ?? p.custo_total ?? 0
  const custo = Math.round(produtos.filter((p) => marcados.includes(p.id)).reduce((a, p) => a + valorDe(p), 0) * 100) / 100
  const dif = alvo != null ? Math.round((alvo - custo) * 100) / 100 : null

  return (
    <>
      <DialogHeader>
        <DialogTitle>{titulo}</DialogTitle>
        <DialogDescription className={cabecalho ? "sr-only" : undefined}>{descricao}</DialogDescription>
      </DialogHeader>
      {cabecalho}
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Aparelho, IMEI, valor (ex.: 1650) ou data" className="pl-9" />
      </div>
      <div className="-mx-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1">
        {lista.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhum aparelho para escolher.</p>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-1.5">
            {lista.map((p) => {
              const marcado = marcados.includes(p.id)
              const st = STATUS_BRICK[p.status as StatusBrick]
              return (
                <li key={p.id} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={marcado}
                    onClick={() => alternar(p.id)}
                    className={cn("flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50", marcado && "border-primary bg-primary/10")}
                  >
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded border", marcado && "border-primary bg-primary text-primary-foreground")}>{marcado && <CheckIcon className="size-3.5" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-snug break-words">{p.produto || "Aparelho sem nome"}</span>
                      <span className="block text-xs text-muted-foreground">
                        {st?.rotulo ?? p.status}
                        {p.dtcompra ? ` · comprado ${dataCurta(p.dtcompra.slice(0, 10))}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm tabular-nums">
                      {formatarMoeda(valorDe(p))}
                      {valorNaCompra?.(p) && <span className="block text-[10px] text-muted-foreground">{valorNaCompra(p)!.nota}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <DialogFooter className="flex-row items-center">
        <span className="mr-auto text-xs text-muted-foreground">
          {marcados.length ? `${marcados.length} escolhido(s) · ${formatarMoeda(custo)}` : "Toque para marcar"}
          {marcados.length > 0 && dif != null && (
            <span className={cn("block font-medium", Math.abs(dif) <= 0.05 ? "text-emerald-400" : "text-amber-300")}>
              {Math.abs(dif) <= 0.05 ? "Bate com a transação" : dif > 0 ? `Sobram ${formatarMoeda(dif)} na transação` : `${formatarMoeda(-dif)} acima da transação: conta como pago por fora (dinheiro)`}
            </span>
          )}
        </span>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe([!marcados.length && "marque pelo menos um aparelho"])}
          onClick={() => {
            setSalvando(true)
            void Promise.resolve(onConfirmar(marcados)).finally(() => setSalvando(false))
          }}
        >
          {rotuloConfirmar ?? "Ligar"}
        </Button>
      </DialogFooter>
    </>
  )
}
