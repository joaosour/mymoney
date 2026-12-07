import { foraDoModal } from "@/lib/foraDoModal"
"use client"

import * as React from "react"
import { cn } from "cn"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/55 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

const FOCAVEIS =
  'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
/** Campo de digitar (texto, valor, observação) que já tem conteúdo */
const campoPreenchido = (el?: HTMLElement) =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["checkbox", "radio", "file", "button", "submit"].includes(el.type))) && el.value.trim() !== ""

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  // Posição da tela por baixo ao abrir: ao fechar, volta para ela (ex.: ligar um aparelho e
  // continuar no mesmo ponto da lista para ligar o próximo)
  const antes = React.useRef<{ foco: HTMLElement | null; rolagem: number; janela: number; rota: string } | null>(null)
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          // Celular: folha que sai de baixo, presa na ÁREA VISÍVEL (acima do teclado): a base da
          // folha fica na base da área visível (--vv-topo + --vv-altura). Formulários (com campos)
          // ocupam a altura toda (regra em index.css). Telas maiores: centralizado.
          "fixed inset-x-0 top-[calc(var(--vv-topo,0px)+var(--vv-altura,100dvh))] bottom-auto z-50 grid max-h-[calc(var(--vv-altura,100dvh)-env(safe-area-inset-top)-0.5rem)] -translate-y-full overscroll-contain w-full gap-4 overflow-y-auto rounded-t-2xl bg-popover p-4 pb-[calc(var(--seguro-baixo)+1rem)] text-sm text-popover-foreground ring-1 ring-foreground/10 duration-150 outline-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-8 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-8 sm:inset-x-auto sm:bottom-auto sm:top-[calc(50%+(env(safe-area-inset-top)-env(safe-area-inset-bottom))/2)] sm:left-1/2 sm:max-h-tela sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:pb-4 sm:data-open:slide-in-from-bottom-0 sm:data-open:zoom-in-95",
          className
        )}
        {...props}
        onOpenAutoFocus={(e) => {
          const area = document.getElementById("rolagem")
          antes.current = {
            foco: document.activeElement as HTMLElement | null,
            rolagem: area?.scrollTop ?? 0,
            janela: window.scrollY,
            rota: location.pathname + location.search,
          }
          onOpenAutoFocus?.(e)
          // O foco ao abrir iria para o primeiro campo, subindo o teclado. Se esse campo já vem
          // preenchido (abrindo uma edição), o foco fica no formulário e o teclado não sobe.
          if (e.defaultPrevented) return
          const caixa = e.currentTarget as HTMLElement | null
          const primeiro = [...(caixa?.querySelectorAll<HTMLElement>(FOCAVEIS) ?? [])].find((el) => el.offsetParent !== null)
          if (campoPreenchido(primeiro)) {
            e.preventDefault()
            caixa?.focus({ preventScroll: true })
          }
        }}
        onCloseAutoFocus={(e) => {
          onCloseAutoFocus?.(e)
          const a = antes.current
          if (e.defaultPrevented || !a) return
          // Devolve o foco sem rolar a tela até o botão que abriu o formulário
          e.preventDefault()
          if (a.foco?.isConnected && !(a.foco as HTMLButtonElement).disabled) a.foco.focus({ preventScroll: true })
          const area = document.getElementById("rolagem")
          if (!area || location.pathname + location.search !== a.rota) return
          const voltar = () => {
            if (location.pathname + location.search !== a.rota) return
            if (Math.abs(area.scrollTop - a.rolagem) > 1) area.scrollTop = a.rolagem
          }
          // A lista pode recarregar logo depois de salvar e o teclado fecha animando:
          // repõe a posição algumas vezes nesse meio tempo
          voltar()
          requestAnimationFrame(voltar)
          for (const t of [80, 200, 400, 700]) setTimeout(voltar, t)
        }}
        onPointerDownOutside={foraDoModal(props.onPointerDownOutside)}
        onInteractOutside={foraDoModal(props.onInteractOutside)}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-2 right-2"
              size="icon-sm"
            >
              <XIcon
              />
              <span className="sr-only">Close</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-row flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-muted/50 p-4 max-sm:sticky max-sm:bottom-[calc(-1*(var(--seguro-baixo)+1rem))] max-sm:z-10 max-sm:-mb-[calc(var(--seguro-baixo)+1rem)] max-sm:pb-[calc(var(--seguro-baixo)+1rem)] max-sm:bg-popover max-sm:[&>*]:min-w-0 max-sm:[&>button]:flex-1 max-sm:[&>a]:flex-1",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
