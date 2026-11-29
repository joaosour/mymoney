// Logos: marca reconhecida pela descrição (catálogo + regras que você criou), ícone da
// categoria quando não há marca, e o logo real dos bancos.
import { useMemo, useState, type ReactNode } from "react"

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

/** Marca da transação: primeiro as regras que você criou, depois o catálogo. */
export function marcaDe(t: Pick<Transacao, "descricao" | "apelido">, regras: Regra[]): { nome: string; dominio: string } | null {
  const inicio = chaveNome(t.descricao)
  const texto = chaveNome(`${t.apelido ?? ""} ${t.descricao}`)
  const r = regras.find((x) => confere(texto, inicio, x.padrao))
  if (r) return r.dominio ? { nome: r.nome, dominio: r.dominio } : null
  const m = MARCAS.find((x: Marca) => x.padroes.some((p) => confere(texto, inicio, p)))
  return m ? { nome: m.nome, dominio: m.dominio } : null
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

/** Logo de uma marca (imagem) com fundo claro; se a imagem não carregar, mostra o `reserva`. */
export function LogoMarca({ dominio, nome, className, reserva }: { dominio: string; nome: string; className?: string; reserva?: ReactNode }) {
  const [erro, setErro] = useState(false)
  if (erro) return <>{reserva ?? null}</>
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1", className)}>
      <img src={urlDoLogo(dominio)} alt={nome} loading="lazy" decoding="async" className="size-full object-contain" onError={() => setErro(true)} />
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
  if (marca) return <LogoMarca dominio={marca.dominio} nome={marca.nome} className={className} reserva={semMarca} />
  return <>{semMarca}</>
}
