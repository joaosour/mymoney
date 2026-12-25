// Confirmar um previsto (pagou / recebeu): janela com a data e a hora em que aconteceu, chamada de
// qualquer lugar com `await perguntarQuandoFoi(item)`. Devolve os campos a gravar, ou null se a
// pessoa cancelou. <ConfirmarPrevisto /> fica montado uma vez no app (AppLayout).
import { useMemo, useState, useSyncExternalStore } from "react"
import { CheckIcon } from "lucide-react"

import { horaAceita, horaDoForm, LinhaHora } from "@/components/CampoHora"
import { EscolherJaLancado, SugestaoJaLancado, useJaLancados } from "@/components/JaLancado"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { dataInicialAoConfirmar } from "@/lib/confirmarData"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { formatarHora, temColunaHora } from "@/lib/hora"
import { podeDarBaixa } from "@/lib/previstoJaLancado"
import { ehEntrada, nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export type QuandoFoi = { data: string; hora?: string | null }
type Pedido = { item: Transacao; responder: (v: QuandoFoi | null) => void }

let atual: Pedido | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

/** Abre a janela e espera a resposta (null: cancelou, não confirma nada) */
export function perguntarQuandoFoi(item: Transacao): Promise<QuandoFoi | null> {
  return new Promise((resolver) => {
    atual?.responder(null)
    atual = {
      item,
      responder: (v) => {
        atual = null
        avisar()
        resolver(v)
      },
    }
    avisar()
  })
}

export function ConfirmarPrevisto() {
  const p = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => atual,
    () => null,
  )
  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && p?.responder(null)}>
      <DialogContent data-folha-baixa className="sm:max-w-sm">
        {p && <Form key={p.item.id} item={p.item} onResponder={p.responder} />}
      </DialogContent>
    </Dialog>
  )
}

function Form({ item, onResponder }: { item: Transacao; onResponder: (v: QuandoFoi | null) => void }) {
  const hoje = hojeISO()
  const entrada = ehEntrada(item.natureza)
  const [data, setData] = useState(() => dataInicialAoConfirmar(item.data))
  const [hora, setHora] = useState(formatarHora(item.hora) ?? "")
  // Já lançou por fora: dá baixa com aquele lançamento, sem criar outro (responde "cancelou")
  const jaLancado = useJaLancados(useMemo(() => [item], [item])).get(item.id)
  const [escolhendo, setEscolhendo] = useState(false)
  const valido = ehDataValida(data) && horaAceita(hora)
  const atalhos: [string, string][] = item.data === hoje ? [] : [["Hoje", hoje], [`Prevista (${dataCurta(item.data)})`, item.data]]
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        // Formulário de outra janela por baixo não recebe este envio
        e.stopPropagation()
        if (valido) onResponder({ data, ...(temColunaHora() ? { hora: horaDoForm(hora, data) } : {}) })
      }}
    >
      <DialogHeader>
        <DialogTitle>{entrada ? "Confirmar recebimento" : "Confirmar pagamento"}</DialogTitle>
        <DialogDescription className="break-words">
          {nomeDe(item)} · {formatarMoeda(item.valor)}
        </DialogDescription>
      </DialogHeader>
      {jaLancado && <SugestaoJaLancado previsto={item} real={jaLancado} onBaixa={() => onResponder(null)} />}
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor="cp-data">{entrada ? "Recebido em" : "Pago em"}</Label>
        <Input id="cp-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
        {atalhos.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {atalhos.map(([rotulo, v]) => (
              <button
                key={rotulo}
                type="button"
                aria-pressed={data === v}
                onClick={() => setData(v)}
                className={cn("rounded-md border px-2 py-1 text-[11px] font-medium text-muted-foreground tabular-nums", data === v && "border-primary bg-primary/10 text-foreground")}
              >
                {rotulo}
              </button>
            ))}
          </div>
        )}
      </div>
      <LinhaHora id="cp-hora" value={hora} onChange={setHora} data={data} />
      {podeDarBaixa(item) && (
        <button type="button" className="justify-self-start text-left text-xs text-primary" onClick={() => setEscolhendo(true)}>
          Já lancei {entrada ? "este recebimento" : "este pagamento"}: escolher qual é
        </button>
      )}
      {escolhendo && <EscolherJaLancado previsto={item} onFechar={() => setEscolhendo(false)} onBaixa={() => onResponder(null)} />}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onResponder(null)}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!valido}>
          <CheckIcon /> Confirmar
        </Button>
      </DialogFooter>
    </form>
  )
}
