// Escolher uma transação (extrato ou cartão) para ligar a um aparelho ou pedido.
// Mostra as da empresa (iPhone/empresa) e, se precisar, todas. Compras parceladas aparecem uma vez.
import { useMemo, useState } from "react"
import { CreditCardIcon, LandmarkIcon, SearchIcon } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { agruparCompras, ehEntradaDeDinheiro, ehSaida, useTodasTransacoes, useTransacoesEmpresa, type Compra } from "@/lib/brick-investimentos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { nomeDe } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export function EscolherTransacao({
  aberto,
  titulo,
  descricao,
  sentido,
  marcas,
  onEscolher,
  onFechar,
}: {
  aberto: boolean
  titulo: string
  descricao?: string
  /** saida = compras e despesas; entrada = reembolsos e recebimentos */
  sentido: "saida" | "entrada"
  /** Compras que já estão ligadas a algo (chave da compra → texto) */
  marcas?: Map<string, string>
  onEscolher: (c: Compra) => void
  onFechar: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-h-tela flex-col gap-3 overflow-hidden sm:max-w-md">
        {aberto && <Lista titulo={titulo} descricao={descricao} sentido={sentido} marcas={marcas} onEscolher={onEscolher} />}
        <DialogHeader className="sr-only">
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao ?? "Escolha uma transação"}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  )
}

function Lista({ titulo, descricao, sentido, marcas, onEscolher }: { titulo: string; descricao?: string; sentido: "saida" | "entrada"; marcas?: Map<string, string>; onEscolher: (c: Compra) => void }) {
  const [escopo, setEscopo] = useState<"empresa" | "todas">("empresa")
  const [busca, setBusca] = useState("")
  const empresa = useTransacoesEmpresa()
  const todas = useTodasTransacoes(escopo === "todas")
  const fonte = escopo === "empresa" ? empresa : todas
  const compras = useMemo(() => {
    const q = chaveNome(busca)
    const lista = (fonte.data ?? []).filter(sentido === "saida" ? ehSaida : ehEntradaDeDinheiro)
    return agruparCompras(lista)
      .filter((c) => !q || chaveNome([nomeDe(c.principal), c.principal.descricao, c.principal.categoria?.nome].filter(Boolean).join(" ")).includes(q))
      .slice(0, 150)
  }, [fonte.data, sentido, busca])

  return (
    <>
      <div>
        <p className="text-base leading-none font-semibold">{titulo}</p>
        {descricao && <p className="mt-1.5 text-sm text-muted-foreground">{descricao}</p>}
      </div>
      <ToggleGroup type="single" variant="outline" size="sm" value={escopo} onValueChange={(v) => v && setEscopo(v as typeof escopo)} className="w-full">
        <ToggleGroupItem value="empresa" className="flex-1">
          Da empresa / iPhone
        </ToggleGroupItem>
        <ToggleGroupItem value="todas" className="flex-1">
          Todas as transações
        </ToggleGroupItem>
      </ToggleGroup>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome..." className="pl-9" />
      </div>
      <div className="-mx-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1">
        {fonte.isLoading ? (
          <Skeleton className="h-40" />
        ) : compras.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhuma transação de {sentido === "saida" ? "saída" : "entrada"}
            {escopo === "empresa" ? " da empresa. Use “Todas as transações”." : "."}
          </p>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-1.5">
            {compras.map((c) => {
              const t = c.principal
              const marca = marcas?.get(c.chave)
              return (
                <li key={c.chave} className="min-w-0">
                  <button type="button" onClick={() => onEscolher(c)} className="flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50 active:bg-muted">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      {t.cartao_id ? <CreditCardIcon className="size-4" /> : <LandmarkIcon className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{nomeDe(t)}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {dataCurta(t.data)}
                        {c.parcelas.length > 1 ? ` · ${c.parcelas.length}x` : ""}
                        {t.categoria ? ` · ${t.categoria.nome}` : ""}
                      </span>
                      {marca && <span className="block truncate text-[11px] text-amber-400">Já ligada: {marca}</span>}
                    </span>
                    <span className={cn("shrink-0 text-sm font-medium tabular-nums", sentido === "saida" ? "text-rose-400" : "text-emerald-400")}>{formatarMoeda(c.total)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
