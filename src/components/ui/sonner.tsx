import { useEffect } from "react"
import { Toaster as Sonner, toast, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * Avisos no topo da tela. Tocar/clicar em um aviso faz ele sumir na hora.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  useEffect(() => {
    function aoTocar(e: PointerEvent) {
      const alvo = e.target as HTMLElement | null
      if (alvo?.closest("[data-sonner-toast]") && !alvo.closest("button")) toast.dismiss()
    }
    document.addEventListener("pointerdown", aoTocar)
    return () => document.removeEventListener("pointerdown", aoTocar)
  }, [])

  return (
    <Sonner
      theme="dark"
      position="top-center"
      // Abaixo do notch / barra de status do iPhone (PWA em tela cheia)
      offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      mobileOffset={{ top: "calc(env(safe-area-inset-top) + 8px)" }}
      duration={3000}
      visibleToasts={3}
      richColors
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast cursor-pointer select-none",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
