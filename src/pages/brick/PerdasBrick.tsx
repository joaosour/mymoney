// Custos extras e prejuízos discriminados, item por item, com totais. Tocar num item abre o registro:
// custo → histórico de custos do aparelho; prejuízo → o próprio prejuízo (editar ou excluir).
import { useState } from "react"
import { AlertOctagonIcon, ChevronRightIcon, PackageIcon, WrenchIcon } from "lucide-react"

import { totaisDaVenda, type ProdutoCompleto } from "@/lib/api-brick"
import { useCustosAdicionais } from "@/lib/api-custos-adicionais"
import { usePrejuizos, type Prejuizo } from "@/lib/api-prejuizos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { NOMES_GRUPO, perdasDe, somarPerdas, type GrupoPerda, type Perda } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"

import { CustosAdicionaisDialog } from "./CustosAdicionais"
import { PrejuizoDialog } from "./PrejuizoDialog"

const VISUAL: Record<GrupoPerda, { icone: typeof WrenchIcon; cor: string; fundo: string }> = {
  manutencao: { icone: WrenchIcon, cor: "text-orange-300", fundo: "bg-orange-500/[0.07] hover:bg-orange-500/15" },
  outros: { icone: PackageIcon, cor: "text-amber-200", fundo: "bg-amber-500/[0.06] hover:bg-amber-500/15" },
  prejuizo: { icone: AlertOctagonIcon, cor: "text-rose-300", fundo: "bg-rose-500/[0.08] hover:bg-rose-500/15" },
}
/** Como cada grupo entra na conta do lucro */
const NOTA: Record<GrupoPerda, string> = {
  manutencao: "já no custo do aparelho",
  outros: "já no custo do aparelho",
  prejuizo: "descontado à parte",
}

/** Valor que saiu do lucro (uma diferença a favor aparece com +); o sinal nunca se separa do valor */
export const menos = (v: number) => `${v < 0 ? "+" : "−"}\u00a0${formatarMoeda(Math.abs(v))}`

export function ListaPerdas({ perdas, produtos, comAparelho = true }: { perdas: Perda[]; produtos: ProdutoCompleto[]; comAparelho?: boolean }) {
  const [custosDe, setCustosDe] = useState<number | null>(null)
  const [prejuizo, setPrejuizo] = useState<Prejuizo | null>(null)
  const aparelho = (id: number | null) => (id == null ? undefined : produtos.find((p) => p.id === id))
  const grupos = (Object.keys(NOMES_GRUPO) as GrupoPerda[])
    .map((g) => ({ g, itens: perdas.filter((x) => x.grupo === g).sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")) }))
    .filter((x) => x.itens.length)
  return (
    <div className="grid min-w-0 gap-3">
      {grupos.map(({ g, itens }) => {
        const { icone: Icone, cor, fundo } = VISUAL[g]
        return (
          <section key={g} className="grid min-w-0 gap-1">
            <p className="flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0">
                <span className={cn("font-medium", cor)}>
                  {NOMES_GRUPO[g]} ({itens.length})
                </span>{" "}
                <span className="text-[11px] text-muted-foreground">{NOTA[g]}</span>
              </span>
              <span className={cn("shrink-0 font-semibold tabular-nums", cor)}>{menos(itens.reduce((a, x) => a + x.valor, 0))}</span>
            </p>
            <ul className="grid min-w-0 gap-1">
              {itens.map((x) => {
                const p = aparelho(x.produtoId)
                const sub = [
                  x.data ? dataCurta(x.data) : null,
                  comAparelho && (p?.produto ?? (x.produtoId ? `aparelho #${x.produtoId}` : null)),
                  x.pedidoId && `pedido #${x.pedidoId}`,
                  x.descricao,
                ]
                  .filter(Boolean)
                  .join(" · ")
                return (
                  <li key={x.chave} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => (x.prejuizo ? setPrejuizo(x.prejuizo) : setCustosDe(x.produtoId))}
                      className={cn("flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors", fundo)}
                    >
                      <Icone className={cn("size-3.5 shrink-0", cor)} />
                      <span className="min-w-0 flex-1">
                        <span className="block leading-snug break-words">{x.rotulo}</span>
                        {sub && <span className="block text-[11px] break-words text-muted-foreground">{sub}</span>}
                      </span>
                      <span className={cn("shrink-0 font-medium tabular-nums", cor)}>{menos(x.valor)}</span>
                      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      <CustosAdicionaisDialog produto={aparelho(custosDe) ?? null} onFechar={() => setCustosDe(null)} />
      <PrejuizoDialog aberto={!!prejuizo} editar={prejuizo ?? undefined} onFechar={() => setPrejuizo(null)} titulo={aparelho(prejuizo?.produto_id ?? null)?.produto ?? undefined} />
    </div>
  )
}

/** No detalhe do aparelho: tudo o que custou além da compra, com o total (nada aparece se não houver) */
export function PerdasDoAparelho({ p }: { p: ProdutoCompleto }) {
  const custos = useCustosAdicionais()
  const prejuizos = usePrejuizos()
  // Enquanto carrega, não mostra um "sem detalhe" que some em seguida
  if (custos.isPending || prejuizos.isPending) return null
  const perdas = perdasDe([p], custos.data, (prejuizos.data ?? []).filter((x) => x.produto_id === p.id))
  if (!perdas.length) return null
  const soma = somarPerdas(perdas)
  const lucro = p.status === "vendido" ? totaisDaVenda(p).lucroTotal : null
  return (
    <div className="grid min-w-0 gap-2.5 rounded-lg border p-2.5">
      <ListaPerdas perdas={perdas} produtos={[p]} comAparelho={false} />
      <dl className="grid gap-1 border-t pt-2 text-xs">
        <div className="flex justify-between gap-2 font-semibold">
          <dt>Total de custos extras{soma.prejuizo ? " e prejuízos" : ""}</dt>
          <dd className="text-rose-300 tabular-nums">{menos(soma.total)}</dd>
        </div>
        {lucro !== null && soma.prejuizo > 0 && (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Lucro da venda depois dos prejuízos</dt>
            <dd className={cn("font-medium tabular-nums", lucro - soma.prejuizo >= 0 ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(lucro - soma.prejuizo)}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}
