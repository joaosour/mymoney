// Devolução do cliente (vendi, deu defeito, ele devolveu) e os aparelhos em manutenção.
// - DevolucaoClienteDialog: o valor da venda vira crédito; sai como outro aparelho do estoque
//   (troca) e/ou dinheiro devolvido. A venda é desfeita e o aparelho vai para manutenção.
// - Manutencao: aparelhos parados esperando conserto (lançar conserto, pronto para vender) e o
//   histórico das devoluções de clientes.
import { useMemo, useState } from "react"
import { CheckIcon, WrenchIcon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { abrirTransacaoDaVenda } from "@/components/VendaGlobal"
import { emEstoque, useInvalidarTudo, useProdutosBrick, type ProdutoBrick, type ProdutoCompleto } from "@/lib/api-brick"
import { contasDaDevolucao, prontoParaVender, registrarConserto, registrarDevolucaoCliente, SQL_DEVOLUCAO_CLIENTE, useDevolucoesCliente } from "@/lib/api-devolucao-cliente"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const n = (v: unknown) => (v == null ? 0 : Number(v))
const sinal = (v: number) => (v > 0.005 ? `+${formatarMoeda(v)}` : formatarMoeda(v))
const SEM_TROCA = "__sem__"

export function DevolucaoClienteDialog({ produto, onFechar }: { produto: ProdutoCompleto | null; onFechar: () => void }) {
  return (
    <Dialog open={!!produto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        {produto && <FormDevolucao key={produto.id} produto={produto} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function FormDevolucao({ produto, onFechar }: { produto: ProdutoCompleto; onFechar: () => void }) {
  const produtos = useProdutosBrick()
  const invalidar = useInvalidarTudo()
  const [data, setData] = useState(hojeISO())
  const [credito, setCredito] = useState<number | null>(n(produto.preco_venda_final) || null)
  const [motivo, setMotivo] = useState("")
  const [trocaId, setTrocaId] = useState<string>(SEM_TROCA)
  const [trocaValor, setTrocaValor] = useState<number | null>(null)
  const [destino, setDestino] = useState<"em_manutencao" | "disponivel">("em_manutencao")
  const [lancar, setLancar] = useState(true)
  const [salvando, setSalvando] = useState(false)

  const estoque = useMemo(
    () => (produtos.data ?? []).filter((p) => emEstoque(p.status) && p.id !== produto.id).sort((a, b) => (a.produto ?? "").localeCompare(b.produto ?? "", "pt-BR", { numeric: true })),
    [produtos.data, produto.id],
  )
  const trocaProduto = trocaId === SEM_TROCA ? null : (estoque.find((p) => String(p.id) === trocaId) ?? null)
  const troca = trocaProduto ? { produto: trocaProduto as ProdutoBrick, valor: n(trocaValor) } : null
  const c = contasDaDevolucao(produto, n(credito), troca)
  const nome = produto.produto ?? "aparelho"

  const motivos = [
    !(credito && credito > 0) && "informe o crédito do cliente",
    !ehDataValida(data) && "data inválida",
    trocaProduto && !(trocaValor && trocaValor > 0) && "informe por quanto o aparelho da troca sai",
  ]

  async function salvar() {
    setSalvando(true)
    try {
      const r = await registrarDevolucaoCliente({ produto, data, credito: n(credito), motivo, troca, destino })
      await invalidar()
      toast.success("Devolução registrada", {
        description: `${nome} ${destino === "em_manutencao" ? "foi para manutenção" : "voltou para o estoque"}${troca ? ` · ${troca.produto.produto} vendido na troca` : ""}`,
        duration: 10000,
        action: {
          label: "Desfazer",
          onClick: () =>
            void r
              .desfazer()
              .then(() => invalidar())
              .then(() => toast.success("Devolução desfeita"))
              .catch((e: Error) => toast.error("Não foi possível desfazer", { description: e.message })),
        },
      })
      onFechar()
      // O dinheiro devolvido sai da conta: abre a transação já preenchida (despesa da empresa)
      if (lancar && r.dinheiro > 0.005) setTimeout(() => abrirTransacaoDaVenda({ produto, valor: r.dinheiro, data, tipo: "devolucao" }), 250)
    } catch (e) {
      toast.error("Não foi possível registrar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Cliente devolveu</DialogTitle>
        <DialogDescription>
          {nome}
          {produto.comprador ? ` · ${produto.comprador}` : ""} · vendido por {formatarMoeda(n(produto.preco_venda_final))}
          {produto.data_venda ? ` em ${dataCurta(produto.data_venda.slice(0, 10))}` : ""}. A venda é desfeita e o valor vira crédito do cliente.
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="dc-credito" className="text-xs">
              Crédito do cliente
            </Label>
            <MoneyInput id="dc-credito" value={credito} onValueChange={setCredito} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dc-data" className="text-xs">
              Data
            </Label>
            <Input id="dc-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="dc-motivo" className="text-xs">
            Defeito / motivo
          </Label>
          <Input id="dc-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: Face ID parou, tela piscando…" />
        </div>

        <section className="grid min-w-0 gap-2 rounded-xl border bg-muted/30 p-3">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">O cliente leva outro aparelho?</p>
          <Select
            value={trocaId}
            onValueChange={(v) => {
              setTrocaId(v)
              const p = estoque.find((x) => String(x.id) === v)
              setTrocaValor(p ? n(p.preco_venda) || null : null)
            }}
          >
            <SelectTrigger className="w-full min-w-0" aria-label="Aparelho dado na troca">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_TROCA}>Não: devolvo tudo em dinheiro</SelectItem>
              {estoque.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.produto ?? `#${p.id}`} · custo {formatarMoeda(n(p.custo_total))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {trocaProduto && (
            <div className="grid gap-1.5">
              <Label htmlFor="dc-troca-valor" className="text-xs">
                Sai por (abate do crédito)
              </Label>
              <MoneyInput id="dc-troca-valor" value={trocaValor} onValueChange={setTrocaValor} />
              <span className={cn("text-[11px]", c.lucroTroca >= 0 ? "text-emerald-300" : "text-rose-300")}>
                Lucro nele: {sinal(c.lucroTroca)} (custo {formatarMoeda(n(trocaProduto.custo_total))})
              </span>
            </div>
          )}
        </section>

        <dl className="grid gap-1.5 rounded-xl bg-black/20 px-3 py-2.5 text-sm ring-1 ring-white/5">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">Crédito do cliente</dt>
            <dd className="tabular-nums">{formatarMoeda(n(credito))}</dd>
          </div>
          {troca && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="min-w-0 text-muted-foreground">− {troca.produto.produto}</dt>
              <dd className="shrink-0 tabular-nums">{formatarMoeda(troca.valor)}</dd>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-white/10 pt-2 font-semibold">
            <dt>{c.dinheiro >= 0 ? "Devolvo em dinheiro" : "O cliente paga a diferença"}</dt>
            <dd className="tabular-nums">{formatarMoeda(Math.abs(c.dinheiro))}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <dt className="text-muted-foreground">Lucro da venda desfeita (sai das contas)</dt>
            <dd className={cn("tabular-nums", c.lucroDesfeito > 0 ? "text-rose-300" : "text-muted-foreground")}>{formatarMoeda(-c.lucroDesfeito)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <dt className="text-muted-foreground">{nome} parado (custo)</dt>
            <dd className="tabular-nums text-orange-300">{formatarMoeda(c.custoParado)}</dd>
          </div>
        </dl>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ["em_manutencao", "Vai para manutenção", "Fica parado até consertar"],
              ["disponivel", "Volta para o estoque", "Sem conserto, vender de novo"],
            ] as const
          ).map(([v, rotulo, ajuda]) => (
            <button
              key={v}
              type="button"
              onClick={() => setDestino(v)}
              className={cn("rounded-lg border border-dashed p-2 text-left text-xs text-muted-foreground", destino === v && "border-solid border-primary bg-primary text-primary-foreground")}
            >
              <span className="block font-medium">{rotulo}</span>
              <span className="block opacity-80">{ajuda}</span>
            </button>
          ))}
        </div>

        {c.dinheiro > 0.005 && (
          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">
              Lançar a devolução do dinheiro no extrato
              <span className="block text-[11px] text-muted-foreground">Abre a transação de {formatarMoeda(c.dinheiro)} já preenchida para conferir</span>
            </span>
            <Switch checked={lancar} onCheckedChange={setLancar} />
          </label>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando} onClickCapture={barrarSe(motivos)} onClick={() => void salvar()}>
          Registrar devolução
        </Button>
      </DialogFooter>
    </>
  )
}

// ---------------------------------------------------------------------------
// Manutenção

export function Manutencao({ produtos, onAbrirProduto }: { produtos: ProdutoCompleto[]; onAbrirProduto?: (p: ProdutoCompleto) => void }) {
  const lista = produtos.filter((p) => p.status === "em_manutencao")
  const devs = useDevolucoesCliente()
  const [conserto, setConserto] = useState<ProdutoCompleto | null>(null)
  const [pronto, setPronto] = useState<ProdutoCompleto | null>(null)
  const porId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])
  const total = lista.reduce((a, p) => a + (n(p.custo_total) || n(p.custo)), 0)
  const historico = devs.data ?? []
  if (lista.length === 0 && historico.length === 0 && devs.data !== null) return null
  return (
    <>
      <Card className="min-w-0 gap-2 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs text-muted-foreground">Com defeito / em manutenção</p>
          <p className="text-lg font-semibold tabular-nums text-orange-300">
            {formatarMoeda(total)} <span className="text-xs font-normal text-muted-foreground">· {lista.length} aparelho{lista.length === 1 ? "" : "s"}</span>
          </p>
        </div>
        {devs.data === null && <p className="text-[11px] text-amber-300">Rode a migração {SQL_DEVOLUCAO_CLIENTE} no Supabase para registrar devoluções de clientes.</p>}
        {lista.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum aparelho parado em manutenção.</p>
        ) : (
          <ul className="grid gap-2">
            {lista.map((p) => {
              const custoTotal = n(p.custo_total) || n(p.custo)
              const preco = n(p.preco_venda)
              return (
                <li key={p.id} className="grid gap-1.5 rounded-lg border border-orange-500/25 bg-orange-500/[0.05] px-3 py-2.5">
                  <button type="button" className="flex min-w-0 items-start gap-2 text-left" onClick={() => onAbrirProduto?.(p)}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-snug font-medium break-words">{p.produto}</span>
                      <span className="block text-[11px] leading-snug text-muted-foreground">
                        {p.devolvido_em ? `Voltou ${dataCurta(p.devolvido_em.slice(0, 10))}` : "Em manutenção"}
                        {p.devolucao_motivo ? ` · ${p.devolucao_motivo}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold tabular-nums">{formatarMoeda(custoTotal)}</span>
                      <span className="block text-[10px] text-muted-foreground tabular-nums">
                        compra {formatarMoeda(n(p.custo))}
                        {n(p.custo_adicional) ? ` + ${formatarMoeda(n(p.custo_adicional))}` : ""}
                      </span>
                    </span>
                  </button>
                  {p.desc_adicional && <p className="text-[11px] break-words text-muted-foreground">{p.desc_adicional}</p>}
                  {preco > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      Vendendo por {formatarMoeda(preco)}: lucro <span className={cn("tabular-nums", preco - custoTotal >= 0 ? "text-emerald-300" : "text-rose-300")}>{sinal(preco - custoTotal)}</span>
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setConserto(p)}>
                      <WrenchIcon /> Lançar conserto
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setPronto(p)}>
                      <CheckIcon /> Pronto para vender
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {historico.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Devoluções de clientes ({historico.length})</summary>
            <ul className="mt-1.5 grid gap-1">
              {historico.map((d) => {
                const voltou = d.produto_id ? porId.get(d.produto_id) : null
                const trocado = d.troca_produto_id ? porId.get(d.troca_produto_id) : null
                return (
                  <li key={d.id} className="rounded-md bg-muted/40 px-2.5 py-1.5">
                    <span className="block">
                      {dataCurta(d.data)} · {voltou?.produto ?? "aparelho"}
                      {d.venda_anterior?.comprador ? ` · ${d.venda_anterior.comprador}` : ""}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      Crédito {formatarMoeda(d.credito)}
                      {trocado ? ` = ${trocado.produto} (${formatarMoeda(n(d.troca_valor))})` : ""}
                      {d.dinheiro > 0.005 ? ` ${trocado ? "+" : "="} ${formatarMoeda(d.dinheiro)} em dinheiro` : ""}
                      {d.motivo ? ` · ${d.motivo}` : ""}
                    </span>
                  </li>
                )
              })}
            </ul>
          </details>
        )}
      </Card>
      <ConsertoDialog produto={conserto} onFechar={() => setConserto(null)} />
      <ProntoDialog produto={pronto} onFechar={() => setPronto(null)} />
    </>
  )
}

function ConsertoDialog({ produto, onFechar }: { produto: ProdutoCompleto | null; onFechar: () => void }) {
  return (
    <Dialog open={!!produto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{produto && <FormConserto key={produto.id} produto={produto} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormConserto({ produto, onFechar }: { produto: ProdutoCompleto; onFechar: () => void }) {
  const invalidar = useInvalidarTudo()
  const [valor, setValor] = useState<number | null>(null)
  const [descricao, setDescricao] = useState("")
  const [data, setData] = useState(hojeISO())
  const [salvando, setSalvando] = useState(false)
  const custoTotal = n(produto.custo_total) || n(produto.custo)
  const novo = custoTotal + n(valor)
  const preco = n(produto.preco_venda)
  const motivos = [!(valor && valor > 0) && "informe o valor do conserto", !ehDataValida(data) && "data inválida"]
  return (
    <>
      <DialogHeader>
        <DialogTitle>Lançar conserto</DialogTitle>
        <DialogDescription>{produto.produto}: soma no custo adicional do aparelho (o custo total sobe e o lucro da próxima venda já desconta).</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="cs-valor" className="text-xs">
              Quanto custou
            </Label>
            <MoneyInput id="cs-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cs-data" className="text-xs">
              Data
            </Label>
            <Input id="cs-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que foi feito (ex.: troca da tela)" aria-label="O que foi feito" />
        <dl className="grid gap-1 rounded-xl bg-black/20 px-3 py-2.5 text-sm ring-1 ring-white/5">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Custo total hoje</dt>
            <dd className="tabular-nums">{formatarMoeda(custoTotal)}</dd>
          </div>
          <div className="flex justify-between gap-3 font-semibold">
            <dt>Com o conserto</dt>
            <dd className="tabular-nums">{formatarMoeda(novo)}</dd>
          </div>
          {preco > 0 && (
            <div className="flex justify-between gap-3 text-xs">
              <dt className="text-muted-foreground">Lucro vendendo por {formatarMoeda(preco)}</dt>
              <dd className={cn("tabular-nums", preco - novo >= 0 ? "text-emerald-300" : "text-rose-300")}>{sinal(preco - novo)}</dd>
            </div>
          )}
        </dl>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando}
          onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void registrarConserto(produto, valor!, descricao, data)
              .then(() => invalidar())
              .then(() => {
                toast.success("Conserto lançado", { description: `${produto.produto}: custo total ${formatarMoeda(novo)}` })
                onFechar()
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

function ProntoDialog({ produto, onFechar }: { produto: ProdutoCompleto | null; onFechar: () => void }) {
  return (
    <Dialog open={!!produto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{produto && <FormPronto key={produto.id} produto={produto} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormPronto({ produto, onFechar }: { produto: ProdutoCompleto; onFechar: () => void }) {
  const invalidar = useInvalidarTudo()
  const [preco, setPreco] = useState<number | null>(n(produto.preco_venda) || null)
  const [salvando, setSalvando] = useState(false)
  const custoTotal = n(produto.custo_total) || n(produto.custo)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Pronto para vender</DialogTitle>
        <DialogDescription>{produto.produto} volta para o estoque como disponível. Ajuste o preço de venda se quiser.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="pv-preco" className="text-xs">
            Preço de venda
          </Label>
          <MoneyInput id="pv-preco" value={preco} onValueChange={setPreco} />
        </div>
        <dl className="grid gap-1 rounded-xl bg-black/20 px-3 py-2.5 text-sm ring-1 ring-white/5">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Custo total (compra + consertos)</dt>
            <dd className="tabular-nums">{formatarMoeda(custoTotal)}</dd>
          </div>
          <div className="flex justify-between gap-3 font-semibold">
            <dt>Lucro previsto</dt>
            <dd className={cn("tabular-nums", n(preco) - custoTotal >= 0 ? "text-emerald-300" : "text-rose-300")}>{preco ? sinal(n(preco) - custoTotal) : "—"}</dd>
          </div>
        </dl>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando}
          onClick={() => {
            setSalvando(true)
            void prontoParaVender(produto, preco)
              .then(() => invalidar())
              .then(() => {
                toast.success("De volta ao estoque", { description: produto.produto ?? undefined })
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Voltar ao estoque
        </Button>
      </DialogFooter>
    </>
  )
}
