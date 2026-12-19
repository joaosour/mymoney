import { useState } from "react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useRegistrarEstorno } from "@/lib/api"
import { competenciaDaData, hojeISO, nomeCompetencia } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Cartao, Transacao } from "@/lib/tipos"

export function EstornoDialog({
  origem,
  cartao,
  onClose,
}: {
  origem: Transacao | null
  cartao: Cartao
  onClose: () => void
}) {
  return (
    <Dialog open={!!origem} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {origem && <EstornoForm key={origem.id} origem={origem} cartao={cartao} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function EstornoForm({ origem, cartao, onClose }: { origem: Transacao; cartao: Cartao; onClose: () => void }) {
  const estornar = useRegistrarEstorno()
  const [valor, setValor] = useState<number | null>(origem.valor)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")

  const valido = !!valor && valor > 0 && valor <= origem.valor && !!data && horaAceita(hora)

  async function salvar() {
    if (!valido) return
    try {
      await estornar.mutateAsync({ origem, valor: valor!, data, hora: horaDoForm(hora, data) })
      toast.success("Estorno registrado")
      onClose()
    } catch (e) {
      toast.error("Não foi possível registrar o estorno", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Registrar estorno</DialogTitle>
        <DialogDescription>
          {origem.descricao} · {formatarMoeda(origem.valor)}
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="valor-estorno">Valor estornado</Label>
            <MoneyInput id="valor-estorno" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="data-estorno">Data do estorno</Label>
            <Input id="data-estorno" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <LinhaHora id="hora-estorno" value={hora} onChange={setHora} data={data} />
        {valor != null && valor > origem.valor && (
          <p className="text-sm text-destructive">O estorno não pode ser maior que a compra.</p>
        )}
        {data && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            Entra como crédito na fatura de{" "}
            <strong>{nomeCompetencia(competenciaDaData(data, cartao.dia_fechamento))}</strong>
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!valido || estornar.isPending}>
            {estornar.isPending ? "Salvando..." : "Registrar"}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
