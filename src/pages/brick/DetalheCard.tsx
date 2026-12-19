// Detalhe de um card do painel do Brick: os registros que formam o número (vendas, adicionais
// avulsos, prejuízos, compras ou estoque), com os totais.
import type { ReactNode } from "react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { STATUS_BRICK, totaisDaVenda, useEstoqueAdicionais, type ProdutoCompleto, type StatusBrick, type VendaAvulsa } from "@/lib/api-brick"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { somarPerdas, type Perda } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"

import { ListaPerdas, menos } from "./PerdasBrick"

export type QualCard = "faturamento" | "lucro" | "semPerdas" | "perdas" | "vendidos" | "investido" | "estoque"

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
  perdas,
  produtos,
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
  /** Custos extras dos vendidos e prejuízos do período */
  perdas: Perda[]
  /** Todos os aparelhos (um prejuízo pode ser de uma venda de outro mês) */
  produtos: ProdutoCompleto[]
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
    semPerdas: "Lucro sem prejuízos e custos adicionais",
    perdas: "Custos extras e prejuízos",
    vendidos: "Vendidos",
    investido: "Investido",
    estoque: "Estoque agora",
  }

  let corpo: ReactNode = null
  if (qual === "faturamento" || qual === "vendidos" || qual === "lucro" || qual === "semPerdas") {
    // "Sem perdas": cada venda com o lucro de antes dos custos extras; os descontos vêm todos embaixo
    const semPerdas = qual === "semPerdas"
    const lucro = qual === "lucro" || semPerdas
    const totalVendas = t.reduce((a, x) => a + (lucro ? x.lucroTotal : x.valorTotal), 0)
    const totalAv = somaAv((v) => (lucro ? v.lucro_unitario : v.preco_venda_unitario) * v.quantidade)
    const soma = somarPerdas(perdas)
    const totalPrej = soma.prejuizo
    const extraDe = (id: number) => perdas.filter((x) => x.grupo !== "prejuizo" && x.produtoId === id).reduce((a, x) => a + x.valor, 0)
    // A conta do lucro, do valor sem nenhum custo extra até o resultado
    const conta: { rotulo: string; valor: string; classe?: string }[] = [
      { rotulo: "Sem custos extras nem prejuízos", valor: formatarMoeda(totalVendas + totalAv + soma.custos) },
      ...(soma.manutencao ? [{ rotulo: "Manutenção e peças", valor: menos(soma.manutencao), classe: "text-orange-300" }] : []),
      ...(soma.outros ? [{ rotulo: "Outros custos extras", valor: menos(soma.outros), classe: "text-amber-200" }] : []),
      ...(soma.prejuizo ? [{ rotulo: "Prejuízos", valor: menos(soma.prejuizo), classe: "text-rose-300" }] : []),
    ]
    corpo = (
      <>
        {lucro && !semPerdas && perdas.length > 0 && (
          <dl className="grid gap-1 rounded-xl bg-black/20 px-3 py-2.5 text-xs ring-1 ring-white/5">
            {conta.map((l) => (
              <div key={l.rotulo} className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{l.rotulo}</dt>
                <dd className={cn("tabular-nums", l.classe)}>{l.valor}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-2 border-t border-white/10 pt-1 text-sm font-semibold">
              <dt>Lucro</dt>
              <dd className="text-emerald-400 tabular-nums">{formatarMoeda(totalVendas + totalAv - totalPrej)}</dd>
            </div>
          </dl>
        )}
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
                sub={
                  <>
                    {`${data10(p.data_venda)}${p.comprador ? ` · ${p.comprador}` : ""}${qtdAdic ? ` · +${qtdAdic} adicional(is)` : ""}`}
                    {lucro && !semPerdas && extraDe(p.id) !== 0 && <span className="block text-orange-300">custos extras {menos(extraDe(p.id))}</span>}
                  </>
                }
                direita={formatarMoeda(semPerdas ? lucroTotal + extraDe(p.id) : lucro ? lucroTotal : valorTotal)}
                subDireita={semPerdas && extraDe(p.id) !== 0 ? `ficou ${formatarMoeda(lucroTotal)}` : lucro ? `venda ${formatarMoeda(valorTotal)}` : `lucro ${formatarMoeda(lucroTotal)}`}
                classe={lucro ? (lucroTotal + (semPerdas ? extraDe(p.id) : 0) >= 0 ? "text-emerald-400" : "text-rose-400") : undefined}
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
        {semPerdas && (
          <>
            <Total rotulo="Lucro sem as perdas" valor={formatarMoeda(totalVendas + totalAv + soma.custos)} classe="text-sky-200" />
            <p className="pt-2 text-sm font-medium">O que diminuiu o lucro</p>
          </>
        )}
        {lucro && <ListaPerdas perdas={perdas} produtos={produtos} />}
        {semPerdas && <Total rotulo="Total que saiu do lucro" valor={menos(soma.total)} classe="text-rose-300" />}
        <Total
          rotulo={semPerdas ? "Lucro atual" : lucro ? "Lucro (vendas + avulsos − prejuízos)" : qual === "vendidos" ? `${vendas.length} aparelho(s) · valor total` : "Faturamento total"}
          valor={formatarMoeda(totalVendas + totalAv - (lucro ? totalPrej : 0))}
          classe={lucro ? "text-emerald-400" : undefined}
        />
      </>
    )
  } else if (qual === "perdas") {
    corpo = (
      <>
        <p className="text-[11px] text-primary/80">{perdas.length ? "Toque num item para abrir o registro dele." : "Nenhum custo extra ou prejuízo no período."}</p>
        <ListaPerdas perdas={perdas} produtos={produtos} />
        <Total rotulo="Total que saiu do lucro" valor={menos(somarPerdas(perdas).total)} classe="text-rose-300" />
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
          <DialogDescription>{qual === "estoque" ? "Disponíveis, reservados e em consignação." : qual === "perdas" ? `${periodo}: custos dos aparelhos vendidos e prejuízos do período. O lucro já está sem eles.` : periodo}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-2">{corpo}</div>
      </DialogContent>
    </Dialog>
  )
}
