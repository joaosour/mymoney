import { useState, type ComponentProps } from "react"

import { Deslizavel } from "@/components/Deslizavel"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BriefcaseIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  RotateCcwIcon,
  Trash2Icon,
  Undo2Icon,
  UserIcon, BellPlusIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { usePressionar } from "@/lib/pressionar"
import { LembreteDoRegistroDialog } from "@/components/Lembretes"
import { LogoTransacao } from "@/lib/logos"
import { CaixaSelecao } from "@/components/selecao"

export type AcaoItem =
  | "abrir"
  | "editar"
  | "alternar-entidade"
  | "mover-anterior"
  | "mover-seguinte"
  | "fatura-automatica"
  | "estorno"
  | "excluir"

export function ItemFatura({
  item,
  onAcao,
  marcado,
  deslizar,
}: {
  item: Transacao
  onAcao: (acao: AcaoItem, item: Transacao) => void
  /** Modo seleção (undefined = fora dele) */
  marcado?: boolean
  /** Ações ao deslizar (fora do modo seleção) */
  deslizar?: Omit<ComponentProps<typeof Deslizavel>, "children">
}) {
  const estorno = item.natureza === "estorno"
  const empresa = item.entidade === "empresa"
  // Segurar a linha abre o mesmo menu dos três pontinhos
  const [menu, setMenu] = useState(false)
  const [lembrete, setLembrete] = useState(false)
  const pressionar = usePressionar(() => setMenu(true))

  return (
    <li>
    <Deslizavel onAcao={() => undefined} {...deslizar}>
    <div {...pressionar} className="pressionavel flex items-center gap-1 pr-2">
      {/* Tocar no card abre a tela de detalhe (travada) */}
      <button
        type="button"
        onClick={() => onAcao("abrir", item)}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors hover:bg-muted/30",
          marcado && "bg-primary/10",
        )}
      >
        {marcado !== undefined && <CaixaSelecao marcado={marcado} />}
        {/* Logo da loja → ícone da categoria → inicial */}
        <LogoTransacao
          item={item}
          className="size-9 rounded-full"
          reserva={
            <div
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                estorno ? "bg-emerald-500/15 text-emerald-400" : "bg-muted text-muted-foreground",
              )}
            >
              {estorno ? (
                <RotateCcwIcon className="size-4" />
              ) : (
                (item.categoria?.nome ?? nomeDe(item)).match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "?"
              )}
            </div>
          }
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{nomeDe(item)}</p>
          {item.apelido && <p className="truncate text-[11px] leading-tight text-muted-foreground/80">{item.descricao}</p>}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{item.categoria?.nome ?? "Sem categoria"}</span>
            {/* Em parcelas a data de processamento é só a referência interna de cada mês */}
            {!item.parcela_numero && item.data_processamento && item.data_processamento !== item.data && (
              <span>· processada {dataCurta(item.data_processamento)}</span>
            )}
            {item.parcela_numero && (
              <Badge variant="secondary" className="h-5 px-1.5 tabular-nums">
                {item.parcela_numero}/{item.parcela_total}
              </Badge>
            )}
            {empresa && (
              <Badge variant="outline" className="h-5 border-sky-500/40 px-1.5 text-sky-400">
                Empresa
              </Badge>
            )}
            {item.fatura_manual && (
              <Badge variant="outline" className="h-5 border-amber-500/40 px-1.5 text-amber-400">
                <PinIcon className="size-3" /> movida
              </Badge>
            )}
          </div>
        </div>

        <span className={cn("shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums", estorno && "text-emerald-400")}>
          {estorno ? "− " : ""}
          {formatarMoeda(item.valor)}
        </span>
      </button>

      <DropdownMenu open={menu} onOpenChange={setMenu}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Ações do item" data-sem-pressionar>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {!estorno && (
            <DropdownMenuItem onSelect={() => onAcao("editar", item)}>
              <PencilIcon /> Editar
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => onAcao("alternar-entidade", item)}>
            {empresa ? <UserIcon /> : <BriefcaseIcon />}
            {empresa ? "Marcar como pessoal" : "Marcar como empresa"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setLembrete(true)}>
            <BellPlusIcon /> Lembrete (notificação)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onAcao("mover-anterior", item)}>
            <ArrowLeftIcon /> Mover para fatura anterior
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAcao("mover-seguinte", item)}>
            <ArrowRightIcon /> Mover para fatura seguinte
          </DropdownMenuItem>
          {item.fatura_manual && (
            <DropdownMenuItem onSelect={() => onAcao("fatura-automatica", item)}>
              <Undo2Icon /> Voltar para a fatura pela data
            </DropdownMenuItem>
          )}
          {!estorno && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onAcao("estorno", item)}>
                <RotateCcwIcon /> Registrar estorno
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => onAcao("excluir", item)}>
            <Trash2Icon /> Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LembreteDoRegistroDialog item={lembrete ? item : null} url="/faturas" onFechar={() => setLembrete(false)} />
    </div>
    </Deslizavel>
    </li>
  )
}
