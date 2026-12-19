// Escolher transação(ões) (extrato ou cartão) para ligar a um aparelho ou pedido.
// Mostra as da empresa e, se precisar, todas. Compras parceladas aparecem uma vez.
// Busca pelo nome personalizado, pelo original, pela categoria e pelo valor. Com `multiplo`, marca várias.
import { useMemo, useState } from "react"
import { CheckIcon, CreditCardIcon, LandmarkIcon, SearchIcon } from "lucide-react"

import { NomeTransacao, combinaTransacao } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { agruparCompras, ehEntradaDeDinheiro, ehSaida, useTodasTransacoes, useTransacoesEmpresa, type Compra } from "@/lib/brick-investimentos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

type Props = {
  aberto: boolean
  titulo: string
  descricao?: string
  /** saida = compras e despesas; entrada = reembolsos e recebimentos */
  sentido: "saida" | "entrada"
  /** Compras que já estão ligadas a algo (chave da compra → texto) */
  marcas?: Map<string, string>
  /** Marcar várias de uma vez */
  multiplo?: boolean
  /** Só as transações da empresa (sem o botão "Todas") */
  soEmpresa?: boolean
  /** Texto do botão de confirmar */
  acao?: "Ligar" | "Marcar"
  onEscolher?: (c: Compra) => void
  onEscolherVarios?: (cs: Compra[]) => void | Promise<void>
  onFechar: () => void
}

export function EscolherTransacao(props: Props) {
  const { aberto, titulo, descricao, onFechar } = props
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex flex-col gap-3 overflow-hidden sm:max-h-tela sm:max-w-md">
        <DialogHeader className="sr-only">
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao ?? "Escolha uma transação"}</DialogDescription>
        </DialogHeader>
        {aberto && <Lista {...props} />}
      </DialogContent>
    </Dialog>
  )
}

function Lista({ titulo, descricao, sentido, marcas, multiplo, soEmpresa, acao = "Ligar", onEscolher, onEscolherVarios, onFechar }: Props) {
  const [escopo, setEscopo] = useState<"empresa" | "todas">("empresa")
  const [busca, setBusca] = useState("")
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [salvando, setSalvando] = useState(false)
  const empresa = useTransacoesEmpresa()
  const todas = useTodasTransacoes(escopo === "todas")
  const fonte = escopo === "empresa" ? empresa : todas
  const todasCompras = useMemo(() => agruparCompras((fonte.data ?? []).filter(sentido === "saida" ? ehSaida : ehEntradaDeDinheiro)), [fonte.data, sentido])
  const compras = useMemo(() => todasCompras.filter((c) => combinaTransacao(busca, c.principal, c.total, chaveNome)).slice(0, 200), [todasCompras, busca])
  const selecionadas = todasCompras.filter((c) => marcadas.includes(c.chave))
  const totalMarcado = selecionadas.reduce((a, c) => a + c.total, 0)

  function tocar(c: Compra) {
    if (!multiplo) return onEscolher?.(c)
    if (marcas?.has(c.chave)) return
    setMarcadas((l) => (l.includes(c.chave) ? l.filter((x) => x !== c.chave) : [...l, c.chave]))
  }

  return (
    <>
      <div>
        <p className="text-base leading-none font-semibold">{titulo}</p>
        {descricao && <p className="mt-1.5 text-sm text-muted-foreground">{descricao}</p>}
      </div>
      {!soEmpresa && (
        <ToggleGroup type="single" variant="outline" size="sm" value={escopo} onValueChange={(v) => v && setEscopo(v as typeof escopo)} className="w-full">
          <ToggleGroupItem value="empresa" className="flex-1">
            Da empresa / iPhone
          </ToggleGroupItem>
          <ToggleGroupItem value="todas" className="flex-1">
            Todas as transações
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, descrição original ou valor (ex.: 1650)" className="pl-9" />
      </div>
      <div className="-mx-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1">
        {fonte.isLoading ? (
          <Skeleton className="h-40" />
        ) : compras.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhuma transação de {sentido === "saida" ? "saída" : "entrada"}
            {escopo !== "empresa" ? "." : soEmpresa ? " da empresa." : " da empresa. Use “Todas as transações”."}
          </p>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-1.5">
            {compras.map((c) => {
              const t = c.principal
              const marca = marcas?.get(c.chave)
              const marcado = marcadas.includes(c.chave)
              return (
                <li key={c.chave} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={multiplo ? marcado : undefined}
                    disabled={multiplo && !!marca}
                    onClick={() => tocar(c)}
                    className={cn("flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50 active:bg-muted disabled:opacity-50", marcado && "border-primary bg-primary/10")}
                  >
                    {multiplo && (
                      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded border", marcado && "border-primary bg-primary text-primary-foreground")}>{marcado && <CheckIcon className="size-3.5" />}</span>
                    )}
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">{t.cartao_id ? <CreditCardIcon className="size-4" /> : <LandmarkIcon className="size-4" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">
                        <NomeTransacao t={t} />
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {dataCurta(t.data)}
                        {c.parcelas.length > 1 ? ` · ${c.parcelas.length}x` : ""}
                        {t.categoria ? ` · ${t.categoria.nome}` : ""}
                      </span>
                      {marca && <span className="block truncate text-[11px] text-amber-400">{acao === "Marcar" ? "Já marcada" : "Já ligada"}: {marca}</span>}
                    </span>
                    <span className={cn("shrink-0 text-sm font-medium tabular-nums", sentido === "saida" ? "text-rose-400" : "text-emerald-400")}>{formatarMoeda(c.total)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {multiplo && (
        <DialogFooter className="flex-row flex-wrap items-center">
          <span className="mr-auto text-xs text-muted-foreground">{selecionadas.length ? `${selecionadas.length} marcada(s) · ${formatarMoeda(totalMarcado)}` : "Toque para marcar várias"}</span>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={!selecionadas.length || salvando}
            onClick={() => {
              setSalvando(true)
              void Promise.resolve(onEscolherVarios?.(selecionadas)).finally(() => setSalvando(false))
            }}
          >
            {acao} {selecionadas.length || ""}
          </Button>
          {!selecionadas.length && <p className="w-full text-xs text-amber-300">Marque pelo menos uma transação{acao === "Ligar" ? " para ligar" : ""}.</p>}
        </DialogFooter>
      )}
    </>
  )
}
