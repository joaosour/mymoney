// Detalhes de uma venda do Brick, usados na aba Vendas e no cartão do produto vendido:
// a conta (custo → venda → lucro, aparelho e adicionais) e as informações em linhas "rótulo: valor".
import type { ReactNode } from "react"

import { totaisDaVenda, useEstoqueAdicionais, type ProdutoCompleto } from "@/lib/api-brick"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ehCustoDoPedido } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"

const num = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dia = (d: string | null | undefined) => (d ? dataCurta(d.slice(0, 10)) : null)

export const diasEntre = (a: string | null, b: string | null) =>
  a && b ? Math.max(0, Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)) : null

/** IMEIs (15 dígitos) nas observações do aparelho, e o resto do texto sem eles */
export function separarImei(obs: string | null) {
  const texto = obs ?? ""
  const imeis = texto.match(/\b\d{15}\b/g) ?? []
  const resto = imeis
    .reduce((t, i) => t.replace(i, ""), texto)
    .replace(/imei\s*\d?\s*[:：-]?/gi, "")
    .split("\n")
    .map((l) => l.replace(/^[\s|·,;/-]+|[\s|·,;/-]+$/g, ""))
    .filter(Boolean)
    .join("\n")
  return { imeis, resto }
}

/** Lista de informações, uma por linha: rótulo à esquerda (largura fixa), valor à direita */
export function LinhasDetalhe({ linhas, classeRotulo }: { linhas: ([string, ReactNode] | null | false | undefined)[]; classeRotulo?: string }) {
  const validas = linhas.filter((l): l is [string, ReactNode] => !!l && l[1] != null && l[1] !== "" && l[1] !== false)
  if (!validas.length) return null
  return (
    <dl className="grid min-w-0 grid-cols-[5.75rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {validas.map(([rotulo, valor]) => (
        <div key={rotulo} className="col-span-2 grid grid-cols-subgrid items-baseline">
          <dt className={cn("text-muted-foreground", classeRotulo)}>{rotulo}</dt>
          <dd className="min-w-0 break-words whitespace-pre-line">{valor}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A conta da venda: custo, venda e lucro do aparelho e de cada adicional, com o total */
export function ResultadoVenda({ p }: { p: ProdutoCompleto }) {
  const t = totaisDaVenda(p)
  const estoque = useEstoqueAdicionais()
  const nomeItem = (id: number) => estoque.data?.find((i) => i.id === id)?.nome ?? `Item ${id}`
  const cor = (v: number) => (v >= 0 ? "text-emerald-400" : "text-rose-400")
  const linha = (nome: ReactNode, custo: number, venda: number, lucro: number, forte = false) => (
    <>
      <span className={cn("min-w-0 truncate", forte ? "font-semibold" : "text-muted-foreground")}>{nome}</span>
      <span className={cn("text-right tabular-nums", forte && "font-semibold")}>{num.format(custo)}</span>
      <span className={cn("text-right tabular-nums", forte && "font-semibold")}>{num.format(venda)}</span>
      <span className={cn("text-right tabular-nums", forte && "font-semibold", cor(lucro))}>{num.format(lucro)}</span>
    </>
  )
  const comAdicionais = p.adicionais.length > 0
  return (
    <div className="grid gap-1.5 rounded-lg bg-muted/40 p-2.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-baseline gap-x-3 gap-y-1">
        <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Em R$</span>
        {["Custo", "Venda", "Lucro"].map((c) => (
          <span key={c} className="text-right text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
            {c}
          </span>
        ))}
        {linha("Aparelho", t.custoAparelho, t.valorAparelho, t.lucroAparelho, !comAdicionais)}
        {p.adicionais.map((a) => (
          <span key={a.id} className="col-span-4 grid grid-cols-subgrid items-baseline">
            {linha(`${a.quantidade}× ${nomeItem(a.item_id)}`, a.custo_unitario * a.quantidade, a.preco_venda_unitario * a.quantidade, a.lucro_unitario * a.quantidade)}
          </span>
        ))}
        {comAdicionais && <span className="col-span-4 grid grid-cols-subgrid items-baseline border-t pt-1">{linha("Total", t.custoTotal, t.valorTotal, t.lucroTotal, true)}</span>}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Margem de <strong className={cn("tabular-nums", cor(t.lucroTotal))}>{t.margem.toFixed(1).replace(".", ",")}%</strong> sobre a venda
        {p.custo_adicional ? (
          <>
            {" "}
            · custo do aparelho = {formatarMoeda(p.custo ?? 0)} + {formatarMoeda(p.custo_adicional)}
            {!ehCustoDoPedido(p.desc_adicional) ? " de custos extras" : p.desc_adicional?.includes(" · ") ? " de frete e juros do pedido e custos extras" : " de frete e juros do pedido"}
          </>
        ) : null}
      </p>
    </div>
  )
}

/** Linhas da venda: datas, comprador, pagamento */
export function linhasDaVenda(p: ProdutoCompleto): [string, ReactNode][] {
  const dias = diasEntre(p.dtcompra, p.data_venda)
  return [
    ["Comprado em", dia(p.dtcompra)],
    ["Vendido em", dia(p.data_venda) ? `${dia(p.data_venda)}${dias != null ? ` · ${dias} dia${dias === 1 ? "" : "s"} em estoque` : ""}` : null],
    ["Comprador", p.comprador],
    ["Contato", p.comprador_contato],
    ["Endereço", p.comprador_endereco],
    ["Pagamento", p.forma_pagamento],
    ["Obs. da venda", p.obsvenda],
  ]
}

/** Linhas do aparelho: fornecedor, IMEI, serial, observações, ex-dono */
export function linhasDoAparelho(p: ProdutoCompleto): [string, ReactNode][] {
  const { imeis, resto } = separarImei(p.obsprod)
  return [
    ["Fornecedor", [p.negociante, p.negociante_contato].filter(Boolean).join(" · ")],
    ["IMEI", imeis.length ? <span className="tabular-nums">{imeis.join("\n")}</span> : null],
    ["Serial", p.obsprod2],
    ["Observações", resto],
    ["Ex-dono", p.dados_exdono],
  ]
}
