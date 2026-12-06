import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/**
 * Campo de texto de uma "linha" que quebra e cresce quando o texto é grande (mostra tudo,
 * em vez de cortar como o campo comum). Enter não cria linha nova.
 */
export function CampoTextoLongo({ className, onKeyDown, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={1}
      {...props}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.preventDefault()
        onKeyDown?.(e)
      }}
      className={cn(
        // Vazio: uma linha só (o texto de exemplo não quebra nem faz o campo crescer)
        "placeholder-shown:h-9 placeholder-shown:overflow-hidden placeholder-shown:text-ellipsis placeholder-shown:whitespace-nowrap placeholder-shown:[field-sizing:fixed]",
        "min-h-9 w-full min-w-0 resize-none rounded-md border border-input bg-transparent px-3 py-1.5 text-base leading-snug break-words shadow-xs outline-none [field-sizing:content] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
        className,
      )}
    />
  )
}
