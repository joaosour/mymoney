import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import { DOMINIO_DO_BANCO } from "@/data/marcas"
import type { VisualBanco } from "@/lib/api-extrato"
import { aparenciaDe, urlDoLogo, useVisualBancos } from "@/lib/logos"

export type InfoBanco = { id: string; nome: string; cor: string; texto: string; sigla: string }

/** Lista de reserva (usada até a tabela de bancos existir e enquanto ela carrega). */
export const BANCOS: InfoBanco[] = [
  { id: "nubank", nome: "Nubank", cor: "#820AD1", texto: "#FFFFFF", sigla: "nu" },
  { id: "mercadopago", nome: "Mercado Pago", cor: "#00B1EA", texto: "#FFFFFF", sigla: "mp" },
  { id: "santander", nome: "Santander", cor: "#EC0000", texto: "#FFFFFF", sigla: "S" },
  { id: "bradesco", nome: "Bradesco", cor: "#CC092F", texto: "#FFFFFF", sigla: "b" },
  { id: "itau", nome: "Itaú", cor: "#EC7000", texto: "#FFFFFF", sigla: "itaú" },
  { id: "inter", nome: "Inter", cor: "#FF7A00", texto: "#FFFFFF", sigla: "in" },
  { id: "c6", nome: "C6 Bank", cor: "#242424", texto: "#FFFFFF", sigla: "C6" },
  { id: "bb", nome: "Banco do Brasil", cor: "#FCFC30", texto: "#003DA5", sigla: "BB" },
  { id: "caixa", nome: "Caixa", cor: "#005CA9", texto: "#FFFFFF", sigla: "CX" },
  { id: "flash", nome: "Flash", cor: "#FE2C55", texto: "#FFFFFF", sigla: "f" },
  { id: "outro", nome: "Outro", cor: "#3F3F46", texto: "#FFFFFF", sigla: "?" },
]

/** Bancos cadastrados (tabela `bancos`), com a lista fixa como reserva. */
export function useBancos() {
  return useQuery({
    queryKey: ["bancos"],
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<InfoBanco[]> => {
      if (!supabase) return BANCOS
      const { data, error } = await supabase.from("bancos").select("id, nome, cor, cor_texto, sigla").order("nome")
      if (error || !data?.length) return BANCOS
      const lista = data.map((b) => ({ id: b.id, nome: b.nome, cor: b.cor, texto: b.cor_texto, sigla: b.sigla }))
      // "Outro" sempre por último
      return [...lista.filter((b) => b.id !== "outro"), ...lista.filter((b) => b.id === "outro")]
    },
  })
}

export function infoBanco(id: string | null | undefined, lista: InfoBanco[] = BANCOS): InfoBanco {
  return lista.find((b) => b.id === id) ?? BANCOS.find((b) => b.id === id) ?? BANCOS[BANCOS.length - 1]
}

/** Nome do banco para textos (usa a lista carregada). */
export function useNomeBanco(id: string | null | undefined) {
  const bancos = useBancos()
  return infoBanco(id, bancos.data).nome
}

const TAMANHOS = { sm: "size-6 text-[10px] rounded-md", md: "size-9 text-xs rounded-lg", lg: "size-11 text-sm rounded-xl" }

/** Logo (imagem) no formato do contêiner, com a cor de fundo e o encaixe escolhidos. */
export function ImagemBanco({
  src,
  nome,
  fundo,
  margem,
  className,
  onError,
}: {
  src: string
  nome: string
  fundo: string
  margem: boolean
  className?: string
  onError?: () => void
}) {
  return (
    <span
      aria-label={nome}
      title={nome}
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden select-none", className)}
      style={{ backgroundColor: fundo }}
    >
      <img src={src} alt={nome} loading="lazy" decoding="async" className={cn("size-full", margem ? "object-contain p-[16%]" : "scale-[1.04] object-cover")} onError={onError} />
    </span>
  )
}

/** Imagem, fundo e encaixe de um banco a partir do que foi escolhido (ou do padrão da marca). */
export function visualDoLogo(pref: VisualBanco | undefined, dominioPadrao: string | undefined, nome: string) {
  if (pref?.modo === "sigla") return null
  const dominio = pref?.dominio ?? dominioPadrao
  const src = pref?.imagem ?? (dominio ? urlDoLogo(dominio) : undefined)
  if (!src) return null
  const ap = dominio && !pref?.imagem ? aparenciaDe(dominio, nome) : null
  // Logo que é só desenho fica sobre branco com folga; com fundo próprio, preenche tudo
  const margem = pref?.margem ?? !!ap?.glifo
  return { src, margem, fundo: pref?.fundo ?? (ap?.glifo ? "#ffffff" : (ap?.fundo ?? "#ffffff")) }
}

export function BancoLogo({
  banco,
  de,
  tamanho = "md",
  className,
}: {
  banco: string | null | undefined
  /** Id da conta ou do cartão: se ele tiver logo próprio, vale mais que o do banco */
  de?: string | null
  tamanho?: keyof typeof TAMANHOS
  className?: string
}) {
  const bancos = useBancos()
  const info = infoBanco(banco, bancos.data)
  const [erro, setErro] = useState(false)
  // Sigla ou logo: o que você escolheu em Configurações → Bancos (padrão: logo se o banco for conhecido)
  const visual = useVisualBancos()
  const pref = (de ? visual[de] : undefined) ?? (banco ? visual[banco] : undefined)
  const v = visualDoLogo(pref, banco ? DOMINIO_DO_BANCO[banco] : undefined, info.nome)
  if (v && !erro) return <ImagemBanco key={v.src} {...v} nome={info.nome} className={cn(TAMANHOS[tamanho], className)} onError={() => setErro(true)} />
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
