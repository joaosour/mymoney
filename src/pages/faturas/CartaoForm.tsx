import { useState } from "react"
import { toast } from "sonner"

import { BANCOS, BancoLogo } from "@/components/BancoLogo"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useSalvarCartao, type DadosCartao } from "@/lib/api"
import { useContas } from "@/lib/api-lancamentos"
import type { Cartao } from "@/lib/tipos"

const SEM_CONTA = "__nenhuma__"

/** Formulário de cartão; usado no cadastro, na edição e na importação (pré-preenchido pela fatura). */
export function CartaoForm({
  inicial,
  onSalvo,
  onCancelar,
  textoSalvar = "Salvar cartão",
}: {
  inicial: Partial<DadosCartao>
  onSalvo: (c: Cartao) => void
  onCancelar?: () => void
  textoSalvar?: string
}) {
  const salvar = useSalvarCartao()
  const contas = useContas()
  const [nome, setNome] = useState(inicial.nome ?? "")
  const [banco, setBanco] = useState(inicial.banco ?? "outro")
  const [finalCartao, setFinalCartao] = useState(inicial.final_cartao ?? "")
  const [fechamento, setFechamento] = useState(String(inicial.dia_fechamento ?? ""))
  const [vencimento, setVencimento] = useState(String(inicial.dia_vencimento ?? ""))
  const [limite, setLimite] = useState<number | null>(inicial.limite ?? null)
  // Sem escolha explícita, usa a primeira conta (mesmo que as contas terminem de carregar depois)
  const [contaEscolhida, setContaId] = useState<string | null>(inicial.conta_pagamento_id ?? null)
  const contaId = contaEscolhida ?? contas.data?.[0]?.id ?? SEM_CONTA

  const dia = (v: string) => Number(v) >= 1 && Number(v) <= 31
  const valido =
    nome.trim() !== "" &&
    dia(fechamento) &&
    dia(vencimento) &&
    (finalCartao === "" || /^\d{4}$/.test(finalCartao))

  async function enviar() {
    if (!valido) return
    try {
      const c = await salvar.mutateAsync({
        id: inicial.id,
        nome: nome.trim(),
        banco,
        bandeira: inicial.bandeira ?? null,
        final_cartao: finalCartao || null,
        dia_fechamento: Number(fechamento),
        dia_vencimento: Number(vencimento),
        limite,
        conta_pagamento_id: contaId === SEM_CONTA ? null : contaId,
      })
      toast.success(inicial.id ? "Cartão atualizado" : "Cartão cadastrado")
      onSalvo(c)
    } catch (e) {
      toast.error("Não foi possível salvar o cartão", { description: (e as Error).message })
    }
  }

  return (
    <form
      className="grid min-w-0 grid-cols-1 gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void enviar()
      }}
    >
      <div className="grid grid-cols-[auto_1fr] items-end gap-3">
        <BancoLogo banco={banco} tamanho="lg" />
        <div className="grid gap-2">
          <Label htmlFor="cartao-nome">Nome do cartão</Label>
          <Input id="cartao-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Santander Free" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label>Banco</Label>
          <Select value={banco} onValueChange={setBanco}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BANCOS.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  <BancoLogo banco={b.id} tamanho="sm" /> {b.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cartao-final">Final (opcional)</Label>
          <Input
            id="cartao-final"
            inputMode="numeric"
            maxLength={4}
            placeholder="1234"
            value={finalCartao}
            onChange={(e) => setFinalCartao(e.target.value.replace(/\D/g, ""))}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="cartao-fech">Dia de fechamento</Label>
          <Input id="cartao-fech" type="number" min={1} max={31} value={fechamento} onChange={(e) => setFechamento(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cartao-venc">Dia de vencimento</Label>
          <Input id="cartao-venc" type="number" min={1} max={31} value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        Fechamento = o “melhor dia de compra”: compras a partir desse dia já entram na fatura seguinte.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="cartao-limite">Limite</Label>
          <MoneyInput id="cartao-limite" value={limite} onValueChange={setLimite} placeholder="0,00" />
        </div>
        <div className="grid gap-2">
          <Label>Paga pela conta</Label>
          <Select value={contaId} onValueChange={setContaId}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_CONTA}>Nenhuma</SelectItem>
              {contas.data?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        {onCancelar && (
          <Button type="button" variant="outline" onClick={onCancelar}>
            Cancelar
          </Button>
        )}
        <Button type="submit" disabled={!valido || salvar.isPending}>
          {salvar.isPending ? "Salvando..." : textoSalvar}
        </Button>
      </div>
    </form>
  )
}

export function CartaoDialog({
  cartao,
  open,
  onOpenChange,
  onSalvo,
}: {
  cartao: Cartao | null
  open: boolean
  onOpenChange: (o: boolean) => void
  onSalvo?: (c: Cartao) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94svh] overflow-x-hidden overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{cartao ? "Editar cartão" : "Novo cartão"}</DialogTitle>
          <DialogDescription>Dados usados para calcular em qual fatura cada compra cai.</DialogDescription>
        </DialogHeader>
        {open && (
          <CartaoForm
            key={cartao?.id ?? "novo"}
            inicial={cartao ?? { dia_fechamento: undefined, dia_vencimento: undefined }}
            onCancelar={() => onOpenChange(false)}
            onSalvo={(c) => {
              onSalvo?.(c)
              onOpenChange(false)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
