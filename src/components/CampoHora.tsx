// Campo de hora rápido: só números (1432 → 14:32), sem a roleta do iPhone.
import type { ComponentProps } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** "1432" → "14:32"; "9" → "9"; "930" → "9:30" (ainda digitando) */
function formatar(digitos: string) {
  const d = digitos.replace(/\D/g, "").slice(0, 4)
  if (d.length <= 2) return d
  return `${d.slice(0, d.length - 2)}:${d.slice(-2)}`
}

/** Hora válida "HH:MM" (ou null) */
export function horaValida(texto: string): string | null {
  const m = texto.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const mi = Number(m[2])
  if (h > 23 || mi > 59) return null
  return `${String(h).padStart(2, "0")}:${m[2]}`
}

export function CampoHora({
  value,
  onChange,
  onCompleto,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  /** "HH:MM" ou "" */
  value: string
  onChange: (texto: string) => void
  /** Chamado quando a hora fica completa (4 dígitos válidos), ex.: para ir ao próximo */
  onCompleto?: (hora: string) => void
}) {
  return (
    <Input
      {...props}
      value={value}
      inputMode="numeric"
      autoComplete="off"
      placeholder={props.placeholder ?? "hh:mm"}
      maxLength={5}
      className={cn("tabular-nums", className)}
      onChange={(e) => {
        const t = formatar(e.target.value)
        onChange(t)
        const v = t.replace(/\D/g, "").length === 4 ? horaValida(t) : null
        if (v) onCompleto?.(v)
      }}
      onBlur={(e) => {
        // "9:5" ou "930" → completa ao sair
        const v = horaValida(value) ?? (value.replace(/\D/g, "").length === 3 ? horaValida(formatar("0" + value.replace(/\D/g, ""))) : null)
        if (v && v !== value) onChange(v)
        props.onBlur?.(e)
      }}
    />
  )
}
