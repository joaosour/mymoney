import { useEffect, useRef, useState, type ReactNode } from "react"

import { ChevronDownIcon } from "lucide-react"

import { useLocation } from "react-router"

import { BotaoConfigArea } from "@/components/BotaoConfigArea"
import { FaixaModo } from "@/components/Modo"
import { AREA_POR_ROTA } from "@/lib/configArea"
import { useNomeDaTela } from "@/lib/useNavegacao"
import { useOcultarDescricoes } from "@/lib/descricoes"
import { cn } from "@/lib/utils"

/**
 * Cabeçalho da página. Fica fixo no topo ao rolar, junto com os filtros passados em
 * `children`. Ao rolar só aparece a linha de baixo (o tamanho não muda, para a rolagem ficar lisa).
 */
export function PageHeader({
  titulo,
  descricao,
  acoes,
  children,
  semModo,
}: {
  titulo: string
  descricao?: string
  acoes?: ReactNode
  /** Filtros que também ficam fixos (abas, mês, busca...) */
  children?: ReactNode
  /** Tela que não usa o modo Tudo/Pessoal/Empresa: esconde a faixa */
  semModo?: boolean
}) {
  // Nome personalizado da tela (Configurações → Ordem e nomes dos botões) vale também no título
  const { pathname } = useLocation()
  const nomeProprio = useNomeDaTela(pathname)
  const sentinela = useRef<HTMLDivElement>(null)
  const cabecalho = useRef<HTMLElement>(null)
  const [ocultas, setOcultas] = useOcultarDescricoes()
  const [rolado, setRolado] = useState(false)

  useEffect(() => {
    const el = sentinela.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setRolado(!e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Altura do cabeçalho fixo numa variável de CSS: o que gruda logo abaixo (calendário das
  // recorrências) e a rolagem até um item usam para não ficar escondido atrás dele
  useEffect(() => {
    const el = cabecalho.current
    if (!el) return
    const html = document.documentElement
    const ro = new ResizeObserver(() => html.style.setProperty("--altura-cabecalho", `${el.offsetHeight}px`))
    ro.observe(el)
    return () => {
      ro.disconnect()
      html.style.removeProperty("--altura-cabecalho")
    }
  }, [])

  return (
    <>
      <div ref={sentinela} aria-hidden className="h-px" />
      <header
        ref={cabecalho}
        className={cn(
          // Fundo sólido (sem sombra desfocada por cima do conteúdo)
          "sticky top-0 z-30 -mx-4 mb-4 border-b bg-background px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-3 transition-[border-color] md:-mx-8 md:px-8 md:pt-4",
          rolado ? "border-border" : "border-transparent",
        )}
      >
        {/* Modo do app: sempre aqui, no mesmo lugar */}
        {!semModo && <FaixaModo />}
        <div className={cn("flex flex-wrap items-center justify-between gap-x-2 gap-y-2", !semModo && "mt-3")}>
          {/* Título sempre inteiro (sem reticências): os botões extras ficam no menu ⋮.
              Tocar no título mostra/oculta as descrições de todas as telas. */}
          <h1 className="flex min-w-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setOcultas(!ocultas)}
              aria-expanded={!ocultas}
              title={ocultas ? "Mostrar a descrição das telas" : "Ocultar a descrição das telas"}
              className={cn(
                // Tamanho fixo: mudar ao rolar mexia na altura do cabeçalho e a tela tremia
                "inline-flex max-w-full items-center gap-1.5 text-left text-2xl leading-tight font-semibold tracking-tight break-words",
              )}
            >
              {nomeProprio ?? titulo}
              {descricao && (
                <ChevronDownIcon
                  className={cn("size-4 shrink-0 text-muted-foreground/60 transition-transform", !ocultas && "rotate-180")}
                />
              )}
            </button>
            {/* Engrenagem: abre ali mesmo as opções desta tela (Configurações → App e aparelho) */}
            {AREA_POR_ROTA[pathname] && <BotaoConfigArea area={AREA_POR_ROTA[pathname]} className="-my-1" />}
          </h1>
          {acoes && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">{acoes}</div>}
        </div>
        {/* Descrição embaixo da linha do título e dos botões, na largura toda */}
        {descricao && !ocultas && <p className="mt-1.5 text-xs leading-snug text-muted-foreground">{descricao}</p>}
        {children && <div className="mt-3 grid min-w-0 grid-cols-1 gap-2">{children}</div>}
      </header>
    </>
  )
}
