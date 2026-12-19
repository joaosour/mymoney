// Prejuízos: registrar, listar e excluir. Usado no pedido (defeito na compra), no aparelho vendido
// (ressarcimento ao cliente) e no painel. Entram como redução do lucro na data em que aconteceram.
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NOMES_PREJUIZO, excluirPrejuizo, salvarPrejuizo, usePrejuizos, type Prejuizo, type TipoPrejuizo } from "@/lib/api-prejuizos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

type Props = {
  onFechar: () => void
  pedidoId?: number
  produtoId?: number
  tipoInicial?: TipoPrejuizo
  titulo?: string
  /** Prejuízo já registrado: abre para editar ou excluir */
  editar?: Prejuizo
}

export function PrejuizoDialog({ aberto, ...props }: Props & { aberto: boolean }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && props.onFechar()}>
      <DialogContent className="sm:max-w-sm">{aberto && <Form {...props} />}</DialogContent>
    </Dialog>
  )
}

function Form({ onFechar, pedidoId, produtoId, tipoInicial, titulo, editar }: Props) {
  const qc = useQueryClient()
  const [tipo, setTipo] = useState<TipoPrejuizo>(editar?.tipo ?? tipoInicial ?? (produtoId && !pedidoId ? "venda_ressarcimento" : "compra_defeito"))
  const [valor, setValor] = useState<number | null>(editar?.valor ?? null)
  const [data, setData] = useState(editar?.data.slice(0, 10) ?? hojeISO())
  const [motivo, setMotivo] = useState(editar?.motivo ?? "")
  const [salvando, setSalvando] = useState(false)
  const motivos = [!valor || valor <= 0 ? "informe o valor do prejuízo" : null, !ehDataValida(data) ? "data inválida" : null]
  return (
    <>
      <DialogHeader>
        <DialogTitle>{editar ? `Prejuízo${titulo ? ` · ${titulo}` : ""}` : (titulo ?? "Registrar prejuízo")}</DialogTitle>
        <DialogDescription>Reduz o lucro e a meta do mês em que aconteceu. Registre só o que você não vai recuperar.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          {(Object.keys(NOMES_PREJUIZO) as TipoPrejuizo[]).map((t) => (
            <button key={t} type="button" onClick={() => setTipo(t)} className={cn("rounded-lg border border-dashed p-2 text-left text-xs text-muted-foreground", tipo === t && "border-solid border-primary bg-primary text-primary-foreground")}>
              <span className="block font-medium">{NOMES_PREJUIZO[t].rotulo}</span>
              <span className="block opacity-80">{NOMES_PREJUIZO[t].ajuda}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="pj-valor">Valor perdido</Label>
            <MoneyInput id="pj-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pj-data">Data</Label>
            <Input id="pj-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="O que aconteceu (opcional)" />
      </div>
      <DialogFooter>
        {editar && (
          <Button
            variant="ghost"
            className="text-destructive"
            disabled={salvando}
            onClick={async () => {
              if (!(await perguntar({ titulo: "Excluir este prejuízo?", descricao: `${formatarMoeda(editar.valor)} voltam para o lucro de ${dataCurta(editar.data)}.`, sim: "Excluir", nao: "Cancelar" }))) return
              setSalvando(true)
              try {
                await excluirPrejuizo(editar.id)
                await qc.invalidateQueries({ queryKey: ["brick"] })
                toast.success("Prejuízo excluído")
                onFechar()
              } catch (e) {
                toast.error("Não foi possível excluir", { description: (e as Error).message })
                setSalvando(false)
              }
            }}
          >
            <Trash2Icon /> Excluir
          </Button>
        )}
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void salvarPrejuizo({ ...(editar ? { id: editar.id } : {}), produto_id: editar ? editar.produto_id : (produtoId ?? null), pedido_id: editar ? editar.pedido_id : (pedidoId ?? null), tipo, valor: valor!, data, motivo: motivo.trim() || null })
              .then(() => qc.invalidateQueries({ queryKey: ["brick"] }))
              .then(() => {
                toast.success(editar ? "Prejuízo atualizado" : "Prejuízo registrado", { description: formatarMoeda(valor!) })
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível registrar", { description: /brick_prejuizos|schema cache/.test(e.message) ? "Falta rodar a migração 20261204000300 no Supabase" : e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          {editar ? "Salvar" : "Registrar"}
        </Button>
      </DialogFooter>
    </>
  )
}

export function PrejuizosDoPedido({ pedidoId }: { pedidoId: number }) {
  const qc = useQueryClient()
  const prejuizos = usePrejuizos()
  const [novo, setNovo] = useState(false)
  const meus = (prejuizos.data ?? []).filter((p) => p.pedido_id === pedidoId)
  return (
    <div className="grid gap-1.5 text-xs">
      {meus.map((p) => (
        <div key={p.id} className="flex items-center gap-2 rounded-lg bg-red-600/10 px-2.5 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block">{NOMES_PREJUIZO[p.tipo].rotulo}</span>
            <span className="text-muted-foreground">
              {dataCurta(p.data)}
              {p.motivo ? ` · ${p.motivo}` : ""}
            </span>
          </span>
          <span className="tabular-nums text-red-300">− {formatarMoeda(p.valor)}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Excluir prejuízo"
            onClick={async () => {
              if (!(await perguntar({ titulo: "Excluir este prejuízo?", sim: "Excluir", nao: "Cancelar" }))) return
              void excluirPrejuizo(p.id).then(() => qc.invalidateQueries({ queryKey: ["brick"] }))
            }}
          >
            <Trash2Icon />
          </Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" className="justify-self-start" onClick={() => setNovo(true)}>
        <PlusIcon /> Registrar prejuízo
      </Button>
      <PrejuizoDialog aberto={novo} onFechar={() => setNovo(false)} pedidoId={pedidoId} tipoInicial="compra_defeito" />
    </div>
  )
}
