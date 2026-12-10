import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router"
import {
  ArrowDownIcon,
  ArrowDownLeftIcon,
  ArrowLeftRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CreditCardIcon,
  PlusIcon,
  ReceiptTextIcon,
  SearchIcon,
  TagIcon,
  UploadIcon,
} from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { supabase } from "@/lib/supabase"
import { MesNavegador } from "@/components/MesNavegador"
import { contaSalva, salvarConta, SeletorConta } from "@/components/SeletorConta"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCartoes } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas, useExcluirLancamento, useLancamentos } from "@/lib/api-lancamentos"
import { dataLonga, ehDataValida, hojeISO, nomeCompetencia, nomeMes, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { combinaBusca } from "@/lib/buscaValor"
import { formatarMoeda } from "@/lib/format"
import { movimentosDe, projetarContas, periodoNecessario } from "@/lib/projecao"
import { contasNoModo, useModo } from "@/lib/modo"
import { ehEntrada, ehTransferencia, nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { LogoTransacao } from "@/lib/logos"
import { BarraSelecao, CaixaSelecao, MenuSelecao, useSelecao } from "@/components/selecao"

import { DetalheLancamento } from "../lancamentos/DetalheLancamento"
import { LancamentoDialog } from "../lancamentos/LancamentoDialog"
import { ImportarExtratoDialog } from "./ImportarExtratoDialog"
import { ordemFiltros, type FiltroExtrato } from "@/lib/api-extrato"
import { Fragment } from "react"
import { useRaizesDeCategoria } from "@/lib/api"
import { temColunaHora, temColunaTroca } from "@/lib/hora"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ChevronDownIcon, Link2Icon } from "lucide-react"
import { Deslizavel } from "@/components/Deslizavel"
import { useAcoesDeslize } from "@/components/AcoesDeslize"
import { ClockIcon, TagsIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"
import { AvisoAntesDoSaldoInicial } from "@/components/AvisoAntesDoSaldoInicial"
import { EditarReal } from "../conferencia/ConferenciaPage"
import { diferenca, useConferencia } from "@/lib/conferencia"
import { BadgeCheckIcon, LandmarkIcon } from "lucide-react"
import { gravarPreferencia } from "@/lib/preferencias"
import { compararRecentes, formatarHora } from "@/lib/hora"
import { ehCancelamento } from "@/components/ExclusaoBrick"

type Tipo = "todos" | "entradas" | "saidas" | "transferencias" | "faturas"
type Periodo = "mes" | "ano" | "tudo"

const CHAVE_PERIODO = "mymoney:extrato-periodo"
function periodoSalvo(): Periodo {
  try {
    const v = localStorage.getItem(CHAVE_PERIODO)
    return v === "ano" || v === "tudo" ? v : "mes"
  } catch {
    return "mes"
  }
}

export function ExtratoPage() {
  const contas = useContas()
  if (contas.isLoading) {
    return (
      <>
        <PageHeader titulo="Extrato" descricao={DESCRICOES.extrato} />
        <Skeleton className="h-40 rounded-xl" />
      </>
    )
  }
  return <Extrato contas={contas.data ?? []} />
}

function Extrato({ contas }: { contas: Conta[] }) {
  const cartoes = useCartoes()
  const hoje = hojeISO()
  // Link de outra tela: /extrato?conta=<id>&mes=<aaaa-mm-01>&destaque=<id>
  const [params, setParams] = useSearchParams()
  const [destaque, setDestaque] = useState<string | null>(() => params.get("destaque"))
  const [contaId, setContaIdEstado] = useState<string | null>(() => {
    const doLink = params.get("conta")
    if (doLink && contas.some((c) => c.id === doLink)) return doLink
    const salva = contaSalva()
    return salva === undefined ? null : salva && contas.some((c) => c.id === salva) ? salva : null
  })
  const [mes, setMes] = useState(() => {
    const m = params.get("mes")
    return m && ehDataValida(m) ? primeiroDiaDoMes(m) : primeiroDiaDoMes(hoje)
  })
  const [periodo, setPeriodoEstado] = useState<Periodo>(() => (params.get("mes") ? "mes" : periodoSalvo()))
  const config = useConfiguracoes()
  const dataInicio = config.data?.dataInicio ?? "2026-10-01"
  const [tipo, setTipo] = useState<Tipo>("todos")
  const [soIphone, setSoIphone] = useState(false)
  // Filtros de classificação: sem categoria, sem hora, ou uma categoria (a mãe inclui as subcategorias)
  const [semCategoria, setSemCategoria] = useState(false)
  const [semHora, setSemHora] = useState(false)
  // Trocas/empréstimos (link do Início: ?filtro=trocas)
  const [soTrocas, setSoTrocas] = useState(() => new URLSearchParams(location.search).get("filtro") === "trocas")
  const [categoriaFiltro, setCategoriaFiltro] = useState<string | null>(null)
  const raizDe = useRaizesDeCategoria()
  const configFiltros = useConfiguracoes()
  const [busca, setBusca] = useState("")
  const [importando, setImportando] = useState(false)
  const [nova, setNova] = useState(false)
  const [detalhe, setDetalhe] = useState<Transacao | null>(null)
  const [editarDetalhe, setEditarDetalhe] = useState(false)
  const selecao = useSelecao()
  const [excluindo, setExcluindo] = useState<Transacao | null>(null)
  // Deslizar um registro: ações de cada lado em Configurações → Deslizar registros
  const deslize = useAcoesDeslize("extrato", {
    onExcluir: (t) => setExcluindo(t),
    onEditar: (t) => {
      setEditarDetalhe(true)
      setDetalhe(t)
    },
  })

  const excluir = useExcluirLancamento()

  const setContaId = (id: string | null) => {
    setContaIdEstado(id)
    salvarConta(id)
  }

  const setPeriodo = (p: Periodo) => {
    setPeriodoEstado(p)
    try {
      gravarPreferencia(CHAVE_PERIODO, p)
    } catch {
      // sem armazenamento local: só não lembra a escolha
    }
  }

  const selecionadas = contaId ? contas.filter((c) => c.id === contaId) : contas
  const ano = mes.slice(0, 4)
  const fimDoMes = (m: string) => somarDias(somarMeses(primeiroDiaDoMes(m), 1), -1)
  // Intervalo exibido. "Ano" e "Tudo" começam no início do app (out/2026): antes disso não há dados.
  const [inicio, fimMes] =
    periodo === "mes"
      ? [mes, fimDoMes(mes)]
      : periodo === "ano"
        ? [`${ano}-01-01` < dataInicio ? dataInicio : `${ano}-01-01`, `${ano}-12-31`]
        : [dataInicio, fimDoMes(hoje > dataInicio ? hoje : dataInicio)]
  // Do período até a âncora (saldo informado) de cada conta: o saldo de cada dia depende disso
  const { desde, ate } = periodoNecessario(selecionadas, inicio, fimMes)
  const lancamentos = useLancamentos(desde, ate, contaId)

  // Rola até o registro do link (e tira o destaque depois de alguns segundos)
  useEffect(() => {
    if (!destaque || !lancamentos.data) return
    const t = setTimeout(() => {
      document.getElementById(`lanc-${destaque}`)?.scrollIntoView({ block: "center", behavior: "smooth" })
      setParams({}, { replace: true })
    }, 200)
    const t2 = setTimeout(() => setDestaque(null), 6000)
    return () => {
      clearTimeout(t)
      clearTimeout(t2)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destaque, !!lancamentos.data])
  const { modo } = useModo()

  const confirmados = useMemo(() => (lancamentos.data ?? []).filter((t) => t.status === "pago"), [lancamentos.data])

  // Saldo (só confirmados) no fim de cada dia do mês
  const saldos = useMemo(() => {
    if (!selecionadas.length || !lancamentos.data) return new Map<string, number>()
    const dias = projetarContas(contasNoModo(selecionadas, modo), movimentosDe(confirmados, []), inicio, fimMes, {
      somenteConfirmados: true,
    })
    return new Map(dias.map((d) => [d.data, d.saldo]))
  }, [selecionadas, confirmados, lancamentos.data, inicio, fimMes, modo])

  const doMes = confirmados.filter((t) => t.data >= inicio && t.data <= fimMes)
  /** Despesa ou receita sem categoria (transferências e faturas não têm categoria) */
  const semClassificacao = (t: Transacao) => !t.categoria_id && (t.natureza === "despesa" || t.natureza === "receita")
  const daCategoria = (t: Transacao, id: string) => t.categoria_id === id || raizDe(t.categoria_id)?.id === id
  // Base (mês, banco, tipo, busca, iPhone) — os filtros de classificação contam em cima dela
  const base = doMes.filter((t) => {
    if (soIphone && !t.etiquetas.includes("iPhone")) return false
    if (tipo === "entradas" && !(t.natureza === "receita")) return false
    if (tipo === "saidas" && !(t.natureza === "despesa")) return false
    if (tipo === "transferencias" && !ehTransferencia(t.natureza)) return false
    if (tipo === "faturas" && t.natureza !== "pagamento_fatura") return false
    // Nome, categoria ou valor
    if (busca.trim() && !combinaBusca(busca, `${nomeDe(t)} ${t.descricao} ${t.categoria?.nome ?? ""}`, t.valor)) return false
    return true
  })
  const filtrados = base.filter((t) => {
    if (semCategoria && !semClassificacao(t)) return false
    if (semHora && t.hora) return false
    if (soTrocas && !t.troca) return false
    if (categoriaFiltro && !daCategoria(t, categoriaFiltro)) return false
    return true
  })
  // Quantidade por categoria (mãe com as subcategorias, e cada subcategoria)
  const contagemCategorias = (() => {
    const mapa = new Map<string, { id: string; nome: string; qtd: number; sub: Map<string, { id: string; nome: string; qtd: number }> }>()
    for (const t of base) {
      if (!t.categoria_id) continue
      const raiz = raizDe(t.categoria_id)
      const rid = raiz?.id ?? t.categoria_id
      const g = mapa.get(rid) ?? { id: rid, nome: raiz?.nome ?? t.categoria?.nome ?? "?", qtd: 0, sub: new Map() }
      g.qtd++
      if (raiz && raiz.id !== t.categoria_id) {
        const sub = g.sub.get(t.categoria_id) ?? { id: t.categoria_id, nome: t.categoria?.nome ?? "?", qtd: 0 }
        sub.qtd++
        g.sub.set(t.categoria_id, sub)
      }
      mapa.set(rid, g)
    }
    return [...mapa.values()].sort((a, b) => b.qtd - a.qtd)
  })()
  const nomeCategoriaFiltro = categoriaFiltro
    ? (contagemCategorias.find((g) => g.id === categoriaFiltro)?.nome ??
      contagemCategorias.flatMap((g) => [...g.sub.values()]).find((x) => x.id === categoriaFiltro)?.nome ??
      "Categoria")
    : null

  // Filtros do Extrato, na ordem escolhida em Configurações
  const ordemFiltrosExtrato = configFiltros.data?.ordemFiltrosExtrato ?? ordemFiltros(null)
  const chipTipo = (v: Tipo, rotulo: string) => (
    <button
      type="button"
      onClick={() => setTipo(v)}
      aria-pressed={tipo === v}
      className={cn(
        "inline-flex h-7 items-center rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap",
        tipo === v ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground",
      )}
    >
      {rotulo}
    </button>
  )
  const blocoFiltro: Record<FiltroExtrato, ReactNode> = {
    todos: chipTipo("todos", "Todos"),
    entradas: chipTipo("entradas", "Entradas"),
    saidas: chipTipo("saidas", "Saídas"),
    transferencias: chipTipo("transferencias", "Transf."),
    faturas: chipTipo("faturas", "Faturas"),
    iphone: (
              <button
                type="button"
                onClick={() => setSoIphone(!soIphone)}
                aria-pressed={soIphone}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium",
                  soIphone ? "border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-300" : "text-muted-foreground",
                )}
              >
                <TagIcon className="size-3.5" /> iPhone
              </button>
    ),
    semClassificacao: (
              <button
                type="button"
                onClick={() => setSemCategoria(!semCategoria)}
                aria-pressed={semCategoria}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap",
                  semCategoria ? "border-amber-500/50 bg-amber-500/15 text-amber-300" : "text-muted-foreground",
                )}
              >
                Sem classificação <span className="tabular-nums opacity-70">{base.filter(semClassificacao).length}</span>
              </button>
    ),
    trocas: temColunaTroca() ? (
      <button
        type="button"
        onClick={() => setSoTrocas(!soTrocas)}
        aria-pressed={soTrocas}
        className={cn(
          "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap",
          soTrocas ? "border-sky-500/50 bg-sky-500/15 text-sky-300" : "text-muted-foreground",
        )}
      >
        <ArrowLeftRightIcon className="size-3.5" /> Trocas <span className="tabular-nums opacity-70">{base.filter((t) => t.troca).length}</span>
      </button>
    ) : null,
    semHora: (
      <>
              {temColunaHora() && (
                <button
                  type="button"
                  onClick={() => setSemHora(!semHora)}
                  aria-pressed={semHora}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap",
                    semHora ? "border-sky-500/50 bg-sky-500/15 text-sky-300" : "text-muted-foreground",
                  )}
                >
                  <ClockIcon className="size-3.5" /> Sem hora <span className="tabular-nums opacity-70">{base.filter((t) => !t.hora).length}</span>
                </button>
              )}
      </>
    ),
    categoria: (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap",
                      categoriaFiltro ? "border-violet-500/50 bg-violet-500/15 text-violet-300" : "text-muted-foreground",
                    )}
                  >
                    <TagsIcon className="size-3.5" /> {nomeCategoriaFiltro ?? "Categoria"}
                    {categoriaFiltro && <span className="tabular-nums opacity-70">{filtrados.length}</span>}
                    <ChevronDownIcon className="size-3 opacity-60" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="max-h-[60svh] w-64 overflow-y-auto">
                  <DropdownMenuItem onSelect={() => setCategoriaFiltro(null)}>
                    Todas as categorias <span className="ml-auto text-xs text-muted-foreground tabular-nums">{base.length}</span>
                  </DropdownMenuItem>
                  {contagemCategorias.map((g) => (
                    <div key={g.id}>
                      <DropdownMenuItem onSelect={() => setCategoriaFiltro(g.id)} className={cn(categoriaFiltro === g.id && "bg-accent")}>
                        <span className="truncate font-medium">{g.nome}</span>
                        <span className="ml-auto text-xs text-muted-foreground tabular-nums">{g.qtd}</span>
                      </DropdownMenuItem>
                      {[...g.sub.values()]
                        .sort((a, b) => b.qtd - a.qtd)
                        .map((x) => (
                          <DropdownMenuItem key={x.id} onSelect={() => setCategoriaFiltro(x.id)} className={cn("pl-6 text-muted-foreground", categoriaFiltro === x.id && "bg-accent")}>
                            <span className="truncate">› {x.nome}</span>
                            <span className="ml-auto text-xs tabular-nums">{x.qtd}</span>
                          </DropdownMenuItem>
                        ))}
                    </div>
                  ))}
                  {contagemCategorias.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">Nenhum registro com categoria aqui.</p>}
                </DropdownMenuContent>
              </DropdownMenu>
    ),
  }

  const totais = useMemo(() => {
    // Trocas/empréstimos ficam fora de Entradas/Saídas (o saldo continua com elas)
    const soma = (f: (t: Transacao) => boolean) => filtrados.filter((t) => !t.troca && f(t)).reduce((a, t) => a + t.valor, 0)
    return {
      entradas: soma((t) => t.natureza === "receita"),
      saidas: soma((t) => t.natureza === "despesa" || t.natureza === "pagamento_fatura"),
      transferencias: filtrados.filter((t) => ehTransferencia(t.natureza)).length,
    }
  }, [filtrados])

  const grupos = useMemo(() => {
    const mapa = new Map<string, Transacao[]>()
    for (const t of [...filtrados].sort(compararRecentes)) mapa.set(t.data, [...(mapa.get(t.data) ?? []), t])
    return [...mapa.entries()]
  }, [filtrados])

  const incluiHoje = fimMes > hoje && inicio <= hoje
  const saldoFimMes = saldos.get(incluiHoje ? hoje : fimMes)
  const rotuloPeriodo = periodo === "mes" ? nomeMes(mes) : periodo === "ano" ? ano : "o período"
  const contaDoItem = (t: Transacao) => contas.find((c) => c.id === t.conta_id) ?? contas[0]
  // Transferências: a conta do outro lado (para mostrar "Nubank → Flash"). Vem da própria lista ou,
  // com uma conta filtrada, de uma busca dos pares.
  const vinculos = useMemo(() => [...new Set(filtrados.filter((t) => ehTransferencia(t.natureza) && t.vinculo_id).map((t) => t.vinculo_id!))].sort(), [filtrados])
  const pares = useQuery({
    queryKey: ["extrato", "pares-transferencia", vinculos.join(",")],
    enabled: !!supabase && vinculos.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const lista: { id: string; conta_id: string | null; vinculo_id: string }[] = []
      for (let i = 0; i < vinculos.length; i += 150) {
        const r = await supabase!.from("transacoes").select("id, conta_id, vinculo_id").in("vinculo_id", vinculos.slice(i, i + 150))
        if (r.error) throw new Error(r.error.message)
        lista.push(...(r.data as typeof lista))
      }
      return lista
    },
  })
  const outraContaDe = (t: Transacao) => {
    if (!ehTransferencia(t.natureza) || !t.vinculo_id) return null
    const outro = (pares.data ?? []).find((x) => x.vinculo_id === t.vinculo_id && x.id !== t.id)
    return outro?.conta_id ? (contas.find((c) => c.id === outro.conta_id) ?? null) : null
  }

  if (contas.length === 0) {
    return (
      <>
        <PageHeader titulo="Extrato" descricao={DESCRICOES.extrato} />
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
            Nenhuma conta cadastrada. Importe um extrato para começar: a conta é criada a partir dele.
            <Button onClick={() => setImportando(true)}>
              <UploadIcon /> Importar extrato
            </Button>
          </CardContent>
        </Card>
        <ImportarExtratoDialog
          open={importando}
          onOpenChange={setImportando}
          contas={contas}
          cartoes={cartoes.data ?? []}
          onImportado={(c, m) => {
            setContaId(c.id)
            setMes(m)
          }}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        titulo="Extrato" descricao={DESCRICOES.extrato}
        acoes={
          <div className="flex items-center gap-2">
            <Button onClick={() => setNova(true)}>
              <PlusIcon /> Nova
            </Button>
            <MenuSelecao
              selecao={selecao}
              itens={[{ rotulo: "Importar extrato", icone: <UploadIcon />, onSelect: () => setImportando(true) }]}
            />
          </div>
        }
      >
        <SeletorConta contas={contas} valor={contaId} onChange={setContaId} />
        <div className="flex items-center gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={periodo}
            onValueChange={(v) => v && setPeriodo(v as Periodo)}
            aria-label="Período"
          >
            <ToggleGroupItem value="mes">Mês</ToggleGroupItem>
            <ToggleGroupItem value="ano">Ano</ToggleGroupItem>
            <ToggleGroupItem value="tudo">Tudo</ToggleGroupItem>
          </ToggleGroup>
          <div className="min-w-0 flex-1">
            {periodo === "mes" ? (
              <MesNavegador mes={mes} onChange={setMes} solto curto />
            ) : periodo === "ano" ? (
              <div className="flex h-9 items-center justify-between gap-2 rounded-xl border bg-card/60 px-1">
                <Button variant="ghost" size="icon-sm" aria-label="Ano anterior" onClick={() => setMes(somarMeses(mes, -12))}>
                  <ChevronLeftIcon />
                </Button>
                <span className="text-sm font-semibold">{ano}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Próximo ano" onClick={() => setMes(somarMeses(mes, 12))}>
                  <ChevronRightIcon />
                </Button>
              </div>
            ) : (
              <div className="flex h-9 items-center justify-center rounded-xl border bg-card/60 px-3 text-sm font-semibold">
                Desde {nomeCompetencia(dataInicio)}
              </div>
            )}
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-2">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Buscar descrição, categoria ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
          <div className="trilho -mx-4 px-4 pb-1 md:mx-0 md:px-0">
            <div className="flex w-max items-center gap-2">
              {ordemFiltrosExtrato.map((f) => (
                <Fragment key={f}>{blocoFiltro[f]}</Fragment>
              ))}
            </div>
          </div>
        </div>
      </PageHeader>

      <Card className="mb-4 gap-0 overflow-hidden py-0">
        <CardContent className="grid grid-cols-3 gap-2 px-4 py-4">
          <div>
            <p className="text-xs text-muted-foreground">Entradas</p>
            <p className="text-sm font-semibold whitespace-nowrap text-emerald-400 tabular-nums sm:text-lg">{formatarMoeda(totais.entradas)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Saídas</p>
            <p className="text-sm font-semibold whitespace-nowrap text-rose-400 tabular-nums sm:text-lg">{formatarMoeda(totais.saidas)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {incluiHoje ? "Saldo hoje" : periodo === "mes" ? `Saldo ${nomeMes(mes).slice(0, 3)}` : "Saldo final"}
            </p>
            <p
              className={cn(
                "text-sm font-semibold whitespace-nowrap tabular-nums sm:text-lg",
                saldoFimMes != null && saldoFimMes < 0 && "text-rose-400",
              )}
            >
              {saldoFimMes == null || Number.isNaN(saldoFimMes) ? "—" : formatarMoeda(saldoFimMes)}
            </p>
          </div>
        </CardContent>
        {contaId && <LinhaBanco contaId={contaId} />}
        {contaId && contas.find((c) => c.id === contaId) && <AvisoAntesDoSaldoInicial conta={contas.find((c) => c.id === contaId)!} className="border-t" />}
      </Card>

      {lancamentos.isLoading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : lancamentos.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{lancamentos.error.message}</CardContent>
        </Card>
      ) : grupos.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-muted">
              <ReceiptTextIcon className="size-5 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">
              {doMes.length
                ? "Nada com esses filtros."
                : `Nenhum movimento em ${rotuloPeriodo}. Importe o extrato${periodo === "mes" ? " do mês" : ""}.`}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {grupos.map(([data, lista], i) => {
            const saldo = saldos.get(data)
            const novoMes = periodo !== "mes" && (i === 0 || grupos[i - 1][0].slice(0, 7) !== data.slice(0, 7))
            return (
              <section key={data}>
                {novoMes && <ResumoMes mes={data.slice(0, 7)} itens={filtrados} />}
                <h2 className="mb-1.5 flex items-center justify-between gap-2 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  <span>{dataLonga(data)}</span>
                  {saldo != null && !Number.isNaN(saldo) && (
                    <span className={cn("normal-case tabular-nums", saldo < 0 && "text-rose-400")}>saldo {formatarMoeda(saldo)}</span>
                  )}
                </h2>
                <Card className="py-0">
                  <ul className="divide-y">
                    {agruparJuntos(lista).map((bloco) => {
                      const linha = (t: Transacao) => (
                        <LinhaExtrato
                          key={t.id}
                          t={t}
                          conta={contaDoItem(t)}
                          outraConta={outraContaDe(t)}
                          mostrarConta={!contaId}
                          onAbrir={() => {
                            if (selecao.ativo) return selecao.alternar(t.id)
                            setEditarDetalhe(false)
                            setDetalhe(t)
                          }}
                          marcado={selecao.ativo ? selecao.ids.has(t.id) : undefined}
                          destacado={destaque === t.id}
                          onIcone={() => {
                            if (!selecao.ativo) selecao.iniciar()
                            selecao.alternar(t.id)
                          }}
                          deslizar={selecao.ativo ? undefined : deslize.propsDaLinha(t)}
                        />
                      )
                      if (bloco.length === 1) return linha(bloco[0])
                      return (
                        <GrupoJunto
                          key={bloco[0].recebimento_id}
                          itens={bloco}
                          conta={contaDoItem(bloco[0])}
                          mostrarConta={!contaId}
                          // Selecionando ou vindo de um link para um deles: já abre
                          forcarAberto={selecao.ativo || bloco.some((t) => t.id === destaque)}
                        >
                          {bloco.map(linha)}
                        </GrupoJunto>
                      )
                    })}
                  </ul>
                </Card>
              </section>
            )
          })}
        </div>
      )}

      <ImportarExtratoDialog
        open={importando}
        onOpenChange={setImportando}
        contas={contas}
        cartoes={cartoes.data ?? []}
        onImportado={(c, m) => {
          setContaId(c.id)
          setMes(m)
        }}
      />

      {selecao.ativo && <div className="h-36" />}
      <BarraSelecao selecao={selecao} itens={filtrados} todosIds={filtrados.map((t) => t.id)} />

      <LancamentoDialog
        open={nova}
        onOpenChange={setNova}
        conta={contas.find((c) => c.id === contaId) ?? contas[0]}
        contas={contas}
      />

      {detalhe && (
        <DetalheLancamento
          key={detalhe.id}
          item={detalhe}
          conta={contaDoItem(detalhe)}
          editarAoAbrir={editarDetalhe}
          onFechar={() => setDetalhe(null)}
          onExcluir={(t) => setExcluindo(t)}
        />
      )}

      {deslize.dialogos}

      <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{excluindo && nomeDe(excluindo)}”?</AlertDialogTitle>
            <AlertDialogDescription>O movimento sai da conta. O registro fica no histórico de alterações.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (excluindo) {
                  if (detalhe?.id === excluindo.id) setDetalhe(null)
                  excluir
                    .mutateAsync({ item: excluindo, escopo: "este" })
                    .then(() => toast.success("Movimento excluído"))
                    .catch((e: Error) => !ehCancelamento(e) && toast.error("Não foi possível excluir", { description: e.message }))
                }
                setExcluindo(null)
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** Separador de mês (em "Ano" e "Tudo"): nome e totais do mês com os filtros atuais. */
function ResumoMes({ mes, itens }: { mes: string; itens: Transacao[] }) {
  const doMes = itens.filter((t) => t.data.startsWith(mes))
  const entradas = doMes.filter((t) => t.natureza === "receita").reduce((a, t) => a + t.valor, 0)
  const saidas = doMes
    .filter((t) => t.natureza === "despesa" || t.natureza === "pagamento_fatura")
    .reduce((a, t) => a + t.valor, 0)
  return (
    <div className="mb-3 flex items-baseline justify-between gap-2 border-b pb-1.5">
      <h2 className="text-base font-semibold">{nomeCompetencia(`${mes}-01`)}</h2>
      <span className="text-xs whitespace-nowrap tabular-nums">
        <span className="text-emerald-400">+ {formatarMoeda(entradas)}</span>
        <span className="mx-1.5 text-muted-foreground">·</span>
        <span className="text-rose-400">− {formatarMoeda(saidas)}</span>
      </span>
    </div>
  )
}

/** Junta, na posição do primeiro, os registros do dia que chegaram num movimento só do banco. */
function agruparJuntos(lista: Transacao[]): Transacao[][] {
  const porGrupo = new Map<string, Transacao[]>()
  for (const t of lista) if (t.recebimento_id) porGrupo.set(t.recebimento_id, [...(porGrupo.get(t.recebimento_id) ?? []), t])
  const blocos: Transacao[][] = []
  const feitos = new Set<string>()
  for (const t of lista) {
    const grupo = t.recebimento_id ? porGrupo.get(t.recebimento_id)! : null
    if (!grupo || grupo.length < 2) blocos.push([t])
    else if (!feitos.has(t.recebimento_id!)) {
      feitos.add(t.recebimento_id!)
      blocos.push(grupo)
    }
  }
  return blocos
}

/**
 * Recebido junto: aparece como o banco mostra, uma linha só com o total (um Pix de 3.950).
 * Tocar abre os lançamentos que formam esse movimento, cada um com o seu valor.
 */
function GrupoJunto({
  itens,
  conta,
  mostrarConta,
  forcarAberto,
  children,
}: {
  itens: Transacao[]
  conta: Conta
  mostrarConta: boolean
  forcarAberto: boolean
  children: ReactNode
}) {
  const [abertoPeloToque, setAberto] = useState(false)
  const aberto = abertoPeloToque || forcarAberto
  const entrada = ehEntrada(itens[0].natureza)
  const total = itens.reduce((a, t) => a + t.valor, 0)
  const hora = itens.find((t) => t.hora)?.hora
  return (
    <li>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto(!abertoPeloToque)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/30"
      >
        <div className="relative shrink-0">
          <div className={cn("flex size-9 items-center justify-center rounded-full", entrada ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400")}>
            <Link2Icon className="size-4" />
          </div>
          {mostrarConta && <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="absolute -right-1 -bottom-1 size-4 rounded text-[7px] ring-2 ring-card" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {entrada ? "Recebido junto" : "Pago junto"} ({itens.length})
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {hora && <span className="tabular-nums">{formatarHora(hora)} · </span>}
            {itens.map((t) => `${nomeDe(t)} (${formatarMoeda(t.valor)})`).join(" + ")}
          </p>
        </div>
        <span className={cn("shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")}>
          {entrada ? "+ " : "− "}
          {formatarMoeda(total)}
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && <ul className="ml-6 divide-y border-l-2 border-emerald-500/30">{children}</ul>}
    </li>
  )
}

function LinhaExtrato({
  deslizar,
  onIcone,
  destacado,
  t,
  conta,
  outraConta,
  mostrarConta,
  onAbrir,
  marcado,
}: {
  t: Transacao
  conta: Conta
  /** Transferência: a conta do outro lado */
  outraConta?: Conta | null
  mostrarConta: boolean
  onAbrir: () => void
  marcado?: boolean
  destacado?: boolean
  /** Toque no ícone: começa a seleção de vários com este marcado */
  onIcone?: () => void
  /** Ações ao deslizar (fora do modo seleção) */
  deslizar?: Omit<ComponentProps<typeof Deslizavel>, "children">
}) {
  const entrada = ehEntrada(t.natureza)
  const transf = ehTransferencia(t.natureza)
  const fatura = t.natureza === "pagamento_fatura"
  // "Alimentação › Padaria" quando é subcategoria
  const raiz = useRaizesDeCategoria()(t.categoria_id)
  const rotuloCategoria = t.categoria?.nome ? (raiz && raiz.nome !== t.categoria.nome ? `${raiz.nome} › ${t.categoria.nome}` : t.categoria.nome) : "Sem categoria"
  return (
    <li id={`lanc-${t.id}`} className={cn(destacado && "bg-amber-500/15 ring-1 ring-amber-500/50 ring-inset")}>
      <Deslizavel onAcao={() => undefined} {...deslizar}>
      <button
        type="button"
        onClick={onAbrir}
        className={cn("flex w-full flex-wrap items-center gap-x-3 px-4 py-3 text-left transition-colors hover:bg-muted/30", marcado && "bg-primary/10")}
      >
        {marcado !== undefined && <CaixaSelecao marcado={marcado} />}
        <div
          className="relative shrink-0"
          onClick={(e) => {
            if (!onIcone) return
            e.stopPropagation()
            onIcone()
          }}
        >
          <LogoTransacao
            item={t}
            className="size-9 rounded-full"
            reserva={
              <div
                className={cn(
                  "flex size-9 items-center justify-center rounded-full",
                  transf ? "bg-sky-500/15 text-sky-400" : fatura ? "bg-orange-500/15 text-orange-400" : entrada ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400",
                )}
              >
                {transf ? (
                  outraConta ? entrada ? <ArrowDownLeftIcon className="size-4" /> : <ArrowUpRightIcon className="size-4" /> : <ArrowLeftRightIcon className="size-4" />
                ) : fatura ? <CreditCardIcon className="size-4" /> : entrada ? <ArrowUpIcon className="size-4" /> : <ArrowDownIcon className="size-4" />}
              </div>
            }
          />
          {mostrarConta && <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="absolute -right-1 -bottom-1 size-4 rounded text-[7px] ring-2 ring-card" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{nomeDe(t)}</p>
          {t.apelido && <p className="truncate text-[11px] leading-tight text-muted-foreground/80">{t.descricao}</p>}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {t.hora && <span className="tabular-nums">{formatarHora(t.hora)} ·</span>}
            {transf && outraConta ? (
              <span className={cn("rounded px-1 text-[10px] font-medium uppercase", entrada ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400")}>
                {entrada ? "recebeu" : "enviou"}
              </span>
            ) : (
              <span>{transf ? "Transferência" : fatura ? "Pagamento de fatura" : rotuloCategoria}</span>
            )}
            {t.entidade === "empresa" && (
              <Badge variant="outline" className="h-5 border-sky-500/40 px-1.5 text-sky-400">
                Empresa
              </Badge>
            )}
            {t.etiquetas.map((e) => (
              <Badge key={e} variant="outline" className="h-5 border-fuchsia-500/40 px-1.5 text-fuchsia-300">
                {e}
              </Badge>
            ))}
          </div>
        </div>
        <span
          className={cn(
            "shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums",
            transf ? "text-sky-400" : entrada ? "text-emerald-400" : "text-rose-400",
          )}
        >
          {entrada ? "+ " : "− "}
          {formatarMoeda(t.valor)}
        </span>
        {/* Linha inteira (embaixo do valor também), para os nomes das contas caberem */}
        {transf && outraConta && <RotaTransferencia de={entrada ? outraConta : conta} para={entrada ? conta : outraConta} recebeu={entrada} />}
      </button>
      </Deslizavel>
    </li>
  )
}

/** "Nubank → Flash Home Office": quem mandou e quem recebeu, com os logos (a conta desta linha em destaque) */
function RotaTransferencia({ de, para, recebeu }: { de: Conta; para: Conta; recebeu: boolean }) {
  return (
    <span className="mt-1 flex min-w-0 basis-full items-center gap-1 pl-12 text-[11px] text-muted-foreground">
      <BancoLogo banco={de.banco} de={de.id} tamanho="sm" className="size-4 shrink-0 rounded text-[7px]" />
      <span className={cn("truncate", !recebeu && "text-foreground")}>{de.nome}</span>
      <ArrowRightIcon className="size-3 shrink-0 text-sky-400" />
      <BancoLogo banco={para.banco} de={para.id} tamanho="sm" className="size-4 shrink-0 rounded text-[7px]" />
      <span className={cn("truncate", recebeu && "text-foreground")}>{para.nome}</span>
    </span>
  )
}

/**
 * Uma linha fina embaixo dos totais: saldo visto no banco (informado) e a diferença para o app.
 * Toque para informar ou corrigir.
 */
function LinhaBanco({ contaId }: { contaId: string }) {
  const { contas } = useConferencia()
  const [editando, setEditando] = useState(false)
  const item = contas?.find((i) => i.conta.id === contaId)
  if (!item) return null
  const dif = diferenca(item)
  const bate = dif !== null && Math.abs(dif) < 0.005
  return (
    <>
      <button
        type="button"
        onClick={() => setEditando(true)}
        className={cn(
          "flex w-full items-center gap-1.5 border-t px-4 py-1.5 text-left text-xs transition-colors hover:bg-muted/40",
          dif !== null && !bate && "bg-amber-500/5",
        )}
      >
        <LandmarkIcon className="size-3.5 shrink-0 text-muted-foreground" />
        {item.real ? (
          <>
            <span className="text-muted-foreground">Banco hoje</span>
            <span className="font-medium tabular-nums">{formatarMoeda(item.real.valor)}</span>
            <span
              className={cn(
                "ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 font-medium tabular-nums",
                bate ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/15 text-amber-300",
              )}
            >
              {bate ? (
                <>
                  <BadgeCheckIcon className="size-3" /> bate
                </>
              ) : (
                `dif. ${dif! > 0 ? "+" : "−"}${formatarMoeda(Math.abs(dif!))}`
              )}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">
            Saldo no banco: <span className="text-sky-300">informar</span> para conferir com o app
          </span>
        )}
      </button>
      {editando && <EditarReal item={item} onFechar={() => setEditando(false)} />}
    </>
  )
}
