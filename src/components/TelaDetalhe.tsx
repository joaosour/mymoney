import { useRef, useState, type ReactNode } from "react"
import { ArrowLeftIcon, ArrowRightIcon, LockIcon, LockOpenIcon } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { BancoLogo } from "@/components/BancoLogo"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { lerPosicaoAcoes } from "@/lib/rolagem"
import { cn } from "@/lib/utils"

/**
 * Tela de visualização de um registro. Abre travada (cadeado fechado); tocar no cadeado
 * libera a edição. Sair ou travar de novo com alterações pede confirmação para descartar.
 * Ocupa a tela toda no celular e vira um painel central no desktop.
 */
export function TelaDetalhe({
  aberto,
  titulo,
  subtitulo,
  icone,
  bloqueado,
  onBloqueioChange,
  sujo,
  onDescartar,
  onFechar,
  children,
  rodape,
  acoesTopo,
  depois,
  fluxo,
}: {
  aberto: boolean
  titulo: string
  subtitulo?: ReactNode
  icone?: ReactNode
  bloqueado: boolean
  onBloqueioChange: (bloqueado: boolean) => void
  /** Há alterações não salvas */
  sujo: boolean
  /** Volta os campos aos valores originais */
  onDescartar: () => void
  onFechar: () => void
  children: ReactNode
  /** Ações mostradas no rodapé quando a tela está liberada */
  rodape?: ReactNode
  /** Botões no topo, sempre disponíveis (ex.: Ver no extrato) */
  acoesTopo?: ReactNode
  /** Conteúdo depois dos campos que funciona mesmo com a tela travada (ex.: mapa do local) */
  depois?: ReactNode
  /** De onde saiu → para onde foi o dinheiro (banco, cartão ou estabelecimento) */
  fluxo?: { de: LadoFluxo; para: LadoFluxo }
}) {
  const [confirmar, setConfirmar] = useState<null | "sair" | "travar">(null)
  const ultimoToque = useRef<{ t: number; x: number; y: number } | null>(null)
  // Barra de ações flutuando embaixo (padrão) ou no fim do conteúdo (Configurações → Preferências)
  const acoesNoFim = lerPosicaoAcoes() === "no-fim"

  function pedirParaSair() {
    if (sujo) setConfirmar("sair")
    else onFechar()
  }

  function alternarCadeado() {
    if (!bloqueado && sujo) setConfirmar("travar")
    else onBloqueioChange(!bloqueado)
  }

  const rodapeEl = !bloqueado && (
          <footer data-acoes className={cn("flex flex-wrap items-center justify-end gap-2 border-t px-4 pt-3 pb-[calc(var(--seguro-baixo)+0.75rem)]", acoesNoFim && "mt-4 px-0 pb-2")}>
              <>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={alternarCadeado}
                  aria-label="Travar edição"
                  title="Travar edição"
                  className="border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                >
                  <LockOpenIcon />
                </Button>
                {rodape}
              </>
          </footer>
  )

  return (
    <>
      <Dialog open={aberto} onOpenChange={(o) => !o && pedirParaSair()}>
        <DialogContent
          showCloseButton={false}
          data-tela-cheia
          className={cn(
            "flex flex-col gap-0 overflow-hidden p-0",
            // celular: tela cheia
            // (presa na área visível: com o teclado aberto, a barra de baixo fica logo acima dele)
            "inset-x-0 top-[var(--vv-topo,0px)] bottom-auto h-[var(--vv-altura,100dvh)] max-h-none max-w-none translate-x-0 translate-y-0 rounded-none pb-0",
            // desktop: painel central
            "sm:inset-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:h-auto sm:max-h-tela sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
          )}
        >
          {/* Cabeçalho: Voltar e ações em cima; título em largura total; de onde → para onde */}
          <header className="grid min-w-0 gap-2.5 border-b px-2 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 sm:pt-2">
            <div className="flex min-w-0 items-center gap-2">
              <Button variant="ghost" size="sm" onClick={pedirParaSair} className="gap-1">
                <ArrowLeftIcon /> Voltar
              </Button>
              <div className="flex-1" />
              {acoesTopo}
            </div>
            <div className="flex min-w-0 items-center gap-3 px-2">
              {icone && <span className="shrink-0 [&>*]:size-10">{icone}</span>}
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg leading-tight font-semibold break-words">{titulo}</DialogTitle>
                <DialogDescription className="mt-0.5 text-xs break-words">{subtitulo ?? "Detalhes"}</DialogDescription>
              </div>
            </div>
            {fluxo && (
              <div className="mx-2 flex min-w-0 items-center gap-2 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-xs">
                <Lado lado={fluxo.de} />
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
                <Lado lado={fluxo.para} />
              </div>
            )}
          </header>

          {bloqueado && (
            <button
              type="button"
              onClick={() => onBloqueioChange(false)}
              className="flex items-center gap-1.5 border-b bg-muted/40 px-4 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/70 active:bg-muted"
            >
              <LockIcon className="size-3 shrink-0" />
              <span>
                Somente leitura. <strong className="font-medium text-foreground">Toque aqui</strong> ou dê dois toques na tela para editar.
              </span>
            </button>
          )}

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4">
            {/* fieldset desabilitado trava todos os campos de uma vez */}
            <div className="relative">
              <fieldset disabled={bloqueado} className="grid min-w-0 grid-cols-1 gap-4 disabled:opacity-90">
                {children}
              </fieldset>
              {/* Travado: uma camada por cima recebe os dois toques (campos desabilitados não recebem eventos).
                  Rolar continua funcionando por baixo dela. */}
              {bloqueado && (
                <div
                  aria-hidden
                  className="absolute inset-0 z-10"
                  onDoubleClick={() => onBloqueioChange(false)}
                  onPointerUp={(e) => {
                    if (e.pointerType === "mouse") return
                    const agora = Date.now()
                    const ultimo = ultimoToque.current
                    if (ultimo && agora - ultimo.t < 350 && Math.hypot(e.clientX - ultimo.x, e.clientY - ultimo.y) < 40) {
                      ultimoToque.current = null
                      onBloqueioChange(false)
                    } else ultimoToque.current = { t: agora, x: e.clientX, y: e.clientY }
                  }}
                />
              )}
            </div>
            {depois && <div className="mt-4 grid gap-4">{depois}</div>}
            {acoesNoFim && rodapeEl}
          </div>

          {!acoesNoFim && rodapeEl}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmar} onOpenChange={(o) => !o && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              Você alterou campos que ainda não foram salvos. Se continuar, as alterações serão perdidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const motivo = confirmar
                setConfirmar(null)
                onDescartar()
                if (motivo === "sair") onFechar()
                else onBloqueioChange(true)
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** Linha de informação somente leitura dentro da tela de detalhe. */
export function InfoDetalhe({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}

/** Um lado do fluxo: logo do banco/cartão (ou outro ícone) e o nome */
export type LadoFluxo = { nome: string; banco?: string | null; icone?: ReactNode }

function Lado({ lado }: { lado: LadoFluxo }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      {lado.icone ?? (lado.banco !== undefined ? <BancoLogo banco={lado.banco} tamanho="sm" className="size-5 shrink-0" /> : null)}
      <span className="min-w-0 truncate font-medium">{lado.nome}</span>
    </span>
  )
}
