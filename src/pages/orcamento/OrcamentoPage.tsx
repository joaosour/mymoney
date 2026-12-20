// Orçamento do mês: quanto você prevê gastar em cada categoria (mercado, moradia...), quanto já foi,
// quantos lançamentos, se passou e quanto falta.
//
// Lógica:
// - Gasto do mês = despesas com data no mês (contas, cartões e Flash), menos estornos; trocas ficam fora.
//   Compras no cartão contam pela data da compra (não pela fatura). Os gastos no Flash entram porque são
//   despesas das contas do Flash (veja a tela Flash) — e não viram fatura.
// - Concluído (pago) e previsto (pendente) aparecem separados; "falta" = orçado − concluído − previsto.
// - Subcategorias somam na categoria mãe. O orçamento é por categoria mãe.
// - Valores em Configurações "orcamento": `padrao` (todo mês) e `meses["2026-12"]` (só aquele mês).
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PencilIcon, SparklesIcon } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/PageHeader"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useCategorias } from "@/lib/api"
import { ORCAMENTO_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigOrcamento } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, nomeCompetencia, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { noModo, useModo } from "@/lib/modo"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { minhaParte } from "@/lib/divisao"
import { cn } from "@/lib/utils"

const SEM = "__sem__"
const r2 = (v: number) => Math.round(v * 100) / 100

type Linha = Transacao & { cartao?: { nome: string } | null }

/** Despesas e estornos com data entre `inicio` e `fim` (inclusive) */
async function buscarGastos(inicio: string, fim: string): Promise<Linha[]> {
  if (!supabase) return []
  const r = await supabase
    .from("transacoes")
    .select("*, categoria:categorias(id, nome), cartao:cartoes(nome)")
    .in("natureza", ["despesa", "estorno"])
    .gte("data", inicio)
    .lte("data", fim)
    .order("data", { ascending: false })
    .limit(3000)
  if (r.error) throw new Error(r.error.message)
  return (r.data as Linha[]).filter((t) => !t.troca).map((t) => ({ ...t, valor: minhaParte(t) }))
}

export function valorDoOrcamento(cfg: ConfigOrcamento, mes: string, categoriaId: string) {
  const doMes = cfg.meses[mes.slice(0, 7)]
  return doMes && categoriaId in doMes ? doMes[categoriaId] : (cfg.padrao[categoriaId] ?? 0)
}

export function OrcamentoPage() {
  const [mes, setMes] = useState(() => primeiroDiaDoMes(hojeISO()))
  const fim = somarDias(somarMeses(mes, 1), -1)
  const { modo } = useModo()
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const cfg: ConfigOrcamento = { ...ORCAMENTO_PADRAO, ...(config.data?.orcamento ?? {}) }
  const categorias = useCategorias("despesa")
  const contas = useContas()
  const [aberta, setAberta] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)

  const gastos = useQuery({ queryKey: ["lancamentos", "orcamento", mes], queryFn: () => buscarGastos(mes, fim) })

  // Categoria mãe de cada categoria
  const raizDe = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of categorias.data ?? []) m.set(c.id, c.categoria_pai_id && (categorias.data ?? []).some((x) => x.id === c.categoria_pai_id) ? c.categoria_pai_id : c.id)
    return m
  }, [categorias.data])
  const raizes = useMemo(() => (categorias.data ?? []).filter((c) => c.nivel === 0), [categorias.data])
  const contaFlash = useMemo(() => new Set((contas.data ?? []).filter((c) => c.banco === "flash" || /flash/i.test(c.nome)).map((c) => c.id)), [contas.data])

  const porCategoria = useMemo(() => {
    const mapa = new Map<string, { itens: Linha[]; pago: number; previsto: number; flash: number; n: number }>()
    for (const t of gastos.data ?? []) {
      if (!noModo(modo, t)) continue
      const raiz = (t.categoria_id && raizDe.get(t.categoria_id)) || SEM
      const g = mapa.get(raiz) ?? { itens: [], pago: 0, previsto: 0, flash: 0, n: 0 }
      const v = t.natureza === "estorno" ? -t.valor : t.valor
      g.itens.push(t)
      if (t.status === "pendente") g.previsto += v
      else g.pago += v
      if (t.conta_id && contaFlash.has(t.conta_id)) g.flash += v
      if (t.natureza !== "estorno") g.n++
      mapa.set(raiz, g)
    }
    return mapa
  }, [gastos.data, modo, raizDe, contaFlash])

  const linhas = useMemo(() => {
    const ids = new Set<string>([...raizes.filter((c) => valorDoOrcamento(cfg, mes, c.id) > 0).map((c) => c.id), ...porCategoria.keys()])
    return [...ids]
      .map((id) => {
        const c = raizes.find((x) => x.id === id)
        const g = porCategoria.get(id) ?? { itens: [], pago: 0, previsto: 0, flash: 0, n: 0 }
        const orcado = id === SEM ? 0 : valorDoOrcamento(cfg, mes, id)
        return { id, nome: c?.nome ?? "Sem categoria", orcado, ...g, pago: r2(g.pago), previsto: r2(g.previsto), flash: r2(g.flash) }
      })
      .sort((a, b) => (b.orcado > 0 ? 1 : 0) - (a.orcado > 0 ? 1 : 0) || b.pago + b.previsto - (a.pago + a.previsto))
  }, [raizes, porCategoria, cfg, mes])

  const total = linhas.reduce(
    (s, l) => ({ orcado: s.orcado + l.orcado, pago: s.pago + l.pago, previsto: s.previsto + l.previsto, n: s.n + l.n, flash: s.flash + l.flash }),
    { orcado: 0, pago: 0, previsto: 0, n: 0, flash: 0 },
  )
  const nomeConta = (t: Linha) => (t.cartao_id ? (t.cartao?.nome ?? "Cartão") : ((contas.data ?? []).find((c) => c.id === t.conta_id)?.nome ?? ""))

  return (
    <>
      <PageHeader titulo="Orçamento" descricao="Quanto você prevê gastar por categoria no mês, quanto já foi (contas, cartões e Flash), se passou e quanto falta.">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => setMes(somarMeses(mes, -1))}>
            <ChevronLeftIcon />
          </Button>
          <p className="text-sm font-medium">{nomeCompetencia(mes)}</p>
          <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => setMes(somarMeses(mes, 1))}>
            <ChevronRightIcon />
          </Button>
        </div>
      </PageHeader>

      {gastos.isLoading || categorias.isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : editando ? (
        <EditarOrcamento
          cfg={cfg}
          mes={mes}
          raizes={raizes}
          onSalvar={(novo) => {
            salvar.mutate({ chave: "orcamento", valor: novo })
            setEditando(false)
            toast.success("Orçamento salvo")
          }}
          onCancelar={() => setEditando(false)}
        />
      ) : (
        <div className="grid min-w-0 gap-3">
          <Card className="gap-2 px-4 py-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs text-muted-foreground">Gasto no mês ({total.n} lançamento{total.n === 1 ? "" : "s"})</p>
              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setEditando(true)}>
                <PencilIcon /> Orçamento
              </Button>
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {formatarMoeda(total.pago)}
              {total.orcado > 0 && <span className="text-sm font-normal text-muted-foreground"> de {formatarMoeda(total.orcado)}</span>}
            </p>
            {total.orcado > 0 && <Barra orcado={total.orcado} pago={total.pago} previsto={total.previsto} />}
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
              {total.previsto > 0 && <span className="text-amber-300">+ {formatarMoeda(total.previsto)} previsto</span>}
              {total.flash > 0 && <span className="text-violet-300">{formatarMoeda(total.flash)} no Flash</span>}
              {total.orcado > 0 && <Falta orcado={total.orcado} usado={total.pago + total.previsto} />}
            </p>
            {total.orcado === 0 && <p className="text-xs text-muted-foreground">Defina quanto prevê gastar em cada categoria em “Orçamento”.</p>}
          </Card>

          <ul className="grid min-w-0 gap-2">
            {linhas.map((l) => {
              const abre = aberta === l.id
              return (
                <li key={l.id} className="min-w-0 rounded-xl border bg-card">
                  <button type="button" onClick={() => setAberta(abre ? null : l.id)} className="grid w-full min-w-0 gap-1.5 px-3.5 py-3 text-left">
                    <div className="flex min-w-0 items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium">{l.nome}</span>
                      <span className="shrink-0 text-sm tabular-nums">
                        {formatarMoeda(l.pago)}
                        {l.orcado > 0 && <span className="text-xs text-muted-foreground"> / {formatarMoeda(l.orcado)}</span>}
                      </span>
                    </div>
                    {l.orcado > 0 && <Barra orcado={l.orcado} pago={l.pago} previsto={l.previsto} />}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        {l.n} lançamento{l.n === 1 ? "" : "s"}
                      </span>
                      {l.previsto > 0 && <span className="text-amber-300">+ {formatarMoeda(l.previsto)} previsto</span>}
                      {l.flash > 0 && <span className="text-violet-300">{formatarMoeda(l.flash)} no Flash</span>}
                      {l.orcado > 0 ? <Falta orcado={l.orcado} usado={l.pago + l.previsto} /> : l.id !== SEM && <span>sem orçamento</span>}
                      <ChevronDownIcon className={cn("ml-auto size-3.5 transition-transform", abre && "rotate-180")} />
                    </div>
                  </button>
                  {abre && (
                    <ul className="grid divide-y border-t">
                      {l.itens.map((t) => (
                        <li key={t.id} className="flex min-w-0 items-center gap-2 px-3.5 py-2 text-xs">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">{nomeDe(t)}</span>
                            <span className="block text-muted-foreground">
                              {dataCurta(t.data)} · {nomeConta(t)}
                              {t.categoria && t.categoria.id !== l.id ? ` · ${t.categoria.nome}` : ""}
                              {t.status === "pendente" ? " · previsto" : ""}
                            </span>
                          </span>
                          <span className={cn("shrink-0 tabular-nums", t.natureza === "estorno" ? "text-emerald-400" : t.status === "pendente" && "text-amber-300")}>
                            {t.natureza === "estorno" ? "+" : "−"}
                            {formatarMoeda(t.valor)}
                          </span>
                        </li>
                      ))}
                      {l.itens.length === 0 && <li className="px-3.5 py-3 text-xs text-muted-foreground">Nenhum lançamento nesta categoria ainda.</li>}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </>
  )
}

function Barra({ orcado, pago, previsto }: { orcado: number; pago: number; previsto: number }) {
  const p = Math.min(1, Math.max(0, pago / orcado))
  const q = Math.min(1 - p, Math.max(0, previsto / orcado))
  const passou = pago + previsto > orcado + 0.005
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full", passou ? "bg-rose-500" : p > 0.85 ? "bg-amber-400" : "bg-emerald-500")} style={{ width: `${p * 100}%` }} />
      <div className="h-full bg-amber-400/40" style={{ width: `${q * 100}%` }} />
    </div>
  )
}

function Falta({ orcado, usado }: { orcado: number; usado: number }) {
  const resto = r2(orcado - usado)
  return resto >= 0 ? <span className="text-emerald-300">faltam {formatarMoeda(resto)}</span> : <span className="font-medium text-rose-300">passou {formatarMoeda(-resto)}</span>
}

function EditarOrcamento({
  cfg,
  mes,
  raizes,
  onSalvar,
  onCancelar,
}: {
  cfg: ConfigOrcamento
  mes: string
  raizes: { id: string; nome: string }[]
  onSalvar: (c: ConfigOrcamento) => void
  onCancelar: () => void
}) {
  const [valores, setValores] = useState<Record<string, number>>(() => Object.fromEntries(raizes.map((c) => [c.id, valorDoOrcamento(cfg, mes, c.id)])))
  const [soEsteMes, setSoEsteMes] = useState(false)
  const [calculando, setCalculando] = useState(false)
  const { modo } = useModo()
  const chave = mes.slice(0, 7)

  async function usarMedia() {
    setCalculando(true)
    try {
      // Média dos 3 meses fechados antes deste
      const ini = somarMeses(mes, -3)
      const lista = await buscarGastos(ini, somarDias(mes, -1))
      const cats = await supabase!.from("categorias").select("id, categoria_pai_id").eq("tipo", "despesa")
      const pai = new Map(((cats.data ?? []) as { id: string; categoria_pai_id: string | null }[]).map((c) => [c.id, c.categoria_pai_id ?? c.id]))
      const soma = new Map<string, number>()
      for (const t of lista) {
        // Respeita o modo do app (Só pessoal não conta Brick/empresa)
        if (!t.categoria_id || !noModo(modo, t)) continue
        const raiz = pai.get(t.categoria_id) ?? t.categoria_id
        soma.set(raiz, (soma.get(raiz) ?? 0) + (t.natureza === "estorno" ? -t.valor : t.valor))
      }
      setValores((v) => {
        const novo = { ...v }
        for (const c of raizes) if (!novo[c.id] && (soma.get(c.id) ?? 0) > 0) novo[c.id] = Math.round((soma.get(c.id)! / 3) / 10) * 10
        return novo
      })
      toast.success("Preenchido com a média dos últimos 3 meses", {
        description: `Só nas categorias vazias${modo === "tudo" ? "" : modo === "pessoal" ? ", só o pessoal" : ", só a empresa"}. Confira e salve.`,
      })
    } catch (e) {
      toast.error("Não foi possível calcular", { description: (e as Error).message })
    } finally {
      setCalculando(false)
    }
  }

  function salvar() {
    const limpo = Object.fromEntries(Object.entries(valores).filter(([, v]) => v > 0))
    if (soEsteMes) onSalvar({ ...cfg, meses: { ...cfg.meses, [chave]: Object.fromEntries(raizes.map((c) => [c.id, valores[c.id] ?? 0])) } })
    else {
      const meses = { ...cfg.meses }
      delete meses[chave]
      onSalvar({ ...cfg, padrao: limpo, meses })
    }
  }

  const total = Object.values(valores).reduce((s, v) => s + (v || 0), 0)
  return (
    <div className="grid min-w-0 gap-3">
      <Card className="gap-3 px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">Quanto prevê gastar por mês</p>
          <p className="text-sm tabular-nums">{formatarMoeda(total)}</p>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" onClick={() => setSoEsteMes(false)} className={cn("rounded-lg border px-2 py-1.5 text-xs text-muted-foreground", !soEsteMes && "border-primary bg-primary/10 text-foreground")}>
            Todos os meses
          </button>
          <button type="button" onClick={() => setSoEsteMes(true)} className={cn("rounded-lg border px-2 py-1.5 text-xs text-muted-foreground", soEsteMes && "border-primary bg-primary/10 text-foreground")}>
            Só {nomeCompetencia(mes).toLowerCase()}
          </button>
        </div>
        <Button variant="outline" size="sm" disabled={calculando} onClick={() => void usarMedia()}>
          <SparklesIcon /> {calculando ? "Calculando..." : "Preencher com a média dos últimos 3 meses"}
        </Button>
        <ul className="grid gap-2">
          {raizes.map((c) => (
            <li key={c.id} className="grid grid-cols-[1fr_9rem] items-center gap-2">
              <span className="min-w-0 truncate text-sm">{c.nome}</span>
              <MoneyInput value={valores[c.id] || null} onValueChange={(v) => setValores((x) => ({ ...x, [c.id]: v ?? 0 }))} />
            </li>
          ))}
        </ul>
      </Card>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button onClick={salvar}>Salvar</Button>
      </div>
    </div>
  )
}
