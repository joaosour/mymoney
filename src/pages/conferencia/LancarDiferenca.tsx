// Lançar de uma vez os registros que explicam a diferença entre o app e o banco (opcional).
import { useState } from "react"
import { BadgeCheckIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCriarCompra } from "@/lib/api"
import type { ItemConferencia } from "@/lib/conferencia"
import { dataDentroDaFatura, hojeISO } from "@/lib/datas"
import { recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { horaAgora, comHora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

type Linha = { id: string; descricao: string; valor: number | null; positivo: boolean; data: string }

const r2 = (v: number) => Math.round(v * 100) / 100

export function LancarDiferenca({ item, diferenca, onFechar }: { item: ItemConferencia; diferenca: number; onFechar: () => void }) {
  const criarCompra = useCriarCompra()
  const ehConta = item.tipo === "conta"
  const hoje = hojeISO()
  // "positivo" = o que aumenta o número do app: entrada na conta, compra na fatura
  const [linhas, setLinhas] = useState<Linha[]>([
    { id: crypto.randomUUID(), descricao: "", valor: Math.abs(diferenca), positivo: diferenca > 0, data: hoje },
  ])
  const [salvando, setSalvando] = useState(false)
  const somado = r2(linhas.reduce((a, l) => a + (l.valor ?? 0) * (l.positivo ? 1 : -1), 0))
  const falta = r2(diferenca - somado)
  const validas = linhas.filter((l) => l.descricao.trim() && l.valor && l.valor > 0)
  const rotulos = ehConta ? (["Entrada", "Saída"] as const) : (["Compra", "Estorno"] as const)

  const mudar = (id: string, campos: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, ...campos } : l)))

  async function salvar() {
    if (!supabase || validas.length === 0) return
    setSalvando(true)
    try {
      if (item.tipo === "conta") {
        const { error } = await supabase.from("transacoes").insert(
          validas.map((l) =>
            comHora(
              {
                natureza: l.positivo ? "receita" : "despesa",
                descricao: l.descricao.trim(),
                valor: l.valor,
                data: l.data,
                status: l.data > hoje ? "pendente" : "pago",
                conta_id: item.conta.id,
                entidade: item.conta.entidade_padrao ?? "pessoal",
                categoria_id: null,
                etiquetas: [],
              },
              l.data === hoje ? horaAgora() : null,
            ),
          ),
        )
        if (error) throw new Error(error.message)
      } else {
        if (!item.cartao) throw new Error("Cartão não encontrado")
        // Garante que cai nesta fatura, qualquer que seja a data da compra
        const naFatura = dataDentroDaFatura(item.fatura.competencia, item.cartao.dia_fechamento)
        for (const l of validas)
          await criarCompra.mutateAsync({
            cartao: item.cartao,
            descricao: l.descricao.trim(),
            credito: !l.positivo,
            valor: l.valor!,
            data: l.data,
            data_processamento: naFatura,
            categoria_id: null,
            entidade: "pessoal",
            parcelamento: null,
          })
      }
      recarregarTudo()
      toast.success(validas.length > 1 ? `${validas.length} registros lançados` : "Registro lançado", {
        description: Math.abs(falta) < 0.005 ? "A diferença com o banco foi fechada." : `Ainda falta ${formatarMoeda(Math.abs(falta))}.`,
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível lançar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Lançar o que falta?</DialogTitle>
          <DialogDescription>
            O banco está {diferenca > 0 ? "acima" : "abaixo"} do app em <strong>{formatarMoeda(Math.abs(diferenca))}</strong>. Se souber o que
            é, lance aqui (pode dividir em vários). É opcional.
          </DialogDescription>
        </DialogHeader>

        <ul className="grid gap-2">
          {linhas.map((l, k) => (
            <li key={l.id} className="grid gap-1.5 rounded-lg border p-2">
              <div className="flex gap-1.5">
                <Input
                  autoFocus={k === 0}
                  value={l.descricao}
                  onChange={(e) => mudar(l.id, { descricao: e.target.value })}
                  placeholder={ehConta ? "Ex.: Pix, tarifa, rendimento" : "Ex.: compra no mercado"}
                  autoCapitalize="sentences"
                  className="min-w-0 flex-1"
                />
                {linhas.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" aria-label="Tirar linha" onClick={() => setLinhas((ls) => ls.filter((x) => x.id !== l.id))}>
                    <Trash2Icon />
                  </Button>
                )}
              </div>
              <div className="flex gap-1.5">
                <div className="grid shrink-0 grid-cols-2 gap-0.5 rounded-lg border p-0.5">
                  {[true, false].map((p) => (
                    <button
                      key={String(p)}
                      type="button"
                      onClick={() => mudar(l.id, { positivo: p })}
                      className={cn(
                        "rounded-md px-2 text-xs font-medium text-muted-foreground",
                        l.positivo === p && (p === ehConta ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"),
                      )}
                    >
                      {p ? rotulos[0] : rotulos[1]}
                    </button>
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <MoneyInput value={l.valor} onValueChange={(v) => mudar(l.id, { valor: v })} />
                </div>
                <Input type="date" value={l.data} onChange={(e) => mudar(l.id, { data: e.target.value })} className="w-[8.5rem] shrink-0 px-2 text-xs" />
              </div>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              setLinhas((ls) => [
                ...ls,
                { id: crypto.randomUUID(), descricao: "", valor: Math.abs(falta) || null, positivo: falta > 0 || (falta === 0 && diferenca > 0), data: hoje },
              ])
            }
          >
            <PlusIcon /> Mais um
          </Button>
          <span className={cn("text-xs tabular-nums", Math.abs(falta) < 0.005 ? "text-emerald-400" : "text-amber-300")}>
            {Math.abs(falta) < 0.005 ? (
              <span className="flex items-center gap-1">
                <BadgeCheckIcon className="size-3.5" /> Fecha a diferença
              </span>
            ) : (
              `Falta ${formatarMoeda(Math.abs(falta))}`
            )}
          </span>
        </div>

        <DialogFooter className="flex-row flex-wrap">
          <Button type="button" variant="ghost" className="mr-auto" onClick={onFechar}>
            Agora não
          </Button>
          <Button type="button" disabled={validas.length === 0 || salvando} onClick={() => void salvar()}>
            {salvando ? "Lançando..." : `Lançar ${validas.length > 1 ? validas.length : ""}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
