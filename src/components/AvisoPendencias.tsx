import { lazy, Suspense, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { BellRingIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAbertura } from "@/lib/abertura"
import { descreverLembrete, lembrarDepoisAte, lembrarEm, opcoesDeLembrete, usePendencias } from "@/lib/api-pendencias"
import { toast } from "sonner"
import { BellOffIcon, ChevronDownIcon } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

// A lista (com pagar/adiar) só é baixada quando o aviso abre
const ListaPendencias = lazy(() => import("@/components/pendencias").then((m) => ({ default: m.ListaPendencias })))

// Só uma vez por abertura do app
let jaMostrou = false

/** Ao abrir o app, se houver pendências (e não pediu para lembrar depois), mostra um aviso. */
export function AvisoPendencias() {
  const { lista, carregando } = usePendencias()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [aberto, setAberto] = useState(false)
  // Espera a adição rápida (se abriu com o app) ser fechada
  const abertura = useAbertura()

  if (!carregando && !jaMostrou && abertura === "livre") {
    jaMostrou = true
    if (lista.length > 0 && Date.now() > lembrarDepoisAte() && pathname !== "/pendencias") setAberto(true)
  }

  const lembrar = (ate: number) => {
    lembrarEm(ate)
    setAberto(false)
    toast(`Aviso de novo ${descreverLembrete(ate)}`, { description: "Dá para ver ou cancelar na tela Pendências." })
  }
  // Fechar no X sem escolher: lembra de novo daqui a 2 horas
  const fechar = () => lembrar(opcoesDeLembrete()[0].ate)

  return (
    <Dialog open={aberto && lista.length > 0} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BellRingIcon className="size-5 text-rose-400" /> {lista.length} pendência{lista.length > 1 ? "s" : ""}
          </DialogTitle>
          <DialogDescription>Previsto para até hoje e ainda não resolvido. Pague, ajuste o valor ou adie.</DialogDescription>
        </DialogHeader>
        <Suspense fallback={<div className="h-32" />}>
          <ListaPendencias itens={lista.slice(0, 5)} compacta />
        </Suspense>
        {lista.length > 5 && <p className="text-center text-xs text-muted-foreground">e mais {lista.length - 5}…</p>}
        <div className="grid gap-2">
          <Button
            onClick={() => {
              setAberto(false)
              navigate("/pendencias")
            }}
          >
            Ver todas e adiar
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <BellOffIcon /> Lembrar mais tarde <ChevronDownIcon className="opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-72">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Avisar de novo…</DropdownMenuLabel>
              {opcoesDeLembrete().map((o) => (
                <DropdownMenuItem key={o.rotulo} onSelect={() => lembrar(o.ate)}>
                  {o.rotulo}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </DialogContent>
    </Dialog>
  )
}
