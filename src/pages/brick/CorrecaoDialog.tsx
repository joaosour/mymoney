// Lançar a correção do uso pessoal: transferência de uma conta sua para a conta da empresa.
import { useState } from "react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { barrarSe } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useInvalidarTudo } from "@/lib/api-brick"
import { useContas } from "@/lib/api-lancamentos"
import type { Compra } from "@/lib/brick-investimentos"
import { ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"

export function CorrecaoDialog({
  compras,
  onFechar,
  onFeito,
  lancar,
}: {
  compras: Compra[] | null
  onFechar: () => void
  onFeito: () => void
  lancar: (ids: string[], total: number, p: { contaOrigemId: string; contaEmpresaId: string; data: string; hora?: string | null }) => Promise<void>
}) {
  return (
    <Dialog open={!!compras} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{compras && <Form compras={compras} onFechar={onFechar} onFeito={onFeito} lancar={lancar} />}</DialogContent>
    </Dialog>
  )
}

function Form({ compras, onFechar, onFeito, lancar }: { compras: Compra[]; onFechar: () => void; onFeito: () => void; lancar: (ids: string[], total: number, p: { contaOrigemId: string; contaEmpresaId: string; data: string; hora?: string | null }) => Promise<void> }) {
  const invalidar = useInvalidarTudo()
  const contas = useContas()
  const todas = contas.data ?? []
  const empresa = todas.filter((c) => c.entidade_padrao === "empresa")
  const pessoais = todas.filter((c) => c.entidade_padrao !== "empresa")
  const [origem, setOrigem] = useState("")
  const [destino, setDestino] = useState("")
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [salvando, setSalvando] = useState(false)
  const total = Math.round(compras.reduce((a, c) => a + c.total, 0) * 100) / 100
  const de = origem || pessoais[0]?.id || todas[0]?.id || ""
  const para = destino || empresa[0]?.id || todas[0]?.id || ""
  const motivos = [!de ? "escolha a conta de origem" : null, !para ? "escolha a conta da empresa" : null, de && de === para ? "origem e destino precisam ser contas diferentes" : null, !ehDataValida(data) ? "data inválida" : null, !horaAceita(hora) ? "hora inválida" : null]

  const Escolha = ({ rotulo, valor, onChange, lista }: { rotulo: string; valor: string; onChange: (v: string) => void; lista: typeof todas }) => (
    <div className="grid gap-1.5">
      <Label>{rotulo}</Label>
      <Select value={valor} onValueChange={onChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Conta" />
        </SelectTrigger>
        <SelectContent>
          {lista.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Lançar correção · {formatarMoeda(total)}</DialogTitle>
        <DialogDescription>Cria uma transferência da sua conta para a conta da empresa ({compras.length} saída(s)). As saídas ficam como “corrigidas”.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <Escolha rotulo="Sai da conta (sua)" valor={de} onChange={setOrigem} lista={todas} />
        <Escolha rotulo="Entra na conta (empresa)" valor={para} onChange={setDestino} lista={todas} />
        <div className="grid gap-1.5">
          <Label htmlFor="co-data">Data</Label>
          <Input id="co-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <LinhaHora id="co-hora" value={hora} onChange={setHora} data={data} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void lancar(compras.flatMap((c) => c.parcelas.map((x) => x.id)), total, { contaOrigemId: de, contaEmpresaId: para, data, hora: horaDoForm(hora, data) })
              .then(() => invalidar())
              .then(() => {
                toast.success("Correção lançada", { description: `${formatarMoeda(total)} da sua conta para a empresa` })
                onFeito()
              })
              .catch((e: Error) => toast.error("Não foi possível lançar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Lançar
        </Button>
      </DialogFooter>
    </>
  )
}
