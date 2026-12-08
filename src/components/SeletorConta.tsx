import { LayersIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import type { Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { gravarPreferencia } from "@/lib/preferencias"

/** Abas de conta (com "Todas", opcional). Valor null = todas. */
export function SeletorConta({
  contas,
  valor,
  onChange,
  permitirTodas = true,
}: {
  contas: Conta[]
  valor: string | null
  onChange: (id: string | null) => void
  permitirTodas?: boolean
}) {
  if (contas.length <= 1 && !permitirTodas) return null
  const opcoes: { id: string | null; nome: string; banco?: string | null }[] = [
    ...(permitirTodas && contas.length > 1 ? [{ id: null, nome: "Todas" }] : []),
    ...contas.map((c) => ({ id: c.id, nome: c.nome, banco: c.banco })),
  ]
  if (opcoes.length <= 1) return null
  return (
    <div className="trilho -mx-4 px-4 pb-0.5 md:mx-0 md:px-0">
      <div className="flex w-max gap-2">
        {opcoes.map((o) => (
          <button
            key={o.id ?? "todas"}
            type="button"
            onClick={() => onChange(o.id)}
            className={cn(
              "flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm transition-colors",
              valor === o.id ? "border-primary bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            {o.id ? (
              <BancoLogo banco={o.banco} de={o.id} tamanho="sm" />
            ) : (
              <span className="flex size-6 items-center justify-center rounded-md bg-muted">
                <LayersIcon className="size-3.5" />
              </span>
            )}
            {o.nome}
          </button>
        ))}
      </div>
    </div>
  )
}

const CHAVE = "mymoney:conta"

export function contaSalva(): string | null | undefined {
  try {
    const v = localStorage.getItem(CHAVE)
    return v === null ? undefined : v === "todas" ? null : v
  } catch {
    return undefined
  }
}

export function salvarConta(id: string | null) {
  try {
    gravarPreferencia(CHAVE, id ?? "todas")
  } catch {
    // sem armazenamento local: só não lembra a escolha
  }
}
