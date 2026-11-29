import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSalvarIconeCategoria } from "@/lib/categorias"
import { ICONES, sugerirIcone } from "@/lib/icones"
import { cn } from "@/lib/utils"

/** Galeria para escolher o ícone de uma categoria. */
export function GaleriaIcones({
  categoria,
  onFechar,
}: {
  categoria: { id: string; nome: string; icone?: string | null } | null
  onFechar: () => void
}) {
  const salvar = useSalvarIconeCategoria()
  const atual = categoria?.icone ?? null
  const sugerido = sugerirIcone(categoria?.nome)

  function escolher(icone: string | null) {
    if (!categoria) return
    salvar
      .mutateAsync({ id: categoria.id, icone })
      .then(() => {
        toast.success(icone ? `Ícone de “${categoria.nome}” trocado` : "Voltou ao ícone sugerido")
        onFechar()
      })
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
  }

  return (
    <Dialog open={!!categoria} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ícone de “{categoria?.nome}”</DialogTitle>
          <DialogDescription>Aparece nos registros dessa categoria quando não há logo da loja.</DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-80 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5">
          {Object.entries(ICONES).map(([id, { icone: Icone, rotulo }]) => {
            const escolhido = (atual ?? sugerido) === id
            return (
              <li key={id}>
                <button
                  type="button"
                  disabled={salvar.isPending}
                  onClick={() => escolher(id)}
                  className={cn(
                    "flex w-full flex-col items-center gap-1 rounded-lg border p-2 text-[10px] transition-colors hover:bg-muted/50",
                    escolhido && "border-primary bg-primary/10",
                  )}
                >
                  <Icone className="size-5" />
                  <span className="w-full truncate text-muted-foreground">{rotulo}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <DialogFooter>
          {atual && (
            <Button variant="ghost" className="mr-auto" onClick={() => escolher(null)}>
              Usar o sugerido
            </Button>
          )}
          <Button variant="outline" onClick={onFechar}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
