import type { ComponentProps } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const fmt = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Campo de valor em reais: o usuário só digita números, como numa maquininha (1234 -> 12,34). */
export function MoneyInput({
  value,
  onValueChange,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number | null
  onValueChange: (valor: number | null) => void
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
        R$
      </span>
      <Input
        {...props}
        inputMode="numeric"
        className={cn("pl-9 tabular-nums", className)}
        value={value == null ? "" : fmt.format(value)}
        onChange={(e) => {
          const digitos = e.target.value.replace(/\D/g, "").replace(/^0+/, "")
          onValueChange(digitos ? Number(digitos) / 100 : null)
        }}
      />
    </div>
  )
}
