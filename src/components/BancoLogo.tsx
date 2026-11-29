import { cn } from "@/lib/utils"

export type InfoBanco = { id: string; nome: string; cor: string; texto: string; sigla: string }

/** Cores de cada banco. Para usar o logo oficial, coloque um SVG em public/bancos/<id>.svg e ative `logoOficial`. */
export const BANCOS: InfoBanco[] = [
  { id: "nubank", nome: "Nubank", cor: "#820AD1", texto: "#FFFFFF", sigla: "nu" },
  { id: "santander", nome: "Santander", cor: "#EC0000", texto: "#FFFFFF", sigla: "S" },
  { id: "bradesco", nome: "Bradesco", cor: "#CC092F", texto: "#FFFFFF", sigla: "b" },
  { id: "itau", nome: "Itaú", cor: "#EC7000", texto: "#FFFFFF", sigla: "itaú" },
  { id: "inter", nome: "Inter", cor: "#FF7A00", texto: "#FFFFFF", sigla: "in" },
  { id: "c6", nome: "C6 Bank", cor: "#242424", texto: "#FFFFFF", sigla: "C6" },
  { id: "bb", nome: "Banco do Brasil", cor: "#FCFC30", texto: "#003DA5", sigla: "BB" },
  { id: "caixa", nome: "Caixa", cor: "#005CA9", texto: "#FFFFFF", sigla: "CX" },
  { id: "outro", nome: "Outro", cor: "#3F3F46", texto: "#FFFFFF", sigla: "?" },
]

export function infoBanco(id: string | null | undefined): InfoBanco {
  return BANCOS.find((b) => b.id === id) ?? BANCOS[BANCOS.length - 1]
}

const TAMANHOS = { sm: "size-6 text-[10px] rounded-md", md: "size-9 text-xs rounded-lg", lg: "size-11 text-sm rounded-xl" }

export function BancoLogo({
  banco,
  tamanho = "md",
  className,
}: {
  banco: string | null | undefined
  tamanho?: keyof typeof TAMANHOS
  className?: string
}) {
  const info = infoBanco(banco)
  return (
    <span
      aria-label={info.nome}
      title={info.nome}
      className={cn("inline-flex shrink-0 items-center justify-center font-bold tracking-tight select-none", TAMANHOS[tamanho], className)}
      style={{ backgroundColor: info.cor, color: info.texto }}
    >
      {info.sigla}
    </span>
  )
}
