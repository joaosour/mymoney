// Registrar o repasse do Pessoal × Empresa como transferência prevista entre os dois bancos.
// Antes de gravar mostra uma revisão (de onde, para onde, valor, data e por quê) e só grava
// quando você confirma. Depois dá para desfazer pelo aviso.
import { useState } from "react"
import { ArrowDownIcon, ArrowLeftRightIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { dataLonga } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { ETIQUETA_REPASSE, type Uso } from "@/lib/pessoalEmpresa"
import { supabase } from "@/lib/supabase"
import type { Conta } from "@/lib/tipos"

export type PedidoRepasse = { de: Uso; valor: number; data: string; motivos: string[] }

function Banco({ conta, rotulo }: { conta: Conta; rotulo: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2">
      <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="size-8 rounded-full" />
      <span className="min-w-0">
        <span className="block text-[11px] text-muted-foreground">{rotulo}</span>
        <span className="block truncate text-sm font-medium">{conta.nome}</span>
      </span>
    </div>
  )
}

export function RegistrarRepasse({ pedido, bancos, onFechar }: { pedido: PedidoRepasse; bancos: Record<Uso, Conta>; onFechar: () => void }) {
  const origem = bancos[pedido.de]
  const destino = bancos[pedido.de === "empresa" ? "pessoal" : "empresa"]
  const [valorTexto, setValorTexto] = useState(pedido.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  const valor = Math.round(Number(valorTexto.replace(/\./g, "").replace(",", ".")) * 100) / 100
  const valido = Number.isFinite(valor) && valor > 0
  const [salvando, setSalvando] = useState(false)
  const motivos = [...new Set(pedido.motivos)]

  async function confirmar() {
    if (!supabase || !valido) return
    setSalvando(true)
    try {
      const marco = await marcoSeguro()
      const vinculo = crypto.randomUUID()
      const descricao = `Repasse ${pedido.de === "empresa" ? "da empresa" : "pessoal"}: ${origem.nome} → ${destino.nome}`
      const base = {
        valor,
        data: pedido.data,
        status: "pendente",
        entidade: pedido.de,
        etiquetas: [ETIQUETA_REPASSE],
        descricao,
        vinculo_id: vinculo,
      }
      const { error } = await supabase.from("transacoes").insert([
        { ...base, natureza: "transferencia_saida", conta_id: origem.id },
        { ...base, natureza: "transferencia_entrada", conta_id: destino.id },
      ])
      if (error) throw new Error(error.message)
      await recarregarTudo()
      avisarComDesfazer("Repasse registrado", marco, `${formatarMoeda(valor)} de ${origem.nome} para ${destino.nome} em ${dataLonga(pedido.data)} (previsto)`)
      onFechar()
    } catch (e) {
      toast.error("Não foi possível registrar o repasse", { description: (e as Error).message })
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !salvando && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRightIcon className="size-4 text-sky-300" /> Revisar repasse
          </DialogTitle>
          <DialogDescription>Confira antes de registrar. Vai virar uma transferência prevista entre os dois bancos.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-1.5">
          <Banco conta={origem} rotulo={`Sai de (${pedido.de === "empresa" ? "empresa" : "pessoal"})`} />
          <div className="flex justify-center text-muted-foreground">
            <ArrowDownIcon className="size-4" />
          </div>
          <Banco conta={destino} rotulo="Entra em" />
        </div>

        <dl className="grid gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Valor</dt>
            <dd>
              <Input inputMode="decimal" className="h-8 w-32 text-right tabular-nums" value={valorTexto} onChange={(e) => setValorTexto(e.target.value)} aria-label="Valor do repasse" />
            </dd>
          </div>
          {valido && Math.abs(valor - pedido.valor) > 0.005 && (
            <p className="text-right text-[11px] text-amber-300">Calculado: {formatarMoeda(pedido.valor)}. O que faltar continua como repasse sugerido.</p>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Data</dt>
            <dd className="text-right">{dataLonga(pedido.data)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Situação</dt>
            <dd className="text-right text-xs">Prevista (confirme no extrato quando fizer)</dd>
          </div>
          {motivos.length > 0 && (
            <div className="grid gap-1 border-t pt-2">
              <dt className="text-muted-foreground">Por quê</dt>
              <dd className="text-xs break-words">
                Parte {pedido.de === "empresa" ? "da empresa" : "pessoal"} paga pelo {destino.nome}: {motivos.join(", ")}
              </dd>
            </div>
          )}
        </dl>

        <DialogFooter>
          <Button variant="outline" disabled={salvando} onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!valido || salvando} onClick={() => void confirmar()}>
            <CheckIcon /> {salvando ? "Registrando…" : "Confirmar e registrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
