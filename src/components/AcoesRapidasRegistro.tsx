// Ações rápidas num registro (usadas pelo deslizar do Extrato): definir hora e trocar categoria.
import { useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { CampoHora, horaValida } from "@/components/CampoHora"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"
import { formatarHora, horaAgora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { gravarPreferencia } from "@/lib/preferencias"
import { ehEntrada, nomeDe, type Transacao } from "@/lib/tipos"

function useAtualizarUm() {
  const qc = useQueryClient()
  return async (t: Transacao, campos: Record<string, unknown>, mensagem: string) => {
    if (!supabase) return
    const marco = await marcoSeguro()
    const { error } = await supabase.from("transacoes").update(campos).eq("id", t.id)
    if (error) throw new Error(error.message)
    await Promise.all(["lancamentos", "itens", "fatura", "historico"].map((k) => qc.invalidateQueries({ queryKey: [k] })))
    avisarComDesfazer(mensagem, marco)
  }
}

/** Definir a hora de um registro (já salva). */
export function HoraDialog({ item, onFechar }: { item: Transacao; onFechar: () => void }) {
  const atualizar = useAtualizarUm()
  const [hora, setHora] = useState(formatarHora(item.hora) ?? "")
  const [salvando, setSalvando] = useState(false)
  const salvar = (h: string | null) => {
    setSalvando(true)
    atualizar(item, { hora: h }, h ? `Hora ${h} definida` : "Hora removida")
      .then(onFechar)
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
      .finally(() => setSalvando(false))
  }
  const valida = horaValida(hora)
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>Hora</DialogTitle>
          <DialogDescription className="truncate">{nomeDe(item)}</DialogDescription>
        </DialogHeader>
        <CampoHora
          autoFocus
          value={hora}
          onChange={setHora}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            e.preventDefault()
            if (valida) salvar(valida)
          }}
          enterKeyHint="done"
          className="h-14 text-center text-3xl"
        />
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={() => setHora(horaAgora())}>
            Agora ({horaAgora()})
          </Button>
          {item.hora && (
            <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={salvando} onClick={() => salvar(null)}>
              Tirar a hora
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button disabled={!valida || salvando} onClick={() => valida && salvar(valida)}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------- Categorias usadas por último (aparecem em destaque no topo) ----------

const CHAVE_RECENTES = "mymoney:categorias-recentes"

function lerRecentes(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_RECENTES) ?? "[]") as string[]
  } catch {
    return []
  }
}

/** Guarda a categoria como usada agora (as 6 mais recentes ficam no topo da escolha). */
export function registrarCategoriaRecente(id: string | null) {
  if (!id) return
  const lista = [id, ...lerRecentes().filter((x) => x !== id)].slice(0, 6)
  gravarPreferencia(CHAVE_RECENTES, JSON.stringify(lista))
}

/**
 * Trocar a categoria de um registro: escolhe e toca em Aplicar (não aplica sozinho).
 * Ao salvar a janela fecha na hora; se der erro, ela abre de novo.
 */
export function CategoriaDialog({ item, onFechar, onReabrir, focarBusca }: { item: Transacao; onFechar: () => void; onReabrir?: () => void; focarBusca?: boolean }) {
  const atualizar = useAtualizarUm()
  const tipo = ehEntrada(item.natureza) ? "receita" : "despesa"
  const [categoria, setCategoria] = useState<string | null>(item.categoria_id)
  const escolher = (v: string | null) => setCategoria(v)

  const aplicado = useRef(false)
  const aplicar = () => {
    if (aplicado.current) return
    aplicado.current = true
    const escolhida = categoria
    onFechar()
    registrarCategoriaRecente(escolhida)
    atualizar(item, { categoria_id: escolhida }, "✓ Categoria aplicada").catch((e: Error) => {
      toast.error("Não foi possível salvar a categoria", { description: e.message })
      onReabrir?.()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent
        className="sm:max-w-md"
        onOpenAutoFocus={(e) => {
          // Classificar pelo deslize: cursor direto na busca (o padrão focaria o 1º botão)
          if (!focarBusca) return
          const busca = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLInputElement>('input[aria-label="Buscar categoria"]')
          if (busca) {
            e.preventDefault()
            busca.focus()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Categoria</DialogTitle>
          <DialogDescription className="line-clamp-1 break-all">{nomeDe(item)}</DialogDescription>
        </DialogHeader>
        {/* Tocar nas opções não tira o foco da busca (o teclado não fecha) */}
        <div
          className="grid min-w-0 gap-3"
          onMouseDown={(e) => {
            if (!(e.target as HTMLElement).closest("input, textarea")) e.preventDefault()
          }}
        >
          <ChipsCategoria tipo={tipo} valor={categoria} onChange={escolher} focarBusca={focarBusca} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={categoria === item.categoria_id} onClick={aplicar}>
            Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
