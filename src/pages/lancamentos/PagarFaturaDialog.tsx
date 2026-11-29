import { useState } from "react"
import { toast } from "sonner"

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
import { usePagarFatura, type FaturaAPagar } from "@/lib/api-lancamentos"
import { hojeISO, nomeMes } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Conta } from "@/lib/tipos"

export function PagarFaturaDialog({
  fatura,
  conta,
  onClose,
}: {
  fatura: FaturaAPagar | null
  conta: Conta
  onClose: () => void
}) {
  return (
    <Dialog open={!!fatura} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {fatura && <PagarForm key={fatura.id} fatura={fatura} conta={conta} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function PagarForm({ fatura, conta, onClose }: { fatura: FaturaAPagar; conta: Conta; onClose: () => void }) {
  const pagar = usePagarFatura()
  const [valor, setValor] = useState<number | null>(fatura.restante)
  const [data, setData] = useState(hojeISO() < fatura.data_vencimento ? hojeISO() : fatura.data_vencimento)
  const valido = !!valor && valor > 0 && !!data

  async function salvar() {
    if (!valido) return
    try {
      await pagar.mutateAsync({ fatura, conta, valor: valor!, data })
      toast.success(valor! >= fatura.restante - 0.005 ? "Fatura paga" : "Pagamento parcial registrado")
      onClose()
    } catch (e) {
      toast.error("Não foi possível registrar o pagamento", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pagar fatura</DialogTitle>
        <DialogDescription>
          {fatura.cartao_nome} · {nomeMes(fatura.competencia)} · em aberto {formatarMoeda(fatura.restante)}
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
            <Label htmlFor="pag-valor">Valor pago</Label>
            <MoneyInput id="pag-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="pag-data">Data</Label>
            <Input id="pag-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          Sai da conta <strong>{conta.nome}</strong> como pagamento confirmado.
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!valido || pagar.isPending}>
            {pagar.isPending ? "Salvando..." : "Registrar pagamento"}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
