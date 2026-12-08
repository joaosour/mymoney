// Faixa "somente leitura / editando" para formulários abertos a partir de uma lista de consulta:
// os campos começam travados e só liberam com um toque aqui, para não editar nada sem querer.
// O formulário envolve os campos num <fieldset disabled={travado}>.
import { LockIcon, LockOpenIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function FaixaTrava({ travado, onMudar }: { travado: boolean; onMudar: (travado: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onMudar(!travado)}
      className={cn(
        "-mx-4 flex h-9 shrink-0 items-center gap-1.5 border-y px-4 text-left text-xs transition-colors",
        travado ? "bg-muted/40 text-muted-foreground hover:bg-muted/70 active:bg-muted" : "bg-amber-500/10 text-amber-200/90 hover:bg-amber-500/15",
      )}
    >
      {travado ? <LockIcon className="size-3 shrink-0" /> : <LockOpenIcon className="size-3 shrink-0" />}
      <span className="truncate">
        {travado ? (
          <>
            Somente leitura. <strong className="font-medium text-foreground">Toque aqui</strong> para editar.
          </>
        ) : (
          <>
            Editando. <strong className="font-medium">Toque aqui</strong> para travar de novo.
          </>
        )}
      </span>
    </button>
  )
}
