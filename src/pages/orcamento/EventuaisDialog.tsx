// Janela dos eventuais (o que não é de todo mês): o que foi no mês, a média dos últimos meses e
// sugestões para configurar ali mesmo: a cota do mês e, para a categoria que na verdade é de todo
// mês, passar para "comum" (aí ela conta no limite da categoria).
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon, SparklesIcon } from "lucide-react"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { dataCurta, nomeCompetencia, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { mesDoGasto, montarOrcamento, type ConfigOrcamento } from "@/lib/orcamento"
import { nomeDe, type Categoria } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { buscarGastos, type Gasto } from "@/lib/api-orcamento"
import { BarraSimples, Falta } from "./ListaCategorias"

const r2 = (v: number) => Math.round(v * 100) / 100
/** Arredonda para cima, de 10 em 10 (uma cota "redonda") */
const redondo = (v: number) => Math.ceil(v / 10) * 10
const MESES_HISTORICO = 6

type Grupo = { id: string; nome: string; valor: number; itens: { id: string; nome: string; data: string; valor: number }[] }

/** Eventuais agrupados pela categoria do gasto (a sub, se tiver), do maior para o menor */
function eventuaisPorCategoria(gastos: Gasto[], categorias: Categoria[], cfg: ConfigOrcamento, mes: string): Grupo[] {
  const r = montarOrcamento({ gastos, categorias, cfg, mes, rendaRecebida: 0 })
  const nomes = new Map(categorias.map((c) => [c.id, c.rotulo || c.nome]))
  const grupos = new Map<string, Grupo>()
  for (const l of r.linhas)
    for (const g of l.itens) {
      if (g.tipo !== "eventual" || g.retirado) continue
      const id = g.categoria_id ?? "__sem__"
      let x = grupos.get(id)
      if (!x) {
        x = { id, nome: nomes.get(id) ?? "Sem categoria", valor: 0, itens: [] }
        grupos.set(id, x)
      }
      const v = g.estorno ? -g.valor : g.valor
      x.valor = r2(x.valor + v)
      x.itens.push({ id: g.id, nome: nomeDe(g.t), data: g.t.data, valor: v })
    }
  return [...grupos.values()].sort((a, b) => b.valor - a.valor)
}

export function EventuaisDialog({
  aberto,
  onFechar,
  mes,
  gastosDoMes,
  categorias,
  cfg,
  onSalvar,
}: {
  aberto: boolean
  onFechar: () => void
  mes: string
  gastosDoMes: Gasto[]
  categorias: Categoria[]
  cfg: ConfigOrcamento
  onSalvar: (novo: ConfigOrcamento, aviso: string) => void
}) {
  const doMes = useMemo(() => eventuaisPorCategoria(gastosDoMes, categorias, cfg, mes), [gastosDoMes, categorias, cfg, mes])
  const usado = r2(doMes.reduce((s, x) => s + x.valor, 0))
  const cota = cfg.eventuais ?? 0

  // Últimos meses (antes deste): a média por mês, no total e por categoria
  const ini = somarMeses(mes, -MESES_HISTORICO)
  const ate = somarDias(mes, -1)
  const historico = useQuery({ queryKey: ["lancamentos", "orcamento-eventuais", mes], queryFn: () => buscarGastos(ini, ate), enabled: aberto })
  const media = useMemo(() => {
    const lista = historico.data ?? []
    const meses = Math.max(1, new Set(lista.map((g) => mesDoGasto(g.t))).size)
    const grupos = eventuaisPorCategoria(lista, categorias, cfg, mes)
    return { meses, total: r2(grupos.reduce((s, x) => s + x.valor, 0) / meses), grupos: grupos.map((x) => ({ ...x, valor: r2(x.valor / meses), n: x.itens.length })) }
  }, [historico.data, categorias, cfg, mes])

  const [valor, setValor] = useState<number | null>(cota || null)
  const [abertoGrupo, setAbertoGrupo] = useState<string | null>(null)
  const sugerida = media.total > 0 ? redondo(media.total) : 0
  const salvarCota = (v: number) => onSalvar({ ...cfg, eventuais: v }, v > 0 ? `Cota dos eventuais: ${formatarMoeda(v)} por mês` : "Cota dos eventuais tirada")
  const tornarComum = (id: string, nome: string) =>
    onSalvar({ ...cfg, categorias: { ...(cfg.categorias ?? {}), [id]: { ...(cfg.categorias?.[id] ?? {}), tipo: "comum" } } }, `${nome} agora é comum (conta no limite da categoria)`)

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Eventuais de {nomeCompetencia(mes).toLowerCase()}</DialogTitle>
          <DialogDescription>O que não é de todo mês (manutenção, presente, roupa). Eles têm uma cota própria, fora do limite das categorias.</DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 gap-1.5 rounded-xl border px-3.5 py-3">
          <p className="text-lg font-semibold tabular-nums">
            {formatarMoeda(usado)}
            {cota > 0 && <span className="text-xs font-normal text-muted-foreground"> / cota de {formatarMoeda(cota)}</span>}
          </p>
          {cota > 0 && <BarraSimples valor={usado} limite={cota} />}
          <p className="text-[11px] text-muted-foreground">{cota > 0 ? <Falta orcado={cota} usado={usado} /> : "Ainda sem cota: defina abaixo quanto separar por mês."}</p>
        </div>

        {/* Cota do mês */}
        <div className="grid min-w-0 gap-2 rounded-xl border px-3.5 py-3">
          <p className="text-sm font-medium">Cota mensal dos eventuais</p>
          {historico.isLoading ? (
            <p className="text-[11px] text-muted-foreground">Calculando a média dos últimos meses...</p>
          ) : sugerida > 0 ? (
            <div className="flex min-w-0 items-center gap-2 rounded-lg bg-sky-500/10 px-2.5 py-2 text-[12px]">
              <SparklesIcon className="size-4 shrink-0 text-sky-300" />
              <span className="min-w-0 flex-1">
                Média de {formatarMoeda(media.total)} por mês {media.meses === 1 ? "no último mês" : `nos últimos ${media.meses} meses`}. Sugestão: <b>{formatarMoeda(sugerida)}</b>.
              </span>
              {sugerida !== cota && (
                <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" onClick={() => salvarCota(sugerida)}>
                  Usar
                </Button>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">Sem eventuais nos últimos meses para sugerir um valor.</p>
          )}
          <div className="flex min-w-0 items-center gap-2">
            <MoneyInput value={valor} onValueChange={setValor} aria-label="Cota mensal dos eventuais" className="h-9 min-w-0 flex-1" />
            <Button type="button" size="sm" className="shrink-0" disabled={(valor ?? 0) === cota} onClick={() => salvarCota(valor ?? 0)}>
              <CheckIcon /> Salvar
            </Button>
          </div>
        </div>

        {/* O que foi no mês, por categoria */}
        <div className="grid min-w-0 gap-1.5">
          <p className="px-1 text-xs font-medium">Neste mês, por categoria</p>
          {doMes.length === 0 ? (
            <p className="px-1 text-[11px] text-muted-foreground">Nenhum gasto eventual neste mês.</p>
          ) : (
            <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] divide-y rounded-xl border">
              {doMes.map((x) => (
                <li key={x.id} className="min-w-0">
                  <button type="button" onClick={() => setAbertoGrupo(abertoGrupo === x.id ? null : x.id)} className="flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left">
                    <span className="min-w-0 flex-1 truncate text-sm">{x.nome}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{x.itens.length}</span>
                    <span className="shrink-0 text-sm tabular-nums">{formatarMoeda(x.valor)}</span>
                  </button>
                  {abertoGrupo === x.id && (
                    <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 px-3 pb-2">
                      {[...x.itens]
                        .sort((a, b) => b.valor - a.valor)
                        .map((i) => (
                          <li key={i.id} className="flex min-w-0 justify-between gap-2 text-[12px] text-muted-foreground">
                            <span className="min-w-0 truncate">
                              {dataCurta(i.data)} · {i.nome}
                            </span>
                            <span className="shrink-0 tabular-nums">{formatarMoeda(i.valor)}</span>
                          </li>
                        ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Sugestões por categoria: o que se repete todo mês talvez seja comum */}
        {media.grupos.length > 0 && (
          <div className="grid min-w-0 gap-1.5">
            <p className="px-1 text-xs font-medium">Média por mês ({media.meses === 1 ? "último mês" : `últimos ${media.meses} meses`})</p>
            <p className="px-1 text-[11px] text-muted-foreground">Se uma categoria aparece todo mês, ela não é eventual: passe para comum e ela entra no limite da categoria.</p>
            <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] divide-y rounded-xl border">
              {media.grupos.map((x) => {
                const todoMes = x.n >= media.meses && media.meses >= 2
                return (
                  <li key={x.id} className="flex min-w-0 items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{x.nome}</span>
                      <span className={cn("block text-[11px]", todoMes ? "text-amber-300" : "text-muted-foreground")}>
                        {x.n} gasto{x.n === 1 ? "" : "s"}
                        {todoMes ? " · parece ser de todo mês" : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">{formatarMoeda(x.valor)}</span>
                    {x.id !== "__sem__" && (
                      <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" onClick={() => tornarComum(x.id, x.nome)}>
                        É comum
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
