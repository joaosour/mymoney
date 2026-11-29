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
import { useCategorias } from "@/lib/api"
import { gravarPreferencia } from "@/lib/preferencias"
import { cn } from "@/lib/utils"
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
          onKeyDown={(e) => e.key === "Enter" && valida && salvar(valida)}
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
 * Trocar a categoria de um registro. Ao escolher, o botão Aplicar enche em 1,3 s e salva
 * sozinho; tocar em Cancelar durante isso para a contagem e deixa você escolher com calma.
 * Ao salvar a janela fecha na hora; se der erro, ela abre de novo.
 */
export function CategoriaDialog({ item, onFechar, onReabrir }: { item: Transacao; onFechar: () => void; onReabrir?: () => void }) {
  const atualizar = useAtualizarUm()
  const tipo = ehEntrada(item.natureza) ? "receita" : "despesa"
  const categorias = useCategorias(tipo)
  const [categoria, setCategoria] = useState<string | null>(item.categoria_id)
  const [auto, setAuto] = useState(true)
  const [contagem, setContagem] = useState(0)
  const contando = auto && contagem > 0
  const recentes = lerRecentes()
    .map((id) => categorias.data?.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => !!c)

  const escolher = (v: string | null) => {
    setCategoria(v)
    // Escolheu algo diferente: começa (ou recomeça) a contagem para aplicar sozinho
    if (auto && v !== item.categoria_id) setContagem((k) => k + 1)
    else setContagem(0)
  }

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
      <DialogContent className="sm:max-w-md">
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
          {recentes.length > 0 && (
            <div className="grid gap-1.5">
              <p className="text-xs font-medium text-muted-foreground">Usadas por último</p>
              <div className="flex flex-wrap gap-1.5">
                {recentes.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => escolher(c.id)}
                    className={cn(
                      "rounded-xl border border-violet-500/40 bg-violet-500/15 px-3.5 py-2 text-sm font-medium text-violet-200 transition-colors",
                      categoria === c.id && "border-violet-400 bg-violet-500/40 text-white ring-2 ring-violet-400/60",
                    )}
                  >
                    {c.rotulo}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ChipsCategoria tipo={tipo} valor={categoria} onChange={escolher} />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              // Durante a contagem: só para (fica aberto para escolher com calma)
              if (contando) {
                setAuto(false)
                setContagem(0)
              } else onFechar()
            }}
          >
            {contando ? "Esperar" : "Cancelar"}
          </Button>
          <Button disabled={categoria === item.categoria_id} onClick={aplicar} className="relative overflow-hidden">
            {contando && <span key={contagem} aria-hidden className="encher-botao absolute inset-y-0 left-0 bg-white/30" onAnimationEnd={aplicar} />}
            <span className="relative">Aplicar</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
