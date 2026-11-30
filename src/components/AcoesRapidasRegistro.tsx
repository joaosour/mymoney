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
import { useConfiguracoes } from "@/lib/api-extrato"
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

// ---------- Botão que aplica sozinho ----------

/**
 * Botão "Aplicar" com contagem: enquanto `contando`, fica verde e uma faixa enche da esquerda
 * para a direita (tempo em Configurações); ao completar, chama `onAplicar` sozinho. Tocar antes aplica na hora.
 */
export function BotaoAplicarAuto({
  segundos = 2.5,
  contando,
  chave,
  disabled,
  onAplicar,
  rotulo = "Aplicar",
}: {
  contando: boolean
  /** Muda a cada nova escolha (recomeça a contagem) */
  chave: number
  disabled?: boolean
  onAplicar: () => void
  rotulo?: string
  /** Tempo até aplicar sozinho */
  segundos?: number
}) {
  return (
    <Button
      disabled={disabled}
      onClick={onAplicar}
      className={cn("relative overflow-hidden", contando && "bg-emerald-600 text-white ring-2 ring-emerald-400/60 hover:bg-emerald-600")}
    >
      {contando && (
        <span
          key={chave}
          aria-hidden
          className="encher-botao absolute inset-y-0 left-0 bg-emerald-900/70"
          style={{ animationDuration: `${segundos}s` }}
          onAnimationEnd={onAplicar}
        />
      )}
      <span className="relative">{contando ? "Aplicando…" : rotulo}</span>
    </Button>
  )
}

/** Estado da contagem: escolher algo recomeça; "Esperar" desliga até fechar a janela. */
export function useContagemAplicar() {
  // Tempo em Configurações → Preferências (0 = não aplica sozinho)
  const segundos = useConfiguracoes().data?.tempoAplicar ?? 2.5
  const [autoLigado, setAuto] = useState(true)
  const auto = autoLigado && segundos > 0
  const [chave, setChave] = useState(0)
  return {
    contando: auto && chave > 0,
    chave,
    segundos,
    escolheu: (diferente: boolean) => (auto && diferente ? setChave((k) => k + 1) : setChave(0)),
    esperar: () => {
      setAuto(false)
      setChave(0)
    },
    reiniciar: () => {
      setAuto(true)
      setChave(0)
    },
  }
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
 * Trocar a categoria de um registro. Ao escolher, o botão Aplicar enche (tempo em Configurações) e salva
 * sozinho; tocar em Cancelar durante isso para a contagem e deixa você escolher com calma.
 * Ao salvar a janela fecha na hora; se der erro, ela abre de novo.
 */
export function CategoriaDialog({ item, onFechar, onReabrir }: { item: Transacao; onFechar: () => void; onReabrir?: () => void }) {
  const atualizar = useAtualizarUm()
  const tipo = ehEntrada(item.natureza) ? "receita" : "despesa"
  const categorias = useCategorias(tipo)
  const [categoria, setCategoria] = useState<string | null>(item.categoria_id)
  const contagem = useContagemAplicar()
  const recentes = lerRecentes()
    .map((id) => categorias.data?.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => !!c)

  const escolher = (v: string | null) => {
    setCategoria(v)
    // Escolheu algo diferente: começa (ou recomeça) a contagem para aplicar sozinho
    contagem.escolheu(v !== item.categoria_id)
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
              if (contagem.contando) contagem.esperar()
              else onFechar()
            }}
          >
            {contagem.contando ? "Esperar" : "Cancelar"}
          </Button>
          <BotaoAplicarAuto segundos={contagem.segundos} contando={contagem.contando} chave={contagem.chave} disabled={categoria === item.categoria_id} onAplicar={aplicar} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
