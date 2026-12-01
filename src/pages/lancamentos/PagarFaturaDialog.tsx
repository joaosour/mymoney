import { PagarFaturaForm } from "@/components/PagarFaturaForm"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import type { FaturaAPagar } from "@/lib/api-lancamentos"
import type { Conta } from "@/lib/tipos"

/** Pagar fatura a partir dos Lançamentos (mesmo formulário das Faturas, com "de onde veio o dinheiro") */
export function PagarFaturaDialog({ fatura, conta, onClose }: { fatura: FaturaAPagar | null; conta: Conta; onClose: () => void }) {
  return (
    <Dialog open={!!fatura} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-tela overflow-y-auto sm:max-w-md">
        {fatura && <PagarFaturaForm key={fatura.id} fatura={fatura} restante={fatura.restante} contaInicialId={conta.id} onFechar={onClose} />}
      </DialogContent>
    </Dialog>
  )
}
