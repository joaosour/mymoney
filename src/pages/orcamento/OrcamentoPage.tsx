// Orçamento pessoal do mês: só as despesas pessoais (cartão, débito, Pix, boleto e Flash; parcela no mês
// da fatura dela), cada uma com um tipo (fixo, comum, eventual) e um nível (A a D). Veja lib/orcamento.
//
// O que a tela mostra:
// - Renda x gastos: quanto entrou (ou a renda planejada), quanto saiu e o que sobra.
// - Previsível (fixo + comum) contra o limite de cada categoria: aqui se vê se até o que é de todo mês
//   passou do combinado.
// - Eventuais contra a cota do mês (bateria da moto, lavagem, presente...).
// - Por nível: quanto foi em cada um, em % da renda, e se passou do máximo.
// - Por etiqueta (ex.: tudo de um relacionamento, de uma viagem), cruzando as categorias.
// - Cada categoria abre os gastos; tocar num gasto troca a categoria, o tipo ou o nível dele, ou separa
//   partes de outro nível (compra do mês com refrigerante = C).
// Empresa (Brick, iPhone) e trocas/empréstimos ficam fora. A parte dos outros numa conta dividida não conta.
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, EyeIcon, EyeOffIcon, LightbulbIcon, PencilIcon, SparklesIcon, TagIcon, ChevronDownIcon } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { BotaoOpcao, COR_NIVEL, COR_TIPO, ReclassificarDialog } from "@/components/OrcamentoDoGasto"
import { PageHeader } from "@/components/layout/PageHeader"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO, nomeCompetencia, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import {
  classeDaCategoria,
  classesResolvidas,
  montarOrcamento,
  NIVEIS,
  NIVEIS_GASTO,
  ORCAMENTO_PADRAO,
  ORDEM_PADRAO,
  ordenarOrcamento,
  reservasDoMes,
  TIPOS,
  TIPOS_GASTO,
  valorDoOrcamento,
  type ClasseCategoria,
  type ConfigOrcamento,
  type NivelGasto,
  type OrdemOrcamento,
  type ReservaCfg,
  type Simulacao,
  type TipoGasto,
} from "@/lib/orcamento"
import { nomeDe, type Categoria } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { buscarGastos, buscarRenda, contaPadraoReserva, type Linha } from "@/lib/api-orcamento"
import { EventuaisDialog } from "./EventuaisDialog"
import { BarraSimples, Falta, ListaCategorias, OrdenarLista, type InfoReservas } from "./ListaCategorias"
import { CardSimulacao } from "./Simulacao"

const r2 = (v: number) => Math.round(v * 100) / 100

export function OrcamentoPage() {
  const [mes, setMes] = useState(() => primeiroDiaDoMes(hojeISO()))
  const fim = somarDias(somarMeses(mes, 1), -1)
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const cfg: ConfigOrcamento = useMemo(() => ({ ...ORCAMENTO_PADRAO, ...(config.data?.orcamento ?? {}) }), [config.data])
  const categorias = useCategorias("despesa")
  const contas = useContas()
  const [editando, setEditando] = useState(false)
  const [mexendo, setMexendo] = useState<Linha | null>(null)
  const [verEventuais, setVerEventuais] = useState(false)
  // Simulação: só na tela, não grava nada
  const [sim, setSim] = useState<Simulacao | null>(null)
  const ordem: OrdemOrcamento = useMemo(() => ({ ...ORDEM_PADRAO, ...(cfg.ordem ?? {}) }), [cfg.ordem])

  const gastos = useQuery({ queryKey: ["lancamentos", "orcamento", mes], queryFn: () => buscarGastos(mes, fim) })
  const renda = useQuery({ queryKey: ["lancamentos", "orcamento-renda", mes], queryFn: () => buscarRenda(mes, fim) })

  const base = useMemo(
    () => montarOrcamento({ gastos: gastos.data ?? [], categorias: categorias.data ?? [], cfg, mes, rendaRecebida: renda.data?.total ?? 0 }),
    [gastos.data, categorias.data, cfg, mes, renda.data],
  )
  const simulado = useMemo(
    () => (sim ? montarOrcamento({ gastos: gastos.data ?? [], categorias: categorias.data ?? [], cfg, mes, rendaRecebida: renda.data?.total ?? 0, simular: sim }) : null),
    [sim, gastos.data, categorias.data, cfg, mes, renda.data],
  )
  // Na simulação, a tela toda mostra o "depois"
  const r = simulado ?? base
  const linhas = useMemo(() => ordenarOrcamento(r.linhas, ordem, (g) => ({ data: g.t.data, nome: nomeDe(g.t) })), [r.linhas, ordem])
  const salvarCfg = (novo: ConfigOrcamento, aviso?: string) => {
    salvar.mutate({ chave: "orcamento", valor: novo })
    if (aviso) toast.success(aviso)
  }
  // Reservas na projeção: o que falta de cada limite marcado, no mês visto
  const infoReservas: InfoReservas = useMemo(() => {
    const hoje = hojeISO()
    const doMes = reservasDoMes({ gastos: gastos.data ?? [], categorias: categorias.data ?? [], cfg, mes: mes.slice(0, 7), hoje })
    return {
      cfg: cfg.reservas ?? {},
      doMes: new Map(doMes.map((r) => [r.categoriaId, r])),
      mesPassado: mes.slice(0, 7) < hoje.slice(0, 7),
      contas: contas.data ?? [],
      contaPadrao: contaPadraoReserva(contas.data ?? []),
    }
  }, [gastos.data, categorias.data, cfg, mes, contas.data])
  function salvarLimite(id: string, valor: number, soEsteMes: boolean, reserva: ReservaCfg | null) {
    const chave = mes.slice(0, 7)
    const meses = { ...cfg.meses }
    if (soEsteMes) meses[chave] = { ...(meses[chave] ?? {}), [id]: valor }
    else if (meses[chave] && id in meses[chave]) {
      // "Todo mês" vale também neste mês: tira o ajuste só dele
      const resto = { ...meses[chave] }
      delete resto[id]
      meses[chave] = resto
    }
    const padrao = { ...cfg.padrao }
    if (!soEsteMes) {
      if (valor > 0) padrao[id] = valor
      else delete padrao[id]
    }
    const reservas = { ...(cfg.reservas ?? {}) }
    if (reserva) reservas[id] = reserva
    else delete reservas[id]
    const nome = categorias.data?.find((c) => c.id === id)?.nome ?? "categoria"
    const aviso = valor > 0 ? `Limite de ${nome}: ${formatarMoeda(valor)}${soEsteMes ? " só neste mês" : " por mês"}${reserva ? ", reservado na projeção" : ""}` : `${nome} sem limite`
    salvarCfg({ ...cfg, padrao, meses, reservas }, aviso)
  }
  const alternarGasto = (id: string) =>
    setSim((s) => {
      const ids = s?.ids ?? []
      return { ...(s ?? {}), ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }
    })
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

      {/* Consulta falhou: avisa em vez de mostrar tudo zerado */}
      {(gastos.isError || renda.isError) && !editando && (
        <Card className="mb-3 gap-1.5 border-rose-500/40 bg-rose-500/5 px-4 py-3 text-sm">
          <p className="font-medium text-rose-300">Não foi possível carregar os gastos do mês</p>
          <p className="text-xs break-words text-muted-foreground">{(gastos.error ?? renda.error)?.message}</p>
          <Button variant="outline" size="sm" className="w-fit" onClick={() => { void gastos.refetch(); void renda.refetch() }}>
            Tentar de novo
          </Button>
        </Card>
      )}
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
            <Card role="button" tabIndex={0} onClick={() => setVerEventuais(true)} onKeyDown={(e) => e.key === "Enter" && setVerEventuais(true)} className="cursor-pointer gap-1.5 px-4 py-3 transition-colors hover:bg-muted/30">
              <p className="flex items-center justify-between gap-2 text-xs font-medium">
                Eventuais (fora do previsto) <ChevronRightIcon className="size-3.5 text-muted-foreground" />
              </p>
              <p className="text-lg font-semibold tabular-nums">
                {formatarMoeda(r.eventuais.usado)}
                {r.eventuais.cota > 0 && <span className="text-xs font-normal text-muted-foreground"> / {formatarMoeda(r.eventuais.cota)}</span>}
              </p>
              {r.eventuais.cota > 0 && <BarraSimples valor={r.eventuais.usado} limite={r.eventuais.cota} />}
              <p className="text-[11px] text-muted-foreground">
                {r.eventuais.cota > 0 ? <Falta orcado={r.eventuais.cota} usado={r.eventuais.usado} /> : "Sem cota ainda: toque para ver os eventuais e a sugestão de cota."}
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

          <CardSimulacao sim={sim} onMudar={setSim} antes={base} depois={r} retirados={{ valor: r.simulacao.retirado, n: r.simulacao.n }} />

          {/* Categorias */}
          <OrdenarLista ordem={ordem} onMudar={(o) => salvarCfg({ ...cfg, ordem: o })} />
          <ListaCategorias
            linhas={linhas}
            nomeConta={nomeConta}
            onMexer={setMexendo}
            simulando={!!sim}
            onAlternarGasto={alternarGasto}
            onSalvarLimite={salvarLimite}
            nomeMes={nomeCompetencia(mes)}
            reservas={infoReservas}
          />
          {r.fora > 0 && (
            <p className="px-1 text-[11px] text-muted-foreground">
              {formatarMoeda(r.fora)} em categorias fora do orçamento (ex.: trocas, movimentação). Dá para trazer de volta em “Configurar”.
            </p>
          )}
        </div>
      )}

      <ReclassificarDialog item={mexendo} onFechar={() => setMexendo(null)} comCategoria />
      <EventuaisDialog
        key={verEventuais ? "aberta" : "fechada"}
        aberto={verEventuais}
        onFechar={() => setVerEventuais(false)}
        mes={mes}
        gastosDoMes={gastos.data ?? []}
        categorias={categorias.data ?? []}
        cfg={cfg}
        onSalvar={(novo, aviso) => salvarCfg(novo, aviso)}
      />
    </>
  )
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
    // Os limites das subcategorias (editados na lista) continuam como estão
    const ehRaiz = new Set(raizes.map((c) => c.id))
    const dasSubs = (o: Record<string, number> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([id]) => !ehRaiz.has(id)))
    const base: ConfigOrcamento = {
      ...cfg,
      categorias: classes,
      renda: renda && renda > 0 ? renda : null,
      eventuais: eventuais ?? 0,
      maxNivel,
      resolvidas: classesResolvidas(categorias, classes),
    }
    if (soEsteMes) onSalvar({ ...base, meses: { ...cfg.meses, [chave]: { ...dasSubs(cfg.meses?.[chave]), ...Object.fromEntries(raizes.map((c) => [c.id, valores[c.id] ?? 0])) } } })
    else {
      const meses = { ...cfg.meses }
      delete meses[chave]
      if (cfg.meses?.[chave] && Object.keys(dasSubs(cfg.meses[chave])).length) meses[chave] = dasSubs(cfg.meses[chave])
      onSalvar({ ...base, padrao: { ...dasSubs(cfg.padrao), ...limpo }, meses })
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
