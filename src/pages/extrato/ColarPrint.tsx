// Área para colar o print do banco: segure e toque em Colar (ou Ctrl+V), use o botão, ou escolha da galeria.
import { useEffect, useRef } from "react"
import { ClipboardPasteIcon, ImagePlusIcon, LoaderCircleIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ehDataValida, hojeISO } from "@/lib/datas"
import { ehImagem, imagensColadas } from "@/lib/extrato/lerImagem"
import type { Conta } from "@/lib/tipos"

import type { PrintsDoExtrato } from "./usePrints"

const SEM_IMAGEM = "O que está copiado não é uma imagem"

export function ColarPrint({ lendo, mais, onImagens }: { lendo: number; mais?: boolean; onImagens: (f: File[]) => void }) {
  const area = useRef<HTMLDivElement>(null)
  const galeria = useRef<HTMLInputElement>(null)
  const receber = useRef(onImagens)
  useEffect(() => {
    receber.current = onImagens
  })

  // Colar em qualquer lugar da tela vale (no computador, Ctrl+V sem clicar antes)
  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      const imagens = imagensColadas(e.clipboardData)
      const naArea = area.current?.contains(e.target as Node)
      if (!imagens.length && !naArea) return
      // Sem imagem nos dados: o navegador pode pôr a figura direto na área (tratado em aoInserir)
      if (!imagens.length && !e.clipboardData?.types.includes("text/plain")) return
      e.preventDefault()
      area.current?.blur()
      if (imagens.length) receber.current(imagens)
      else toast.error(SEM_IMAGEM, { description: "Tire o print, toque em copiar e cole aqui." })
    }
    document.addEventListener("paste", colar)
    return () => document.removeEventListener("paste", colar)
  }, [])

  /** Alguns navegadores inserem a figura na área em vez de entregar o arquivo; texto digitado some */
  async function aoInserir(el: HTMLDivElement) {
    const enderecos = [...el.querySelectorAll("img")].map((i) => i.src).filter((s) => /^(blob|data):/.test(s))
    el.replaceChildren()
    if (!enderecos.length) return
    el.blur()
    try {
      receber.current(await Promise.all(enderecos.map(async (s) => new File([await (await fetch(s)).blob()], "print.png", { type: "image/png" }))))
    } catch {
      toast.error("Não consegui abrir a imagem colada", { description: "Use “Da galeria”." })
    }
  }

  async function botaoColar() {
    try {
      const itens = await navigator.clipboard.read()
      const imagens: File[] = []
      for (const i of itens) {
        const tipo = i.types.find((t) => t.startsWith("image/"))
        if (tipo) imagens.push(new File([await i.getType(tipo)], "print.png", { type: tipo }))
      }
      if (imagens.length) onImagens(imagens)
      else toast.error(SEM_IMAGEM, { description: "Tire o print, toque em copiar e cole aqui." })
    } catch {
      toast.error("Não deu para ler o que foi copiado", { description: "Permita colar quando o aparelho perguntar, ou segure na área e toque em Colar." })
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      <div className="relative">
        <div
          ref={area}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Colar print do extrato"
          inputMode="none"
          spellCheck={false}
          data-dica={lendo ? "" : mais ? "Segure aqui e toque em Colar para somar mais um print" : "Segure aqui e toque em Colar"}
          onInput={(e) => void aoInserir(e.currentTarget)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            const imagens = [...e.dataTransfer.files].filter(ehImagem)
            if (imagens.length) onImagens(imagens)
          }}
          className={`flex w-full items-center justify-center rounded-xl border-2 border-dashed px-4 text-center text-sm caret-transparent outline-none select-text empty:before:text-muted-foreground empty:before:content-[attr(data-dica)] focus:border-primary/60 focus:bg-muted/30 ${mais ? "min-h-16" : "min-h-28"}`}
        />
        {lendo > 0 && (
          <p role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm">
            <LoaderCircleIcon className="size-4 animate-spin" /> Lendo {lendo === 1 ? "o print" : `${lendo} prints`}...
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void botaoColar()}>
          <ClipboardPasteIcon /> Colar print
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => galeria.current?.click()}>
          <ImagePlusIcon /> Da galeria
        </Button>
      </div>
      <input
        ref={galeria}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const f = [...(e.target.files ?? [])]
          e.target.value = ""
          if (f.length) onImagens(f)
        }}
      />
    </div>
  )
}

/** Topo da revisão dos prints: a conta, o dia do print, colar mais um e os que já entraram */
export function PainelPrints({ p, contas }: { p: PrintsDoExtrato; contas: Conta[] }) {
  return (
    <section className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border p-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 gap-1.5">
          <Label className="text-xs">Conta</Label>
          <Select value={p.conta?.id ?? ""} onValueChange={p.escolherConta}>
            <SelectTrigger className="w-full min-w-0" aria-label="Conta dos prints">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {contas.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-4" /> {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label className="text-xs" htmlFor="dia-print">
            “Hoje” no print é
          </Label>
          <Input id="dia-print" type="date" max={hojeISO()} value={p.dia} onChange={(e) => ehDataValida(e.target.value) && p.mudarDia(e.target.value)} />
        </div>
      </div>
      <ColarPrint mais lendo={p.lendo} onImagens={(f) => void p.adicionar(f)} />
      <ul className="flex flex-wrap gap-1.5">
        {p.prints.map((x, n) => (
          <li key={x.id} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2.5 text-xs">
            Print {n + 1} · {x.novos} {x.novos === 1 ? "item" : "itens"}
            {x.novos < x.itens && <span className="text-muted-foreground">({x.itens - x.novos} {x.itens - x.novos === 1 ? "repetido" : "repetidos"})</span>}
            <button type="button" aria-label={`Tirar o print ${n + 1}`} onClick={() => p.tirar(x.id)} className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <XIcon className="size-3" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
