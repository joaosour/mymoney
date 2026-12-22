// Transações de um pedido: liga lançamentos do extrato ou compras do cartão (compra, frete, outros
// custos) e reembolsos do fornecedor, várias de uma vez, ou cria um lançamento novo já ligado ao pedido.
// O valor mostrado é o da transação (o que aparece na fatura/extrato, já com juros).
import { useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CreditCardIcon, LandmarkIcon, LinkIcon, PlusIcon, TriangleAlertIcon, TruckIcon, Unlink2Icon } from "lucide-react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe, NomeTransacao } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TIPOS_NO_PEDIDO, criarTransacaoNoPedido, desligarPagamento, ligarTransacao, nomeDoItem, totaisDoRateio, usePagamentosBrick, type Pedido, type TipoPagamento } from "@/lib/api-pedidos"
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
  const [escolhendo, setEscolhendo] = useState<"saida" | "entrada" | "frete" | null>(null)
  const [tipando, setTipando] = useState<Compra[] | null>(null)
  const [tipos, setTipos] = useState<Record<string, TipoPagamento>>({})
  const [novo, setNovo] = useState(false)
  const [ligando, setLigando] = useState(false)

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
  // Conferência: a compra (aparelhos + juros) e o frete do pedido contra as transações ligadas de cada tipo
  const custos = totaisDoRateio(pedido.itens)
  const soma = (tipo: TipoPagamento) => Math.round(meus.filter((p) => p.tipo === tipo).reduce((a, p) => a + p.valor, 0) * 100) / 100
  const conferencia = [
    { rotulo: "Compra (aparelhos + juros)", pedido: Math.round((custos.bruto + custos.juros) * 100) / 100, ligado: soma("compra"), tem: temCompra },
    { rotulo: "Frete", pedido: custos.frete, ligado: soma("frete"), tem: meus.some((p) => p.tipo === "frete") },
  ].filter((c) => c.pedido > 0 || c.tem)

  const atualizar = () => Promise.all(["brick", "lancamentos", "extrato", "contas", "historico"].map((k) => qc.invalidateQueries({ queryKey: [k] })))

  async function ligarTodas(lista: { c: Compra; tipo: TipoPagamento }[]) {
    setLigando(true)
    try {
      for (const { c, tipo } of lista) await ligarTransacao({ pedidoId: pedido.id }, tipo, c.principal, c.total)
      await atualizar()
      toast.success(lista.length === 1 ? `${rotuloDoTipo(lista[0].tipo)} ligado ao pedido` : `${lista.length} transações ligadas ao pedido`, {
        description: lista.map((x) => `${nomeDe(x.c.principal)} · ${formatarMoeda(x.c.total)}`).join("\n"),
      })
      setTipando(null)
    } catch (e) {
      await atualizar()
      toast.error("Não foi possível ligar tudo", { description: (e as Error).message })
    } finally {
      setLigando(false)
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
            const itens = p.tipo === "compra" && p.transacao_id ? pedido.itens.filter((i) => i.compra_transacao_id === p.transacao_id) : []
            const bruto = itens.reduce((a, i) => a + i.custo_bruto, 0)
            const juros = itens.length ? Math.max(0, Math.round((p.valor - bruto) * 100) / 100) : 0
            return (
              <li key={p.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  {t?.cartao_id || p.metodo === "cartao" ? <CreditCardIcon className="size-3.5" /> : <LandmarkIcon className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  {t ? <NomeTransacao t={t} /> : <span className="block truncate">Transação</span>}
                  <span className="text-muted-foreground">
                    <span className={cn("mr-1.5 rounded-full border px-1.5 py-px text-[10px]", entrada ? "border-emerald-500/40 text-emerald-300" : "border-border")}>{rotuloDoTipo(p.tipo)}</span>
                    {dataCurta(p.data)}
                    {!!p.itens?.length && ` · ${p.itens.length} aparelho(s): ${p.itens.map((x) => pedido.itens.find((i) => i.id === x.item_id)).filter((i) => !!i).map(nomeDoItem).join(", ")}`}
                    {itens.length > 0 && ` · ${itens.length} aparelho(s), bruto ${formatarMoeda(bruto)}${juros > 0.5 ? ` + juros ${formatarMoeda(juros)}` : ""}`}
                  </span>
                </span>
                <span className={cn("shrink-0 tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")} title="Valor como aparece no extrato ou na fatura (já com juros)">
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
      {conferencia.length > 0 && (
        <div className="grid gap-1.5 rounded-lg border p-2.5 text-xs">
          <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Conferência com o pedido</p>
          {conferencia.map((c) => {
            const dif = Math.round((c.ligado - c.pedido) * 100) / 100
            const bate = c.tem && Math.abs(dif) <= 0.05
            return (
              <div key={c.rotulo} className="grid gap-0.5">
                <p className="flex justify-between gap-2">
                  <span>{c.rotulo}</span>
                  <span className="shrink-0 tabular-nums">
                    pedido {formatarMoeda(c.pedido)} · ligado {formatarMoeda(c.ligado)}
                  </span>
                </p>
                <p className={cn("flex items-start gap-1.5", bate ? "text-emerald-400" : "text-amber-300")}>
                  {bate ? <CheckIcon className="mt-px size-3.5 shrink-0" /> : <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />}
                  {bate ? "Bate" : !c.tem ? "Nenhuma transação ligada" : dif > 0 ? `Transações ${formatarMoeda(dif)} acima do pedido` : `Faltam ${formatarMoeda(-dif)} em transações`}
                </p>
              </div>
            )
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" variant="outline" onClick={() => setEscolhendo("saida")}>
          <LinkIcon /> Ligar pagamentos
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setEscolhendo("frete")}>
          <TruckIcon /> Ligar frete
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setEscolhendo("entrada")}>
          <LinkIcon /> Ligar reembolsos
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setNovo(true)}>
          <PlusIcon /> Nova transação
        </Button>
      </div>

      <EscolherTransacao
        aberto={!!escolhendo}
        multiplo
        titulo={escolhendo === "entrada" ? "Ligar reembolsos" : escolhendo === "frete" ? "Ligar a transação do frete" : "Ligar pagamentos"}
        descricao={
          escolhendo === "entrada"
            ? "Entradas de dinheiro que o fornecedor devolveu."
            : escolhendo === "frete"
              ? `O frete que você pagou neste pedido${custos.frete > 0 ? ` (${formatarMoeda(custos.frete)} no pedido)` : ""}.`
              : "Compra no cartão, Pix ou frete pago por você. Parcelada vale pelo total."
        }
        sentido={escolhendo === "entrada" ? "entrada" : "saida"}
        marcas={marcas}
        onFechar={() => setEscolhendo(null)}
        onEscolherVarios={async (cs) => {
          const sentido = escolhendo
          setEscolhendo(null)
          if (sentido === "entrada") return ligarTodas(cs.map((c) => ({ c, tipo: "devolucao" as const })))
          if (sentido === "frete") return ligarTodas(cs.map((c) => ({ c, tipo: "frete" as const })))
          // Padrão: a primeira é a compra (se o pedido ainda não tem), as demais são frete
          setTipos(Object.fromEntries(cs.map((c, k) => [c.chave, !temCompra && k === 0 ? "compra" : "frete"])) as Record<string, TipoPagamento>)
          setTipando(cs)
        }}
      />

      <Dialog open={!!tipando} onOpenChange={(o) => !o && setTipando(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>O que é cada pagamento?</DialogTitle>
            <DialogDescription>Escolha o tipo de cada transação antes de ligar.</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2">
            {tipando?.map((c) => (
              <li key={c.chave} className="grid gap-1.5 rounded-lg border p-2.5">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <NomeTransacao t={c.principal} />
                  <span className="shrink-0 tabular-nums">{formatarMoeda(c.total)}</span>
                </span>
                <Select value={tipos[c.chave]} onValueChange={(v) => setTipos((o) => ({ ...o, [c.chave]: v as TipoPagamento }))}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_NO_PEDIDO.filter((x) => !x.entrada).map((x) => (
                      <SelectItem key={x.tipo} value={x.tipo}>
                        {x.rotulo}: {x.ajuda}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTipando(null)}>
              Cancelar
            </Button>
            <Button disabled={ligando} onClick={() => void ligarTodas((tipando ?? []).map((c) => ({ c, tipo: tipos[c.chave] ?? "compra" })))}>
              {ligando ? "Ligando..." : `Ligar ${tipando?.length ?? ""}`}
            </Button>
          </DialogFooter>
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
  const [hora, setHora] = useState("")
  const [contaId, setContaId] = useState<string>("")
  const [descricao, setDescricao] = useState("")
  const [salvando, setSalvando] = useState(false)
  const conta = contaId || lista[0]?.id || ""
  const padrao = `${rotuloDoTipo(tipo)} pedido #${pedido.id}${pedido.fornecedor_nome ? ` · ${pedido.fornecedor_nome}` : ""}`
  const entrada = TIPOS_NO_PEDIDO.find((t) => t.tipo === tipo)?.entrada
  const motivos = [!valor || valor <= 0 ? "informe o valor" : null, !ehDataValida(data) ? "data inválida" : null, !horaAceita(hora) ? "hora inválida" : null, !conta ? "escolha a conta" : null]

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
        <LinhaHora id="nt-hora" value={hora} onChange={setHora} data={data} />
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
        <p className="text-xs text-muted-foreground">Para compra no cartão, use “Ligar pagamentos” com a compra que já está na fatura.</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void criarTransacaoNoPedido(pedido, { tipo, valor: valor!, data, hora: horaDoForm(hora, data), contaId: conta, descricao: descricao.trim() || padrao })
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
