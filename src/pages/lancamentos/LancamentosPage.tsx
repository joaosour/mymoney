import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react"
import { perguntarQuandoFoi } from "@/components/ConfirmarPrevisto"
import { combinaTransacao } from "@/components/Pecas"
import { chaveNome } from "@/lib/categorias"
import { Input } from "@/components/ui/input"
import { useNavigate } from "react-router"
import { areaDeRolagem, prepararTeclado } from "@/lib/rolagem"
import { usePressionar } from "@/lib/pressionar"
import { LembreteDoRegistroDialog } from "@/components/Lembretes"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarClockIcon,
  CheckIcon,
  CircleDashedIcon,
  CreditCardIcon,
  EyeIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RepeatIcon,
  Trash2Icon,
  WalletIcon, BellPlusIcon, SearchIcon, ZapIcon } from "lucide-react"
import { toast } from "sonner"
import { aoVoltarParaPrevisto } from "@/lib/confirmarData"

import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"

import { MesNavegador } from "@/components/MesNavegador"
import { contaSalva, salvarConta, SeletorConta } from "@/components/SeletorConta"
import { useCartoes } from "@/lib/api"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  useAtualizarLancamento,
  useContas,
  useExcluirLancamento,
  useFaturasAPagar,
  useLancamentos,
  type Escopo,
  type FaturaAPagar,
} from "@/lib/api-lancamentos"
import { dataLonga, hojeISO, nomeMes, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { contaPagadora, movimentosDe, type Movimento } from "@/lib/projecao"
import { compararRecentes } from "@/lib/hora"
import { ehEntrada, ehTransferencia, nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { parteDosOutros } from "@/lib/divisao"
import { cn } from "@/lib/utils"
import { LogoTransacao } from "@/lib/logos"
import { BarraSelecao, CaixaSelecao, MenuSelecao, useSelecao } from "@/components/selecao"

import { DetalheLancamento } from "./DetalheLancamento"
import { LancamentoDialog } from "./LancamentoDialog"
import { PagarFaturaDialog } from "./PagarFaturaDialog"
import { ehCancelamento } from "@/components/ExclusaoBrick"
import { Deslizavel } from "@/components/Deslizavel"
import { useAcoesDeslize } from "@/components/AcoesDeslize"
import { AdiarDialog } from "@/components/AdiarDialog"
import { abrirPagarPeloFlash, confirmarPeloFlashSeFor, temFlashHomeOffice } from "@/lib/pagarPeloFlash"

type Filtro = "todos" | "receitas" | "despesas" | "previstos"

export function LancamentosPage() {
  const contas = useContas()
  const conta = contas.data?.[0]

  if (contas.isLoading) {
    return (
      <>
        <PageHeader titulo="Lançamentos" descricao={DESCRICOES.lancamentos} />
        <Skeleton className="h-40 w-full rounded-xl" />
      </>
    )
  }
  if (contas.error || !conta) {
    return (
      <>
        <PageHeader titulo="Lançamentos" descricao={DESCRICOES.lancamentos} />
        <Card className="border-dashed">
          <CardContent className="py-8 text-sm text-muted-foreground">
            {contas.error ? `Erro ao carregar contas: ${contas.error.message}` : "Nenhuma conta cadastrada."}
          </CardContent>
        </Card>
      </>
    )
  }
  return <LancamentosDasContas contas={contas.data!} />
}

function LancamentosDasContas({ contas }: { contas: Conta[] }) {
  const navigate = useNavigate()
  const hoje = hojeISO()
  const cartoes = useCartoes()
  const [contaId, setContaIdEstado] = useState<string | null>(() => {
    const salva = contaSalva()
    return salva && contas.some((c) => c.id === salva) ? salva : null
  })
  const setContaId = (id: string | null) => {
    setContaIdEstado(id)
    salvarConta(id)
  }
  // Conta usada em "Novo lançamento", "Pagar fatura" etc. (a escolhida ou a primeira)
  const conta = contas.find((c) => c.id === contaId) ?? contas[0]
  const [mes, setMes] = useState(primeiroDiaDoMes(hoje))
  const [filtro, setFiltro] = useState<Filtro>("todos")
  const fimDoMes = somarDias(somarMeses(mes, 1), -1)

  const lancamentos = useLancamentos(mes, fimDoMes, contaId)
  const faturas = useFaturasAPagar(mes, fimDoMes)
  const atualizar = useAtualizarLancamento()
  const excluir = useExcluirLancamento()

  const [dialogAberto, setDialogAberto] = useState(false)
  const [detalhe, setDetalhe] = useState<{ item: Transacao; editar: boolean } | null>(null)
  const selecao = useSelecao()
  const [excluindo, setExcluindo] = useState<Transacao | null>(null)
  const [adiando, setAdiando] = useState<Transacao | null>(null)
  // Deslizar um registro: ações de cada lado em Configurações → Deslizar registros
  const deslize = useAcoesDeslize("lancamentos", {
    onExcluir: (t) => {
      setEscopoExclusao("este")
      setExcluindo(t)
    },
    onEditar: (t) => setDetalhe({ item: t, editar: true }),
    onSituacao: (t) => void alternarStatus(t),
  })
  const [escopoExclusao, setEscopoExclusao] = useState<Escopo>("este")
  const [pagando, setPagando] = useState<FaturaAPagar | null>(null)

  const movimentos = useMemo(() => {
    const todos = movimentosDe(lancamentos.data ?? [], faturas.data ?? [], contaPagadora(cartoes.data ?? [], contas))
    // Com uma conta escolhida, só as faturas pagas por ela
    if (contaId) return todos.filter((m) => m.tipo === "lancamento" || m.contaId === contaId)
    // Todas as contas: transferência entre contas próprias aparece uma vez só (o lado que entra,
    // com "de onde → para onde"); antes os dois lados apareciam e pareciam dois registros
    const entradas = new Set(
      todos.flatMap((m) => (m.tipo === "lancamento" && m.item.natureza === "transferencia_entrada" && m.item.vinculo_id ? [m.item.vinculo_id] : [])),
    )
    return todos.filter((m) => !(m.tipo === "lancamento" && m.item.natureza === "transferencia_saida" && m.item.vinculo_id && entradas.has(m.item.vinculo_id)))
  }, [lancamentos.data, faturas.data, cartoes.data, contas, contaId])
  // Transferência mostrada uma vez: nome da conta de onde saiu (pelo outro lado)
  const origemDaTransferencia = useMemo(() => {
    const mapa = new Map<string, string>()
    if (contaId) return mapa
    for (const t of lancamentos.data ?? [])
      if (t.natureza === "transferencia_saida" && t.vinculo_id) mapa.set(t.vinculo_id, contas.find((c) => c.id === t.conta_id)?.nome ?? "")
    return mapa
  }, [lancamentos.data, contas, contaId])

  const totais = useMemo(() => {
    let receitas = 0
    let despesas = 0
    let previstos = 0
    for (const m of movimentos) {
      // Transferências entre contas próprias não são receita nem despesa
      if (m.tipo === "lancamento" && ehTransferencia(m.item.natureza)) continue
      // Trocas/empréstimos não entram nos totais (só no saldo)
      if (m.tipo === "lancamento" && m.item.troca) continue
      if (m.entrada) receitas += m.valor
      // Despesa dividida com outras pessoas: só a minha parte
      else despesas += m.tipo === "lancamento" && m.item.natureza === "despesa" ? Math.max(0, m.valor - parteDosOutros(m.item)) : m.valor
      if (m.previsto) previstos++
    }
    return { receitas, despesas, saldo: receitas - despesas, previstos }
  }, [movimentos])

  const [busca, setBusca] = useState("")
  const grupos = useMemo(() => {
    const filtrados = movimentos
      .filter((m) => (filtro === "receitas" ? m.entrada : filtro === "despesas" ? !m.entrada : filtro === "previstos" ? m.previsto : true))
      // Busca: nome personalizado, original, categoria ou valor (1650, 1.650,00...)
      .filter((m) =>
        m.tipo === "lancamento"
          ? combinaTransacao(busca, m.item, m.valor, chaveNome)
          : combinaTransacao(busca, { descricao: `Fatura ${m.fatura.cartao_nome}` }, m.valor, chaveNome),
      )
    // Do mais recente para o mais antigo (dias e, dentro do dia, o último lançado primeiro)
    const mapa = new Map<string, Movimento[]>()
    for (const m of [...filtrados].reverse()) mapa.set(m.data, [...(mapa.get(m.data) ?? []), m])
    // No mesmo dia: pela hora (mais tarde em cima); sem hora, o último adicionado em cima.
    // Faturas não têm hora: ficam depois (ordem estável).
    const chaveOrdem = (m: Movimento) =>
      m.tipo === "lancamento" ? { data: m.data, hora: m.item.hora, criado_em: m.item.criado_em ?? "" } : { data: m.data, hora: null, criado_em: "" }
    for (const [d, lista] of mapa) mapa.set(d, [...lista].sort((x, y) => compararRecentes(chaveOrdem(x), chaveOrdem(y))))
    return [...mapa.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [movimentos, filtro, busca])
  // Ao entrar na tela: rola até hoje (ou o dia com movimento mais perto de hoje)
  const rolouParaHoje = useRef(false)
  // Tocar de novo em Lançamentos na barra: volta ao mês atual e rola até hoje (não ao topo)
  const [irParaHoje, setIrParaHoje] = useState(0)
  useEffect(() => {
    const aoRetocar = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== "/lancamentos") return
      rolouParaHoje.current = false
      setMes(primeiroDiaDoMes(hojeISO()))
      setIrParaHoje((n) => n + 1)
    }
    window.addEventListener("mymoney:aba-retocada", aoRetocar)
    return () => window.removeEventListener("mymoney:aba-retocada", aoRetocar)
  }, [])
  useEffect(() => {
    if (rolouParaHoje.current || lancamentos.isLoading || faturas.isLoading || grupos.length === 0 || mes !== primeiroDiaDoMes(hoje)) return
    const dist = (d: string) => Math.abs(Date.parse(d) - Date.parse(hoje))
    const alvo = grupos.map(([d]) => d).reduce((m, d) => (dist(d) < dist(m) ? d : m))
    // Depois de a tela se montar (e de qualquer "volta ao topo" da troca de aba)
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-dia="${alvo}"]`)
      const area = areaDeRolagem()
      if (!el || !area) return
      rolouParaHoje.current = true
      // Desconta o cabeçalho fixo do topo
      const fixo = area.querySelector<HTMLElement>(".sticky")
      const topo = fixo ? fixo.getBoundingClientRect().bottom : area.getBoundingClientRect().top
      area.scrollTo({ top: Math.max(0, area.scrollTop + el.getBoundingClientRect().top - topo - 8), behavior: irParaHoje ? "smooth" : "auto" })
      // Rastro de luz verde em volta do cartão do dia (some sozinho)
      const cartao = el.querySelector<HTMLElement>("[data-cartao-dia]")
      if (cartao) {
        cartao.classList.remove("destaque-dia")
        void cartao.offsetWidth
        cartao.classList.add("destaque-dia")
        setTimeout(() => cartao.classList.remove("destaque-dia"), 3400)
      }
    }, 120)
    return () => clearTimeout(t)
  }, [grupos, lancamentos.isLoading, faturas.isLoading, mes, hoje, irParaHoje])

  const visiveisParaSelecao = grupos.flatMap(([, l]) => l.flatMap((m) => (m.tipo === "lancamento" ? [m.item] : [])))

  async function executar(promessa: Promise<unknown>, sucesso: string) {
    try {
      await promessa
      toast.success(sucesso)
    } catch (e) {
      toast.error("Não foi possível concluir", { description: (e as Error).message })
    }
  }

  async function alternarStatus(item: Transacao) {
    const novo = item.status === "pago" ? "pendente" : "pago"
    // Conta paga pelo Flash (ex.: Energia): abre o fluxo que lança as transferências e a conta
    if (novo === "pago" && (await confirmarPeloFlashSeFor(item))) return
    // Confirmar: pergunta a data e a hora em que aconteceu. Voltar: data prevista de antes e hora (Configurações)
    const extra =
      novo === "pago"
        ? await perguntarQuandoFoi(item)
        : await aoVoltarParaPrevisto({ id: item.id, data: item.data, hora: item.hora })
    if (!extra) return
    void executar(
      atualizar.mutateAsync({ item, escopo: "este", campos: { status: novo, ...extra } }),
      novo === "pago" ? "Marcado como confirmado" : "Voltou para previsto",
    )
  }

  const carregando = lancamentos.isLoading || faturas.isLoading
  const erro = lancamentos.error ?? faturas.error

  return (
    <>
      <PageHeader
        titulo="Lançamentos" descricao={DESCRICOES.lancamentos}
        acoes={
          <>
            <MenuSelecao selecao={selecao} />
            <Button onClick={() => {
                // O teclado já abre na descrição (o iPhone só deixa dentro do toque)
                prepararTeclado()
                setDialogAberto(true)
              }}>
              <PlusIcon /> Novo
            </Button>
          </>
        }
      >
        <SeletorConta contas={contas} valor={contaId} onChange={setContaId} />
        <MesNavegador mes={mes} onChange={setMes} solto />
        <div className="trilho -mx-4 px-4 md:mx-0 md:px-0">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={filtro}
            onValueChange={(v) => v && setFiltro(v as Filtro)}
            className="w-max"
          >
            <ToggleGroupItem value="todos">Todos</ToggleGroupItem>
            <ToggleGroupItem value="receitas">Receitas</ToggleGroupItem>
            <ToggleGroupItem value="despesas">Despesas</ToggleGroupItem>
            <ToggleGroupItem value="previstos">Previstos ({totais.previstos})</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, original, categoria ou valor" className="h-9 pl-9" />
        </div>
      </PageHeader>

      <Card className="mb-4 gap-0 overflow-hidden py-0">
        <CardContent className="grid grid-cols-3 gap-2 px-4 py-4 sm:gap-3 sm:px-5">
          <Resumo titulo="Receitas" valor={totais.receitas} classe="text-emerald-400" />
          <Resumo titulo="Despesas" valor={totais.despesas} classe="text-rose-400" />
          <Resumo
            titulo="Saldo do mês"
            valor={totais.saldo}
            classe={totais.saldo >= 0 ? "text-emerald-400" : "text-rose-400"}
          />
        </CardContent>
        {mes !== primeiroDiaDoMes(hoje) && (
          <div className="border-t px-5 py-1.5 text-center">
            <Button variant="link" size="sm" onClick={() => setMes(primeiroDiaDoMes(hoje))}>
              Voltar para {nomeMes(hoje)}
            </Button>
          </div>
        )}
      </Card>

      {carregando ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : erro ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{erro.message}</CardContent>
        </Card>
      ) : grupos.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-muted">
              <WalletIcon className="size-5 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">Nenhum lançamento neste mês.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {grupos.map(([data, lista]) => (
            <section key={data} data-dia={data}>
              <h2
                className={cn(
                  "mb-1.5 flex items-center gap-2 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase",
                  data === hoje && "text-foreground",
                )}
              >
                {dataLonga(data)}
                {data === hoje && <Badge className="h-4 px-1.5 text-[10px]">Hoje</Badge>}
              </h2>
              <div data-cartao-dia className="rounded-xl">
              <Card className="py-0">
                <ul className="divide-y">
                  {lista.map((m) =>
                    m.tipo === "fatura" ? (
                      <LinhaFatura
                        key={m.fatura.id}
                        fatura={m.fatura}
                        onVer={() => navigate("/faturas")}
                        onPagar={() => setPagando(m.fatura)}
                      />
                    ) : (
                      <LinhaLancamento
                        key={m.item.id}
                        item={m.item}
                        rota={
                          m.item.natureza === "transferencia_entrada" && m.item.vinculo_id && origemDaTransferencia.get(m.item.vinculo_id)
                            ? `${origemDaTransferencia.get(m.item.vinculo_id)} → ${contas.find((c) => c.id === m.item.conta_id)?.nome ?? ""}`
                            : undefined
                        }
                        onAlternarStatus={() => alternarStatus(m.item)}
                        onAbrir={() => (selecao.ativo ? selecao.alternar(m.item.id) : setDetalhe({ item: m.item, editar: false }))}
                        marcado={selecao.ativo ? selecao.ids.has(m.item.id) : undefined}
                        onEditar={() => setDetalhe({ item: m.item, editar: true })}
                        onAdiar={() => setAdiando(m.item)}
                        onExcluir={() => {
                          setEscopoExclusao("este")
                          setExcluindo(m.item)
                        }}
                        deslizar={selecao.ativo ? undefined : deslize.propsDaLinha(m.item)}
                      />
                    ),
                  )}
                </ul>
              </Card>
              </div>
            </section>
          ))}
        </div>
      )}

      {selecao.ativo && <div className="h-36" />}
      <BarraSelecao
        selecao={selecao}
        itens={lancamentos.data ?? []}
        todosIds={visiveisParaSelecao.map((t) => t.id)}
      />

      <LancamentoDialog open={dialogAberto} onOpenChange={setDialogAberto} conta={conta} contaFixa={!!contaId} contas={contas} />

      {deslize.dialogos}
      <AdiarDialog item={adiando} onFechar={() => setAdiando(null)} />
      {detalhe && (
        <DetalheLancamento
          key={detalhe.item.id}
          item={detalhe.item}
          conta={contas.find((c) => c.id === detalhe.item.conta_id) ?? conta}
          editarAoAbrir={detalhe.editar}
          onFechar={() => setDetalhe(null)}
          onExcluir={(item) => {
            setEscopoExclusao("este")
            setExcluindo(item)
          }}
        />
      )}

      <PagarFaturaDialog fatura={pagando} conta={conta} onClose={() => setPagando(null)} />

      <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{excluindo?.descricao}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluindo?.recorrencia_id
                ? "Este lançamento faz parte de uma recorrência."
                : "O lançamento sai da conta. O registro fica no histórico de alterações."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {excluindo?.recorrencia_id && (
            <ToggleGroup
              type="single"
              variant="outline"
              value={escopoExclusao}
              onValueChange={(v) => v && setEscopoExclusao(v as Escopo)}
              className="w-full"
            >
              <ToggleGroupItem value="este" className="flex-1">
                Só este
              </ToggleGroupItem>
              <ToggleGroupItem value="seguintes" className="flex-1">
                Este e os próximos
              </ToggleGroupItem>
            </ToggleGroup>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (excluindo) {
                  if (detalhe?.item.id === excluindo.id) setDetalhe(null)
                  const alvo = excluindo
                  const escopoAlvo = escopoExclusao
                  void marcoSeguro()
                    .then((marco) =>
                      excluir
                        .mutateAsync({ item: alvo, escopo: escopoAlvo })
                        .then((n) => avisarComDesfazer(n > 1 ? `${n} lançamentos excluídos` : "Lançamento excluído", marco)),
                    )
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

function Resumo({ titulo, valor, classe }: { titulo: string; valor: number; classe: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={cn("text-sm font-semibold whitespace-nowrap tabular-nums sm:text-lg", classe)}>
        {formatarMoeda(valor)}
      </p>
    </div>
  )
}

function LinhaLancamento({
  item,
  rota,
  onAbrir,
  onAlternarStatus,
  onEditar,
  onAdiar,
  onExcluir,
  marcado,
  deslizar,
}: {
  item: Transacao
  /** Transferência mostrada uma vez só: "Conta A → Conta B" */
  rota?: string
  marcado?: boolean
  onAbrir: () => void
  onAlternarStatus: () => void
  onEditar: () => void
  onAdiar: () => void
  onExcluir: () => void
  /** Ações ao deslizar (fora do modo seleção) */
  deslizar?: Omit<ComponentProps<typeof Deslizavel>, "children">
}) {
  const receita = ehEntrada(item.natureza)
  const transferencia = ehTransferencia(item.natureza)
  const pagamentoFatura = item.natureza === "pagamento_fatura"
  const previsto = item.status === "pendente"
  const atrasado = previsto && item.data < hojeISO()
  // Segurar a linha abre o mesmo menu dos três pontinhos
  const [menu, setMenu] = useState(false)
  const [lembrete, setLembrete] = useState(false)
  const pressionar = usePressionar(() => setMenu(true))

  return (
    // Tocar no card abre a tela de detalhe (travada); o selo de situação e o menu têm ação própria
    <li>
    <Deslizavel onAcao={() => undefined} {...deslizar}>
    <div
      {...pressionar}
      role="button"
      tabIndex={0}
      onClick={onAbrir}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onAbrir()
        }
      }}
      className={cn(
        "pressionavel flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-muted/30 focus-visible:bg-muted/40",
        // Ainda não concluído (previsto): faixa à esquerda e fundo levemente tingido, para achar
        // de relance o que falta confirmar (atrasado em âmbar)
        previsto &&
          (atrasado
            ? "bg-linear-to-r from-amber-500/15 via-amber-500/5 to-transparent shadow-[inset_3px_0_0_0_var(--color-amber-400)]"
            : "bg-linear-to-r from-indigo-500/15 via-indigo-500/5 to-transparent shadow-[inset_3px_0_0_0_var(--color-indigo-400)]"),
        marcado && "bg-primary/10 bg-none",
      )}
    >
      {marcado !== undefined && <CaixaSelecao marcado={marcado} />}
      <LogoTransacao
        item={item}
        className="size-9 rounded-full"
        reserva={
          <div
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full",
              receita ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400",
            )}
          >
            {pagamentoFatura ? (
              <CreditCardIcon className="size-4" />
            ) : receita ? (
              <ArrowUpIcon className="size-4" />
            ) : (
              <ArrowDownIcon className="size-4" />
            )}
          </div>
        }
      />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{nomeDe(item)}</p>
        {item.apelido && <p className="truncate text-[11px] leading-tight text-muted-foreground/80">{item.descricao}</p>}
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>{pagamentoFatura ? "Pagamento de fatura" : transferencia ? (rota ? `Transferência · ${rota}` : "Transferência") : (item.categoria?.nome ?? "Sem categoria")}</span>
          {item.recorrencia_id && (
            <Badge variant="outline" className="h-5 border-violet-500/40 px-1.5 text-violet-400">
              <RepeatIcon className="size-3" /> mensal
            </Badge>
          )}
          {item.entidade === "empresa" && (
            <Badge variant="outline" className="h-5 border-sky-500/40 px-1.5 text-sky-400">
              Empresa
            </Badge>
          )}
          {item.observacao && <span className="truncate italic">· {item.observacao}</span>}
        </div>
      </div>

      <div className="flex flex-col items-end gap-1">
        <span
          className={cn(
            "text-sm font-semibold tabular-nums",
            receita ? "text-emerald-400" : "text-rose-400",
            previsto && "opacity-80",
          )}
        >
          {receita ? "+ " : "− "}
          {formatarMoeda(item.valor)}
        </span>
        <button
          type="button"
          data-sem-pressionar
          onClick={(e) => {
            e.stopPropagation()
            onAlternarStatus()
          }}
          title="Tocar para alternar entre previsto e confirmado"
          className={cn(
            "flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-medium transition-colors",
            previsto
              ? atrasado
                ? "border-amber-500/50 text-amber-400"
                : "border-dashed border-indigo-400/60 text-indigo-300"
              : "border-emerald-500/30 text-emerald-400/90",
          )}
        >
          {previsto ? <CircleDashedIcon className="size-3" /> : <CheckIcon className="size-3" />}
          {previsto ? (atrasado ? "atrasado" : "previsto") : "confirmado"}
        </button>
      </div>

      {/* Cliques no menu (que abre num portal) não devem abrir a tela de detalhe */}
      <div data-sem-pressionar onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Ações do lançamento">
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={onEditar}>
              <PencilIcon /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onAlternarStatus}>
              {previsto ? <CheckIcon /> : <CircleDashedIcon />}
              {previsto ? "Marcar como confirmado" : "Voltar para previsto"}
            </DropdownMenuItem>
            {previsto && item.natureza === "despesa" && !item.cartao_id && temFlashHomeOffice() && (
              <DropdownMenuItem onSelect={() => void abrirPagarPeloFlash(item)}>
                <ZapIcon /> Pagar pelo Flash
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onAdiar}>
              <CalendarClockIcon /> Adiar
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setLembrete(true)}>
              <BellPlusIcon /> Lembrete (notificação)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onExcluir}>
              <Trash2Icon /> Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <LembreteDoRegistroDialog item={lembrete ? item : null} url="/lancamentos" onFechar={() => setLembrete(false)} />
      </div>
    </div>
    </Deslizavel>
    </li>
  )
}

function LinhaFatura({
  fatura,
  onVer,
  onPagar,
}: {
  fatura: FaturaAPagar
  onVer: () => void
  onPagar: () => void
}) {
  return (
    <li className="flex items-center gap-3 bg-muted/20 px-4 py-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-400">
        <CreditCardIcon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          Fatura {fatura.cartao_nome} · {nomeMes(fatura.competencia)}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Badge variant="outline" className="h-5 border-orange-500/40 px-1.5 text-orange-400">
            Despesa faturada
          </Badge>
          <span>{fatura.qtd_itens} itens</span>
          {fatura.total_pago > 0 && <span>· já pago {formatarMoeda(fatura.total_pago)}</span>}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="text-sm font-semibold text-rose-400 tabular-nums">− {formatarMoeda(fatura.restante)}</span>
        <span className="flex items-center gap-1 rounded-full border border-dashed px-1.5 py-px text-[10px] font-medium text-muted-foreground">
          <CircleDashedIcon className="size-3" /> a pagar
        </span>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Ações da fatura">
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={onVer}>
            <EyeIcon /> Ver itens da fatura
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onPagar}>
            <CheckIcon /> Registrar pagamento
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
