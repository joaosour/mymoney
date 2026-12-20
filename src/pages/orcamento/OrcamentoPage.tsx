// Orçamento pessoal do mês: só as despesas pessoais (cartão pela data da compra, débito, Pix, boleto e
// Flash), cada uma com um tipo (fixo, comum, eventual) e um nível (A a D). Veja lib/orcamento.
//
// O que a tela mostra:
// - Renda x gastos: quanto entrou (ou a renda planejada), quanto saiu e o que sobra.
// - Previsível (fixo + comum) contra o limite de cada categoria: aqui se vê se até o que é de todo mês
//   passou do combinado.
// - Eventuais contra a cota do mês (bateria da moto, lavagem, presente...).
// - Por nível: quanto foi em cada um, em % da renda, e se passou do máximo.
// - Por etiqueta (ex.: tudo de um relacionamento, de uma viagem), cruzando as categorias.
// - Cada categoria abre os gastos; tocar num gasto troca a categoria, o tipo ou o nível dele.
// Empresa (Brick, iPhone) e trocas/empréstimos ficam fora. A parte dos outros numa conta dividida não conta.
import { useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, EyeIcon, EyeOffIcon, LightbulbIcon, PencilIcon, SparklesIcon, TagIcon } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { CampoCategoria } from "@/components/campos"
import { PageHeader } from "@/components/layout/PageHeader"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, nomeCompetencia, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { minhaParte } from "@/lib/divisao"
import { formatarMoeda } from "@/lib/format"
import { ehEmpresa } from "@/lib/modo"
import {
  classeDaCategoria,
  classesResolvidas,
  montarOrcamento,
  NIVEIS,
  NIVEIS_GASTO,
  ORCAMENTO_PADRAO,
  TIPOS,
  TIPOS_GASTO,
  valorDoOrcamento,
  type ClasseCategoria,
  type ConfigOrcamento,
  type GastoOrc,
  type NivelGasto,
  type TipoGasto,
} from "@/lib/orcamento"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Categoria, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const r2 = (v: number) => Math.round(v * 100) / 100

type Linha = Transacao & { cartao?: { nome: string } | null; orc_tipo?: TipoGasto | null; orc_nivel?: NivelGasto | null }
type Gasto = GastoOrc & { t: Linha }

const COR_NIVEL: Record<NivelGasto, { barra: string; texto: string; chip: string }> = {
  A: { barra: "bg-emerald-500", texto: "text-emerald-300", chip: "border-emerald-500/50 bg-emerald-500/15 text-emerald-200" },
  B: { barra: "bg-sky-500", texto: "text-sky-300", chip: "border-sky-500/50 bg-sky-500/15 text-sky-200" },
  C: { barra: "bg-amber-400", texto: "text-amber-300", chip: "border-amber-400/50 bg-amber-400/15 text-amber-200" },
  D: { barra: "bg-rose-500", texto: "text-rose-300", chip: "border-rose-500/50 bg-rose-500/15 text-rose-200" },
}
const COR_TIPO: Record<TipoGasto, string> = {
  fixo: "border-violet-500/50 bg-violet-500/15 text-violet-200",
  comum: "border-slate-400/40 bg-slate-400/10 text-slate-200",
  eventual: "border-orange-500/50 bg-orange-500/15 text-orange-200",
}

/** Despesas pessoais (e estornos) com data entre `inicio` e `fim`: a minha parte, sem trocas */
async function buscarGastos(inicio: string, fim: string): Promise<Gasto[]> {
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
  return (r.data as Linha[])
    .filter((t) => !t.troca && !ehEmpresa(t))
    .map((t) => {
      const valor = minhaParte(t)
      return {
        id: t.id,
        valor,
        estorno: t.natureza === "estorno",
        pendente: t.status === "pendente",
        categoria_id: t.categoria_id,
        orc_tipo: t.orc_tipo ?? null,
        orc_nivel: t.orc_nivel ?? null,
        etiquetas: (t.etiquetas ?? []).filter((e) => e !== "iPhone"),
        t: { ...t, valor },
      }
    })
}

/** Receitas pessoais do período (sem trocas, devoluções de empréstimo e empresa) */
async function buscarRenda(inicio: string, fim: string) {
  if (!supabase) return { total: 0, meses: new Set<string>() }
  const r = await supabase
    .from("transacoes")
    .select("valor, data, entidade, etiquetas, troca, categoria:categorias(nome)")
    .eq("natureza", "receita")
    .gte("data", inicio)
    .lte("data", fim)
    .limit(3000)
  if (r.error) throw new Error(r.error.message)
  const lista = (r.data as unknown as Pick<Transacao, "valor" | "data" | "entidade" | "etiquetas" | "troca" | "categoria">[]).filter((t) => !t.troca && !ehEmpresa(t))
  return { total: r2(lista.reduce((s, t) => s + Number(t.valor), 0)), meses: new Set(lista.map((t) => t.data.slice(0, 7))) }
}

export function OrcamentoPage() {
  const [mes, setMes] = useState(() => primeiroDiaDoMes(hojeISO()))
  const fim = somarDias(somarMeses(mes, 1), -1)
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const cfg: ConfigOrcamento = { ...ORCAMENTO_PADRAO, ...(config.data?.orcamento ?? {}) }
  const categorias = useCategorias("despesa")
  const contas = useContas()
  const [aberta, setAberta] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)
  const [mexendo, setMexendo] = useState<(Linha & { tipo: TipoGasto; nivel: NivelGasto }) | null>(null)

  const gastos = useQuery({ queryKey: ["lancamentos", "orcamento", mes], queryFn: () => buscarGastos(mes, fim) })
  const renda = useQuery({ queryKey: ["lancamentos", "orcamento-renda", mes], queryFn: () => buscarRenda(mes, fim) })

  const r = useMemo(
    () => montarOrcamento({ gastos: gastos.data ?? [], categorias: categorias.data ?? [], cfg, mes, rendaRecebida: renda.data?.total ?? 0 }),
    [gastos.data, categorias.data, config.data, mes, renda.data],
  )
  const nomeConta = (t: Linha) => (t.cartao_id ? (t.cartao?.nome ?? "Cartão") : ((contas.data ?? []).find((c) => c.id === t.conta_id)?.nome ?? ""))
  const semCategoria = r.linhas.find((l) => l.id === "__sem__")
  const configurado = Object.keys(cfg.categorias ?? {}).length > 0

  return (
    <>
      <PageHeader titulo="Orçamento" descricao="Só as despesas pessoais (cartão, débito, Pix). Separa o que é de todo mês do eventual e mostra o peso de cada nível de prioridade.">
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
          categorias={categorias.data ?? []}
          onSalvar={(novo) => {
            salvar.mutate({ chave: "orcamento", valor: novo })
            setEditando(false)
            toast.success("Orçamento salvo")
          }}
          onCancelar={() => setEditando(false)}
        />
      ) : (
        <div className="grid min-w-0 gap-3">
          {/* Renda x gastos */}
          <Card className="gap-2 px-4 py-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs text-muted-foreground">Gasto pessoal no mês</p>
              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setEditando(true)}>
                <PencilIcon /> Configurar
              </Button>
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {formatarMoeda(r.total)}
              {r.renda > 0 && <span className="text-sm font-normal text-muted-foreground"> de {formatarMoeda(r.renda)} de renda</span>}
            </p>
            {r.renda > 0 && <BarraSimples valor={r.total} limite={r.renda} />}
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
              {r.renda > 0 ? (
                <>
                  <span>{Math.round((r.total / r.renda) * 100)}% da renda</span>
                  {r.sobra >= 0 ? <span className="text-emerald-300">sobram {formatarMoeda(r.sobra)}</span> : <span className="font-medium text-rose-300">faltam {formatarMoeda(-r.sobra)}</span>}
                  <span>{r.rendaPlanejada ? "renda planejada" : "renda = o que entrou no mês"}</span>
                </>
              ) : (
                <span>Sem renda pessoal no mês. Informe a renda planejada em “Configurar”.</span>
              )}
            </p>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {TIPOS_GASTO.map((tp) => (
                <div key={tp} className={cn("rounded-lg border px-2 py-1.5", COR_TIPO[tp])}>
                  <p className="text-[10px] uppercase opacity-80">{TIPOS[tp].nome}</p>
                  <p className="text-sm font-semibold tabular-nums">{formatarMoeda(r.porTipo[tp])}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Previsível x eventual */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="gap-1.5 px-4 py-3">
              <p className="text-xs font-medium">Fixo + comum (o de todo mês)</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatarMoeda(r.previsivel.orcado > 0 ? r.previsivel.usado : r.previsivel.total)}
                {r.previsivel.orcado > 0 && <span className="text-xs font-normal text-muted-foreground"> / {formatarMoeda(r.previsivel.orcado)}</span>}
              </p>
              {r.previsivel.orcado > 0 && r.previsivel.semLimite !== 0 && (
                <p className="text-[11px] text-muted-foreground tabular-nums">+ {formatarMoeda(r.previsivel.semLimite)} em categorias sem limite</p>
              )}
              {r.previsivel.orcado > 0 && <BarraSimples valor={r.previsivel.usado} limite={r.previsivel.orcado} />}
              <p className="text-[11px] text-muted-foreground">
                {r.previsivel.orcado === 0
                  ? "Defina o limite de cada categoria em “Configurar”."
                  : r.previsivel.passaram
                    ? <span className="text-rose-300">{r.previsivel.passaram} categoria{r.previsivel.passaram > 1 ? "s passaram" : " passou"} do limite, mesmo sem os eventuais</span>
                    : "Todas as categorias dentro do limite"}
              </p>
            </Card>
            <Card className="gap-1.5 px-4 py-3">
              <p className="text-xs font-medium">Eventuais (fora do previsto)</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatarMoeda(r.eventuais.usado)}
                {r.eventuais.cota > 0 && <span className="text-xs font-normal text-muted-foreground"> / {formatarMoeda(r.eventuais.cota)}</span>}
              </p>
              {r.eventuais.cota > 0 && <BarraSimples valor={r.eventuais.usado} limite={r.eventuais.cota} />}
              <p className="text-[11px] text-muted-foreground">
                {r.eventuais.cota > 0 ? <Falta orcado={r.eventuais.cota} usado={r.eventuais.usado} /> : "Reserve uma cota mensal para o que não é de todo mês em “Configurar”."}
              </p>
            </Card>
          </div>

          <CardNiveis niveis={r.niveis} total={r.total} temRenda={r.renda > 0} />

          {r.etiquetas.length > 0 && (
            <Card className="gap-2 px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs font-medium">
                <TagIcon className="size-3.5 text-sky-300" /> Por etiqueta (cruza as categorias)
              </p>
              <ul className="grid gap-1 text-sm">
                {r.etiquetas.map((e) => (
                  <li key={e.nome} className="flex justify-between gap-2">
                    <span className="truncate">{e.nome}</span>
                    <span className="tabular-nums">{formatarMoeda(e.valor)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Sugestoes semCategoria={semCategoria ? { n: semCategoria.itens.length, valor: r2(semCategoria.previsivel + semCategoria.eventual) } : null} configurado={configurado} etiquetas={r.etiquetas.length > 0} onConfigurar={() => setEditando(true)} />

          {/* Categorias */}
          <ul className="grid min-w-0 gap-2">
            {r.linhas.map((l) => {
              const abre = aberta === l.id
              return (
                <li key={l.id} className="min-w-0 rounded-xl border bg-card">
                  <button type="button" onClick={() => setAberta(abre ? null : l.id)} className="grid w-full min-w-0 gap-1.5 px-3.5 py-3 text-left">
                    <div className="flex min-w-0 items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium">{l.nome}</span>
                      <span className="shrink-0 text-sm tabular-nums">
                        {formatarMoeda(l.previsivel)}
                        {l.orcado > 0 && <span className="text-xs text-muted-foreground"> / {formatarMoeda(l.orcado)}</span>}
                      </span>
                    </div>
                    {l.orcado > 0 && <BarraSimples valor={l.previsivel} limite={l.orcado} pendente={l.previstoPendente} />}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        {l.itens.length} gasto{l.itens.length === 1 ? "" : "s"}
                      </span>
                      {l.eventual !== 0 && <span className="text-orange-300">+ {formatarMoeda(l.eventual)} eventual</span>}
                      {l.previstoPendente > 0 && <span className="text-amber-300">{formatarMoeda(l.previstoPendente)} previsto</span>}
                      {l.orcado > 0 ? <Falta orcado={l.orcado} usado={l.previsivel} /> : l.id !== "__sem__" && <span>sem limite</span>}
                      <ChevronDownIcon className={cn("ml-auto size-3.5 transition-transform", abre && "rotate-180")} />
                    </div>
                  </button>
                  {abre && (
                    <ul className="grid divide-y border-t">
                      {l.itens.map((g) => (
                        <li key={g.id}>
                          <button type="button" onClick={() => setMexendo({ ...g.t, tipo: g.tipo, nivel: g.nivel })} className="flex w-full min-w-0 items-center gap-2 px-3.5 py-2 text-left text-xs hover:bg-muted/30">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm">{nomeDe(g.t)}</span>
                              <span className="block truncate text-muted-foreground">
                                {dataCurta(g.t.data)} · {nomeConta(g.t)}
                                {g.t.categoria && g.t.categoria.id !== l.id ? ` · ${g.t.categoria.nome}` : ""}
                                {g.pendente ? " · previsto" : ""}
                              </span>
                              <span className="mt-1 flex gap-1">
                                <Chip className={COR_TIPO[g.tipo]} marcado={!!g.orc_tipo}>
                                  {TIPOS[g.tipo].nome}
                                </Chip>
                                <Chip className={COR_NIVEL[g.nivel].chip} marcado={!!g.orc_nivel}>
                                  {g.nivel} · {NIVEIS[g.nivel].nome}
                                </Chip>
                              </span>
                            </span>
                            <span className={cn("shrink-0 text-right tabular-nums", g.estorno ? "text-emerald-400" : g.pendente && "text-amber-300")}>
                              {g.estorno ? "+" : "−"}
                              {formatarMoeda(g.valor)}
                            </span>
                          </button>
                        </li>
                      ))}
                      {l.itens.length === 0 && <li className="px-3.5 py-3 text-xs text-muted-foreground">Nenhum gasto nesta categoria ainda.</li>}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
          {r.fora > 0 && (
            <p className="px-1 text-[11px] text-muted-foreground">
              {formatarMoeda(r.fora)} em categorias fora do orçamento (ex.: trocas, movimentação). Dá para trazer de volta em “Configurar”.
            </p>
          )}
        </div>
      )}

      <ReclassificarDialog item={mexendo} onFechar={() => setMexendo(null)} />
    </>
  )
}

function Chip({ className, marcado, children }: { className: string; marcado?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("shrink-0 rounded-full border px-1.5 py-px text-[10px] font-medium", className, marcado && "ring-1 ring-white/60")} title={marcado ? "Trocado só neste gasto" : undefined}>
      {children}
    </span>
  )
}

function BarraSimples({ valor, limite, pendente = 0 }: { valor: number; limite: number; pendente?: number }) {
  const pago = valor - pendente
  const p = Math.min(1, Math.max(0, pago / limite))
  const q = Math.min(1 - p, Math.max(0, pendente / limite))
  const passou = valor > limite + 0.005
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

function CardNiveis({ niveis, total, temRenda }: { niveis: ReturnType<typeof montarOrcamento>["niveis"]; total: number; temRenda: boolean }) {
  const passou = niveis.filter((n) => n.passou)
  return (
    <Card className="gap-2.5 px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium">Por nível de prioridade</p>
        <p className="text-[11px] text-muted-foreground">{temRenda ? "% da renda · máximo" : "% do planejado · máximo"}</p>
      </div>
      {total > 0 && (
        <div className="flex h-3 overflow-hidden rounded-full bg-muted">
          {niveis.map((n) => (
            <div key={n.nivel} className={COR_NIVEL[n.nivel].barra} style={{ width: `${Math.max(0, n.doTotal)}%` }} title={`${n.nivel}: ${Math.round(n.doTotal)}% do gasto`} />
          ))}
        </div>
      )}
      <ul className="grid gap-1.5">
        {niveis.map((n) => (
          <li key={n.nivel} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-2 text-sm">
            <span className={cn("flex size-6 items-center justify-center rounded-md border text-xs font-bold", COR_NIVEL[n.nivel].chip)}>{n.nivel}</span>
            <span className="min-w-0">
              <span className="block truncate">{NIVEIS[n.nivel].nome}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{NIVEIS[n.nivel].desc}</span>
            </span>
            <span className="text-right tabular-nums">
              {formatarMoeda(n.valor)}
              <span className={cn("block text-[11px]", n.passou ? "font-medium text-rose-300" : "text-muted-foreground")}>
                {n.pct === null ? "—" : `${n.pct.toLocaleString("pt-BR", { maximumFractionDigits: n.pct < 10 ? 1 : 0 })}%`} · máx {n.max}%
              </span>
            </span>
          </li>
        ))}
      </ul>
      {passou.length > 0 && (
        <p className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
          {passou.map((n) => `${n.nivel} (${NIVEIS[n.nivel].nome.toLowerCase()})`).join(" e ")} passou do máximo. Veja nas categorias abaixo quais gastos são desse nível.
        </p>
      )}
    </Card>
  )
}

function Sugestoes({
  semCategoria,
  configurado,
  etiquetas,
  onConfigurar,
}: {
  semCategoria: { n: number; valor: number } | null
  configurado: boolean
  etiquetas: boolean
  onConfigurar: () => void
}) {
  const itens: React.ReactNode[] = []
  if (!configurado)
    itens.push(
      <>
        O tipo e o nível de cada categoria estão sugeridos pelo nome.{" "}
        <button type="button" className="text-sky-300 underline-offset-2 hover:underline" onClick={onConfigurar}>
          Confira em Configurar
        </button>
        .
      </>,
    )
  if (semCategoria && semCategoria.n > 0)
    itens.push(
      <>
        {semCategoria.n} gasto{semCategoria.n > 1 ? "s" : ""} sem categoria ({formatarMoeda(semCategoria.valor)}) contam como comum, nível B.{" "}
        <Link to="/classificar" className="text-sky-300 underline-offset-2 hover:underline">
          Classificar
        </Link>
      </>,
    )
  if (!etiquetas) itens.push(<>Para saber quanto vai num assunto que passa por várias categorias (um relacionamento, uma viagem), use a mesma etiqueta nos gastos: ela aparece aqui somada.</>)
  if (!itens.length) return null
  return (
    <Card className="gap-1.5 px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs font-medium">
        <LightbulbIcon className="size-3.5 text-amber-300" /> Sugestões
      </p>
      <ul className="grid list-disc gap-1 pl-4 text-[11px] text-muted-foreground">
        {itens.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Trocar a categoria, o tipo ou o nível de um gasto

function ReclassificarDialog({ item, onFechar }: { item: (Linha & { tipo: TipoGasto; nivel: NivelGasto }) | null; onFechar: () => void }) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">{item && <FormReclassificar item={item} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormReclassificar({ item, onFechar }: { item: Linha & { tipo: TipoGasto; nivel: NivelGasto }; onFechar: () => void }) {
  const qc = useQueryClient()
  const categorias = useCategorias("despesa")
  const config = useConfiguracoes()
  const [categoriaId, setCategoriaId] = useState<string | null>(item.categoria_id)
  const [tipo, setTipo] = useState<TipoGasto | null>(item.orc_tipo ?? null)
  const [nivel, setNivel] = useState<NivelGasto | null>(item.orc_nivel ?? null)
  const [salvando, setSalvando] = useState(false)
  const cats = new Map((categorias.data ?? []).map((c) => [c.id, c]))
  const daCategoria = classeDaCategoria(categoriaId, cats, config.data?.orcamento?.categorias)

  async function salvar() {
    if (!supabase) return
    setSalvando(true)
    try {
      const { error } = await supabase.from("transacoes").update({ categoria_id: categoriaId, orc_tipo: tipo, orc_nivel: nivel }).eq("id", item.id)
      if (error) throw new Error(error.message)
      await qc.invalidateQueries({ queryKey: ["lancamentos"] })
      toast.success("Gasto reclassificado")
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader className="min-w-0">
        <DialogTitle className="truncate">{nomeDe(item)}</DialogTitle>
        <DialogDescription className="text-xs">
          {formatarMoeda(item.valor)} em {dataCurta(item.data)}. O tipo e o nível vêm da categoria; troque aqui só se este gasto for diferente.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Categoria</p>
        <CampoCategoria tipo="despesa" valor={categoriaId} onChange={setCategoriaId} descricao={item.descricao} />
      </div>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Tipo</p>
        <div className="flex flex-wrap gap-1.5">
          <BotaoOpcao ativo={tipo === null} onClick={() => setTipo(null)}>
            Da categoria ({TIPOS[daCategoria.tipo].nome})
          </BotaoOpcao>
          {TIPOS_GASTO.map((tp) => (
            <BotaoOpcao key={tp} ativo={tipo === tp} onClick={() => setTipo(tp)} cor={COR_TIPO[tp]}>
              {TIPOS[tp].nome}
            </BotaoOpcao>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">{TIPOS[tipo ?? daCategoria.tipo].desc}</p>
      </div>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Nível</p>
        <div className="flex flex-wrap gap-1.5">
          <BotaoOpcao ativo={nivel === null} onClick={() => setNivel(null)}>
            Da categoria ({daCategoria.nivel})
          </BotaoOpcao>
          {NIVEIS_GASTO.map((n) => (
            <BotaoOpcao key={n} ativo={nivel === n} onClick={() => setNivel(n)} cor={COR_NIVEL[n].chip}>
              {n} · {NIVEIS[n].nome}
            </BotaoOpcao>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">{NIVEIS[nivel ?? daCategoria.nivel].desc}</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}

function BotaoOpcao({ ativo, onClick, cor, children, pequeno }: { ativo: boolean; onClick: () => void; cor?: string; children: React.ReactNode; pequeno?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "rounded-full border text-muted-foreground",
        pequeno ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        ativo && (cor ?? "border-primary bg-primary/15 text-foreground"),
        ativo && "font-medium",
      )}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Configurar: limites, tipo e nível das categorias, renda, cota dos eventuais e máximo dos níveis

function EditarOrcamento({
  cfg,
  mes,
  categorias,
  onSalvar,
  onCancelar,
}: {
  cfg: ConfigOrcamento
  mes: string
  categorias: Categoria[]
  onSalvar: (c: ConfigOrcamento) => void
  onCancelar: () => void
}) {
  const raizes = categorias.filter((c) => c.nivel === 0)
  const filhasDe = (id: string) => categorias.filter((c) => c.categoria_pai_id === id)
  const [aba, setAba] = useState<"categorias" | "renda">("categorias")
  const [valores, setValores] = useState<Record<string, number>>(() => Object.fromEntries(raizes.map((c) => [c.id, valorDoOrcamento(cfg, mes, c.id)])))
  const [classes, setClasses] = useState<Record<string, ClasseCategoria>>(() => ({ ...(cfg.categorias ?? {}) }))
  const [renda, setRenda] = useState<number | null>(cfg.renda ?? null)
  const [eventuais, setEventuais] = useState<number | null>(cfg.eventuais ?? null)
  const [maxNivel, setMaxNivel] = useState<Record<NivelGasto, number>>(() => Object.fromEntries(NIVEIS_GASTO.map((n) => [n, cfg.maxNivel?.[n] ?? NIVEIS[n].max])) as Record<NivelGasto, number>)
  const [soEsteMes, setSoEsteMes] = useState(false)
  const [calculando, setCalculando] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  const [verFora, setVerFora] = useState(false)
  const chave = mes.slice(0, 7)
  const cats = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias])
  const classe = (id: string) => classeDaCategoria(id, cats, classes)
  const mudar = (id: string, campos: ClasseCategoria) => setClasses((x) => ({ ...x, [id]: { ...x[id], ...campos } }))
  const ativas = raizes.filter((c) => !classe(c.id).fora)
  const fora = raizes.filter((c) => classe(c.id).fora)

  /** Média dos 3 meses antes deste: limite do previsível por categoria, cota dos eventuais e a renda */
  async function usarMedia() {
    setCalculando(true)
    try {
      const ini = somarMeses(mes, -3)
      const ate = somarDias(mes, -1)
      const [lista, rec] = await Promise.all([buscarGastos(ini, ate), buscarRenda(ini, ate)])
      const r = montarOrcamento({ gastos: lista, categorias, cfg: { ...cfg, categorias: classes, padrao: {}, meses: {} }, mes, rendaRecebida: 0 })
      // Só os meses que têm dados (o app pode ter começado há menos de 3 meses)
      const meses = Math.max(1, new Set([...lista.map((g) => g.t.data.slice(0, 7)), ...rec.meses]).size)
      setValores((v) => {
        const novo = { ...v }
        for (const l of r.linhas) if (l.id !== "__sem__" && !novo[l.id] && l.previsivel > 0) novo[l.id] = Math.round(l.previsivel / meses / 10) * 10
        return novo
      })
      if (!eventuais && r.eventuais.usado > 0) setEventuais(Math.round(r.eventuais.usado / meses / 10) * 10)
      if (!renda && rec.total > 0) setRenda(Math.round(rec.total / meses / 10) * 10)
      toast.success(`Preenchido com a média de ${meses} mês${meses > 1 ? "es" : ""}`, { description: "Só nos campos vazios, só o pessoal e sem os eventuais nos limites. Confira e salve." })
    } catch (e) {
      toast.error("Não foi possível calcular", { description: (e as Error).message })
    } finally {
      setCalculando(false)
    }
  }

  function salvar() {
    const limpo = Object.fromEntries(Object.entries(valores).filter(([id, v]) => v > 0 && !classe(id).fora))
    const base: ConfigOrcamento = {
      ...cfg,
      categorias: classes,
      renda: renda && renda > 0 ? renda : null,
      eventuais: eventuais ?? 0,
      maxNivel,
      resolvidas: classesResolvidas(categorias, classes),
    }
    if (soEsteMes) onSalvar({ ...base, meses: { ...cfg.meses, [chave]: Object.fromEntries(raizes.map((c) => [c.id, valores[c.id] ?? 0])) } })
    else {
      const meses = { ...cfg.meses }
      delete meses[chave]
      onSalvar({ ...base, padrao: limpo, meses })
    }
  }

  const totalLimites = ativas.reduce((s, c) => s + (valores[c.id] || 0), 0)
  const planejado = totalLimites + (eventuais || 0)
  const somaMax = NIVEIS_GASTO.reduce((s, n) => s + (maxNivel[n] || 0), 0)

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-lg border p-0.5">
        {(
          [
            ["categorias", "Categorias e limites"],
            ["renda", "Renda e níveis"],
          ] as const
        ).map(([a, rot]) => (
          <button key={a} type="button" onClick={() => setAba(a)} className={cn("rounded-md py-1.5 text-xs font-medium text-muted-foreground", aba === a && "bg-primary text-primary-foreground")}>
            {rot}
          </button>
        ))}
      </div>

      <Card className="gap-1 px-4 py-3 text-sm">
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Limites (fixo + comum)</span>
          <span className="tabular-nums">{formatarMoeda(totalLimites)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Cota dos eventuais</span>
          <span className="tabular-nums">{formatarMoeda(eventuais || 0)}</span>
        </div>
        <div className="flex justify-between gap-2 border-t pt-1 font-medium">
          <span>Planejado no mês</span>
          <span className="tabular-nums">{formatarMoeda(planejado)}</span>
        </div>
        {renda ? (
          <p className={cn("text-[11px]", planejado > renda ? "text-rose-300" : "text-emerald-300")}>
            {planejado > renda ? `Passa da renda em ${formatarMoeda(planejado - renda)}` : `Cabe na renda: sobram ${formatarMoeda(renda - planejado)} (${Math.round(((renda - planejado) / renda) * 100)}%)`}
          </p>
        ) : null}
        <Button variant="outline" size="sm" className="mt-1" disabled={calculando} onClick={() => void usarMedia()}>
          <SparklesIcon /> {calculando ? "Calculando..." : "Preencher com a média dos últimos meses"}
        </Button>
      </Card>

      {aba === "categorias" ? (
        <Card className="gap-3 px-3 py-3">
          <div className="grid grid-cols-2 gap-1">
            <button type="button" onClick={() => setSoEsteMes(false)} className={cn("rounded-lg border px-2 py-1.5 text-xs text-muted-foreground", !soEsteMes && "border-primary bg-primary/10 text-foreground")}>
              Limites de todo mês
            </button>
            <button type="button" onClick={() => setSoEsteMes(true)} className={cn("rounded-lg border px-2 py-1.5 text-xs text-muted-foreground", soEsteMes && "border-primary bg-primary/10 text-foreground")}>
              Só {nomeCompetencia(mes).toLowerCase()}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            O limite vale para o fixo + comum da categoria. Toque no nome para ver as subcategorias: cada uma pode ter outro tipo e nível (ex.: Transporte comum, mas a manutenção da moto eventual). Cor clara = sugerido pelo nome.
          </p>
          <ul className="grid gap-2">
            {ativas.map((c) => {
              const filhas = filhasDe(c.id)
              const abre = aberta === c.id
              return (
                <li key={c.id} className="grid gap-1.5 rounded-lg border p-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <button type="button" onClick={() => setAberta(abre ? null : c.id)} className="flex min-w-0 flex-1 items-center gap-1 text-left text-sm font-medium">
                      <span className="truncate">{c.nome}</span>
                      {filhas.length > 0 && (
                        <span className="flex shrink-0 items-center text-[11px] font-normal text-muted-foreground">
                          · {filhas.length} sub <ChevronDownIcon className={cn("size-3.5 transition-transform", abre && "rotate-180")} />
                        </span>
                      )}
                    </button>
                    <MoneyInput value={valores[c.id] || null} onValueChange={(v) => setValores((x) => ({ ...x, [c.id]: v ?? 0 }))} aria-label={`Limite de ${c.nome}`} className="h-8 w-28 shrink-0" />
                    <button type="button" aria-label={`Tirar ${c.nome} do orçamento`} title="Tirar do orçamento (ex.: empresa)" onClick={() => mudar(c.id, { fora: true })} className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground">
                      <EyeOffIcon className="size-4" />
                    </button>
                  </div>
                  <EscolhaClasse classe={classe(c.id)} onTipo={(tipo) => mudar(c.id, { tipo })} onNivel={(nivel) => mudar(c.id, { nivel })} />
                  {abre &&
                    filhas.map((f) => (
                      <div key={f.id} className="ml-3 grid gap-1 border-l pl-2.5">
                        <span className="text-xs">{f.nome}</span>
                        <EscolhaClasse classe={classe(f.id)} onTipo={(tipo) => mudar(f.id, { tipo })} onNivel={(nivel) => mudar(f.id, { nivel })} />
                      </div>
                    ))}
                </li>
              )
            })}
          </ul>
          {fora.length > 0 && (
            <div className="grid gap-1.5">
              <button type="button" onClick={() => setVerFora((v) => !v)} className="flex items-center gap-1 text-left text-xs text-muted-foreground">
                Fora do orçamento ({fora.length}): empresa, trocas, movimentação <ChevronDownIcon className={cn("size-3.5 transition-transform", verFora && "rotate-180")} />
              </button>
              {verFora &&
                fora.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-dashed px-2.5 py-1.5 text-xs text-muted-foreground">
                    <span className="truncate">{c.nome}</span>
                    <button type="button" onClick={() => mudar(c.id, { fora: false })} className="flex shrink-0 items-center gap-1 text-sky-300">
                      <EyeIcon className="size-3.5" /> Trazer de volta
                    </button>
                  </div>
                ))}
            </div>
          )}
        </Card>
      ) : (
        <Card className="gap-3 px-4 py-3">
          <div className="grid gap-1">
            <p className="text-sm font-medium">Renda pessoal do mês</p>
            <p className="text-[11px] text-muted-foreground">Vazio = usa o que entrou de receita pessoal no mês (sem trocas e sem a empresa).</p>
            <MoneyInput value={renda} onValueChange={setRenda} aria-label="Renda pessoal do mês" className="h-9" />
          </div>
          <div className="grid gap-1">
            <p className="text-sm font-medium">Cota dos eventuais</p>
            <p className="text-[11px] text-muted-foreground">Quanto separar por mês para o que não é de todo mês (manutenção, lavagem, presente, roupa).</p>
            <MoneyInput value={eventuais} onValueChange={setEventuais} aria-label="Cota dos eventuais" className="h-9" />
          </div>
          <div className="grid gap-1.5">
            <p className="text-sm font-medium">Máximo de cada nível (% da renda)</p>
            <p className="text-[11px] text-muted-foreground">Parecido com a regra 50/30/20: o essencial até metade, e o desejável e o dispensável com teto pequeno. O que sobra da soma é o que fica para guardar.</p>
            {NIVEIS_GASTO.map((n) => (
              <div key={n} className="grid grid-cols-[1.5rem_1fr_5rem] items-center gap-2">
                <span className={cn("flex size-6 items-center justify-center rounded-md border text-xs font-bold", COR_NIVEL[n].chip)}>{n}</span>
                <span className="min-w-0 text-sm">
                  {NIVEIS[n].nome}
                  <span className="block truncate text-[11px] text-muted-foreground">{NIVEIS[n].desc}</span>
                </span>
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={maxNivel[n]}
                    onChange={(e) => setMaxNivel((x) => ({ ...x, [n]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                    aria-label={`Máximo do nível ${n}`}
                    className="h-8 px-2 text-right"
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                </div>
              </div>
            ))}
            <p className={cn("text-[11px]", somaMax > 100 ? "text-rose-300" : "text-muted-foreground")}>
              Soma: {somaMax}%{somaMax <= 100 ? ` · sobra ${100 - somaMax}% para guardar` : " (passa de 100%)"}
            </p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button onClick={salvar}>Salvar</Button>
      </div>
    </div>
  )
}

function EscolhaClasse({ classe, onTipo, onNivel }: { classe: ReturnType<typeof classeDaCategoria>; onTipo: (t: TipoGasto) => void; onNivel: (n: NivelGasto) => void }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1", !classe.configurada && "opacity-70")}>
      {TIPOS_GASTO.map((tp) => (
        <BotaoOpcao key={tp} pequeno ativo={classe.tipo === tp} onClick={() => onTipo(tp)} cor={COR_TIPO[tp]}>
          {TIPOS[tp].nome}
        </BotaoOpcao>
      ))}
      <span className="mx-0.5 h-4 w-px bg-border" />
      {NIVEIS_GASTO.map((n) => (
        <BotaoOpcao key={n} pequeno ativo={classe.nivel === n} onClick={() => onNivel(n)} cor={COR_NIVEL[n].chip}>
          {n}
        </BotaoOpcao>
      ))}
    </div>
  )
}
