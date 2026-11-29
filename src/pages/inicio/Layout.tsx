// Organização da tela de Início: ordem, tamanho e blocos ocultos. Salva nas configurações
// do app (vale em todos os aparelhos) e no aparelho (abre já organizado).
import { useEffect, useState, type ReactNode } from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  MoveIcon,
  RectangleHorizontalIcon,
  RotateCcwIcon,
  SquareIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import { cn } from "@/lib/utils"

export type IdBloco =
  | "indicadores"
  | "contas"
  | "alertas"
  | "meses"
  | "cartoes"
  | "proximos"
  | "categorias"
  | "iphone"
  | "recentes"

export const NOMES_BLOCO: Record<IdBloco, string> = {
  indicadores: "Indicadores do mês",
  contas: "Saldo por conta",
  alertas: "Alertas",
  meses: "Entradas e saídas por mês",
  cartoes: "Cartões",
  proximos: "Próximos 10 dias",
  categorias: "Gastos por categoria",
  iphone: "iPhone",
  recentes: "Movimentações recentes",
}

type ItemLayout = { id: IdBloco; largura: "inteira" | "metade"; oculto: boolean }

export const LAYOUT_PADRAO: ItemLayout[] = [
  { id: "indicadores", largura: "inteira", oculto: false },
  { id: "contas", largura: "inteira", oculto: false },
  { id: "alertas", largura: "inteira", oculto: false },
  { id: "meses", largura: "inteira", oculto: false },
  { id: "cartoes", largura: "inteira", oculto: false },
  { id: "proximos", largura: "inteira", oculto: false },
  { id: "categorias", largura: "inteira", oculto: false },
  { id: "iphone", largura: "inteira", oculto: false },
  { id: "recentes", largura: "inteira", oculto: false },
]

const CHAVE_LOCAL = "mymoney:layout-inicio"

/** Junta o salvo com o padrão (blocos novos entram no fim; desconhecidos saem). */
function normalizar(salvo: unknown): ItemLayout[] {
  if (!Array.isArray(salvo)) return LAYOUT_PADRAO
  const validos = (salvo as ItemLayout[]).filter((i) => i && i.id in NOMES_BLOCO)
  const faltam = LAYOUT_PADRAO.filter((p) => !validos.some((v) => v.id === p.id))
  return [...validos, ...faltam]
}

function lerLocal(): ItemLayout[] | null {
  try {
    const v = localStorage.getItem(CHAVE_LOCAL)
    return v ? normalizar(JSON.parse(v)) : null
  } catch {
    return null
  }
}

export function useLayoutInicio() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const [layout, setLayout] = useState<ItemLayout[]>(() => lerLocal() ?? LAYOUT_PADRAO)

  // O que está nas configurações vale ao abrir (ex.: organizado em outro aparelho)
  const doBanco = config.data?.layoutInicio
  useEffect(() => {
    if (!doBanco) return
    const n = normalizar(doBanco)
    setLayout(n)
    try {
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(n))
    } catch {
      /* sem armazenamento local */
    }
  }, [doBanco])

  const gravar = (novo: ItemLayout[]) => {
    setLayout(novo)
    try {
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(novo))
    } catch {
      /* sem armazenamento local */
    }
    salvar.mutate({ chave: "layout_inicio", valor: novo })
  }
  return { layout, gravar }
}

/** Desenha os blocos na ordem e tamanho escolhidos; no modo organizar, mostra os controles. */
export function LayoutInicio({
  blocos,
  organizando,
  onConcluir,
}: {
  blocos: Record<IdBloco, ReactNode>
  organizando: boolean
  onConcluir: () => void
}) {
  const { layout, gravar } = useLayoutInicio()
  const [movendo, setMovendo] = useState<IdBloco | null>(null)

  const mover = (id: IdBloco, delta: number) => {
    const i = layout.findIndex((x) => x.id === id)
    const j = i + delta
    if (j < 0 || j >= layout.length) return
    const novo = [...layout]
    ;[novo[i], novo[j]] = [novo[j], novo[i]]
    gravar(novo)
  }
  const colocar = (id: IdBloco, alvo: IdBloco, posicao: "acima" | "abaixo") => {
    const item = layout.find((x) => x.id === id)!
    const resto = layout.filter((x) => x.id !== id)
    const k = resto.findIndex((x) => x.id === alvo) + (posicao === "abaixo" ? 1 : 0)
    gravar([...resto.slice(0, k), item, ...resto.slice(k)])
    setMovendo(null)
  }
  const alterar = (id: IdBloco, mudanca: Partial<ItemLayout>) => gravar(layout.map((x) => (x.id === id ? { ...x, ...mudanca } : x)))

  const visiveis = layout.filter((x) => !x.oculto && blocos[x.id])
  const ocultos = layout.filter((x) => x.oculto)

  return (
    <div className="grid grid-cols-2 gap-4">
      {organizando && (
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {movendo ? `Escolha onde colocar “${NOMES_BLOCO[movendo]}”.` : "Use as setas, Mover, o tamanho e o olho em cada bloco."}
          </span>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                gravar(LAYOUT_PADRAO)
                toast.success("Organização padrão restaurada")
              }}
            >
              <RotateCcwIcon /> Padrão
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setMovendo(null)
                onConcluir()
              }}
            >
              <CheckIcon /> Concluir
            </Button>
          </div>
        </div>
      )}

      {visiveis.map((x, i) => (
        <div key={x.id} className={cn("min-w-0", x.largura === "inteira" ? "col-span-2" : "col-span-1")}>
          {organizando && (
            <div
              className={cn(
                "mb-1.5 flex flex-wrap items-center gap-1 rounded-lg border bg-card px-2 py-1 text-xs",
                movendo === x.id && "border-primary ring-1 ring-primary",
              )}
            >
              <span className="min-w-0 flex-1 truncate font-medium">{NOMES_BLOCO[x.id]}</span>
              {movendo && movendo !== x.id ? (
                <>
                  <Button size="sm" variant="outline" className="h-7" onClick={() => colocar(movendo, x.id, "acima")}>
                    <ArrowUpIcon /> Acima
                  </Button>
                  <Button size="sm" variant="outline" className="h-7" onClick={() => colocar(movendo, x.id, "abaixo")}>
                    <ArrowDownIcon /> Abaixo
                  </Button>
                </>
              ) : (
                <>
                  <Button size="icon-sm" variant="ghost" aria-label="Subir" disabled={i === 0} onClick={() => mover(x.id, -1)}>
                    <ArrowUpIcon />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Descer" disabled={i === visiveis.length - 1} onClick={() => mover(x.id, 1)}>
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant={movendo === x.id ? "default" : "ghost"}
                    aria-label="Mover para outro lugar"
                    onClick={() => setMovendo(movendo === x.id ? null : x.id)}
                  >
                    <MoveIcon />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={x.largura === "inteira" ? "Deixar com metade da largura" : "Deixar com a largura inteira"}
                    title={x.largura === "inteira" ? "Metade da largura" : "Largura inteira"}
                    onClick={() => alterar(x.id, { largura: x.largura === "inteira" ? "metade" : "inteira" })}
                  >
                    {x.largura === "inteira" ? <SquareIcon /> : <RectangleHorizontalIcon />}
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Ocultar este bloco" onClick={() => alterar(x.id, { oculto: true })}>
                    <EyeOffIcon />
                  </Button>
                </>
              )}
            </div>
          )}
          <div className={cn(organizando && "pointer-events-none opacity-80")}>{blocos[x.id]}</div>
        </div>
      ))}

      {organizando && ocultos.length > 0 && (
        <div className="col-span-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed px-3 py-2 text-xs">
          <span className="text-muted-foreground">Ocultos:</span>
          {ocultos.map((x) => (
            <Button key={x.id} size="sm" variant="outline" className="h-7" onClick={() => alterar(x.id, { oculto: false })}>
              <EyeIcon /> {NOMES_BLOCO[x.id]}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
