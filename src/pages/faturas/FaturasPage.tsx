import { useEffect, useMemo, useRef, useState } from "react"
import { combinaTransacao } from "@/components/Pecas"
import { chaveNome } from "@/lib/categorias"
import { Input } from "@/components/ui/input"
import { createPortal } from "react-dom"
import { useSearchParams } from "react-router"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CreditCardIcon, LayersIcon, PencilIcon, PlusIcon, UploadIcon, SearchIcon } from "lucide-react"
import { toast } from "sonner"

import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"

import { BancoLogo } from "@/components/BancoLogo"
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
import { Skeleton } from "@/components/ui/skeleton"
import {
  useAtualizarTransacao,
  useCartoes,
  useExcluirTransacao,
  useFatura,
  useItensFatura,
  useMoverParaFatura,
} from "@/lib/api"
import {
  competenciaDaData,
  dataCurta,
  dataLonga,
  datasDaFatura,
  hojeISO,
  nomeCompetencia,
  nomeMes,
  somarMeses,
} from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Cartao, Transacao } from "@/lib/tipos"
import { ehEmpresa, useModo } from "@/lib/modo"
import { areaDeRolagem, prepararTeclado } from "@/lib/rolagem"
import { cn } from "@/lib/utils"

import { CartaoDialog } from "./CartaoForm"
import { CompraDialog } from "./CompraDialog"
import { VencimentoDialog } from "./VencimentoDialog"
import { PagamentoFatura } from "./PagamentoFatura"
import { estadoDaFatura, faturaQuitada } from "@/lib/composicao"
import { supabase } from "@/lib/supabase"
import { useQuery } from "@tanstack/react-query"
import { BarraSelecao, MenuSelecao, useSelecao } from "@/components/selecao"
import { DetalheItemFatura } from "./DetalheItemFatura"
import { EstornoDialog } from "./EstornoDialog"
import { ImportarFaturaDialog } from "./ImportarFaturaDialog"
import { gravarPreferencia } from "@/lib/preferencias"
import { useConfiguracoes } from "@/lib/api-extrato"
import { ItemFatura, type AcaoItem } from "./ItemFatura"
import { ehCancelamento } from "@/components/ExclusaoBrick"
import { useAcoesDeslize } from "@/components/AcoesDeslize"

const CHAVE_CARTAO = "mymoney:cartao"

function cartaoSalvo() {
  try {
    return localStorage.getItem(CHAVE_CARTAO) ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Memória da tela enquanto o app está aberto: o mês visto em cada cartão e a posição da
 * página. Trocar de aba e voltar mantém tudo; tocar de novo na aba Faturas zera.
 */
const memoria = { competencias: new Map<string, string>(), scroll: 0 }

export function FaturasPage() {
  const cartoes = useCartoes()
  // Links de outras telas: /faturas?cartao=<id>&competencia=<aaaa-mm-01> — lidos já no 1º render
  const [params, setParams] = useSearchParams()
  const [cartaoId, setCartaoIdEstado] = useState<string | undefined>(() => params.get("cartao") ?? cartaoSalvo())
  const [novoCartao, setNovoCartao] = useState(false)
  const [importando, setImportando] = useState(false)
  // Ir direto para um cartão e fatura (link de outra tela ou depois de importar).
  // `vez` muda a cada pedido, para refazer a tela mesmo se o mês for o mesmo de antes.
  const [irPara, setIrPara] = useState<{ cartaoId: string; competencia: string | null; vez: number } | null>(() => {
    const id = params.get("cartao")
    return id ? { cartaoId: id, competencia: params.get("competencia"), vez: Date.now() } : null
  })
  const cartao = cartoes.data?.find((c) => c.id === cartaoId) ?? cartoes.data?.[0]
  const [slotNavegacao, setSlotNavegacao] = useState<HTMLDivElement | null>(null)

  // Guarda a posição da página ao sair; tocar de novo na aba volta todos os cartões ao mês atual
  useEffect(() => {
    // Só guarda enquanto esta tela é a atual (ao sair, o app rola para o topo antes de desmontar)
    const aoRolar = () => {
      if (window.location.pathname === "/faturas") memoria.scroll = areaDeRolagem()?.scrollTop ?? 0
    }
    const aoRetocar = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== "/faturas") return
      const hoje = hojeISO()
      for (const c of cartoes.data ?? []) memoria.competencias.set(c.id, competenciaDaData(hoje, c.dia_fechamento))
      memoria.scroll = 0
      setIrPara((x) => ({ cartaoId: x?.cartaoId ?? cartaoId ?? "", competencia: null, vez: Date.now() }))
    }
    const area = areaDeRolagem()
    area?.addEventListener("scroll", aoRolar, { passive: true })
    window.addEventListener("mymoney:aba-retocada", aoRetocar)
    return () => {
      area?.removeEventListener("scroll", aoRolar)
      window.removeEventListener("mymoney:aba-retocada", aoRetocar)
    }
  }, [cartoes.data, cartaoId])

  useEffect(() => {
    const id = params.get("cartao")
    if (!id) return
    setCartaoIdEstado(id)
    try {
      gravarPreferencia(CHAVE_CARTAO, id)
    } catch {
      // sem armazenamento local
    }
    setIrPara({ cartaoId: id, competencia: params.get("competencia"), vez: Date.now() })
    setParams({}, { replace: true })
  }, [params, setParams])

  function setCartaoId(id: string) {
    setCartaoIdEstado(id)
    setIrPara(null)
    try {
      gravarPreferencia(CHAVE_CARTAO, id)
    } catch {
      // sem armazenamento local: só não lembra a escolha
    }
  }

  const acoes = (
    <div className="flex items-center gap-2">
      <Button variant="outline" onClick={() => setImportando(true)}>
        <UploadIcon /> Importar
      </Button>
    </div>
  )

  const dialogosGerais = (
    <>
      <CartaoDialog cartao={null} open={novoCartao} onOpenChange={setNovoCartao} onSalvo={(c) => setCartaoId(c.id)} />
      <ImportarFaturaDialog
        open={importando}
        onOpenChange={setImportando}
        cartoes={cartoes.data ?? []}
        onImportado={(c, competencia) => {
          setCartaoId(c.id)
          setIrPara({ cartaoId: c.id, competencia, vez: Date.now() })
        }}
      />
    </>
  )

  if (cartoes.isLoading) {
    return (
      <>
        <PageHeader titulo="Faturas" descricao={DESCRICOES.faturas} />
        <Skeleton className="h-40 w-full rounded-xl" />
      </>
    )
  }

  if (cartoes.error || !cartao) {
    return (
      <>
        <PageHeader titulo="Faturas" descricao={DESCRICOES.faturas} acoes={acoes} />
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
            {cartoes.error ? `Erro ao carregar cartões: ${cartoes.error.message}` : "Nenhum cartão cadastrado."}
            {!cartoes.error && (
              <Button onClick={() => setNovoCartao(true)}>
                <PlusIcon /> Cadastrar cartão
              </Button>
            )}
          </CardContent>
        </Card>
        {dialogosGerais}
      </>
    )
  }

  return (
    <>
      <PageHeader titulo="Faturas" descricao={DESCRICOES.faturas} acoes={acoes}>
      {/* Cartões como abas */}
      <div className="trilho -mx-4 px-4 pb-0.5 md:mx-0 md:px-0">
        <div className="flex w-max gap-2">
          {cartoes.data!.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCartaoId(c.id)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors",
                c.id === cartao.id ? "border-foreground/30 bg-accent" : "text-muted-foreground hover:bg-muted/50",
              )}
            >
              <BancoLogo banco={c.banco} de={c.id} />
              <span>
                <span className="block text-sm font-medium text-foreground">{c.nome}</span>
                <span className="block text-xs">{c.final_cartao ? `final ${c.final_cartao}` : "sem final"}</span>
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setNovoCartao(true)}
            className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm text-muted-foreground hover:bg-muted/50"
          >
            <PlusIcon className="size-4" /> Cartão
          </button>
        </div>
      </div>
      {/* A navegação entre faturas (de dentro de FaturasDoCartao) é desenhada aqui, fixa */}
      <div ref={setSlotNavegacao} className="empty:hidden" />
      </PageHeader>

      <FaturasDoCartao
        slotNavegacao={slotNavegacao}
        key={`${cartao.id}|${irPara?.cartaoId === cartao.id ? irPara.vez : ""}`}
        cartao={cartao}
        competenciaInicial={irPara?.cartaoId === cartao.id ? (irPara.competencia ?? undefined) : undefined}
      />
      {dialogosGerais}
    </>
  )
}

function FaturasDoCartao({
  cartao,
  competenciaInicial,
  slotNavegacao,
}: {
  cartao: Cartao
  competenciaInicial?: string
  slotNavegacao: HTMLElement | null
}) {
  const hoje = hojeISO()
  const competenciaAberta = competenciaDaData(hoje, cartao.dia_fechamento)
  const lembrada = memoria.competencias.get(cartao.id)
  const [competencia, setCompetenciaEstado] = useState(competenciaInicial ?? lembrada ?? competenciaAberta)
  const escolhida = useRef(!!competenciaInicial || !!lembrada)
  const setCompetencia = (c: string) => {
    escolhida.current = true
    memoria.competencias.set(cartao.id, c)
    setCompetenciaEstado(c)
  }
  useEffect(() => {
    if (competenciaInicial) memoria.competencias.set(cartao.id, competenciaInicial)
  }, [competenciaInicial, cartao.id])

  // Primeira vez no cartão (desde que o app abriu): mostra a fatura que precisa de atenção —
  // fechada ou vencida e não paga; se não houver, a que está em aberto.
  const aPagar = useFaturaAPagarDoCartao(cartao.id, competenciaAberta, !escolhida.current)
  useEffect(() => {
    if (escolhida.current || aPagar.data === undefined) return
    escolhida.current = true
    const c = aPagar.data ?? competenciaAberta
    memoria.competencias.set(cartao.id, c)
    setCompetenciaEstado(c)
  }, [aPagar.data, cartao.id, competenciaAberta])

  const fatura = useFatura(cartao.id, competencia)
  const itens = useItensFatura(fatura.data?.id)

  // Volta para a posição em que a página estava (depois que a lista carrega)
  const restaurado = useRef(false)
  useEffect(() => {
    if (restaurado.current || !itens.data) return
    restaurado.current = true
    const y = memoria.scroll
    if (y > 0) setTimeout(() => areaDeRolagem()?.scrollTo(0, y), 60)
  }, [itens.data])
  const atualizar = useAtualizarTransacao()
  const mover = useMoverParaFatura()
  const excluir = useExcluirTransacao()

  const [compraAberta, setCompraAberta] = useState(false)
  const [editandoCartao, setEditandoCartao] = useState(false)
  const [detalhe, setDetalhe] = useState<{ item: Transacao; editar: boolean } | null>(null)
  const [estornando, setEstornando] = useState<Transacao | null>(null)
  const [excluindo, setExcluindo] = useState<Transacao | null>(null)

  const { fechamento, vencimento } = datasDaFatura(competencia, cartao.dia_fechamento, cartao.dia_vencimento)
  // Situação: paga (com tolerância de centavos), em aberto, fechada (a pagar) ou vencida
  const estado = fatura.data
    ? estadoDaFatura(fatura.data, hoje)
    : hoje < fechamento
      ? "aberta"
      : "fechada"
  const situacao =
    estado === "paga"
      ? { texto: "Paga", classe: "border-emerald-500/40 text-emerald-400", card: "border-emerald-500/40 bg-emerald-500/[0.04]" }
      : estado === "vencida"
        ? { texto: "Vencida", classe: "border-rose-500/50 text-rose-400", card: "border-rose-500/50 bg-rose-500/[0.05]" }
        : estado === "fechada"
          ? { texto: "Fechada", classe: "border-amber-500/40 text-amber-400", card: "border-amber-500/40 bg-amber-500/[0.04]" }
          : competencia === competenciaAberta
            ? { texto: "Aberta", classe: "border-sky-500/40 text-sky-400", card: "border-sky-500/30 bg-sky-500/[0.03]" }
            : { texto: "Futura", classe: "text-muted-foreground", card: "" }

  // Busca nos itens: nome personalizado, original, categoria ou valor
  const [busca, setBusca] = useState("")
  const visiveis = useMemo(() => (itens.data ?? []).filter((t) => combinaTransacao(busca, t, t.valor, chaveNome)), [itens.data, busca])
  const grupos = useMemo(() => porDia(visiveis), [visiveis])
  // Modo agrupado: Empresa e Pessoal em seções (não filtra; só separa e soma cada um)
  const [agrupar, setAgruparEstado] = useState(() => {
    try {
      return localStorage.getItem("mymoney:faturas-agrupar") === "1"
    } catch {
      return false
    }
  })
  const setAgrupar = (v: boolean) => {
    setAgruparEstado(v)
    gravarPreferencia("mymoney:faturas-agrupar", v ? "1" : null)
  }
  // Quando as configurações chegam do banco (ex.: mudado em outro aparelho), relê a preferência
  const configAtualizadas = useConfiguracoes().dataUpdatedAt
  useEffect(() => {
    try {
      setAgruparEstado(localStorage.getItem("mymoney:faturas-agrupar") === "1")
    } catch {
      /* sem armazenamento local */
    }
  }, [configAtualizadas])
  const [fechadas, setFechadas] = useState<Set<string>>(new Set())
  const secoes = useMemo(() => {
    const todos = visiveis
    const total = (l: Transacao[]) => l.reduce((a, t) => a + (t.natureza === "estorno" ? -t.valor : t.valor), 0)
    const empresa = todos.filter((t) => ehEmpresa(t))
    const pessoal = todos.filter((t) => !ehEmpresa(t))
    return [
      { id: "empresa", titulo: "Empresa", itens: empresa, total: total(empresa), classe: "text-amber-300" },
      { id: "pessoal", titulo: "Pessoal", itens: pessoal, total: total(pessoal), classe: "text-sky-300" },
    ].filter((x) => x.itens.length > 0)
  }, [visiveis])

  // As ações da lista avisam com "Desfazer" (o marco é guardado antes de a ação começar)
  async function executar(promessa: Promise<unknown>, sucesso: string, marco: number | null = marcoAtual.current) {
    try {
      await promessa
      avisarComDesfazer(sucesso, marco)
    } catch (e) {
      if (ehCancelamento(e)) return
      toast.error("Não foi possível concluir", { description: (e as Error).message })
    }
  }

  // Marco atualizado sempre que a lista muda (fica pronto antes de qualquer ação)
  const marcoAtual = useRef<number | null>(null)
  useEffect(() => {
    void marcoSeguro().then((m) => (marcoAtual.current = m))
  }, [itens.data])

  // Deslizar um registro: ações de cada lado em Configurações → Deslizar registros
  const deslize = useAcoesDeslize("faturas", {
    onExcluir: (t) => aoAcionar("excluir", t),
    onEditar: (t) => aoAcionar("editar", t),
    onMoverFatura: (t, delta) => aoAcionar(delta > 0 ? "mover-seguinte" : "mover-anterior", t),
  })

  function aoAcionar(acao: AcaoItem, item: Transacao) {
    // No modo seleção, tocar marca/desmarca
    if (selecao.ativo && acao === "abrir") return selecao.alternar(item.id)
    switch (acao) {
      case "abrir":
        setDetalhe({ item, editar: false })
        break
      case "editar":
        setDetalhe({ item, editar: true })
        break
      case "alternar-entidade": {
        const nova = item.entidade === "empresa" ? "pessoal" : "empresa"
        void executar(atualizar.mutateAsync({ id: item.id, entidade: nova }), `Marcada como ${nova}`)
        break
      }
      case "mover-anterior":
      case "mover-seguinte": {
        const destino = somarMeses(competencia, acao === "mover-seguinte" ? 1 : -1)
        void executar(mover.mutateAsync({ item, cartao, competencia: destino }), `Movida para a fatura de ${nomeMes(destino)}`)
        break
      }
      case "fatura-automatica":
        void executar(atualizar.mutateAsync({ id: item.id, fatura_manual: false }), "Voltou para a fatura pela data")
        break
      case "estorno":
        setEstornando(item)
        break
      case "excluir":
        setExcluindo(item)
        break
    }
  }

  const { modo } = useModo()
  const selecao = useSelecao()
  // Vencimento desta fatura (pode ter sido alterado só neste mês)
  const vencimentoReal = fatura.data?.data_vencimento ?? vencimento
  const [editandoVencimento, setEditandoVencimento] = useState(false)
  // No modo Pessoal/Empresa os totais vêm só dos itens do modo (a lista já vem filtrada)
  const resumo = useMemo(() => {
    const f = fatura.data
    if (!f || modo === "tudo" || !itens.data) return f
    const compras = itens.data.filter((t) => t.natureza === "despesa").reduce((a, t) => a + t.valor, 0)
    const estornos = itens.data.filter((t) => t.natureza === "estorno").reduce((a, t) => a + t.valor, 0)
    return {
      ...f,
      total_compras: compras,
      total_estornos: estornos,
      total_fatura: Math.round((compras - estornos) * 100) / 100,
      total_empresa: modo === "empresa" ? compras - estornos : 0,
    }
  }, [fatura.data, itens.data, modo])
  const carregando = fatura.isLoading || (!!resumo && itens.isLoading)
  const usoLimite = cartao.limite && resumo ? Math.min(100, (resumo.total_fatura / cartao.limite) * 100) : null

  const navegacao = (
      <div className="flex items-center justify-between gap-2 rounded-xl border bg-card/60 px-1 py-0.5">
        <Button variant="ghost" size="icon-sm" aria-label="Fatura anterior" onClick={() => setCompetencia(somarMeses(competencia, -1))}>
          <ChevronLeftIcon />
        </Button>
        <div className="text-center">
          <div className="flex items-center justify-center gap-2">
            <span className="font-semibold">{nomeCompetencia(competencia)}</span>
            <Badge variant="outline" className={situacao.classe}>
              {situacao.texto}
            </Badge>
          </div>
          <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            fecha {dataCurta(fechamento)} · vence
            <button
              type="button"
              onClick={() => setEditandoVencimento(true)}
              aria-label="Alterar o vencimento desta fatura"
              className={cn(
                "inline-flex items-center gap-0.5 rounded px-1 underline decoration-dotted underline-offset-2 hover:bg-muted",
                vencimentoReal !== vencimento && "text-amber-400",
              )}
            >
              {dataCurta(vencimentoReal)}
              <PencilIcon className="size-3" />
            </button>
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Próxima fatura" onClick={() => setCompetencia(somarMeses(competencia, 1))}>
          <ChevronRightIcon />
        </Button>
      </div>
  )

  return (
    <>
      {slotNavegacao ? createPortal(navegacao, slotNavegacao) : navegacao}
      <Card className={cn("mb-4 gap-0 overflow-hidden py-0 transition-colors", situacao.card)}>

        <CardContent className="grid gap-4 px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="text-sm text-muted-foreground">
              {modo === "tudo" ? "Total da fatura" : `Parte ${modo === "pessoal" ? "pessoal" : "da empresa"} da fatura`}
            </p>
            {fatura.isLoading ? (
              <Skeleton className="mt-1 h-9 w-40" />
            ) : (
              <p className="text-3xl font-semibold tracking-tight tabular-nums">{formatarMoeda(resumo?.total_fatura ?? 0)}</p>
            )}
            {usoLimite != null && (
              <div className="mt-2 max-w-64">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn("h-full rounded-full", usoLimite > 80 ? "bg-rose-500" : usoLimite > 50 ? "bg-amber-500" : "bg-sky-500")}
                    style={{ width: `${usoLimite}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {Math.round(usoLimite)}% do limite de {formatarMoeda(cartao.limite)}
                </p>
              </div>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-4 text-sm sm:text-right">
            <div>
              <dt className="text-xs text-muted-foreground">Compras</dt>
              <dd className="tabular-nums">{formatarMoeda(resumo?.total_compras ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Estornos</dt>
              <dd className="text-emerald-400 tabular-nums">{formatarMoeda(resumo?.total_estornos ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Empresa</dt>
              <dd className="text-sky-400 tabular-nums">{formatarMoeda(resumo?.total_empresa ?? 0)}</dd>
            </div>
          </dl>
        </CardContent>

        {/* Paga ou não + pagar / vincular pagamento */}
        {fatura.data && <PagamentoFatura fatura={fatura.data} cartao={cartao} />}

        <div className="flex min-w-0 items-center justify-between gap-1 border-t px-2 py-1.5">
          <Button variant="ghost" size="sm" onClick={() => setEditandoCartao(true)} className="text-muted-foreground">
            <PencilIcon /> Cartão
          </Button>
          <div className="flex shrink-0 items-center gap-1.5">
            {(itens.data?.length ?? 0) > 0 && (
              <Button
                variant={agrupar ? "secondary" : "ghost"}
                size="icon-sm"
                className="size-8"
                aria-pressed={agrupar}
                aria-label={agrupar ? "Desagrupar a lista" : "Agrupar em Empresa e Pessoal"}
                title={agrupar ? "Desagrupar" : "Agrupar em Empresa e Pessoal"}
                onClick={() => setAgrupar(!agrupar)}
              >
                <LayersIcon />
              </Button>
            )}
            {(itens.data?.length ?? 0) > 0 && <MenuSelecao selecao={selecao} className="size-8" />}
            <Button size="sm" onClick={() => {
                // O teclado já abre na descrição (o iPhone só deixa dentro do toque)
                prepararTeclado()
                setCompraAberta(true)
              }}>
              <PlusIcon /> Compra
            </Button>
          </div>
        </div>
      </Card>

      {carregando ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : fatura.error || itens.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{(fatura.error ?? itens.error)?.message}</CardContent>
        </Card>
      ) : (itens.data?.length ?? 0) === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-muted">
              <CreditCardIcon className="size-5 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">Nenhuma compra nesta fatura.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, original, categoria ou valor" className="h-9 pl-9" />
          </div>
          {busca.trim() && visiveis.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nada encontrado nesta fatura.</p>}
          {(agrupar ? secoes : [{ id: "tudo", titulo: "", itens: visiveis, total: 0, classe: "" }]).map((sec) => {
            const aberta = !fechadas.has(sec.id)
            const dias = agrupar ? porDia(sec.itens) : grupos
            return (
              <div key={sec.id} className="grid grid-cols-1 gap-3">
                {agrupar && (
                  <button
                    type="button"
                    onClick={() =>
                      setFechadas((f) => {
                        const n = new Set(f)
                        if (n.has(sec.id)) n.delete(sec.id)
                        else n.add(sec.id)
                        return n
                      })
                    }
                    className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-left"
                    aria-expanded={aberta}
                  >
                    <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !aberta && "-rotate-90")} />
                    <span className={cn("flex-1 text-sm font-semibold", sec.classe)}>
                      {sec.titulo} <span className="text-xs font-normal text-muted-foreground">({sec.itens.length})</span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{formatarMoeda(sec.total)}</span>
                  </button>
                )}
                {(!agrupar || aberta) &&
                  dias.map(([data, lista]) => (
                    <section key={`${sec.id}-${data}`}>
                      <h2 className="mb-1.5 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{dataLonga(data)}</h2>
                      <Card className="py-0">
                        <ul className="divide-y">
                          {lista.map((item) => (
                            <ItemFatura
                              key={item.id}
                              item={item}
                              onAcao={aoAcionar}
                              marcado={selecao.ativo ? selecao.ids.has(item.id) : undefined}
                              deslizar={selecao.ativo ? undefined : deslize.propsDaLinha(item)}
                            />
                          ))}
                        </ul>
                      </Card>
                    </section>
                  ))}
              </div>
            )
          })}
        </div>
      )}

      <CompraDialog open={compraAberta} onOpenChange={setCompraAberta} cartao={cartao} competenciaVista={competencia} />
      <CartaoDialog cartao={cartao} open={editandoCartao} onOpenChange={setEditandoCartao} />
      {deslize.dialogos}
      <EstornoDialog origem={estornando} cartao={cartao} onClose={() => setEstornando(null)} />

      {detalhe && (
        <DetalheItemFatura
          key={detalhe.item.id}
          item={detalhe.item}
          cartao={cartao}
          competenciaFatura={competencia}
          editarAoAbrir={detalhe.editar}
          onFechar={() => setDetalhe(null)}
          onExcluir={(item) => setExcluindo(item)}
        />
      )}

      {selecao.ativo && <div className="h-36" />}
      <BarraSelecao selecao={selecao} itens={itens.data ?? []} todosIds={(itens.data ?? []).map((t) => t.id)} />

      <VencimentoDialog
        aberto={editandoVencimento}
        cartao={cartao}
        competencia={competencia}
        atual={vencimentoReal}
        padrao={vencimento}
        fechamento={fechamento}
        onFechar={() => setEditandoVencimento(false)}
      />

      <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{excluindo?.descricao}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluindo?.parcela_numero
                ? "Só esta parcela será excluída; as outras parcelas continuam nas suas faturas."
                : "A compra sai da fatura. O registro fica no histórico de alterações."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (excluindo) void executar(excluir.mutateAsync(excluindo.id), "Compra excluída")
                if (detalhe?.item.id === excluindo?.id) setDetalhe(null)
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

/** Fatura mais antiga já fechada e ainda não paga do cartão (null se não houver). */
function useFaturaAPagarDoCartao(cartaoId: string, competenciaAberta: string, ativo: boolean) {
  return useQuery({
    queryKey: ["fatura", "a-pagar-do-cartao", cartaoId, competenciaAberta],
    enabled: ativo,
    queryFn: async () => {
      if (!supabase) return null
      const { data, error } = await supabase
        .from("vw_faturas_resumo")
        .select("competencia, status, total_fatura, total_pago")
        .eq("cartao_id", cartaoId)
        .lt("competencia", competenciaAberta)
        .neq("status", "paga")
        .order("competencia")
      if (error) throw new Error(error.message)
      const f = ((data ?? []) as { competencia: string; status: "aberta" | "fechada" | "paga"; total_fatura: number; total_pago: number }[])
        .map((x) => ({ ...x, total_fatura: Number(x.total_fatura), total_pago: Number(x.total_pago) }))
        .find((x) => x.total_fatura > 0.005 && !faturaQuitada(x))
      return f?.competencia ?? null
    },
  })
}

/** Agrupa os itens por dia (na ordem em que vêm) */
function porDia(itens: Transacao[]): [string, Transacao[]][] {
  const mapa = new Map<string, Transacao[]>()
  for (const item of itens) mapa.set(item.data, [...(mapa.get(item.data) ?? []), item])
  return [...mapa.entries()]
}
