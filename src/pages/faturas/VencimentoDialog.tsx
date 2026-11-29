import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useAlterarVencimento } from "@/lib/api"
import { dataCurta, dataLonga, ehDataValida, nomeCompetencia, partesISO, somarDias } from "@/lib/datas"
import type { Cartao } from "@/lib/tipos"

/** Próximo dia útil (pula sábado e domingo). */
function proximoDiaUtil(iso: string) {
  let d = iso
  for (;;) {
    const { ano, mes, dia } = partesISO(d)
    const semana = new Date(ano, mes - 1, dia).getDay()
    if (semana !== 0 && semana !== 6) return d
    d = somarDias(d, 1)
  }
}

/** Altera o vencimento só da fatura do mês escolhido. */
export function VencimentoDialog({
  aberto,
  cartao,
  competencia,
  atual,
  padrao,
  fechamento,
  onFechar,
}: {
  aberto: boolean
  cartao: Cartao
  competencia: string
  atual: string
  padrao: string
  fechamento: string
  onFechar: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        {aberto && (
          <Form cartao={cartao} competencia={competencia} atual={atual} padrao={padrao} fechamento={fechamento} onFechar={onFechar} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Form({
  cartao,
  competencia,
  atual,
  padrao,
  fechamento,
  onFechar,
}: {
  cartao: Cartao
  competencia: string
  atual: string
  padrao: string
  fechamento: string
  onFechar: () => void
}) {
  const alterar = useAlterarVencimento()
  const [data, setData] = useState(atual)
  const util = proximoDiaUtil(padrao)
  const valido = ehDataValida(data) && data > fechamento

  async function salvar(nova: string) {
    try {
      await alterar.mutateAsync({ cartao, competencia, data: nova })
      toast.success(`Vencimento: ${dataLonga(nova)}`, { description: `Só a fatura de ${nomeCompetencia(competencia)}` })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível alterar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Vencimento da fatura</DialogTitle>
        <DialogDescription>
          {cartao.nome} · {nomeCompetencia(competencia)}. Muda só esta fatura; as outras seguem o dia {cartao.dia_vencimento}.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="venc-data">Vence em</Label>
        <Input id="venc-data" type="date" value={data} min={somarDias(fechamento, 1)} onChange={(e) => setData(e.target.value)} />
        <p className="text-xs text-muted-foreground">
          {ehDataValida(data) ? dataLonga(data) : "Data inválida"}
          {ehDataValida(data) && data <= fechamento && <span className="text-destructive"> · precisa ser depois do fechamento ({dataCurta(fechamento)})</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          {util !== padrao && (
            <Button type="button" variant="outline" size="sm" onClick={() => setData(util)}>
              Próximo dia útil ({dataCurta(util)})
            </Button>
          )}
          {data !== padrao && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setData(padrao)}>
              Voltar ao padrão ({dataCurta(padrao)})
            </Button>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button type="button" disabled={!valido || data === atual || alterar.isPending} onClick={() => void salvar(data)}>
          {alterar.isPending ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}
