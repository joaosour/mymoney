import { useEffect } from "react"
import { BriefcaseIcon, LayersIcon, UserIcon, type LucideIcon } from "lucide-react"

import { ligarCorModo, useCorModo } from "@/lib/corModo"
import { NOMES_MODO, useModo, type Modo } from "@/lib/modo"
import { cn } from "@/lib/utils"

const ICONES: Record<Modo, LucideIcon> = { tudo: LayersIcon, pessoal: UserIcon, empresa: BriefcaseIcon }

export const COR_MODO: Record<Modo, string> = {
  tudo: "",
  pessoal: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  empresa: "border-amber-500/40 bg-amber-500/15 text-amber-300",
}

/** Chave geral Tudo / Pessoal / Empresa. Vale para o app inteiro e fica salva nas configurações. */
export function SeletorModo({ className }: { className?: string }) {
  const { modo, setModo } = useModo()
  return (
    <div role="radiogroup" aria-label="Modo do app" className={cn("grid grid-cols-3 gap-1 rounded-xl border bg-card/60 p-1", className)}>
      {(["tudo", "pessoal", "empresa"] as Modo[]).map((m) => {
        const Icon = ICONES[m]
        const ativo = modo === m
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => setModo(m)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border border-transparent px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors",
              ativo && (m === "tudo" ? "bg-primary text-primary-foreground" : COR_MODO[m]),
            )}
          >
            <Icon className="size-4" />
            {NOMES_MODO[m]}
          </button>
        )
      })}
    </div>
  )
}

/** Selo no cabeçalho das páginas quando o app está filtrado (Pessoal ou Empresa). */
export function SeloModo() {
  const { modo, setModo } = useModo()
  if (modo === "tudo") return null
  const Icon = ICONES[modo]
  return (
    <button
      type="button"
      onClick={() => setModo("tudo")}
      title="Toque para ver tudo"
      className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", COR_MODO[modo])}
    >
      <Icon className="size-3" /> Só {NOMES_MODO[modo].toLowerCase()} ×
    </button>
  )
}

/**
 * Faixa fina no topo de todas as telas com o modo do app. Fica sempre no mesmo lugar
 * (trocar de modo não empurra o conteúdo) e é tocável para mudar.
 */
export function FaixaModo() {
  const { modo, setModo } = useModo()
  // Tela com a faixa: o app ganha a cor do modo (Configurações → Cor por modo)
  const cor = useCorModo()
  useEffect(() => ligarCorModo(modo, cor), [modo, cor])
  return (
    <div role="radiogroup" aria-label="Modo do app" className="grid h-8 grid-cols-3 gap-0.5 rounded-lg border bg-card/60 p-0.5">
      {(["tudo", "pessoal", "empresa"] as Modo[]).map((m) => {
        const Icon = ICONES[m]
        const ativo = modo === m
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => setModo(m)}
            className={cn(
              "flex items-center justify-center gap-1 rounded-md border border-transparent text-xs font-medium text-muted-foreground transition-colors",
              ativo && (m === "tudo" ? "bg-primary text-primary-foreground" : COR_MODO[m]),
            )}
          >
            <Icon className="size-3.5" />
            {m === "tudo" ? "Tudo" : `Só ${NOMES_MODO[m].toLowerCase()}`}
          </button>
        )
      })}
    </div>
  )
}
