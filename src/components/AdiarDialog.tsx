// Adiar um lançamento: empurra a data em N dias. Se for de uma recorrência, pergunta se adia só
// este (padrão) ou este e os próximos previstos da série (cada um anda os mesmos N dias).
import { useState } from "react"
import { CalendarClockIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAtualizarLancamento } from "@/lib/api-lancamentos"
import { dataCurta, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const ATALHOS = [1, 2, 3, 5, 7, 15, 30]

export function AdiarDialog({ item, onFechar }: { item: Transacao | null; onFechar: () => void }) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent data-folha-baixa className="sm:max-w-sm">{item && <Form key={item.id} item={item} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function Form({ item, onFechar }: { item: Transacao; onFechar: () => void }) {
  const [texto, setTexto] = useState("1")
  const [escopo, setEscopo] = useState<"este" | "seguintes">("este")
  const [salvando, setSalvando] = useState(false)
  const atualizar = useAtualizarLancamento()
  const dias = Math.trunc(Number(texto.replace(/\D/g, "")) || 0)
  const nova = dias > 0 ? somarDias(item.data, dias) : null

  async function adiar() {
    if (!supabase || !nova) return
    setSalvando(true)
    try {
      const marco = await marcoSeguro()
      let alvos: Transacao[] = [item]
      if (escopo === "seguintes" && item.recorrencia_id) {
        // Os próximos da série que ainda não foram confirmados
        const r = await supabase
          .from("transacoes")
          .select("*")
          .eq("recorrencia_id", item.recorrencia_id)
          .eq("status", "pendente")
          .gt("data", item.data)
          .neq("id", item.id)
        if (r.error) throw new Error(r.error.message)
        alvos = [item, ...((r.data ?? []) as Transacao[])]
      }
      // Do mais distante para o mais perto: nenhum passa por cima do outro no caminho
      for (const t of [...alvos].sort((a, b) => b.data.localeCompare(a.data)))
        await atualizar.mutateAsync({ item: t, campos: { data: somarDias(t.data, dias) }, escopo: "este" })
      await recarregarTudo()
      avisarComDesfazer(
        alvos.length > 1 ? `${alvos.length} lançamentos adiados ${dias} dia${dias > 1 ? "s" : ""}` : `Adiado para ${dataCurta(nova)}`,
        marco,
      )
      onFechar()
    } catch (e) {
      toast.error("Não foi possível adiar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CalendarClockIcon className="size-5" /> Adiar
        </DialogTitle>
        <DialogDescription className="truncate">
          {nomeDe(item)} · {formatarMoeda(item.valor)} · {dataCurta(item.data)}
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void adiar()
        }}
      >
        {item.recorrencia_id && (
          <ToggleGroup type="single" variant="outline" value={escopo} onValueChange={(v) => v && setEscopo(v as "este" | "seguintes")} className="w-full">
            <ToggleGroupItem value="este" className="flex-1">
              Só este
            </ToggleGroupItem>
            <ToggleGroupItem value="seguintes" className="flex-1">
              Este e os próximos
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Quantos dias?</span>
          <Input autoFocus inputMode="numeric" enterKeyHint="done" value={texto} onChange={(e) => setTexto(e.target.value.replace(/\D/g, "").slice(0, 3))} onFocus={(e) => e.target.select()} />
          <div className="flex flex-wrap gap-1">
            {ATALHOS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setTexto(String(n))}
                className={cn("rounded-lg border px-2.5 py-1 text-xs text-muted-foreground", dias === n && "border-primary bg-primary/10 text-foreground")}
              >
                +{n}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {nova
            ? escopo === "seguintes" && item.recorrencia_id
              ? `Este vai para ${dataCurta(nova)} e os próximos previstos da série andam ${dias} dia${dias > 1 ? "s" : ""} também.`
              : `Vai para ${dataCurta(nova)}.`
            : "Informe quantos dias."}
        </p>
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando || !nova} onClick={() => void adiar()}>
          {salvando ? "Adiando..." : "Adiar"}
        </Button>
      </DialogFooter>
    </>
  )
}
