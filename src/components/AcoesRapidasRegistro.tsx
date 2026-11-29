// Ações rápidas num registro (usadas pelo deslizar do Extrato): definir hora e trocar categoria.
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { CampoHora, horaValida } from "@/components/CampoHora"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"
import { formatarHora, horaAgora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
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

/** Trocar a categoria de um registro. */
export function CategoriaDialog({ item, onFechar }: { item: Transacao; onFechar: () => void }) {
  const atualizar = useAtualizarUm()
  const [categoria, setCategoria] = useState<string | null>(item.categoria_id)
  const [salvando, setSalvando] = useState(false)
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Categoria</DialogTitle>
          <DialogDescription className="truncate">{nomeDe(item)}</DialogDescription>
        </DialogHeader>
        <ChipsCategoria tipo={ehEntrada(item.natureza) ? "receita" : "despesa"} valor={categoria} onChange={setCategoria} />
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={salvando || categoria === item.categoria_id}
            onClick={() => {
              setSalvando(true)
              atualizar(item, { categoria_id: categoria }, "Categoria aplicada")
                .then(onFechar)
                .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
                .finally(() => setSalvando(false))
            }}
          >
            {salvando ? "Aplicando..." : "Aplicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
