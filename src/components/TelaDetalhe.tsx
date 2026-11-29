import { useState, type ReactNode } from "react"
import { ArrowLeftIcon, LockIcon, LockOpenIcon } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

/**
 * Tela de visualização de um registro. Abre travada (cadeado fechado); tocar no cadeado
 * libera a edição. Sair ou travar de novo com alterações pede confirmação para descartar.
 * Ocupa a tela toda no celular e vira um painel central no desktop.
 */
export function TelaDetalhe({
  aberto,
  titulo,
  subtitulo,
  icone,
  bloqueado,
  onBloqueioChange,
  sujo,
  onDescartar,
  onFechar,
  children,
  rodape,
}: {
  aberto: boolean
  titulo: string
  subtitulo?: ReactNode
  icone?: ReactNode
  bloqueado: boolean
  onBloqueioChange: (bloqueado: boolean) => void
  /** Há alterações não salvas */
  sujo: boolean
  /** Volta os campos aos valores originais */
  onDescartar: () => void
  onFechar: () => void
  children: ReactNode
  /** Ações mostradas no rodapé quando a tela está liberada */
  rodape?: ReactNode
}) {
  const [confirmar, setConfirmar] = useState<null | "sair" | "travar">(null)

  function pedirParaSair() {
    if (sujo) setConfirmar("sair")
    else onFechar()
  }

  function alternarCadeado() {
    if (!bloqueado && sujo) setConfirmar("travar")
    else onBloqueioChange(!bloqueado)
  }

  return (
    <>
      <Dialog open={aberto} onOpenChange={(o) => !o && pedirParaSair()}>
        <DialogContent
          showCloseButton={false}
          className={cn(
            "flex flex-col gap-0 overflow-hidden p-0",
            // celular: tela cheia
            "top-0 left-0 h-svh max-w-none translate-x-0 translate-y-0 rounded-none",
            // desktop: painel central
            "sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90svh] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
          )}
        >
          <header className="flex items-center gap-2 border-b px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 sm:pt-2">
            <Button variant="ghost" size="sm" onClick={pedirParaSair} className="gap-1">
              <ArrowLeftIcon /> Voltar
            </Button>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {icone}
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-semibold">{titulo}</DialogTitle>
                <DialogDescription className="truncate text-xs">{subtitulo ?? "Detalhes"}</DialogDescription>
              </div>
            </div>
          </header>

          {bloqueado && (
            <p className="flex items-center gap-1.5 border-b bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground">
              <LockIcon className="size-3" /> Somente leitura. Toque em Editar para alterar.
            </p>
          )}

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4">
            {/* fieldset desabilitado trava todos os campos de uma vez */}
            <fieldset disabled={bloqueado} className="grid min-w-0 grid-cols-1 gap-4 disabled:opacity-90">
              {children}
            </fieldset>
          </div>

          <footer className="flex flex-wrap items-center justify-end gap-2 border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
            {bloqueado ? (
              <Button size="lg" onClick={alternarCadeado} aria-label="Liberar edição" className="min-w-32">
                <LockIcon /> Editar
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={alternarCadeado}
                  aria-label="Travar edição"
                  title="Travar edição"
                  className="border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                >
                  <LockOpenIcon />
                </Button>
                {rodape}
              </>
            )}
          </footer>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmar} onOpenChange={(o) => !o && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              Você alterou campos que ainda não foram salvos. Se continuar, as alterações serão perdidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const motivo = confirmar
                setConfirmar(null)
                onDescartar()
                if (motivo === "sair") onFechar()
                else onBloqueioChange(true)
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** Linha de informação somente leitura dentro da tela de detalhe. */
export function InfoDetalhe({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}
