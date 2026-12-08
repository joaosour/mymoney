// Álbum de fotos e documentos dentro do app: setas, deslizar, zoom (botões, roda do mouse, duplo toque)
// e arrastar quando ampliado. Abra de qualquer lugar com `abrirAlbum(arquivos, indice, titulo)`;
// <AlbumGlobal /> fica montado uma vez no AppLayout.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, FileTextIcon, Loader2Icon, MinusIcon, PlusIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

export type ItemAlbum = { id: string; url: string; ehImagem: boolean }
type Estado = { itens: ItemAlbum[]; indice: number; titulo: string } | null

let atual: Estado = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

export function abrirAlbum(itens: ItemAlbum[], indice = 0, titulo = "Fotos e documentos") {
  if (!itens.length) return
  atual = { itens, indice: Math.min(Math.max(indice, 0), itens.length - 1), titulo }
  avisar()
}
const fechar = () => {
  atual = null
  avisar()
}

/**
 * Salva o arquivo no aparelho. No iPhone abre a folha de compartilhar (onde fica "Salvar imagem",
 * que manda para a galeria); nos outros baixa direto para a pasta de downloads.
 */
export async function baixarArquivo(url: string, nome?: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Não foi possível baixar (${r.status})`)
  const blob = await r.blob()
  const arquivo = nome ?? decodeURIComponent(url.split("?")[0].split("/").pop() || "arquivo")
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    const file = new File([blob], arquivo, { type: blob.type })
    if (navigator.canShare?.({ files: [file] })) {
      // Fechar a folha sem escolher nada não é erro
      await navigator.share({ files: [file] }).catch((e: Error) => {
        if (e.name !== "AbortError") throw e
      })
      return
    }
  }
  const local = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = local
  a.download = arquivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(local), 10_000)
}

const ZOOM_MIN = 1
const ZOOM_MAX = 5

export function AlbumGlobal() {
  const estado = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => atual,
    () => null,
  )
  return (
    <Dialog open={!!estado} onOpenChange={(o) => !o && fechar()}>
      <DialogContent
        showCloseButton={false}
        className="inset-0 top-0 flex h-auto max-h-none max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-black/95 p-0 sm:inset-0 sm:max-w-none sm:translate-x-0 sm:translate-y-0 sm:rounded-none"
      >
        {estado && <Visor key={estado.itens.map((i) => i.id).join(",")} estado={estado} />}
      </DialogContent>
    </Dialog>
  )
}

function Visor({ estado }: { estado: NonNullable<Estado> }) {
  const { itens, titulo } = estado
  const [i, setI] = useState(estado.indice)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const arrasto = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const inicioToque = useRef<number | null>(null)
  const item = itens[i]
  const [baixando, setBaixando] = useState(false)
  const baixar = () => {
    setBaixando(true)
    baixarArquivo(item.url)
      .catch((e: Error) => toast.error("Não foi possível baixar", { description: e.message }))
      .finally(() => setBaixando(false))
  }

  const ir = useCallback(
    (d: number) => {
      setI((v) => (v + d + itens.length) % itens.length)
      setZoom(1)
      setPos({ x: 0, y: 0 })
    },
    [itens.length],
  )
  const dar = useCallback((z: number) => {
    setZoom((v) => {
      const novo = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((v + z) * 100) / 100))
      if (novo === 1) setPos({ x: 0, y: 0 })
      return novo
    })
  }, [])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") ir(-1)
      else if (e.key === "ArrowRight") ir(1)
      else if (e.key === "+" || e.key === "=") dar(0.5)
      else if (e.key === "-") dar(-0.5)
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
  }, [ir, dar])

  return (
    <>
      <DialogTitle className="sr-only">{titulo}</DialogTitle>
      <DialogDescription className="sr-only">Álbum de fotos e documentos</DialogDescription>
      <header className="flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2 text-white">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{titulo}</span>
        <span className="text-xs tabular-nums opacity-80">
          {i + 1} / {itens.length}
        </span>
        {item.ehImagem && (
          <>
            <button type="button" aria-label="Diminuir zoom" onClick={() => dar(-0.5)} className="rounded-full bg-white/10 p-2 active:bg-white/20">
              <MinusIcon className="size-4" />
            </button>
            <span className="w-10 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label="Aumentar zoom" onClick={() => dar(0.5)} className="rounded-full bg-white/10 p-2 active:bg-white/20">
              <PlusIcon className="size-4" />
            </button>
            <button type="button" aria-label="Tamanho original" onClick={() => { setZoom(1); setPos({ x: 0, y: 0 }) }} className="rounded-full bg-white/10 p-2 active:bg-white/20">
              <RotateCcwIcon className="size-4" />
            </button>
          </>
        )}
        <button type="button" aria-label="Baixar" title="Baixar para o aparelho" disabled={baixando} onClick={baixar} className="rounded-full bg-white/10 p-2 active:bg-white/20">
          {baixando ? <Loader2Icon className="size-4 animate-spin" /> : <DownloadIcon className="size-4" />}
        </button>
        <button type="button" aria-label="Fechar" onClick={fechar} className="rounded-full bg-white/10 p-2 active:bg-white/20">
          <XIcon className="size-4" />
        </button>
      </header>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        onTouchStart={(e) => {
          if (zoom === 1 && e.touches.length === 1) inicioToque.current = e.touches[0].clientX
        }}
        onTouchEnd={(e) => {
          const x0 = inicioToque.current
          inicioToque.current = null
          if (x0 == null || zoom !== 1) return
          const dx = e.changedTouches[0].clientX - x0
          if (Math.abs(dx) > 50) ir(dx < 0 ? 1 : -1)
        }}
        onWheel={(e) => item.ehImagem && dar(e.deltaY < 0 ? 0.25 : -0.25)}
      >
        {item.ehImagem ? (
          <img
            key={item.id}
            src={item.url}
            alt=""
            draggable={false}
            onDoubleClick={() => (zoom > 1 ? (setZoom(1), setPos({ x: 0, y: 0 })) : setZoom(2.5))}
            onPointerDown={(e) => {
              if (zoom === 1) return
              ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
              arrasto.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }
            }}
            onPointerMove={(e) => {
              const a = arrasto.current
              if (a) setPos({ x: a.px + e.clientX - a.x, y: a.py + e.clientY - a.y })
            }}
            onPointerUp={() => (arrasto.current = null)}
            style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom})`, touchAction: zoom > 1 ? "none" : "pan-y" }}
            className={cn("max-h-full max-w-full object-contain transition-transform duration-100 select-none", zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
          />
        ) : (
          <div className="flex h-full w-full flex-col">
            <iframe key={item.id} src={item.url} title="Documento" className="min-h-0 flex-1 bg-white" />
            <a href={item.url} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 py-2 text-xs text-white/70">
              <FileTextIcon className="size-3.5" /> Não abriu aqui? Abrir em outra aba
            </a>
          </div>
        )}
        {itens.length > 1 && (
          <>
            <button type="button" aria-label="Anterior" onClick={() => ir(-1)} className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white active:bg-black/80">
              <ChevronLeftIcon className="size-6" />
            </button>
            <button type="button" aria-label="Próxima" onClick={() => ir(1)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white active:bg-black/80">
              <ChevronRightIcon className="size-6" />
            </button>
          </>
        )}
      </div>

      {itens.length > 1 && (
        <div className="trilho flex gap-1.5 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
          {itens.map((x, k) => (
            <button
              key={x.id}
              type="button"
              onClick={() => { setI(k); setZoom(1); setPos({ x: 0, y: 0 }) }}
              className={cn("size-14 shrink-0 overflow-hidden rounded-md border-2 border-transparent bg-white/10", k === i && "border-white")}
            >
              {x.ehImagem ? <img src={x.url} alt="" loading="lazy" className="size-full object-cover" /> : <FileTextIcon className="m-auto size-5 text-white/80" />}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
