import { useState, type ComponentProps } from "react"

import { Input } from "@/components/ui/input"
import { useConfiguracoes, type ModoValor } from "@/lib/api-extrato"
import { cn } from "@/lib/utils"

const fmt = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Modo de digitar valores escolhido para a adição rápida (Configurar adição rápida). */
export function useModoValor(): ModoValor {
  return useConfiguracoes().data?.modoValor ?? "reais"
}

/** Texto em reais ("5", "5,2", "1.234,56") → número */
function lerReais(texto: string): number | null {
  if (!texto) return null
  const normal = texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto
  const n = Number(normal)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}
const paraTexto = (v: number | null) => (v == null ? "" : v.toFixed(2).replace(".", ","))

/**
 * Campo de valor em reais. Nos formulários digita sempre em centavos (1234 → 12,34, sem vírgula).
 * A adição rápida (`alternar`) usa o modo escolhido e pode trocar na hora. Dois jeitos de digitar:
 * - inteiro: "5" vale R$ 5,00 e a vírgula marca os centavos ("5,25");
 * - centavos: só números, como numa maquininha (1234 → 12,34).
 * Com `alternar`, mostra os dois botões ao lado para trocar na hora. Passar de Inteiro para
 * Centavos com algo digitado converte o número em centavos (2000 → R$ 20,00).
 */
export function MoneyInput({
  value,
  onValueChange,
  className,
  modo: modoFixo,
  alternar,
  onModoChange,
  onBlur,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number | null
  onValueChange: (valor: number | null) => void
  /** Força um modo (senão usa o padrão do app) */
  modo?: ModoValor
  /** Mostra os botões Inteiro / Centavos ao lado */
  alternar?: boolean
  onModoChange?: (m: ModoValor) => void
}) {
  const padrao = useModoValor()
  const [modoLocal, setModoLocal] = useState<ModoValor | null>(null)
  const modo = modoFixo ?? modoLocal ?? (alternar ? padrao : "centavos")

  // Em "inteiro" o texto é do usuário (5, 5,2...): só reescreve quando o valor muda por fora
  const [texto, setTexto] = useState(() => paraTexto(value))
  const [ultimo, setUltimo] = useState<number | null>(value)
  if (modo === "reais" && value !== ultimo) {
    setUltimo(value)
    setTexto(paraTexto(value))
  }

  const trocar = (m: ModoValor) => {
    // De Inteiro para Centavos: o que foi digitado vira centavos (2000 → R$ 20,00)
    const v = modo === "reais" && m === "centavos" && value != null ? Math.round(value) / 100 : value
    setModoLocal(m)
    onModoChange?.(m)
    setUltimo(v)
    setTexto(paraTexto(v))
    if (v !== value) onValueChange(v)
  }

  return (
    <div className="flex min-w-0 gap-1.5">
      <div className="relative min-w-0 flex-1">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
        {modo === "reais" ? (
          <Input
            {...props}
            inputMode="decimal"
            placeholder={props.placeholder ?? "0"}
            className={cn("pl-9 tabular-nums", className)}
            value={texto}
            onChange={(e) => {
              const limpo = e.target.value.replace(/[^\d.,]/g, "")
              // Até 2 casas depois da vírgula
              const [inteiro, ...resto] = limpo.split(",")
              const t = resto.length ? `${inteiro},${resto.join("").slice(0, 2)}` : inteiro
              const v = lerReais(t)
              setTexto(t)
              setUltimo(v)
              onValueChange(v)
            }}
            onBlur={(e) => {
              if (value != null) setTexto(paraTexto(value))
              onBlur?.(e)
            }}
          />
        ) : (
          <Input
            {...props}
            inputMode="numeric"
            className={cn("pl-9 tabular-nums", className)}
            value={value == null ? "" : fmt.format(value)}
            onChange={(e) => {
              const digitos = e.target.value.replace(/\D/g, "").replace(/^0+/, "")
              const v = digitos ? Number(digitos) / 100 : null
              setUltimo(v)
              onValueChange(v)
            }}
            onBlur={onBlur}
          />
        )}
      </div>
      {alternar && (
        <div className="grid shrink-0 grid-cols-2 gap-0.5 rounded-lg border p-0.5" role="group" aria-label="Como digitar o valor">
          {(
            [
              ["reais", "Inteiro", "5 = R$ 5,00"],
              ["centavos", "Centavos", "500 = R$ 5,00"],
            ] as const
          ).map(([m, rotulo, dica]) => (
            <button
              key={m}
              type="button"
              title={dica}
              aria-pressed={modo === m}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => trocar(m)}
              className={cn("rounded-md px-2 text-xs font-medium text-muted-foreground", modo === m && "bg-primary text-primary-foreground")}
            >
              {rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
