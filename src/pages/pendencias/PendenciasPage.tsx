import { useState } from "react"
import { BellOffIcon, CheckCircle2Icon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { PageHeader } from "@/components/layout/PageHeader"
import { ListaAvisosBanco } from "@/components/AvisosBanco"
import { ListaPendencias } from "@/components/pendencias"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cancelarLembrete, descreverLembrete, useLembrete, usePendencias } from "@/lib/api-pendencias"
import { formatarMoeda } from "@/lib/format"
import { DESCRICOES } from "@/navigation"
import { cn } from "@/lib/utils"

const POR_PAGINA = 15

/** Tudo o que venceu (ou vence hoje) e ainda não foi resolvido, do mais vencido ao mais atual. */
export function PendenciasPage() {
  const { lista, silenciadas, carregando, totalSaidas, totalEntradas } = usePendencias()
  const [verSilenciadas, setVerSilenciadas] = useState(false)
  const lembrete = useLembrete()
  const [pagina, setPagina] = useState(0)
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA))
  const pag = Math.min(pagina, paginas - 1)
  const visiveis = lista.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA)

  return (
    <>
      <PageHeader titulo="Pendências" descricao={DESCRICOES.pendencias} />
      <ListaAvisosBanco />
      {lembrete && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-sm">
          <BellOffIcon className="size-4 shrink-0 text-sky-300" />
          <span className="min-w-0 flex-1">
            Aviso adiado: aparece de novo <strong>{descreverLembrete(lembrete)}</strong> ao abrir o app.
          </span>
          <Button size="sm" variant="outline" onClick={cancelarLembrete}>
            Cancelar
          </Button>
        </div>
      )}
      {carregando ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : lista.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
            <CheckCircle2Icon className="size-8 text-emerald-400" />
            Nenhuma pendência. Tudo em dia!
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Card className="gap-1 px-4 py-3">
              <p className="text-xs text-muted-foreground">A pagar</p>
              <p className="text-lg font-semibold text-rose-400 tabular-nums">{formatarMoeda(totalSaidas)}</p>
            </Card>
            <Card className="gap-1 px-4 py-3">
              <p className="text-xs text-muted-foreground">A receber</p>
              <p className="text-lg font-semibold text-emerald-400 tabular-nums">{formatarMoeda(totalEntradas)}</p>
            </Card>
          </div>
          <ListaPendencias itens={visiveis} />
          {paginas > 1 && (
            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" disabled={pag === 0} onClick={() => setPagina(pag - 1)}>
                <ChevronLeftIcon /> Anteriores
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {pag + 1} de {paginas}
              </span>
              <Button variant="ghost" size="sm" disabled={pag + 1 >= paginas} onClick={() => setPagina(pag + 1)}>
                Próximas <ChevronRightIcon />
              </Button>
            </div>
          )}
        </div>
      )}
      {/* Silenciadas: não avisam; ficam aqui, recolhidas */}
      {silenciadas.length > 0 && (
        <div className="mt-4 grid gap-2">
          <button
            type="button"
            onClick={() => setVerSilenciadas(!verSilenciadas)}
            className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground"
          >
            <BellOffIcon className="size-4" />
            <span className="flex-1 text-left">Silenciadas ({silenciadas.length})</span>
            <ChevronDownIcon className={cn("size-4 transition-transform", verSilenciadas && "rotate-180")} />
          </button>
          {verSilenciadas && <ListaPendencias itens={silenciadas} silenciadas />}
        </div>
      )}
    </>
  )
}
