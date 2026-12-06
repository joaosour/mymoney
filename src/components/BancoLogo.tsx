import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import { DOMINIO_DO_BANCO } from "@/data/marcas"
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

export function BancoLogo({
  banco,
  tamanho = "md",
  className,
}: {
  banco: string | null | undefined
  tamanho?: keyof typeof TAMANHOS
  className?: string
}) {
  const bancos = useBancos()
  const info = infoBanco(banco, bancos.data)
  const [erro, setErro] = useState(false)
  // Sigla ou logo: o que você escolheu em Configurações → Bancos (padrão: logo se o banco for conhecido)
  const visual = useVisualBancos()
  const pref = banco ? visual[banco] : undefined
  const dominio = pref?.modo === "sigla" ? undefined : (pref?.dominio ?? (banco ? DOMINIO_DO_BANCO[banco] : undefined))
  if (dominio && !erro) {
    const ap = aparenciaDe(dominio, info.nome)
    return (
      <span
        aria-label={info.nome}
        title={info.nome}
        className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden select-none", TAMANHOS[tamanho], className)}
        // Logo com fundo próprio preenche tudo; logo que é só desenho fica sobre branco
        style={{ backgroundColor: ap.glifo ? "#ffffff" : (ap.fundo ?? "#ffffff") }}
      >
        <img
          src={urlDoLogo(dominio)}
          alt={info.nome}
          loading="lazy"
          decoding="async"
          className={cn("size-full", ap.glifo ? "object-contain p-[16%]" : "scale-[1.04] object-cover")}
          onError={() => setErro(true)}
        />
      </span>
    )
  }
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
