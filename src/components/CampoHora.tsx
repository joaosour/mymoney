// Campo de hora rápido: só números (1432 → 14:32), sem a roleta do iPhone.
import { useRef, type ComponentProps } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { hojeISO } from "@/lib/datas"
import { horaAgora, temColunaHora } from "@/lib/hora"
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

/** "Nenhum" num formulário de registro novo: fica sem hora (o campo vazio vira "agora" se a data for hoje) */
export const SEM_HORA = "sem"

/** O campo de hora de um registro novo está aceitável? (vazio, "Nenhum" ou hora completa) */
export const horaAceita = (hora: string) => hora === "" || hora === SEM_HORA || !!horaValida(hora)

/** Hora a gravar num registro novo: a digitada; vazio = agora (se a data for hoje); "Nenhum" = sem hora */
export function horaDoForm(hora: string, data: string): string | null {
  if (hora === SEM_HORA) return null
  return horaValida(hora) ?? (data === hojeISO() ? horaAgora() : null)
}

/** Campo de hora de um registro novo: mostra o que será gravado se ficar vazio. */
export function CampoHoraNovo({
  value,
  onChange,
  data,
  ...props
}: Omit<ComponentProps<typeof CampoHora>, "value" | "onChange" | "onNenhum"> & { value: string; onChange: (hora: string) => void; data: string }) {
  return (
    <CampoHora
      {...props}
      value={value === SEM_HORA ? "" : value}
      onChange={onChange}
      onNenhum={() => onChange(SEM_HORA)}
      aria-invalid={!horaAceita(value)}
      placeholder={value === SEM_HORA || data !== hojeISO() ? "sem hora" : `agora (${horaAgora()})`}
    />
  )
}

/** Hora (opcional) com o rótulo, para pôr embaixo da data em qualquer formulário que grava uma transação */
export function LinhaHora({ id, value, onChange, data, className }: { id: string; value: string; onChange: (hora: string) => void; data: string; className?: string }) {
  if (!temColunaHora()) return null
  return (
    <div className={cn("grid min-w-0 gap-1.5", className)}>
      <Label htmlFor={id}>
        Hora <span className="font-normal text-muted-foreground">(opcional)</span>
      </Label>
      <CampoHoraNovo id={id} value={value} onChange={onChange} data={data} />
    </div>
  )
}

export function CampoHora({
  value,
  onChange,
  onCompleto,
  className,
  atalhos = true,
  onNenhum,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  /** "HH:MM" ou "" */
  value: string
  onChange: (texto: string) => void
  /** Chamado quando a hora fica completa (4 dígitos válidos), ex.: para ir ao próximo */
  onCompleto?: (hora: string) => void
  /** Botões embaixo: Agora, −30min, −1h, −2h, −3h, Nenhum, +1h (padrão: ligados) */
  atalhos?: boolean
  /** "Nenhum": em vez de só limpar o campo (quem chama decide o que "sem hora" significa) */
  onNenhum?: () => void
}) {
  // Último valor posto por um atalho: tocar de novo num "−3h" tira mais 3h a partir dele
  const ultimoAtalho = useRef<string | null>(null)
  const aplicarAtalho = (min: number | null) => {
    if (min === null) {
      ultimoAtalho.current = null
      if (onNenhum) onNenhum()
      else onChange("")
      return
    }
    const nova = horaDoAtalho(value, ultimoAtalho.current, min)
    ultimoAtalho.current = nova
    onChange(nova)
  }
  const campo = (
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
  if (!atalhos) return <>{campo}</>
  return (
    <div data-campo className="grid min-w-0 gap-1.5">
      {campo}
      <div className="flex flex-wrap gap-1">
        {ATALHOS.map(([rotulo, min]) => (
          <button
            key={rotulo}
            type="button"
            // não tira o foco do campo (o teclado continua aberto)
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => aplicarAtalho(min)}
            className="rounded-md border px-2 py-1 text-[11px] font-medium text-muted-foreground tabular-nums hover:bg-muted/50 active:bg-muted"
          >
            {rotulo}
          </button>
        ))}
      </div>
      {/* Abaixo da lista: avançar a hora */}
      <div className="flex flex-wrap gap-1">
        {ATALHOS_MAIS.map(([rotulo, min]) => (
          <button
            key={rotulo}
            type="button"
            // não tira o foco do campo (o teclado continua aberto)
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => aplicarAtalho(min)}
            className="rounded-md border px-2 py-1 text-[11px] font-medium text-muted-foreground tabular-nums hover:bg-muted/50 active:bg-muted"
          >
            {rotulo}
          </button>
        ))}
      </div>
    </div>
  )
}

const ATALHOS: [string, number | null][] = [
  ["Agora", 0],
  ["−30min", 30],
  ["−1h", 60],
  ["−2h", 120],
  ["−3h", 180],
  ["Nenhum", null],
]
/** Depois da lista: avança 1h a partir da hora do campo (toque de novo para mais 1h) */
const ATALHOS_MAIS: [string, number | null][] = [["+1h", -60]]

/**
 * Hora que um atalho põe no campo. "+1h" (min < 0) soma à hora do campo (ou à de agora, se vazio).
 * "−30min", "−1h"...: se a hora do campo veio de um atalho (qualquer um, inclusive o +1h), tiram a
 * partir dela, então dá para encadear; se foi digitada (ou está vazia), tiram a partir de agora.
 * `agora` só para os testes.
 */
export function horaDoAtalho(valor: string, ultimoAtalho: string | null, min: number, agora?: string) {
  const deAgora = (m: number) => (agora ? horaMenosDe(agora, m) : horaMenos(m))
  if (min < 0) return horaMenosDe(horaValida(valor) ?? deAgora(0), min)
  const base = min > 0 && ultimoAtalho !== null && ultimoAtalho === valor ? valor : null
  return base ? horaMenosDe(base, min) : deAgora(min)
}

/** "HH:MM" menos `min` minutos (negativo = mais); fica dentro do dia (00:00 a 23:59) */
export function horaMenosDe(hora: string, min: number) {
  const [h, m] = hora.split(":").map(Number)
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m - min))
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}

/** Hora de agora menos `min` minutos ("HH:MM"); não volta para o dia anterior */
function horaMenos(min: number) {
  const d = new Date(Date.now() - min * 60_000)
  if (d.toDateString() !== new Date().toDateString()) return "00:00"
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
