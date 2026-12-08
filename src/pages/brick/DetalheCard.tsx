// Detalhe de um card do painel do Brick: os registros que formam o número (vendas, adicionais
// avulsos, prejuízos, compras ou estoque), com os totais.
import type { ReactNode } from "react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { STATUS_BRICK, totaisDaVenda, useEstoqueAdicionais, type ProdutoCompleto, type StatusBrick, type VendaAvulsa } from "@/lib/api-brick"
import { NOMES_PREJUIZO, type Prejuizo } from "@/lib/api-prejuizos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export type QualCard = "faturamento" | "lucro" | "vendidos" | "investido" | "estoque"

const data10 = (d: string | null | undefined) => (d ? dataCurta(d.slice(0, 10)) : "—")

function Linha({ esquerda, sub, direita, subDireita, classe, onClick }: { esquerda: ReactNode; sub?: ReactNode; direita: ReactNode; subDireita?: ReactNode; classe?: string; onClick?: () => void }) {
  return (
    <li
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => onClick && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className={cn("flex min-w-0 items-start gap-2 rounded-md bg-muted/40 px-2.5 py-2 text-xs", onClick && "cursor-pointer hover:bg-muted/70 active:bg-muted")}
    >
      <span className="min-w-0 flex-1">
        <span className="block leading-snug break-words">{esquerda}</span>
        {sub && <span className="block text-[11px] text-muted-foreground">{sub}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className={cn("block font-medium tabular-nums", classe)}>{direita}</span>
        {subDireita && <span className="block text-[11px] text-muted-foreground tabular-nums">{subDireita}</span>}
      </span>
    </li>
  )
}

function Total({ rotulo, valor, classe }: { rotulo: string; valor: string; classe?: string }) {
  return (
    <p className="flex justify-between gap-2 border-t pt-2 text-sm font-medium">
      <span>{rotulo}</span>
      <span className={cn("tabular-nums", classe)}>{valor}</span>
    </p>
  )
}

export function DetalheCard({
  qual,
  periodo,
  vendidos,
  avulsas,
  prejuizos,
  comprados,
  estoque,
  onFechar,
  onAbrirProduto,
  onAbrirVenda,
}: {
  qual: QualCard | null
  periodo: string
  vendidos: ProdutoCompleto[]
  avulsas: VendaAvulsa[]
  prejuizos: Prejuizo[]
  comprados: ProdutoCompleto[]
  estoque: ProdutoCompleto[]
  onFechar: () => void
  /** Tocar num aparelho (comprado ou em estoque) abre o cadastro dele */
  onAbrirProduto?: (p: ProdutoCompleto) => void
  /** Tocar numa venda abre o registro dela */
  onAbrirVenda?: (p: ProdutoCompleto) => void
}) {
  const itens = useEstoqueAdicionais()
  const nomeItem = (id: number) => itens.data?.find((i) => i.id === id)?.nome ?? `Adicional ${id}`
  const vendas = [...vendidos].sort((a, b) => (b.data_venda ?? "").localeCompare(a.data_venda ?? ""))
  const t = vendas.map((p) => ({ p, ...totaisDaVenda(p) }))
  const somaAv = (f: (v: VendaAvulsa) => number) => avulsas.reduce((a, v) => a + f(v), 0)

  const titulos: Record<QualCard, string> = {
    faturamento: "Faturamento",
    lucro: "Lucro",
    vendidos: "Vendidos",
    investido: "Investido",
    estoque: "Estoque agora",
  }

  let corpo: ReactNode = null
  if (qual === "faturamento" || qual === "vendidos" || qual === "lucro") {
    const lucro = qual === "lucro"
    const totalVendas = t.reduce((a, x) => a + (lucro ? x.lucroTotal : x.valorTotal), 0)
    const totalAv = somaAv((v) => (lucro ? v.lucro_unitario : v.preco_venda_unitario) * v.quantidade)
    const totalPrej = prejuizos.reduce((a, p) => a + p.valor, 0)
    corpo = (
      <>
        <p className="text-xs font-medium text-muted-foreground">
          Aparelhos vendidos ({vendas.length}){qual === "vendidos" ? ` · ${t.reduce((a, x) => a + x.qtdAdic, 0)} adicional(is) junto` : ""}
        </p>
        {vendas.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma venda no período.</p>
        ) : (
          <ul className="grid gap-1">
            {onAbrirVenda && <li className="text-[11px] text-primary/80">Toque numa venda para abrir o registro dela.</li>}
            {t.map(({ p, valorTotal, lucroTotal, qtdAdic }) => (
              <Linha
                key={p.id}
                esquerda={p.produto ?? "Aparelho"}
                sub={`${data10(p.data_venda)}${p.comprador ? ` · ${p.comprador}` : ""}${qtdAdic ? ` · +${qtdAdic} adicional(is)` : ""}`}
                direita={formatarMoeda(lucro ? lucroTotal : valorTotal)}
                subDireita={lucro ? `venda ${formatarMoeda(valorTotal)}` : `lucro ${formatarMoeda(lucroTotal)}`}
                classe={lucro ? (lucroTotal >= 0 ? "text-emerald-400" : "text-rose-400") : undefined}
                onClick={onAbrirVenda && (() => onAbrirVenda(p))}
              />
            ))}
          </ul>
        )}
        {avulsas.length > 0 && (
          <>
            <p className="text-xs font-medium text-muted-foreground">Adicionais vendidos avulsos ({avulsas.reduce((a, v) => a + v.quantidade, 0)})</p>
            <ul className="grid gap-1">
              {avulsas.map((v) => (
                <Linha
                  key={v.id}
                  esquerda={`${v.quantidade}× ${nomeItem(v.item_id)}`}
                  sub={data10(v.data)}
                  direita={formatarMoeda((lucro ? v.lucro_unitario : v.preco_venda_unitario) * v.quantidade)}
                  classe={lucro ? "text-emerald-400" : undefined}
                />
              ))}
            </ul>
          </>
        )}
        {lucro && prejuizos.length > 0 && (
          <>
            <p className="text-xs font-medium text-muted-foreground">Prejuízos ({prejuizos.length})</p>
            <ul className="grid gap-1">
              {prejuizos.map((p) => (
                <Linha
                  key={p.id}
                  esquerda={NOMES_PREJUIZO[p.tipo]?.rotulo ?? "Prejuízo"}
                  sub={`${data10(p.data)}${p.pedido_id ? ` · pedido #${p.pedido_id}` : ""}${p.motivo ? ` · ${p.motivo}` : ""}`}
                  direita={`− ${formatarMoeda(p.valor)}`}
                  classe="text-red-300"
                />
              ))}
            </ul>
          </>
        )}
        <Total
          rotulo={lucro ? "Lucro (vendas + avulsos − prejuízos)" : qual === "vendidos" ? `${vendas.length} aparelho(s) · valor total` : "Faturamento total"}
          valor={formatarMoeda(totalVendas + totalAv - (lucro ? totalPrej : 0))}
          classe={lucro ? "text-emerald-400" : undefined}
        />
      </>
    )
  } else if (qual === "investido") {
    const lista = [...comprados].sort((a, b) => (b.dtcompra ?? "").localeCompare(a.dtcompra ?? ""))
    corpo = (
      <>
        {lista.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum aparelho comprado no período.</p>
        ) : (
          <ul className="grid gap-1">
            {onAbrirProduto && <li className="text-[11px] text-primary/80">Toque num aparelho para abrir o cadastro dele.</li>}
            {lista.map((p) => (
              <Linha
                key={p.id}
                onClick={onAbrirProduto && (() => onAbrirProduto(p))}
                esquerda={p.produto ?? "Aparelho"}
                sub={`${data10(p.dtcompra)} · ${STATUS_BRICK[p.status as StatusBrick]?.rotulo ?? p.status ?? "—"}${p.custo_adicional ? ` · + ${formatarMoeda(p.custo_adicional)} adicional` : ""}`}
                direita={formatarMoeda(p.custo_total ?? 0)}
              />
            ))}
          </ul>
        )}
        <Total rotulo={`${lista.length} aparelho(s) · custo total`} valor={formatarMoeda(lista.reduce((a, p) => a + (p.custo_total ?? 0), 0))} />
      </>
    )
  } else if (qual === "estoque") {
    const lista = [...estoque].sort((a, b) => (a.dtcompra ?? "").localeCompare(b.dtcompra ?? ""))
    const custo = lista.reduce((a, p) => a + (p.custo_total ?? 0), 0)
    const previsto = lista.reduce((a, p) => a + (p.preco_venda ?? 0), 0)
    corpo = (
      <>
        {lista.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nada em estoque.</p>
        ) : (
          <ul className="grid gap-1">
            {onAbrirProduto && <li className="text-[11px] text-primary/80">Toque num aparelho para abrir o cadastro dele.</li>}
            {lista.map((p) => (
              <Linha
                key={p.id}
                esquerda={p.produto ?? "Aparelho"}
                sub={`${STATUS_BRICK[p.status as StatusBrick]?.rotulo ?? p.status} · desde ${data10(p.dtcompra)}`}
                direita={formatarMoeda(p.preco_venda ?? 0)}
                subDireita={`custo ${formatarMoeda(p.custo_total ?? 0)} · lucro ${formatarMoeda((p.preco_venda ?? 0) - (p.custo_total ?? 0))}`}
                onClick={onAbrirProduto && (() => onAbrirProduto(p))}
              />
            ))}
          </ul>
        )}
        <div className="grid gap-1 border-t pt-2 text-xs">
          <p className="flex justify-between">
            <span className="text-muted-foreground">A custo</span>
            <span className="tabular-nums">{formatarMoeda(custo)}</span>
          </p>
          <p className="flex justify-between">
            <span className="text-muted-foreground">Preço previsto</span>
            <span className="tabular-nums">{formatarMoeda(previsto)}</span>
          </p>
          <p className="flex justify-between text-sm font-medium">
            <span>Lucro estimado</span>
            <span className="text-emerald-400 tabular-nums">{formatarMoeda(previsto - custo)}</span>
          </p>
        </div>
      </>
    )
  }

  return (
    <Dialog open={!!qual} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{qual ? titulos[qual] : ""}</DialogTitle>
          <DialogDescription>{qual === "estoque" ? "Disponíveis, reservados e em consignação." : periodo}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-2">{corpo}</div>
      </DialogContent>
    </Dialog>
  )
}
