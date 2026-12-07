import { useEffect } from "react"
import { Toaster as Sonner, toast, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * De qual aviso é este elemento. O sonner não escreve o id no HTML: ele fica na "key" do componente
 * do aviso (lida pelo React) e, se não der, sai pela posição do aviso entre os que estão na tela.
 */
function idDoAviso(el: HTMLElement): string | number | null {
  const ativos = toast.getToasts()
  const achar = (chave: string) => ativos.find((t) => String(t.id) === chave)?.id ?? null
  const prop = Object.keys(el).find((k) => k.startsWith("__reactFiber$"))
  type Fibra = { key: string | null; return: Fibra | null }
  let fibra = prop ? ((el as unknown as Record<string, Fibra | null>)[prop] ?? null) : null
  for (let n = 0; fibra && n < 6; n++, fibra = fibra.return) {
    if (fibra.key != null) {
      const id = achar(fibra.key)
      if (id != null) return id
    }
  }
  // Pela posição: o aviso da frente (índice 0) é o mais novo
  const naTela = [...(el.parentElement?.querySelectorAll<HTMLElement>("[data-sonner-toast]:not([data-removed='true'])") ?? [])]
  const indice = naTela.indexOf(el)
  return indice >= 0 && naTela.length === ativos.length ? (ativos[ativos.length - 1 - indice]?.id ?? null) : null
}

/**
 * Avisos no topo da tela. Para fechar: tocar no aviso ou deslizar para cima/os lados.
 * O "Desfazer" é um botão alto, na altura toda do aviso, à direita.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  useEffect(() => {
    // Toque rápido (sem arrastar) no aviso fecha só aquele aviso
    let inicio: { x: number; y: number; id: string | number | null } | null = null
    function aoApertar(e: PointerEvent) {
      const alvo = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-sonner-toast]")
      inicio = alvo && !(e.target as HTMLElement).closest("button") ? { x: e.clientX, y: e.clientY, id: idDoAviso(alvo) } : null
    }
    function aoSoltar(e: PointerEvent) {
      if (!inicio) return
      const moveu = Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 8
      const id = inicio.id
      inicio = null
      if (moveu) return
      // Sem saber qual é, não fecha nada (fechar todos apagava o aviso de trás junto)
      if (id != null) toast.dismiss(id)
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
