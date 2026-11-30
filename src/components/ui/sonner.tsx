import { useEffect } from "react"
import { Toaster as Sonner, toast, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * Avisos no topo da tela. Para fechar: tocar no aviso ou deslizar para cima/os lados.
 * O "Desfazer" é um botão alto, na altura toda do aviso, à direita.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  useEffect(() => {
    // Toque rápido (sem arrastar) no aviso fecha só aquele aviso
    let inicio: { x: number; y: number; id: string | null } | null = null
    function aoApertar(e: PointerEvent) {
      const alvo = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-sonner-toast]")
      inicio = alvo && !(e.target as HTMLElement).closest("button") ? { x: e.clientX, y: e.clientY, id: alvo.dataset.id ?? null } : null
    }
    function aoSoltar(e: PointerEvent) {
      if (!inicio) return
      const moveu = Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 8
      const id = inicio.id
      inicio = null
      if (moveu) return
      // O id do sonner é numérico ou texto; sem id, fecha todos
      if (id) toast.dismiss(Number.isNaN(Number(id)) ? id : Number(id))
      else toast.dismiss()
    }
    document.addEventListener("pointerdown", aoApertar, true)
    document.addEventListener("pointerup", aoSoltar, true)
    return () => {
      document.removeEventListener("pointerdown", aoApertar, true)
      document.removeEventListener("pointerup", aoSoltar, true)
    }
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
      // Fecha tocando no aviso ou deslizando para cima/os lados (sem X)
      swipeDirections={["top", "left", "right"]}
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
