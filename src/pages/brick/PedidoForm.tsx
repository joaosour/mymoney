// Cadastro e edição de um pedido de fornecedor: dados do pedido, aparelhos pedidos (com devolução e
// ligação ao estoque), transações ligadas e o resultado financeiro.
import { useMemo, useState, type ReactNode } from "react"
import { CalculatorIcon, PackagePlusIcon, PlusIcon, RefreshCwIcon, SmartphoneIcon, Trash2Icon, Undo2Icon, LinkIcon, Unlink2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe, NomeTransacao } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { CampoTextoLongo } from "@/components/CampoTextoLongo"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { STATUS_BRICK, useInvalidarBrick, useProdutosBrick, type StatusBrick } from "@/lib/api-brick"
import {
  STATUS_PEDIDO,
  cadastrarProdutoDoItem,
  desfazerDevolucaoDoItem,
  temReembolsoLigado,
  devolverItem,
  excluirPedido,
  ligarProdutoAoItem,
  ligarTransacaoAoItem,
  ligarTransacaoAosItens,
  passarCustosParaEstoque,
  ratearCustos,
  totaisDoRateio,
  trocaChegou,
  sugerirLigacoes,
  nomeDoItem,
  resumoDoPedido,
  salvarPedido,
  usePagamentosBrick,
  usePedidos,
  type Pedido,
  type PedidoItem,
  type StatusPedido,
} from "@/lib/api-pedidos"
import { useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { usePrejuizos } from "@/lib/api-prejuizos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { EscolherProdutos } from "./EscolherProdutos"
import { EscolherTransacao } from "./EscolherTransacao"
import { LigarItensATransacao, type CompraEscolhida } from "./LigarItensATransacao"
import { PrejuizosDoPedido } from "./PrejuizoDialog"
import { TransacoesDoPedido } from "./PedidoTransacoes"
import { Linha, ResumoFinanceiro } from "./ResumoPedido"

type ItemForm = { chave: string; id?: number; /** Aparelho já cadastrado, incluído neste pedido */ produto_id?: number; modelo: string; giga: string; cor: string; bateria: string; custo_bruto: number | null; preco: number | null }
type Form = {
  fornecedor_nome: string
  fornecedor_contato: string
  data_pedido: string
  data_envio: string
  data_entrega_prevista: string
  data_entrega_real: string
  status: StatusPedido
  codigo_rastreio: string
  frete_valor: number | null
  juros_tipo: "percentual" | "valor"
  juros_valor: number | null
  juros_aplicado_sobre: Pedido["juros_aplicado_sobre"]
  observacao: string
  itens: ItemForm[]
}

let contador = 0
const novaChave = () => `novo-${++contador}`
const itemVazio = (): ItemForm => ({ chave: novaChave(), modelo: "iPhone ", giga: "", cor: "", bateria: "", custo_bruto: null, preco: null })

const vazio = (): Form => ({
  fornecedor_nome: "",
  fornecedor_contato: "",
  data_pedido: hojeISO(),
  data_envio: "",
  data_entrega_prevista: "",
  data_entrega_real: "",
  status: "pendente",
  codigo_rastreio: "",
  frete_valor: null,
  juros_tipo: "percentual",
  juros_valor: null,
  juros_aplicado_sobre: "total",
  observacao: "",
  itens: [itemVazio()],
})

const doPedido = (p: Pedido): Form => ({
  fornecedor_nome: p.fornecedor_nome ?? "",
  fornecedor_contato: p.fornecedor_contato ?? "",
  data_pedido: p.data_pedido,
  data_envio: p.data_envio ?? "",
  data_entrega_prevista: p.data_entrega_prevista ?? "",
  data_entrega_real: p.data_entrega_real ?? "",
  status: p.status,
  codigo_rastreio: p.codigo_rastreio ?? "",
  frete_valor: p.frete_valor || null,
  juros_tipo: p.juros_tipo,
  juros_valor: p.juros_valor || null,
  juros_aplicado_sobre: p.juros_aplicado_sobre,
  observacao: p.observacao ?? "",
  itens: p.itens.map((i) => ({
    chave: `item-${i.id}`,
    id: i.id,
    modelo: i.modelo,
    giga: i.giga ?? "",
    cor: i.cor ?? "",
    bateria: i.bateria_percentual ? String(i.bateria_percentual) : "",
    custo_bruto: i.custo_bruto,
    preco: i.preco_venda_previsto || null,
  })),
})

export function PedidoDialog({ aberto, pedidoId, onFechar, onCriado }: { aberto: boolean; pedidoId: number | null; onFechar: () => void; onCriado: (id: number) => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        {aberto && <FormPedido key={pedidoId ?? "novo"} pedidoId={pedidoId} onFechar={onFechar} onCriado={onCriado} />}
      </DialogContent>
    </Dialog>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3">
      <p className="-mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{titulo}</p>
      {children}
    </section>
  )
}

function FormPedido({ pedidoId, onFechar, onCriado }: { pedidoId: number | null; onFechar: () => void; onCriado: (id: number) => void }) {
  const invalidar = useInvalidarBrick()
  const pedidos = usePedidos()
  const produtos = useProdutosBrick()
  const pagamentos = usePagamentosBrick()
  const pedido = pedidoId ? (pedidos.data?.find((p) => p.id === pedidoId) ?? null) : null
  const [form, setForm] = useState<Form>(() => (pedido ? doPedido(pedido) : vazio()))
  const [original] = useState(() => JSON.stringify(pedido ? doPedido(pedido) : vazio()))
  const [salvando, setSalvando] = useState(false)
  const [devolvendo, setDevolvendo] = useState<PedidoItem | null>(null)
  const [ligando, setLigando] = useState<PedidoItem | null>(null)
  const [incluindo, setIncluindo] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const sujo = JSON.stringify(form) !== original

  const produtoPorId = useMemo(() => new Map((produtos.data ?? []).map((p) => [p.id, p])), [produtos.data])
  const prejuizos = usePrejuizos()
  const resumo = useMemo(() => (pedido ? resumoDoPedido(pedido, pagamentos.data ?? [], produtoPorId, prejuizos.data ?? []) : null), [pedido, pagamentos.data, produtoPorId, prejuizos.data])
  const linhaDe = (id?: number) => resumo?.linhas.find((l) => l.item.id === id)
  const jaLigados = useMemo(() => new Set((pedidos.data ?? []).flatMap((p) => p.itens.map((i) => i.produto_id)).filter((x): x is number => x != null)), [pedidos.data])
  const livres = (produtos.data ?? []).filter((p) => !jaLigados.has(p.id))
  // Para incluir no pedido: qualquer aparelho cadastrado (vendido e devolvido também) que não está em outro pedido nem já nesta lista
  const paraIncluir = livres.filter((p) => !form.itens.some((i) => i.produto_id === p.id))

  // Custo detalhado, ao vivo: frete e juros rateados em cada aparelho
  const rateio = useMemo(() => {
    const itens = form.itens.map((i) => ({ modelo: i.modelo, giga: i.giga, cor: i.cor, bateria_percentual: null, custo_bruto: i.custo_bruto ?? 0, preco_venda_previsto: i.preco ?? 0 }))
    const partes = ratearCustos({ frete_valor: form.frete_valor ?? 0, juros_tipo: form.juros_tipo, juros_valor: form.juros_valor ?? 0, juros_aplicado_sobre: form.juros_aplicado_sobre }, itens)
    return { partes, ...totaisDoRateio(partes.map((p, k) => ({ ...p, custo_bruto: itens[k].custo_bruto }))) }
  }, [form.itens, form.frete_valor, form.juros_tipo, form.juros_valor, form.juros_aplicado_sobre])
  const sugestoes = useMemo(() => (pedido ? sugerirLigacoes(pedido, produtos.data ?? [], jaLigados) : []), [pedido, produtos.data, jaLigados])

  const bruto = form.itens.reduce((a, i) => a + (i.custo_bruto ?? 0), 0)
  // Frete informado no pedido que ainda não tem transação ligada (não impede salvar)
  const freteALigar = Math.round((rateio.frete - (resumo?.pagoFrete ?? 0)) * 100) / 100
  const motivosSalvar = [
    !form.fornecedor_nome.trim() && "informe o nome do fornecedor",
    !ehDataValida(form.data_pedido) && "data do pedido inválida",
    form.itens.length === 0 && "inclua ao menos um aparelho",
    form.itens.some((i) => !i.modelo.trim()) && "todo aparelho precisa de modelo",
    form.itens.some((i) => !(i.custo_bruto != null && i.custo_bruto > 0)) && "todo aparelho precisa de custo",
  ]
  const transacoesEmpresa = useTransacoesEmpresa()
  const transacaoPorId = useMemo(() => new Map((transacoesEmpresa.data ?? []).map((t) => [t.id, t])), [transacoesEmpresa.data])
  const [transacaoDoItem, setTransacaoDoItem] = useState<PedidoItem | null>(null)
  // Transação escolhida: falta dizer quais aparelhos ela pagou (com a conferência do total)
  const [conferindo, setConferindo] = useState<{ compra: CompraEscolhida; itemId: number } | null>(null)

  const setItem = (chave: string, c: Partial<ItemForm>) => setForm((f) => ({ ...f, itens: f.itens.map((i) => (i.chave === chave ? { ...i, ...c } : i)) }))

  function mudarStatus(s: StatusPedido) {
    setForm((f) => ({ ...f, status: s, data_entrega_real: s === "recebido" && !f.data_entrega_real ? hojeISO() : f.data_entrega_real }))
  }

  async function salvar() {
    setSalvando(true)
    try {
      const id = await salvarPedido(
        pedidoId,
        {
          data_pedido: form.data_pedido,
          data_envio: form.data_envio || null,
          data_entrega_prevista: form.data_entrega_prevista || null,
          data_entrega_real: form.data_entrega_real || null,
          fornecedor_nome: form.fornecedor_nome.trim(),
          fornecedor_contato: form.fornecedor_contato.trim() || null,
          frete_valor: form.frete_valor ?? 0,
          juros_tipo: form.juros_tipo,
          juros_valor: form.juros_valor ?? 0,
          juros_aplicado_sobre: form.juros_aplicado_sobre,
          status: form.status,
          observacao: form.observacao.trim() || null,
          codigo_rastreio: form.codigo_rastreio.trim() || null,
        },
        form.itens.map((i) => ({
          id: i.id,
          produto_id: i.produto_id,
          modelo: i.modelo,
          giga: i.giga,
          cor: i.cor,
          bateria_percentual: i.bateria ? Number(i.bateria) || null : null,
          custo_bruto: i.custo_bruto ?? 0,
          preco_venda_previsto: i.preco ?? 0,
        })),
      )
      await invalidar()
      if (pedidoId) {
        toast.success("Pedido atualizado")
        onFechar()
      } else {
        toast.success("Pedido cadastrado", { description: (form.frete_valor ?? 0) > 0 ? "Ligue a transação da compra. O frete fica previsto: ligue quando o fornecedor cobrar." : "Agora ligue as transações pagas (compra, frete)." })
        onCriado(id)
      }
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  async function sair() {
    if (sujo && !(await perguntar({ titulo: "Descartar alterações?", descricao: "O que você preencheu não foi salvo.", sim: "Descartar", nao: "Continuar editando" }))) return
    onFechar()
  }

  async function excluir() {
    if (!pedido) return
    const ok = await perguntar({
      titulo: `Excluir o pedido #${pedido.id}?`,
      descricao: "Some o pedido e os aparelhos pedidos. As transações e os aparelhos do estoque continuam, só deixam de estar ligados.",
      sim: "Excluir",
      nao: "Cancelar",
    })
    if (!ok) return
    try {
      await excluirPedido(pedido.id)
      await invalidar()
      toast.success("Pedido excluído")
      onFechar()
    } catch (e) {
      toast.error("Não foi possível excluir", { description: (e as Error).message })
    }
  }

  async function acao(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn()
      await invalidar()
      toast.success(ok)
    } catch (e) {
      toast.error("Não foi possível concluir", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{pedido ? `Pedido #${pedido.id}` : "Novo pedido de fornecedor"}</DialogTitle>
        <DialogDescription>{pedido ? "Edite o pedido, devolva aparelhos e ligue as transações." : "Cadastre o pedido; depois ligue as transações pagas."}</DialogDescription>
      </DialogHeader>

      <div className="grid min-w-0 gap-4">
        <Secao titulo="Fornecedor">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="pd-forn">Nome *</Label>
              <Input id="pd-forn" value={form.fornecedor_nome} onChange={(e) => set("fornecedor_nome", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pd-cont">Contato</Label>
              <Input id="pd-cont" value={form.fornecedor_contato} onChange={(e) => set("fornecedor_contato", e.target.value)} />
            </div>
          </div>
        </Secao>

        <Secao titulo="Pedido">
          <div className="flex flex-wrap gap-1">
            {(Object.keys(STATUS_PEDIDO) as StatusPedido[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => mudarStatus(s)}
                className={cn("rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground", form.status === s && "border-solid border-primary bg-primary text-primary-foreground")}
              >
                {STATUS_PEDIDO[s].rotulo}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="pd-data">Data do pedido *</Label>
              <Input id="pd-data" type="date" value={form.data_pedido} onChange={(e) => set("data_pedido", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pd-envio">Enviado em</Label>
              <Input id="pd-envio" type="date" value={form.data_envio} onChange={(e) => set("data_envio", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pd-prev">Entrega prevista</Label>
              <Input id="pd-prev" type="date" value={form.data_entrega_prevista} onChange={(e) => set("data_entrega_prevista", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pd-real">Entregue em</Label>
              <Input id="pd-real" type="date" value={form.data_entrega_real} onChange={(e) => set("data_entrega_real", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pd-rastreio">Código de rastreio</Label>
            <Input id="pd-rastreio" value={form.codigo_rastreio} onChange={(e) => set("codigo_rastreio", e.target.value)} />
          </div>
        </Secao>

        <Secao titulo="Frete e juros previstos">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="pd-frete">Frete</Label>
              <MoneyInput id="pd-frete" value={form.frete_valor} onValueChange={(v) => set("frete_valor", v)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pd-juros">Juros ({form.juros_tipo === "percentual" ? "%" : "R$"})</Label>
              <div className="flex gap-1.5">
                {form.juros_tipo === "percentual" ? (
                  <Input id="pd-juros" inputMode="decimal" value={form.juros_valor ?? ""} onChange={(e) => set("juros_valor", e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) || 0)} />
                ) : (
                  <MoneyInput id="pd-juros" value={form.juros_valor} onValueChange={(v) => set("juros_valor", v)} />
                )}
                <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={() => set("juros_tipo", form.juros_tipo === "percentual" ? "valor" : "percentual")}>
                  {form.juros_tipo === "percentual" ? "%" : "R$"}
                </Button>
              </div>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Juros calculados sobre</Label>
            <Select value={form.juros_aplicado_sobre} onValueChange={(v) => set("juros_aplicado_sobre", v as Form["juros_aplicado_sobre"])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="total">Aparelhos + frete</SelectItem>
                <SelectItem value="itens">Só aparelhos</SelectItem>
                <SelectItem value="frete">Só frete</SelectItem>
                <SelectItem value="nenhum">Sem juros</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="text-[11px] text-muted-foreground">Frete e juros são rateados entre os aparelhos para o custo previsto de cada um. O que vale de verdade são as transações ligadas abaixo.</p>
        </Secao>

        <Secao titulo={`Aparelhos do pedido (${form.itens.length})`}>
          {sugestoes.length > 0 && (
            <div className="grid gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 p-2.5 text-xs text-sky-100">
              <p>
                {sugestoes.length} aparelho(s) do estoque parecem ser deste pedido (mesmo custo, bateria e modelo):
              </p>
              <ul className="grid gap-0.5 text-sky-200/90">
                {sugestoes.map((s) => (
                  <li key={s.item.id}>
                    {nomeDoItem(s.item)} → {s.produto.produto}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 justify-self-start"
                onClick={() =>
                  void acao(async () => {
                    for (const s of sugestoes) await ligarProdutoAoItem(s.item.id, s.produto.id)
                  }, "Aparelhos ligados ao pedido")
                }
              >
                <LinkIcon /> Ligar automaticamente
              </Button>
            </div>
          )}
          <ul className="grid gap-2">
            {form.itens.map((i) => {
              const l = linhaDe(i.id)
              const persistido = pedido?.itens.find((x) => x.id === i.id)
              return (
                <li key={i.chave} className="grid gap-2 rounded-lg border bg-background/50 p-2.5">
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <Input aria-label="Modelo" value={i.modelo} onChange={(e) => setItem(i.chave, { modelo: e.target.value })} placeholder="Modelo (iPhone 13)" />
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Remover aparelho do pedido" disabled={!!l?.produto} title={l?.produto ? "Já está no estoque: desligue antes" : "Remover"} onClick={() => setForm((f) => ({ ...f, itens: f.itens.filter((x) => x.chave !== i.chave) }))}>
                      <Trash2Icon />
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Input aria-label="Memória" value={i.giga} onChange={(e) => setItem(i.chave, { giga: e.target.value })} placeholder="128GB" />
                    <Input aria-label="Cor" value={i.cor} onChange={(e) => setItem(i.chave, { cor: e.target.value })} placeholder="Cor" />
                    <Input aria-label="Bateria" inputMode="numeric" value={i.bateria} onChange={(e) => setItem(i.chave, { bateria: e.target.value.replace(/\D/g, "").slice(0, 3) })} placeholder="Bateria %" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="grid gap-1">
                      <Label className="text-[11px] text-muted-foreground">Custo (bruto) *</Label>
                      <MoneyInput aria-label="Custo bruto" value={i.custo_bruto} onValueChange={(v) => setItem(i.chave, { custo_bruto: v })} />
                    </div>
                    <div className="grid gap-1">
                      <Label className="text-[11px] text-muted-foreground">Preço de venda previsto</Label>
                      <MoneyInput aria-label="Preço previsto" value={i.preco} onValueChange={(v) => setItem(i.chave, { preco: v })} />
                    </div>
                  </div>
                  {rateio.partes[form.itens.indexOf(i)] && (i.custo_bruto ?? 0) > 0 && (
                    <CustoDoItem bruto={i.custo_bruto ?? 0} parte={rateio.partes[form.itens.indexOf(i)]} comLucro={(i.preco ?? 0) > 0} />
                  )}
                  {!persistido && i.produto_id && produtoPorId.get(i.produto_id) && (
                    <p className="flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground">
                      <SmartphoneIcon className="size-3.5" /> Já cadastrado: {produtoPorId.get(i.produto_id)!.produto}
                      <span className={cn("rounded-full border px-1.5 py-px text-[10px] font-medium", STATUS_BRICK[produtoPorId.get(i.produto_id)!.status as StatusBrick]?.classe)}>
                        {STATUS_BRICK[produtoPorId.get(i.produto_id)!.status as StatusBrick]?.rotulo ?? produtoPorId.get(i.produto_id)!.status}
                      </span>
                    </p>
                  )}
                  {persistido && l && (
                    <div className="grid gap-1.5 border-t pt-2 text-xs">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <SeloSituacao situacao={l.situacao} />
                        {l.produto && <span className="min-w-0 break-words text-muted-foreground">aparelho ligado: {l.produto.produto}</span>}
                        {persistido.devolvido_em && (
                          <span className={persistido.devolucao_tipo === "troca" ? "text-amber-300" : "text-red-300"}>
                            {persistido.devolucao_tipo === "troca" ? "em troca desde" : "devolvido em"} {persistido.devolvido_em.split("-").reverse().join("/")}
                            {persistido.troca_prevista ? ` · chega ${persistido.troca_prevista.split("-").reverse().join("/")}` : ""}
                            {persistido.devolucao_motivo ? ` · ${persistido.devolucao_motivo}` : ""}
                          </span>
                        )}
                      </p>
                      <div className="flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5">
                        <span className="min-w-0 flex-1">
                          {persistido.compra_transacao_id && transacaoPorId.get(persistido.compra_transacao_id) ? (
                            <>
                              <NomeTransacao t={transacaoPorId.get(persistido.compra_transacao_id)!} />
                              <span className="text-muted-foreground">
                                {dataCurta(transacaoPorId.get(persistido.compra_transacao_id)!.data)} · valor da transação (com juros)
                              </span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Sem transação ligada a este aparelho</span>
                          )}
                        </span>
                        <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setTransacaoDoItem(persistido)}>
                          <LinkIcon /> {persistido.compra_transacao_id ? "Trocar" : "Ligar transação"}
                        </Button>
                        {persistido.compra_transacao_id && (
                          <Button type="button" size="icon-sm" variant="ghost" aria-label="Desligar transação do aparelho" onClick={() => void acao(() => ligarTransacaoAoItem(pedido!, persistido, null), "Transação desligada do aparelho")}>
                            <Unlink2Icon />
                          </Button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {!l.produto && l.situacao !== "devolvido" && l.situacao !== "troca" && (
                          <>
                            <Button type="button" size="sm" variant="outline" className="h-7" disabled={sujo} title={sujo ? "Salve antes" : undefined} onClick={() => void acao(() => cadastrarProdutoDoItem(pedido!, persistido), "Aparelho cadastrado no estoque")}>
                              <PackagePlusIcon /> Cadastrar no estoque
                            </Button>
                          </>
                        )}
                        {!l.produto && (
                          <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setLigando(persistido)}>
                            <LinkIcon /> Ligar a um aparelho
                          </Button>
                        )}
                        {sujo && !l.produto && l.situacao !== "devolvido" && l.situacao !== "troca" && <span className="w-full text-[11px] text-amber-300">“Cadastrar no estoque” só libera depois de salvar as alterações do formulário.</span>}
                        {l.produto && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7"
                            onClick={async () => {
                              const ok = await perguntar({
                                titulo: "Desvincular o aparelho deste item?",
                                descricao: `“${l.produto!.produto ?? "Aparelho"}” sai do pedido #${pedido!.id} e continua cadastrado como está (custos, venda e devolução não mudam). Depois dá para ligar outro aparelho a este item.`,
                                sim: "Desvincular",
                                nao: "Cancelar",
                              })
                              if (ok) await acao(() => ligarProdutoAoItem(persistido.id, null), "Aparelho desvinculado do pedido")
                            }}
                          >
                            <Unlink2Icon /> Desvincular aparelho
                          </Button>
                        )}
                        {(l.situacao === "estoque" || l.situacao === "sem_produto") && (
                          <Button type="button" size="sm" variant="ghost" className="h-7 text-amber-300" onClick={() => setDevolvendo(persistido)}>
                            <Undo2Icon /> Devolver / trocar
                          </Button>
                        )}
                        {l.situacao === "troca" && (
                          <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => void acao(() => trocaChegou(persistido, l.produto), "Aparelho da troca chegou: voltou ao estoque")}>
                            Troca chegou
                          </Button>
                        )}
                        {(l.situacao === "devolvido" || l.situacao === "troca") && (
                          <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => (temReembolsoLigado(persistido.id, pagamentos.data ?? []) ? toast.error("Este aparelho já foi reembolsado", { description: "Desligue antes o reembolso em “Transações do pedido”." }) : void acao(() => desfazerDevolucaoDoItem(persistido, l.produto), "Devolução desfeita"))}>
                            Desfazer devolução
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setForm((f) => ({ ...f, itens: [...f.itens, itemVazio()] }))}>
              <PlusIcon /> Aparelho novo
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={paraIncluir.length === 0} onClick={() => setIncluindo(true)}>
              <SmartphoneIcon /> Já cadastrados
            </Button>
            <span className="ml-auto text-xs text-muted-foreground">Total bruto {formatarMoeda(bruto)}</span>
          </div>
          <p className="text-[11px] text-muted-foreground">“Já cadastrados” inclui aparelhos que já estão no app, mesmo vendidos ou devolvidos. Confira o custo: aqui vai só o valor do aparelho, sem frete nem juros.</p>
        </Secao>

        <Secao titulo="Custo detalhado do pedido">
          <div className="grid gap-1 text-xs">
            <Linha rotulo={`Aparelhos (${form.itens.length})`} valor={rateio.bruto} />
            <Linha rotulo="Frete" valor={rateio.frete} nota={form.itens.length > 1 && rateio.frete > 0 ? `${formatarMoeda(rateio.partes[0].frete_diluido)} por aparelho` : undefined} />
            <Linha rotulo="Juros" valor={rateio.juros} nota={form.juros_tipo === "valor" && rateio.juros > 0 ? "repartido conforme o valor de cada aparelho" : undefined} />
            <Linha rotulo="Total do pedido" valor={rateio.total} classe="font-medium text-foreground" />
            {resumo && resumo.pago > 0 && (
              <>
                <hr className="my-0.5" />
                <Linha rotulo="Transações ligadas" valor={resumo.pago} nota="compra + frete + outros custos" />
                {Math.abs(resumo.pago - rateio.total) < 0.05 ? (
                  <p className="text-emerald-400">Bate com o total do pedido.</p>
                ) : freteALigar > 0.05 && Math.abs(resumo.pago + freteALigar - rateio.total) < 0.05 ? (
                  <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-amber-200">
                    Falta só ligar o frete: <strong className="tabular-nums">{formatarMoeda(freteALigar)}</strong> previsto. O pedido fica salvo assim; ligue a transação do frete em “Transações do pedido” quando o fornecedor cobrar.
                  </p>
                ) : (
                  <div className="grid gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-amber-200">
                    <p>
                      {resumo.pago > rateio.total ? "Faltam" : "Sobram"} <strong className="tabular-nums">{formatarMoeda(Math.abs(resumo.pago - rateio.total))}</strong> para o pedido bater com as transações.
                    </p>
                    {resumo.pago - rateio.bruto - rateio.frete >= 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 justify-self-start"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            juros_tipo: "valor",
                            juros_valor: Math.round((resumo.pago - rateio.bruto - rateio.frete) * 100) / 100,
                            juros_aplicado_sobre: f.juros_aplicado_sobre === "nenhum" || f.juros_aplicado_sobre === "frete" ? "itens" : f.juros_aplicado_sobre,
                          }))
                        }
                      >
                        <CalculatorIcon /> Usar a diferença como juros ({formatarMoeda(resumo.pago - rateio.bruto - rateio.frete)})
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          {pedido && pedido.itens.some((i) => i.produto_id) && (
            <div className="grid gap-1 border-t pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="justify-self-start"
                disabled={sujo}
                onClick={async () => {
                  const ok = await perguntar({
                    titulo: "Passar o custo para os aparelhos?",
                    descricao: "Cada aparelho ligado a este pedido (mesmo vendido ou devolvido) fica com custo = valor do aparelho e custo adicional = frete + juros rateados. O lucro dos vendidos é refeito.",
                    sim: "Atualizar custos",
                    nao: "Cancelar",
                  })
                  if (!ok) return
                  try {
                    const qtd = await passarCustosParaEstoque(pedido, produtoPorId)
                    await invalidar()
                    toast.success(qtd ? `Custo atualizado em ${qtd} aparelho(s)` : "Os aparelhos já estavam com este custo")
                  } catch (e) {
                    toast.error("Não foi possível atualizar", { description: (e as Error).message })
                  }
                }}
              >
                <RefreshCwIcon /> Passar custos para os aparelhos
              </Button>
              <p className="text-[11px] text-muted-foreground">{sujo ? "Salve as alterações antes." : "Leva o custo com frete e juros para o cadastro de cada aparelho ligado."}</p>
            </div>
          )}
        </Secao>

        {pedido ? (
          <>
            <Secao titulo="Transações do pedido">
              <TransacoesDoPedido pedido={pedido} />
            </Secao>
            {resumo && (
              <Secao titulo="Resultado do pedido">
                <ResumoFinanceiro r={resumo} />
                <PrejuizosDoPedido pedidoId={pedido.id} />
              </Secao>
            )}
          </>
        ) : (
          <p className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">Depois de salvar você liga as transações (compra, frete, reembolso) e acompanha o resultado do pedido. O frete pode ficar só com o valor previsto: a transação dele você liga quando o fornecedor cobrar.</p>
        )}

        <Secao titulo="Observação">
          <CampoTextoLongo aria-label="Observação" value={form.observacao} onChange={(e) => set("observacao", e.target.value)} />
        </Secao>
      </div>
      <DialogFooter className="flex-row flex-wrap items-center">
        {pedido && (
          <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={() => void excluir()}>
            <Trash2Icon /> Excluir
          </Button>
        )}
        <Button variant="outline" onClick={() => void sair()}>
          {pedido ? "Fechar" : "Cancelar"}
        </Button>
        {pedido && !sujo ? (
          // Nada para gravar (ligar transações já salva na hora): só fecha, sem barrar
          <Button onClick={onFechar}>Concluir</Button>
        ) : (
          <Button disabled={salvando} onClickCapture={barrarSe(motivosSalvar)} onClick={() => void salvar()}>
            {salvando ? "Salvando..." : pedido ? "Salvar alterações" : "Cadastrar pedido"}
          </Button>
        )}
      </DialogFooter>

      <DevolverItemDialog
        key={devolvendo?.id ?? "nenhum"}
        item={devolvendo}
        onFechar={() => setDevolvendo(null)}
        onConfirmar={async (d) => {
          const item = devolvendo!
          setDevolvendo(null)
          await acao(() => devolverItem(item, item.produto_id ? produtoPorId.get(item.produto_id) : undefined, d), d.tipo === "troca" ? "Aparelho em troca" : "Aparelho devolvido ao fornecedor")
        }}
      />
      <EscolherTransacao
        aberto={!!transacaoDoItem}
        titulo="Transação deste aparelho"
        descricao={transacaoDoItem ? `Qual transação pagou “${nomeDoItem(transacaoDoItem)}”? (Parcelada vale pelo total.)` : undefined}
        sentido="saida"
        onFechar={() => setTransacaoDoItem(null)}
        onEscolher={(c) => {
          const item = transacaoDoItem!
          setTransacaoDoItem(null)
          setConferindo({ compra: c, itemId: item.id })
        }}
      />
      {pedido && (
        <LigarItensATransacao
          pedido={pedido}
          compra={conferindo?.compra ?? null}
          itemInicial={conferindo?.itemId ?? null}
          onFechar={() => setConferindo(null)}
          onConfirmar={(ids) => {
            const c = conferindo!.compra
            setConferindo(null)
            void acao(() => ligarTransacaoAosItens(pedido, ids, c), ids.length === 1 ? "Transação ligada ao aparelho" : `Transação ligada a ${ids.length} aparelhos`)
          }}
        />
      )}
      <EscolherProdutos
        aberto={incluindo}
        titulo="Aparelhos já cadastrados"
        descricao="Marque os aparelhos que vieram neste pedido. Vale qualquer status: em estoque, vendido, devolvido."
        rotuloConfirmar="Incluir no pedido"
        produtos={paraIncluir}
        onFechar={() => setIncluindo(false)}
        onConfirmar={(ids) => {
          setIncluindo(false)
          const novos = ids
            .map((id) => produtoPorId.get(id))
            .filter((p) => !!p)
            .map((p): ItemForm => ({ chave: novaChave(), produto_id: p.id, modelo: p.produto ?? "", giga: "", cor: "", bateria: "", custo_bruto: p.custo ?? p.custo_total ?? null, preco: p.preco_venda_final ?? p.preco_venda ?? null }))
          // Tira a linha em branco que vem no pedido novo
          setForm((f) => ({ ...f, itens: [...f.itens.filter((i) => i.id || i.produto_id || i.modelo.trim().toLowerCase() !== "iphone" || i.custo_bruto), ...novos] }))
        }}
      />
      <EscolherProdutos
        aberto={!!ligando}
        unico
        titulo="Ligar a um aparelho do estoque"
        descricao={ligando ? `Qual aparelho do estoque é “${nomeDoItem(ligando)}”?` : ""}
        produtos={livres}
        onFechar={() => setLigando(null)}
        onConfirmar={async (ids) => {
          const item = ligando!
          setLigando(null)
          await acao(() => ligarProdutoAoItem(item.id, ids[0]), "Aparelho ligado ao pedido")
        }}
      />
    </>
  )
}

/** A conta de um aparelho: o que vai na transação da compra (aparelho + juros) e o custo final (com o frete) */
function CustoDoItem({ bruto, parte, comLucro }: { bruto: number; parte: { frete_diluido: number; juros_diluido: number; custo_final: number; lucro_previsto: number }; comLucro: boolean }) {
  const semFrete = Math.round((bruto + parte.juros_diluido) * 100) / 100
  return (
    <div className="grid gap-0.5 rounded-md bg-muted/40 px-2 py-1.5 text-[11px] tabular-nums">
      <p className="flex justify-between gap-2">
        <span className="text-muted-foreground">
          Na compra: aparelho {formatarMoeda(bruto)} + juros {formatarMoeda(parte.juros_diluido)}
        </span>
        <span className="shrink-0 font-medium">{formatarMoeda(semFrete)}</span>
      </p>
      <p className="flex justify-between gap-2">
        <span className="text-muted-foreground">Custo final: + frete {formatarMoeda(parte.frete_diluido)}</span>
        <strong className="shrink-0">{formatarMoeda(parte.custo_final)}</strong>
      </p>
      {comLucro && (
        <p className="flex justify-between gap-2 text-muted-foreground">
          <span>Lucro previsto</span>
          <span className="shrink-0">{formatarMoeda(parte.lucro_previsto)}</span>
        </p>
      )}
    </div>
  )
}

export function SeloSituacao({ situacao }: { situacao: "devolvido" | "troca" | "vendido" | "estoque" | "sem_produto" }) {
  const mapa = {
    devolvido: ["Devolvido", "border-red-500/50 bg-red-600/15 text-red-300"],
    troca: ["Em troca", "border-amber-400/50 bg-amber-400/15 text-amber-300"],
    vendido: ["Vendido", "border-green-500/50 bg-green-500/15 text-green-300"],
    estoque: ["Em estoque", "border-blue-500/50 bg-blue-600/15 text-blue-300"],
    sem_produto: ["Sem aparelho ligado", "border-border bg-muted text-muted-foreground"],
  } as const
  const [rotulo, classe] = mapa[situacao]
  return <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", classe)}>{rotulo}</span>
}

type DadosDevolucao = { data: string; motivo: string; tipo: "reembolso" | "troca"; trocaPrevista: string | null }

function DevolverItemDialog({ item, onFechar, onConfirmar }: { item: PedidoItem | null; onFechar: () => void; onConfirmar: (d: DadosDevolucao) => Promise<void> }) {
  const [data, setData] = useState(hojeISO())
  const [motivo, setMotivo] = useState("")
  const [tipo, setTipo] = useState<"reembolso" | "troca">("reembolso")
  const [prevista, setPrevista] = useState("")
  const motivos = [!ehDataValida(data) ? "data da devolução inválida" : null, !motivo.trim() ? "informe o motivo" : null, tipo === "troca" && prevista && !ehDataValida(prevista) ? "data prevista inválida" : null]
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Devolver ao fornecedor</DialogTitle>
          <DialogDescription>{item ? nomeDoItem(item) : ""}. Se o aparelho já estiver no estoque, ele sai de lá.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["reembolso", "Reembolso", "o fornecedor devolve o dinheiro"],
                ["troca", "Troca", "o fornecedor manda outro"],
              ] as const
            ).map(([v, r, a]) => (
              <button key={v} type="button" onClick={() => setTipo(v)} className={cn("rounded-lg border border-dashed p-2 text-left text-xs text-muted-foreground", tipo === v && "border-solid border-primary bg-primary text-primary-foreground")}>
                <span className="block font-medium">{r}</span>
                <span className="block opacity-80">{a}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="dv-data">Data da devolução</Label>
              <Input id="dv-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
            {tipo === "troca" && (
              <div className="grid gap-1.5">
                <Label htmlFor="dv-prev">Chega em (previsto)</Label>
                <Input id="dv-prev" type="date" value={prevista} onChange={(e) => setPrevista(e.target.value)} />
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dv-motivo">Motivo *</Label>
            <Input id="dv-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: defeito, não era o modelo pedido" />
          </div>
          <p className="text-xs text-muted-foreground">
            {tipo === "reembolso" ? "Depois, ligue o reembolso do fornecedor em “Transações do pedido”: o app calcula o prejuízo." : "Em troca, a compra continua a pagar. O app mostra se o saldo ou o estoque cobrem o valor até o novo chegar."}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClickCapture={barrarSe(motivos)} onClick={() => void onConfirmar({ data, motivo: motivo.trim(), tipo, trocaPrevista: tipo === "troca" && prevista ? prevista : null })}>
            {tipo === "troca" ? "Marcar em troca" : "Devolver"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
