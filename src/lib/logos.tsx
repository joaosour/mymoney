// Logos: marca reconhecida pela descrição (catálogo + regras que você criou), ícone da
// categoria quando não há marca, e o logo real dos bancos.
import { useDeferredValue, useMemo, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"

import { MARCAS, type Marca } from "@/data/marcas"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import { chaveNome } from "@/lib/categorias"
import { IconeCategoria } from "@/lib/icones"
import type { Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/** Imagem do logo a partir do site (serviço de ícones do Google; só o domínio é enviado). */
export function urlDoLogo(dominio: string) {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dominio)}&sz=128`
}

export type Regra = { padrao: string; dominio: string; nome: string }

function confere(texto: string, inicio: string, padrao: string) {
  const p = chaveNome(padrao.replace(/^\^/, ""))
  if (!p) return false
  return padrao.startsWith("^") ? inicio.startsWith(p) : texto.includes(p)
}

export type MarcaVisivel = { nome: string; dominio: string; fundo?: string; glifo?: boolean }

/** Aparência de um site: se for uma marca do catálogo, usa a cor/estilo dela. */
export function aparenciaDe(dominio: string, nome: string): MarcaVisivel {
  const m = MARCAS.find((x) => x.dominio === dominio)
  return { nome: m?.nome ?? nome, dominio, fundo: m?.fundo, glifo: m?.glifo }
}

/** Marca da transação: primeiro as regras que você criou, depois o catálogo. */
export function marcaDe(t: Pick<Transacao, "descricao" | "apelido">, regras: Regra[]): MarcaVisivel | null {
  const inicio = chaveNome(t.descricao)
  const texto = chaveNome(`${t.apelido ?? ""} ${t.descricao}`)
  const r = regras.find((x) => confere(texto, inicio, x.padrao))
  if (r) return r.dominio ? aparenciaDe(r.dominio, r.nome) : null
  const m = MARCAS.find((x: Marca) => x.padroes.some((p) => confere(texto, inicio, p)))
  return m ? { nome: m.nome, dominio: m.dominio, fundo: m.fundo, glifo: m.glifo } : null
}

export function useRegrasLogo() {
  const config = useConfiguracoes()
  return config.data?.regrasLogo ?? []
}

/** Salva/troca a regra de um texto (vale para os registros atuais e futuros). */
export function useSalvarRegraLogo() {
  const regras = useRegrasLogo()
  const salvar = useSalvarConfiguracao()
  return {
    ...salvar,
    salvarRegra: (r: Regra) =>
      salvar.mutateAsync({
        chave: "logos_regras",
        // a mais nova vem primeiro (vale mais)
        valor: [r, ...regras.filter((x) => chaveNome(x.padrao) !== chaveNome(r.padrao))],
      }),
    removerRegra: (padrao: string) =>
      salvar.mutateAsync({ chave: "logos_regras", valor: regras.filter((x) => chaveNome(x.padrao) !== chaveNome(padrao)) }),
  }
}

/**
 * Logo de uma marca no formato do contêiner (círculo, quadrado arredondado... vem do `className`).
 * Marcas com fundo próprio: a imagem preenche tudo e a cor da marca completa as bordas.
 * Logos que são só um desenho: fundo branco com folga. Se a imagem não carregar, mostra o `reserva`.
 */
export function LogoMarca({
  dominio,
  nome,
  className,
  reserva,
  fundo,
  glifo,
}: {
  dominio: string
  nome: string
  className?: string
  reserva?: ReactNode
  fundo?: string
  glifo?: boolean
}) {
  const [erro, setErro] = useState(false)
  if (erro) return <>{reserva ?? null}</>
  const ap = fundo === undefined && glifo === undefined ? aparenciaDe(dominio, nome) : { fundo, glifo }
  return (
    <span
      className={cn("flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg", className)}
      style={{ backgroundColor: ap.glifo ? "#ffffff" : (ap.fundo ?? "#ffffff") }}
    >
      <img
        src={urlDoLogo(dominio)}
        alt={nome}
        loading="lazy"
        decoding="async"
        className={cn("size-full", ap.glifo ? "object-contain p-[18%]" : "scale-[1.04] object-cover")}
        onError={() => setErro(true)}
      />
    </span>
  )
}

/** Ícone da categoria da transação (a subcategoria usa o ícone dela ou o da mãe). */
function useIconeDaCategoria() {
  const d = useCategorias("despesa").data
  const r = useCategorias("receita").data
  return useMemo(() => {
    const porId = new Map([...(d ?? []), ...(r ?? [])].map((c) => [c.id, c]))
    return (id: string | null | undefined) => {
      if (!id) return null
      const c = porId.get(id)
      if (!c) return null
      const mae = c.categoria_pai_id ? porId.get(c.categoria_pai_id) : undefined
      return { icone: c.icone ?? mae?.icone ?? null, nome: c.icone ? c.nome : (mae?.icone ? mae.nome : c.nome) }
    }
  }, [d, r])
}

/**
 * Imagem da transação: logo da marca → ícone da categoria → `reserva` (ex.: logo do banco).
 */
export function LogoTransacao({ item, reserva, className }: { item: Transacao; reserva: ReactNode; className?: string }) {
  const regras = useRegrasLogo()
  const icone = useIconeDaCategoria()
  const marca = marcaDe(item, regras)
  const cat = icone(item.categoria_id)
  const semMarca = cat ? <IconeCategoria icone={cat.icone} nome={cat.nome} className={className} /> : reserva
  if (marca)
    return <LogoMarca dominio={marca.dominio} nome={marca.nome} fundo={marca.fundo} glifo={marca.glifo} className={className} reserva={semMarca} />
  return <>{semMarca}</>
}

/**
 * Logos da internet pelo nome (busca de empresas da Clearbit: só o texto digitado é enviado).
 * Devolve nome e site; a imagem vem do serviço de ícones pelo site.
 */
export function useBuscaLogos(termo: string) {
  const q = useDeferredValue(termo.trim())
  return useQuery({
    queryKey: ["logos-internet", q],
    enabled: q.length >= 2,
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const r = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(q)}`)
      if (!r.ok) return []
      const lista = (await r.json()) as { name: string; domain: string }[]
      return lista.filter((x) => x.domain).map((x) => ({ nome: x.name, dominio: x.domain })).slice(0, 8)
    },
  })
}

/** Aparência dos bancos (sigla ou logo), das configurações. */
export function useVisualBancos() {
  const config = useConfiguracoes()
  return config.data?.bancosVisual ?? {}
}
