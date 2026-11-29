import { lazy, Suspense, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { BellRingIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { lembrarDepois, lembrarDepoisAte, usePendencias } from "@/lib/api-pendencias"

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

  if (!carregando && !jaMostrou) {
    jaMostrou = true
    if (lista.length > 0 && Date.now() > lembrarDepoisAte() && pathname !== "/pendencias") setAberto(true)
  }

  const fechar = (horas: number | "amanha") => {
    lembrarDepois(horas)
    setAberto(false)
  }

  return (
    <Dialog open={aberto && lista.length > 0} onOpenChange={(o) => !o && fechar(3)}>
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
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => fechar(3)}>
              Lembrar mais tarde
            </Button>
            <Button variant="ghost" onClick={() => fechar("amanha")}>
              Hoje não
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
