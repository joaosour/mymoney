// Peças pequenas compartilhadas: aviso do porquê um botão está bloqueado e nome de transação com o original embaixo.
import { InfoIcon } from "lucide-react"

import { nomeDe } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/** Mostra, perto do botão desabilitado, o que falta para liberar (some quando não há impeditivo) */
export function AvisoBloqueio({ motivos, className }: { motivos: (string | false | null | undefined)[]; className?: string }) {
  const lista = motivos.filter((m): m is string => !!m)
  if (!lista.length) return null
  return (
    <p role="status" className={cn("flex w-full items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300", className)}>
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
      <span>{lista.join(" · ")}</span>
    </p>
  )
}

/** Nome para exibir; se tiver descrição personalizada, o original aparece embaixo em fonte pequena */
export function NomeTransacao({ t, className }: { t: { descricao: string; apelido?: string | null }; className?: string }) {
  const personalizado = !!t.apelido?.trim() && t.apelido.trim() !== t.descricao
  return (
    <span className={cn("block min-w-0", className)}>
      <span className="block truncate">{nomeDe(t)}</span>
      {personalizado && <span className="block truncate text-[10px] leading-tight text-muted-foreground">{t.descricao}</span>}
    </span>
  )
}

/** Busca de transação: vale pelo nome personalizado, pelo original, pela categoria e pelo valor (1650, 1.650,00, 1650,5) */
export function combinaTransacao(q: string, t: { descricao: string; apelido?: string | null; categoria?: { nome: string } | null }, valor: number, norm: (s: string) => string) {
  const texto = q.trim()
  if (!texto) return true
  if (norm([t.apelido, t.descricao, t.categoria?.nome].filter(Boolean).join(" ")).includes(norm(texto))) return true
  const num = texto.replace(/r\$/i, "").replace(/\s/g, "")
  if (/^[\d.,]+$/.test(num)) {
    const v = num.includes(",") ? num.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(num) ? num.replace(/\./g, "") : num
    const abs = Math.abs(valor)
    return abs.toFixed(2).startsWith(v) || String(Math.round(abs)).startsWith(v)
  }
  return false
}
