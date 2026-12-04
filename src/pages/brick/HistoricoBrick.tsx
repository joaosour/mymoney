// Histórico de vendas do Brick: busca, período, totais e detalhe de cada venda.
import { useMemo, useState } from "react"
import { ChevronDownIcon, PencilIcon, SearchIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cancelarVenda, totaisDaVenda, useEstoqueAdicionais, useInvalidarBrick, type ProdutoCompleto } from "@/lib/api-brick"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const diasEntre = (a: string | null, b: string | null) =>
  a && b ? Math.max(0, Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)) : null

export function HistoricoBrick({ produtos, onEditarVenda }: { produtos: ProdutoCompleto[]; onEditarVenda: (p: ProdutoCompleto) => void }) {
  const [busca, setBusca] = useState("")
  const [de, setDe] = useState("")
  const [ate, setAte] = useState("")
  const vendidos = useMemo(() => {
    const q = chaveNome(busca)
    return produtos
      .filter((p) => p.status === "vendido")
      .filter((p) => !de || (p.data_venda ?? "").slice(0, 10) >= de)
      .filter((p) => !ate || (p.data_venda ?? "").slice(0, 10) <= ate)
      .filter(
        (p) =>
          !q ||
          chaveNome([p.produto, p.obsprod, p.obsprod2, p.comprador, p.comprador_contato, p.negociante, p.obsvenda, p.categoria].filter(Boolean).join(" ")).includes(q),
      )
      .sort((a, b) => (b.data_venda ?? "").localeCompare(a.data_venda ?? ""))
  }, [produtos, busca, de, ate])
  const totais = useMemo(() => {
    const t = vendidos.map(totaisDaVenda)
    return { faturamento: t.reduce((a, x) => a + x.valorTotal, 0), lucro: t.reduce((a, x) => a + x.lucroTotal, 0) }
  }, [vendidos])

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto, IMEI, serial, comprador..." className="pl-9" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Input type="date" className="campo-compacto h-9" value={de} onChange={(e) => setDe(e.target.value)} aria-label="Vendas a partir de" />
          <Input type="date" className="campo-compacto h-9" value={ate} onChange={(e) => setAte(e.target.value)} aria-label="Vendas até" />
        </div>
      </div>
      <Card className="grid grid-cols-3 gap-2 px-4 py-3 text-xs">
        <div>
          <span className="block text-muted-foreground">Vendas</span>
          <span className="text-base font-semibold tabular-nums">{vendidos.length}</span>
        </div>
        <div>
          <span className="block text-muted-foreground">Faturamento</span>
          <span className="text-base font-semibold tabular-nums">{formatarMoeda(totais.faturamento)}</span>
        </div>
        <div>
          <span className="block text-muted-foreground">Lucro</span>
          <span className="text-base font-semibold text-emerald-400 tabular-nums">{formatarMoeda(totais.lucro)}</span>
        </div>
      </Card>
      {vendidos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma venda com esses filtros.</p>
      ) : (
        vendidos.map((p) => <CartaoVenda key={p.id} p={p} onEditar={() => onEditarVenda(p)} />)
      )}
    </div>
  )
}

function CartaoVenda({ p, onEditar }: { p: ProdutoCompleto; onEditar: () => void }) {
  const [aberto, setAberto] = useState(false)
  const t = totaisDaVenda(p)
  const estoque = useEstoqueAdicionais()
  const invalidar = useInvalidarBrick()
  const capa = p.arquivos.find((a) => a.ehImagem)
  const dias = diasEntre(p.dtcompra, p.data_venda)
  const nomeItem = (id: number) => estoque.data?.find((i) => i.id === id)?.nome ?? `Item ${id}`

  async function desfazer() {
    const ok = await perguntar({
      titulo: "Desfazer esta venda?",
      descricao: `${p.produto} volta para o estoque como disponível${p.adicionais.length ? " e os adicionais voltam para o estoque de adicionais" : ""}. Os dados do comprador ficam guardados.`,
      sim: "Desfazer venda",
      nao: "Cancelar",
    })
    if (!ok) return
    try {
      await cancelarVenda(p)
      await invalidar()
      toast.success("Venda desfeita", { description: `${p.produto} voltou para o estoque` })
    } catch (e) {
      toast.error("Não foi possível desfazer", { description: (e as Error).message })
    }
  }

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex min-w-0 items-center gap-3 p-3 text-left">
        <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted">{capa && <img src={capa.url} alt="" loading="lazy" className="size-full object-cover" />}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium break-words">{p.produto}</p>
          <p className="text-xs text-muted-foreground">
            {p.data_venda ? dataCurta(p.data_venda.slice(0, 10)) : "sem data"}
            {p.comprador ? ` · ${p.comprador}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums">{formatarMoeda(t.valorTotal)}</p>
          <p className={cn("text-[11px] tabular-nums", t.lucroTotal >= 0 ? "text-emerald-400" : "text-rose-400")}>lucro {formatarMoeda(t.lucroTotal)}</p>
        </div>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <CardContent className="grid gap-3 border-t px-3 py-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <span className="block text-muted-foreground">Custo aparelho</span>
              <span className="font-medium tabular-nums">{formatarMoeda(t.custoAparelho)}</span>
            </div>
            <div>
              <span className="block text-muted-foreground">Valor final</span>
              <span className="font-medium tabular-nums">{formatarMoeda(t.valorAparelho)}</span>
            </div>
            <div>
              <span className="block text-muted-foreground">Lucro aparelho</span>
              <span className="font-medium tabular-nums">{formatarMoeda(t.lucroAparelho)}</span>
            </div>
          </div>
          {p.adicionais.length > 0 && (
            <div className="grid gap-1 rounded-lg bg-muted/40 p-2">
              <p className="font-medium text-muted-foreground">Adicionais</p>
              {p.adicionais.map((a) => (
                <p key={a.id} className="flex justify-between gap-2">
                  <span>
                    {a.quantidade}× {nomeItem(a.item_id)}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatarMoeda(a.preco_venda_unitario * a.quantidade)} · lucro {formatarMoeda(a.lucro_unitario * a.quantidade)}
                  </span>
                </p>
              ))}
            </div>
          )}
          <div className="grid gap-0.5 rounded-lg border p-2">
            <p className="flex justify-between">
              <span className="text-muted-foreground">Custo total da venda</span>
              <span className="tabular-nums">{formatarMoeda(t.custoTotal)}</span>
            </p>
            <p className="flex justify-between">
              <span className="text-muted-foreground">Valor total da venda</span>
              <span className="tabular-nums">{formatarMoeda(t.valorTotal)}</span>
            </p>
            <p className="flex justify-between font-medium">
              <span>Lucro total · margem {t.margem.toFixed(1)}%</span>
              <span className="text-emerald-400 tabular-nums">{formatarMoeda(t.lucroTotal)}</span>
            </p>
          </div>
          <div className="grid gap-0.5 text-muted-foreground">
            <p>
              Comprado {p.dtcompra ? dataCurta(p.dtcompra.slice(0, 10)) : "—"} · vendido {p.data_venda ? dataCurta(p.data_venda.slice(0, 10)) : "—"}
              {dias != null ? ` · ${dias} dia${dias === 1 ? "" : "s"} em estoque` : ""}
            </p>
            {(p.comprador || p.comprador_contato) && <p>Comprador: {[p.comprador, p.comprador_contato].filter(Boolean).join(" · ")}</p>}
            {p.negociante && <p>Negociante: {[p.negociante, p.negociante_contato].filter(Boolean).join(" · ")}</p>}
            {p.forma_pagamento && <p>Pagamento: {p.forma_pagamento}</p>}
            {p.obsvenda && <p className="whitespace-pre-line">Obs. da venda: {p.obsvenda}</p>}
            {p.obsprod && <p className="whitespace-pre-line">{p.obsprod}</p>}
            {p.obsprod2 && <p>Serial: {p.obsprod2}</p>}
            {p.dados_exdono && <p className="whitespace-pre-line">Ex-dono: {p.dados_exdono}</p>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={onEditar}>
              <PencilIcon /> Editar venda
            </Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => void desfazer()}>
              <Undo2Icon /> Desfazer venda
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
