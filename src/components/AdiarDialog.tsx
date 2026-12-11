// Adiar um ou vários lançamentos: N dias para frente ou uma nova data. Se algum for de uma
// recorrência, pergunta se muda só os escolhidos (padrão) ou toda a recorrência (os próximos
// previstos da série andam os mesmos dias).
import { useState } from "react"
import { CalendarClockIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAtualizarLancamento } from "@/lib/api-lancamentos"
import { moverProximosDaSerie, type EscopoData } from "@/lib/dataRecorrente"
import { dataCurta, ehDataValida, hojeISO, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const ATALHOS = [1, 2, 3, 5, 7, 15, 30]

export function AdiarDialog({
  item,
  itens,
  onFechar,
  onFeito,
}: {
  item?: Transacao | null
  /** Vários de uma vez (seleção) */
  itens?: Transacao[] | null
  onFechar: () => void
  /** Depois de adiar (padrão: só fecha) */
  onFeito?: () => void
}) {
  const lista = itens?.length ? itens : item ? [item] : null
  return (
    <Dialog open={!!lista} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent data-folha-baixa className="sm:max-w-sm">
        {lista && <Form key={lista.map((t) => t.id).join(",")} itens={lista} onFechar={onFechar} onFeito={onFeito ?? onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function Form({ itens, onFechar, onFeito }: { itens: Transacao[]; onFechar: () => void; onFeito: () => void }) {
  const [modo, setModo] = useState<"dias" | "data">("dias")
  const [texto, setTexto] = useState("1")
  const maisAntiga = itens.reduce((m, t) => (t.data < m ? t.data : m), itens[0].data)
  const [alvo, setAlvo] = useState(() => somarDias(maisAntiga > hojeISO() ? maisAntiga : hojeISO(), 1))
  const [escopo, setEscopo] = useState<EscopoData>("este")
  const [salvando, setSalvando] = useState(false)
  const atualizar = useAtualizarLancamento()
  const um = itens.length === 1
  const temRecorrente = itens.some((t) => t.recorrencia_id)
  const dias = Math.trunc(Number(texto.replace(/\D/g, "")) || 0)
  const novaDe = (t: Transacao): string | null => (modo === "dias" ? (dias > 0 ? somarDias(t.data, dias) : null) : ehDataValida(alvo) ? alvo : null)
  const pronto = itens.every((t) => novaDe(t))

  async function adiar() {
    if (!pronto) return
    setSalvando(true)
    try {
      const marco = await marcoSeguro()
      const mudancas = itens.map((t) => ({ item: t, data: novaDe(t)! })).filter((m) => m.data !== m.item.data)
      // Do mais distante para o mais perto: nenhum passa por cima do outro no caminho
      for (const m of [...mudancas].sort((a, b) => b.item.data.localeCompare(a.item.data)))
        await atualizar.mutateAsync({ item: m.item, campos: { data: m.data }, escopo: "este" })
      const outros = escopo === "serie" ? await moverProximosDaSerie(mudancas) : 0
      await recarregarTudo()
      const base = um && mudancas[0] ? `Adiado para ${dataCurta(mudancas[0].data)}` : `${mudancas.length} lançamento${mudancas.length === 1 ? "" : "s"} adiado${mudancas.length === 1 ? "" : "s"}`
      avisarComDesfazer(outros ? `${base} (+${outros} da recorrência)` : base, marco)
      onFeito()
    } catch (e) {
      toast.error("Não foi possível adiar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const exemplo = itens[0]
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CalendarClockIcon className="size-5" /> Adiar{um ? "" : ` ${itens.length} lançamentos`}
        </DialogTitle>
        <DialogDescription className="truncate">
          {um
            ? `${nomeDe(exemplo)} · ${formatarMoeda(exemplo.valor)} · ${dataCurta(exemplo.data)}`
            : `Total ${formatarMoeda(itens.reduce((a, t) => a + t.valor, 0))}`}
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void adiar()
        }}
      >
        {temRecorrente && (
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">{um ? "É recorrente. Mudar:" : "Há recorrentes. Mudar:"}</span>
            <ToggleGroup type="single" variant="outline" value={escopo} onValueChange={(v) => v && setEscopo(v as EscopoData)} className="w-full">
              <ToggleGroupItem value="este" className="flex-1">
                {um ? "Só este" : "Só estes"}
              </ToggleGroupItem>
              <ToggleGroupItem value="serie" className="flex-1">
                Toda a recorrência
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
        <ToggleGroup type="single" variant="outline" size="sm" value={modo} onValueChange={(v) => v && setModo(v as "dias" | "data")} className="w-full">
          <ToggleGroupItem value="dias" className="flex-1">
            Dias
          </ToggleGroupItem>
          <ToggleGroupItem value="data" className="flex-1">
            Nova data
          </ToggleGroupItem>
        </ToggleGroup>
        {modo === "dias" ? (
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
        ) : (
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">{um ? "Para qual data?" : "Todos para a data"}</span>
            <Input type="date" value={alvo} onChange={(e) => setAlvo(e.target.value)} />
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {!pronto
            ? modo === "dias"
              ? "Informe quantos dias."
              : "Escolha a data."
            : um
              ? `Vai para ${dataCurta(novaDe(exemplo)!)}.${escopo === "serie" && temRecorrente ? " Os próximos previstos da recorrência andam os mesmos dias." : ""}`
              : `${modo === "dias" ? `Cada um anda ${dias} dia${dias > 1 ? "s" : ""}` : `Todos vão para ${dataCurta(alvo)}`}.${escopo === "serie" && temRecorrente ? " Nas recorrências, os próximos previstos andam junto." : ""}`}
        </p>
        {!um && pronto && (
          <ul className="grid max-h-40 gap-0.5 overflow-y-auto text-xs text-muted-foreground">
            {itens.map((t) => (
              <li key={t.id} className="flex justify-between gap-2">
                <span className="truncate">{nomeDe(t)}</span>
                <span className="shrink-0 tabular-nums">
                  {dataCurta(t.data)} → <span className="text-foreground">{dataCurta(novaDe(t)!)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando || !pronto} onClick={() => void adiar()}>
          {salvando ? "Adiando..." : "Adiar"}
        </Button>
      </DialogFooter>
    </>
  )
}
