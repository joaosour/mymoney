// Organização da tela de Início: ordem, tamanho, blocos ocultos e containers (vários blocos
// juntos, em abas). Salva nas configurações do app (vale em todos os aparelhos) e no aparelho
// (abre já organizado).
import { useEffect, useState, type ReactNode } from "react"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  FolderInputIcon,
  FolderPlusIcon,
  MoveIcon,
  RectangleHorizontalIcon,
  RotateCcwIcon,
  SquareIcon,
  UngroupIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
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
  proximos: "Próximos dias",
  categorias: "Gastos por categoria",
  iphone: "iPhone",
  recentes: "Movimentações recentes",
}

type Largura = "inteira" | "metade"
type ItemBloco = { tipo?: "bloco"; id: IdBloco; largura: Largura; oculto: boolean }
type ItemGrupo = { tipo: "grupo"; id: string; titulo: string; blocos: IdBloco[]; largura: Largura; oculto: boolean }
type ItemLayout = ItemBloco | ItemGrupo
type Salvo = { versao: 2; itens: ItemLayout[] }

const ehGrupo = (i: ItemLayout): i is ItemGrupo => i.tipo === "grupo"
const bloco = (id: IdBloco): ItemBloco => ({ id, largura: "inteira", oculto: false })

const ORDEM_PADRAO: IdBloco[] = ["indicadores", "contas", "alertas", "meses", "cartoes", "proximos", "categorias", "iphone", "recentes"]

/** Padrão: movimentações recentes e próximos dias juntos num container */
const GRUPO_PADRAO: ItemGrupo = {
  tipo: "grupo",
  id: "movimentacoes",
  titulo: "Movimentações",
  blocos: ["recentes", "proximos"],
  largura: "inteira",
  oculto: false,
}
export const LAYOUT_PADRAO: ItemLayout[] = [
  bloco("indicadores"),
  bloco("contas"),
  bloco("alertas"),
  GRUPO_PADRAO,
  bloco("meses"),
  bloco("cartoes"),
  bloco("categorias"),
  bloco("iphone"),
]

const CHAVE_LOCAL = "mymoney:layout-inicio"

/**
 * Junta o salvo com o padrão: blocos novos entram no fim; desconhecidos e repetidos saem.
 * O formato antigo (lista sem containers) ganha o container padrão de movimentações.
 */
function normalizar(salvo: unknown): ItemLayout[] {
  let itens: ItemLayout[]
  if (Array.isArray(salvo)) {
    // Formato antigo: põe recentes + próximos no container, no lugar do primeiro deles
    const antigos = (salvo as ItemBloco[]).filter((i) => i && i.id in NOMES_BLOCO)
    const k = antigos.findIndex((i) => i.id === "recentes" || i.id === "proximos")
    const resto = antigos.filter((i) => i.id !== "recentes" && i.id !== "proximos")
    itens = k < 0 ? resto : [...resto.slice(0, k), GRUPO_PADRAO, ...resto.slice(k)]
  } else if (salvo && typeof salvo === "object" && (salvo as Salvo).versao === 2) {
    itens = (salvo as Salvo).itens
  } else return LAYOUT_PADRAO

  const vistos = new Set<IdBloco>()
  const limpos: ItemLayout[] = []
  for (const i of itens) {
    if (!i) continue
    if (ehGrupo(i)) {
      const blocos = (i.blocos ?? []).filter((b) => b in NOMES_BLOCO && !vistos.has(b))
      blocos.forEach((b) => vistos.add(b))
      limpos.push({ ...i, titulo: i.titulo || "Container", blocos })
    } else if (i.id in NOMES_BLOCO && !vistos.has(i.id)) {
      vistos.add(i.id)
      limpos.push(i)
    }
  }
  for (const id of ORDEM_PADRAO) if (!vistos.has(id)) limpos.push(bloco(id))
  return limpos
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
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify({ versao: 2, itens: n }))
    } catch {
      /* sem armazenamento local */
    }
  }, [doBanco])

  const gravar = (novo: ItemLayout[]) => {
    const valor: Salvo = { versao: 2, itens: novo }
    setLayout(novo)
    try {
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(valor))
    } catch {
      /* sem armazenamento local */
    }
    salvar.mutate({ chave: "layout_inicio", valor })
  }
  return { layout, gravar }
}

/** Desenha os blocos e containers na ordem e tamanho escolhidos; no modo organizar, mostra os controles. */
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
  const [movendo, setMovendo] = useState<string | null>(null)

  const nomeDe = (i: ItemLayout) => (ehGrupo(i) ? i.titulo : NOMES_BLOCO[i.id])
  const mover = (id: string, delta: number) => {
    const i = layout.findIndex((x) => x.id === id)
    const j = i + delta
    if (j < 0 || j >= layout.length) return
    const novo = [...layout]
    ;[novo[i], novo[j]] = [novo[j], novo[i]]
    gravar(novo)
  }
  const colocar = (id: string, alvo: string, posicao: "acima" | "abaixo") => {
    const item = layout.find((x) => x.id === id)!
    const resto = layout.filter((x) => x.id !== id)
    const k = resto.findIndex((x) => x.id === alvo) + (posicao === "abaixo" ? 1 : 0)
    gravar([...resto.slice(0, k), item, ...resto.slice(k)])
    setMovendo(null)
  }
  const alterar = (id: string, mudanca: Partial<{ largura: Largura; oculto: boolean; titulo: string; blocos: IdBloco[] }>) =>
    gravar(layout.map((x) => (x.id === id ? ({ ...x, ...mudanca } as ItemLayout) : x)))

  // ---- Containers ----
  const novoContainer = () => {
    const g: ItemGrupo = { tipo: "grupo", id: crypto.randomUUID(), titulo: "Novo container", blocos: [], largura: "inteira", oculto: false }
    gravar([g, ...layout])
    toast.success("Container criado no topo", { description: "Dê um nome e use “Pôr no container” nos blocos." })
  }
  const porNoGrupo = (id: IdBloco, grupoId: string) =>
    gravar(
      layout
        .filter((x) => x.id !== id)
        .map((x) => (x.id === grupoId && ehGrupo(x) ? { ...x, blocos: [...x.blocos, id] } : x)),
    )
  const tirarDoGrupo = (grupoId: string, id: IdBloco) => {
    const k = layout.findIndex((x) => x.id === grupoId)
    const novo = layout.map((x) => (x.id === grupoId && ehGrupo(x) ? { ...x, blocos: x.blocos.filter((b) => b !== id) } : x))
    gravar([...novo.slice(0, k + 1), bloco(id), ...novo.slice(k + 1)])
  }
  const desfazerGrupo = (g: ItemGrupo) => {
    const k = layout.findIndex((x) => x.id === g.id)
    gravar([...layout.slice(0, k), ...g.blocos.map(bloco), ...layout.slice(k + 1)])
  }
  const moverNoGrupo = (g: ItemGrupo, id: IdBloco, delta: number) => {
    const l = [...g.blocos]
    const i = l.indexOf(id)
    const j = i + delta
    if (j < 0 || j >= l.length) return
    ;[l[i], l[j]] = [l[j], l[i]]
    alterar(g.id, { blocos: l })
  }

  const grupos = layout.filter(ehGrupo)
  const visiveis = layout.filter((x) => !x.oculto && (ehGrupo(x) ? organizando || x.blocos.some((b) => blocos[b]) : blocos[x.id]))
  const ocultos = layout.filter((x) => x.oculto)

  return (
    <div className="grid grid-cols-2 gap-4">
      {organizando && (
        <div className="col-span-2 grid min-w-0 gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2.5 text-sm">
          {/* Texto em cima, botões embaixo (antes dividiam a linha e o texto ficava espremido) */}
          <span className="min-w-0 break-words">
            {movendo
              ? `Escolha onde colocar “${nomeDe(layout.find((x) => x.id === movendo)!)}”.`
              : "Setas, Mover, tamanho e olho em cada bloco. Containers juntam vários blocos em abas."}
          </span>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={novoContainer}>
              <FolderPlusIcon /> Container
            </Button>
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
                "mb-1.5 grid gap-1.5 rounded-lg border bg-card px-2 py-1 text-xs",
                ehGrupo(x) && "border-sky-500/40",
                movendo === x.id && "border-primary ring-1 ring-primary",
              )}
            >
              <div className="flex flex-wrap items-center gap-1">
                {ehGrupo(x) ? (
                  <Input
                    defaultValue={x.titulo}
                    aria-label="Nome do container"
                    onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== x.titulo && alterar(x.id, { titulo: e.target.value.trim() })}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                    className="h-7 min-w-0 flex-1 px-2 text-xs font-medium"
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate font-medium">{NOMES_BLOCO[x.id]}</span>
                )}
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
                    {!ehGrupo(x) && grupos.length > 0 && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon-sm" variant="ghost" aria-label="Pôr num container" title="Pôr num container">
                            <FolderInputIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Pôr no container…</DropdownMenuLabel>
                          {grupos.map((g) => (
                            <DropdownMenuItem key={g.id} onSelect={() => porNoGrupo(x.id, g.id)}>
                              {g.titulo}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    {ehGrupo(x) && (
                      <Button size="icon-sm" variant="ghost" aria-label="Desfazer container" title="Desfazer container (os blocos voltam soltos)" onClick={() => desfazerGrupo(x)}>
                        <UngroupIcon />
                      </Button>
                    )}
                    <Button size="icon-sm" variant="ghost" aria-label="Ocultar" onClick={() => alterar(x.id, { oculto: true })}>
                      <EyeOffIcon />
                    </Button>
                  </>
                )}
              </div>
              {/* Blocos dentro do container: ordem e tirar */}
              {ehGrupo(x) && (
                <div className="flex flex-wrap items-center gap-1">
                  {x.blocos.length === 0 && <span className="text-muted-foreground">Vazio: use “Pôr no container” num bloco.</span>}
                  {x.blocos.map((b, k) => (
                    <span key={b} className="inline-flex items-center gap-0.5 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-1.5">
                      {NOMES_BLOCO[b]}
                      <Button size="icon-sm" variant="ghost" className="size-6" aria-label="Para a esquerda" disabled={k === 0} onClick={() => moverNoGrupo(x, b, -1)}>
                        <ArrowLeftIcon />
                      </Button>
                      <Button size="icon-sm" variant="ghost" className="size-6" aria-label="Para a direita" disabled={k === x.blocos.length - 1} onClick={() => moverNoGrupo(x, b, 1)}>
                        <ArrowRightIcon />
                      </Button>
                      <Button size="icon-sm" variant="ghost" className="size-6" aria-label="Tirar do container" onClick={() => tirarDoGrupo(x.id, b)}>
                        <XIcon />
                      </Button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className={cn("min-w-0", organizando && "pointer-events-none opacity-80")}>
            {ehGrupo(x) ? <Container grupo={x} blocos={blocos} /> : blocos[x.id]}
          </div>
        </div>
      ))}

      {organizando && ocultos.length > 0 && (
        <div className="col-span-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed px-3 py-2 text-xs">
          <span className="text-muted-foreground">Ocultos:</span>
          {ocultos.map((x) => (
            <Button key={x.id} size="sm" variant="outline" className="h-7" onClick={() => alterar(x.id, { oculto: false })}>
              <EyeIcon /> {nomeDe(x)}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Vários blocos num só lugar, trocando por abas. */
function Container({ grupo, blocos }: { grupo: ItemGrupo; blocos: Record<IdBloco, ReactNode> }) {
  const disponiveis = grupo.blocos.filter((b) => blocos[b])
  const [ativo, setAtivo] = useState<IdBloco | null>(null)
  const atual = ativo && disponiveis.includes(ativo) ? ativo : disponiveis[0]
  if (!atual) return <div className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">{grupo.titulo}: container vazio</div>
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      {disponiveis.length > 1 && (
        <div className="trilho">
          <div className="flex w-max min-w-full gap-1 rounded-xl border bg-card p-1">
            {disponiveis.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setAtivo(b)}
                className={cn(
                  "flex-1 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors",
                  atual === b && "bg-primary text-primary-foreground",
                )}
              >
                {NOMES_BLOCO[b]}
              </button>
            ))}
          </div>
        </div>
      )}
      {blocos[atual]}
    </div>
  )
}
