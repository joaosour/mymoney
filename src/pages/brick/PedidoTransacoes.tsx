// Transações de um pedido: liga lançamentos do extrato ou compras do cartão (compra, frete, outros
// custos) e reembolsos do fornecedor, ou cria um lançamento novo já ligado ao pedido.
import { useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { CreditCardIcon, LandmarkIcon, LinkIcon, PlusIcon, Unlink2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TIPOS_NO_PEDIDO, criarTransacaoNoPedido, desligarPagamento, ligarTransacao, usePagamentosBrick, type Pedido, type TipoPagamento } from "@/lib/api-pedidos"
import { useContas } from "@/lib/api-lancamentos"
import { chaveDaCompra, useTransacoesEmpresa, type Compra } from "@/lib/brick-investimentos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { nomeDe } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { EscolherTransacao } from "./EscolherTransacao"

const rotuloDoTipo = (t: TipoPagamento) => TIPOS_NO_PEDIDO.find((x) => x.tipo === t)?.rotulo ?? t

export function TransacoesDoPedido({ pedido }: { pedido: Pedido }) {
  const qc = useQueryClient()
  const pagamentos = usePagamentosBrick()
  const transacoes = useTransacoesEmpresa()
  const [escolhendo, setEscolhendo] = useState<"saida" | "entrada" | null>(null)
  const [escolhida, setEscolhida] = useState<Compra | null>(null)
  const [novo, setNovo] = useState(false)

  const meus = (pagamentos.data ?? []).filter((p) => p.pedido_id === pedido.id)
  const porId = useMemo(() => new Map((transacoes.data ?? []).map((t) => [t.id, t])), [transacoes.data])
  // Compras já ligadas a algum pedido ou aparelho não podem ser ligadas de novo
  const marcas = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of pagamentos.data ?? []) {
      const t = p.transacao_id ? porId.get(p.transacao_id) : undefined
      if (t) m.set(chaveDaCompra(t), p.pedido_id ? `pedido #${p.pedido_id}` : "aparelho")
    }
    return m
  }, [pagamentos.data, porId])
  const temCompra = meus.some((p) => p.tipo === "compra")

  const atualizar = () => Promise.all(["brick", "lancamentos", "extrato", "contas", "historico"].map((k) => qc.invalidateQueries({ queryKey: [k] })))

  async function ligar(c: Compra, tipo: TipoPagamento) {
    try {
      await ligarTransacao({ pedidoId: pedido.id }, tipo, c.principal, c.total)
      await atualizar()
      toast.success(`${rotuloDoTipo(tipo)} ligado ao pedido`, { description: `${nomeDe(c.principal)} · ${formatarMoeda(c.total)}` })
    } catch (e) {
      toast.error("Não foi possível ligar", { description: (e as Error).message })
    }
  }
  async function desligar(id: number) {
    try {
      await desligarPagamento(id)
      await atualizar()
      toast.success("Transação desligada do pedido")
    } catch (e) {
      toast.error("Não foi possível desligar", { description: (e as Error).message })
    }
  }

  return (
    <div className="grid gap-2">
      {meus.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhuma transação ligada. Ligue o pagamento da compra, o frete e os reembolsos do fornecedor.</p>
      ) : (
        <ul className="grid gap-1.5">
          {meus.map((p) => {
            const t = p.transacao_id ? porId.get(p.transacao_id) : undefined
            const entrada = TIPOS_NO_PEDIDO.find((x) => x.tipo === p.tipo)?.entrada
            return (
              <li key={p.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  {t?.cartao_id || p.metodo === "cartao" ? <CreditCardIcon className="size-3.5" /> : <LandmarkIcon className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{t ? nomeDe(t) : "Transação"}</span>
                  <span className="text-muted-foreground">
                    <span className={cn("mr-1.5 rounded-full border px-1.5 py-px text-[10px]", entrada ? "border-emerald-500/40 text-emerald-300" : "border-border")}>{rotuloDoTipo(p.tipo)}</span>
                    {dataCurta(p.data)}
                  </span>
                </span>
                <span className={cn("shrink-0 tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")}>
                  {entrada ? "+" : "−"} {formatarMoeda(p.valor)}
                </span>
                <Button variant="ghost" size="icon-sm" aria-label="Desligar do pedido" title="Desligar do pedido" onClick={() => void desligar(p.id)}>
                  <Unlink2Icon />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" variant="outline" onClick={() => setEscolhendo("saida")}>
          <LinkIcon /> Ligar pagamento
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setEscolhendo("entrada")}>
          <LinkIcon /> Ligar reembolso
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setNovo(true)}>
          <PlusIcon /> Nova transação
        </Button>
      </div>

      <EscolherTransacao
        aberto={!!escolhendo}
        titulo={escolhendo === "entrada" ? "Ligar reembolso" : "Ligar pagamento"}
        descricao={escolhendo === "entrada" ? "Entrada de dinheiro que o fornecedor devolveu." : "Compra no cartão, Pix ou frete pago por você. Parcelada vale pelo total."}
        sentido={escolhendo ?? "saida"}
        marcas={marcas}
        onFechar={() => setEscolhendo(null)}
        onEscolher={(c) => {
          const sentido = escolhendo
          setEscolhendo(null)
          if (marcas.has(c.chave)) return void toast.error("Essa transação já está ligada", { description: marcas.get(c.chave) })
          if (sentido === "entrada") void ligar(c, "devolucao")
          else setEscolhida(c)
        }}
      />

      {/* Tipo da saída escolhida */}
      <Dialog open={!!escolhida} onOpenChange={(o) => !o && setEscolhida(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>O que é esse pagamento?</DialogTitle>
            <DialogDescription>
              {escolhida ? `${nomeDe(escolhida.principal)} · ${formatarMoeda(escolhida.total)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            {TIPOS_NO_PEDIDO.filter((t) => !t.entrada).map((t) => (
              <Button
                key={t.tipo}
                type="button"
                variant={t.tipo === (temCompra ? "frete" : "compra") ? "default" : "outline"}
                className="h-auto justify-start py-2 text-left"
                onClick={() => {
                  const c = escolhida!
                  setEscolhida(null)
                  void ligar(c, t.tipo)
                }}
              >
                <span>
                  <span className="block">{t.rotulo}</span>
                  <span className="block text-xs font-normal opacity-80">{t.ajuda}</span>
                </span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={novo} onOpenChange={(o) => !o && setNovo(false)}>
        <DialogContent className="sm:max-w-sm">{novo && <NovaTransacao pedido={pedido} onFechar={() => setNovo(false)} onCriada={atualizar} />}</DialogContent>
      </Dialog>
    </div>
  )
}

function NovaTransacao({ pedido, onFechar, onCriada }: { pedido: Pedido; onFechar: () => void; onCriada: () => Promise<unknown> }) {
  const contas = useContas()
  const lista = [...(contas.data ?? [])].sort((a, b) => Number(b.entidade_padrao === "empresa") - Number(a.entidade_padrao === "empresa"))
  const [tipo, setTipo] = useState<TipoPagamento>("frete")
  const [valor, setValor] = useState<number | null>(null)
  const [data, setData] = useState(hojeISO())
  const [contaId, setContaId] = useState<string>("")
  const [descricao, setDescricao] = useState("")
  const [salvando, setSalvando] = useState(false)
  const conta = contaId || lista[0]?.id || ""
  const padrao = `${rotuloDoTipo(tipo)} pedido #${pedido.id}${pedido.fornecedor_nome ? ` · ${pedido.fornecedor_nome}` : ""}`
  const entrada = TIPOS_NO_PEDIDO.find((t) => t.tipo === tipo)?.entrada
  const valido = !!valor && valor > 0 && ehDataValida(data) && !!conta

  return (
    <>
      <DialogHeader>
        <DialogTitle>Nova transação no pedido</DialogTitle>
        <DialogDescription>Cria o lançamento na conta (empresa, iPhone) e já liga ao pedido #{pedido.id}.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-1.5">
          {TIPOS_NO_PEDIDO.map((t) => (
            <button
              key={t.tipo}
              type="button"
              onClick={() => setTipo(t.tipo)}
              className={cn("rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground", tipo === t.tipo && "border-solid border-primary bg-primary text-primary-foreground")}
            >
              {t.rotulo} {t.entrada ? "(entrada)" : "(saída)"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="nt-valor">Valor</Label>
            <MoneyInput id="nt-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nt-data">Data</Label>
            <Input id="nt-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label>Conta</Label>
          <Select value={conta} onValueChange={setContaId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Conta" />
            </SelectTrigger>
            <SelectContent>
              {lista.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                  {c.entidade_padrao === "empresa" ? " (empresa)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="nt-desc">Descrição</Label>
          <Input id="nt-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={padrao} />
        </div>
        <p className="text-xs text-muted-foreground">Para compra no cartão, use “Ligar pagamento” com a compra que já está na fatura.</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={!valido || salvando}
          onClick={() => {
            setSalvando(true)
            void criarTransacaoNoPedido(pedido, { tipo, valor: valor!, data, contaId: conta, descricao: descricao.trim() || padrao })
              .then(onCriada)
              .then(() => {
                toast.success(entrada ? "Entrada criada e ligada ao pedido" : "Saída criada e ligada ao pedido")
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível criar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Criar e ligar
        </Button>
      </DialogFooter>
    </>
  )
}
