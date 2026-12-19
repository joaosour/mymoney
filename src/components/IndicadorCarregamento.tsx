import { useIsFetching, useIsMutating } from "@tanstack/react-query"
import { LoaderCircleIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Bolinha girando no topo da tela enquanto qualquer coisa carrega ou salva.
 * Some quando termina, dando lugar ao aviso de sucesso/erro. Busca rápida não mostra nada: só
 * aparece se passar de meio segundo (ao salvar, aparece na hora).
 */
export function IndicadorCarregamento() {
  const buscando = useIsFetching()
  const salvando = useIsMutating()
  const ativo = buscando + salvando > 0
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={ativo ? (salvando ? "Salvando" : "Carregando") : undefined}
      className={cn(
        "pointer-events-none fixed top-[calc(env(safe-area-inset-top)+0.5rem)] left-1/2 z-[60] -translate-x-1/2 transition-all duration-200",
        ativo ? cn("translate-y-0 opacity-100", !salvando && "delay-500") : "-translate-y-2 opacity-0",
      )}
    >
      <div className="flex size-9 items-center justify-center rounded-full border bg-card shadow-lg">
        <LoaderCircleIcon className={cn("size-5 text-primary", ativo && "animate-spin")} />
      </div>
    </div>
  )
}
