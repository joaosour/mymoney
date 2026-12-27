// Adição rápida: um campo por vez, Enter avança, revisão e salvar em segundo plano.
// Serve para lançamento na conta e para compra no cartão; os passos são configuráveis
// (Configurações → Preferências) e o resto fica em "Mais campos", recolhido.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { toast } from "sonner"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronLeftIcon,
  ListChecksIcon,
  ChevronRightIcon,
  CreditCardIcon,
  HistoryIcon,
  Loader2Icon,
  PencilIcon,
  RotateCcwIcon,
  Settings2Icon,
  SlidersHorizontalIcon,
  SparklesIcon,
  Trash2Icon,
  WalletIcon,
  XIcon,
} from "lucide-react"
import { useNavigate } from "react-router"

import { BancoLogo } from "@/components/BancoLogo"
import { RECORRENCIA_INICIAL } from "@/components/CampoRecorrencia"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { AvisoDaFrase, EntendiFrase, FaltaDizer, ForaDaqui, ListaDaFrase, type ItemMostrado } from "@/components/FraseRapida"
import { MoneyInput } from "@/components/MoneyInput"
import { SugestoesDescricao } from "@/components/SugestoesDescricao"
import { SugestoesCategoria } from "@/components/PerguntaCategoria"
import { conferirDescricao } from "@/lib/sugestaoCategoria"
import { oferecerBaixa } from "@/components/JaLancado"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { chegouAoBanco, jaEstavaSalvo, useCriarCompra } from "@/lib/api"
import { ADICAO_RAPIDA_PADRAO, CONFIRMAR_PREVISTO_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ModoValor, type PassoCartao, type PassoConta } from "@/lib/api-extrato"
import { normalizar } from "@/lib/api-movimentos"
import { chaveNome } from "@/lib/categorias"
import { competenciaDaData, dataCurta, ehDataValida, hojeISO, nomeCompetencia, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { lerFila, mudarFila, ouvirFila, type FormRapido as Form, type ModoRapido, type NaFila } from "@/lib/filaRapida"
import type { LeituraDaFrase } from "@/lib/frase"
import type { CamposDaFrase } from "@/lib/fraseNoFormulario"
import { buscarAviso, marcarLancado } from "@/lib/avisosBanco"
import { abrirTransferencia } from "@/lib/transferenciaAviso"
import { supabase } from "@/lib/supabase"
import { ehEntrada, nomeDe, type Cartao, type Conta, type Entidade, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { avisarLancado, avisarMudancaDeSituacao } from "@/lib/lancados"
import { comHora, horaAgora } from "@/lib/hora"
import { CampoHora, horaValida } from "@/components/CampoHora"
import { focarComTeclado, tecladoAberto } from "@/lib/rolagem"
import { centralizarMarcado } from "@/lib/trilho"
import { CompraDialog, dividirEmParcelas } from "@/pages/faturas/CompraDialog"
import { linkConfig } from "@/lib/linkConfig"
import { gravarPreferencia } from "@/lib/preferencias"
import { CAMPOS_AUTOMATICOS, CHAVE_ULTIMAS, comUltimas, ultimasSalvas, type CampoAutomatico } from "@/lib/preenchimentoRapido"
import { atualizarQuitacaoDe } from "@/lib/emprestimos"
import { abrirRapida, guardarRascunhoRapida, ouvirReabrirRapida, pegarPedidoDeFrase, pegarRascunhoRapida, type PedidoDeFrase, type RascunhoRapida } from "@/lib/rascunhoRapida"
import { useRetomavel } from "@/lib/sessaoApp"
import { useFrase } from "@/lib/useFrase"

const LancamentoDialog = lazy(() => import("@/pages/lancamentos/LancamentoDialog").then((m) => ({ default: m.LancamentoDialog })))

type Passo = PassoConta | PassoCartao | "confirmarData"

/** Etapa → campo que se preenche sozinho */
const AUTOMATICO: Partial<Record<Passo, CampoAutomatico>> = { tipo: "tipo", categoria: "categoria_id", conta: "conta_id", cartao: "cartao_id", entidade: "entidade" }
const TODOS_ESCOLHIDOS = [...CAMPOS_AUTOMATICOS]
const escolher = (f: Form, ...campos: CampoAutomatico[]) => [...new Set([...(f.escolhidos ?? TODOS_ESCOLHIDOS), ...campos])]

/** Um dos lançamentos de uma frase ("mercado 45 ontem"), com os campos como estão agora */
type ItemDaVez = {
  id: string
  modo: ModoRapido
  dados: Form
  previsto: Transacao | null
  /** Como estava antes de virar a confirmação de um previsto */
  antes?: Form
  /** Disse quando, mas não o dia ("vou pagar 120 de luz"): pergunta, até você confirmar ou mudar a data */
  semDia: boolean
  /** A data é só desta frase: depois de salvar, o formulário volta para hoje */
  dataDita: boolean
}
/** O que está nos campos é o item da `posicao`; os outros esperam em `itens` */
type FraseAberta = { texto: string; aviso: LeituraDaFrase["aviso"]; itens: ItemDaVez[]; posicao: number; modoAntes: ModoRapido }
/** `lido`: já virou lançamento nos campos. `total`: de quantos era a frase, quando volta só um que não salvou */
type Pedido = PedidoDeFrase & { lido?: boolean; total?: number }

const faltaEm = (x: ItemDaVez): ItemMostrado["faltam"] => [
  ...(x.dados.descricao.trim() ? [] : (["descricao"] as const)),
  ...(x.dados.valor ? [] : (["valor"] as const)),
  ...(x.semDia ? (["data"] as const) : []),
]

/** O que a frase disse vale mais que o que já estava no formulário */
function juntar(base: Form, c: CamposDaFrase): Form {
  return {
    ...base,
    descricao: c.descricao,
    valor: c.valor,
    data: c.data,
    hora: c.hora || base.hora,
    parcelas: c.parcelas > 1 ? c.parcelas : base.parcelas,
    tipo: c.escolhidos.includes("tipo") ? c.tipo : base.tipo,
    conta_id: c.conta_id ?? base.conta_id,
    cartao_id: c.cartao_id ?? base.cartao_id,
    entidade: c.entidade ?? base.entidade,
    escolhidos: [...new Set([...(base.escolhidos ?? []), ...c.escolhidos])],
  }
}

const podeSalvar = (modo: ModoRapido, f: Form) => f.descricao.trim() !== "" && !!f.valor && f.valor > 0 && ehDataValida(f.data) && (modo === "conta" ? !!f.conta_id : !!f.cartao_id)

/** O que ainda falta para salvar, na ordem em que se pergunta */
const obrigatorioQueFalta = (modo: ModoRapido, f: Form): Passo | null =>
  !f.descricao.trim() ? "descricao" : !f.valor || f.valor <= 0 ? "valor" : !ehDataValida(f.data) ? "data" : modo === "conta" ? (f.conta_id ? null : "conta") : f.cartao_id ? null : "cartao"

/** O que está na tela passa a valer como escolhido: não muda mais sozinho com a descrição */
const fixar = (f: Form, modo: ModoRapido): Form => {
  const vistos: CampoAutomatico[] = ["entidade", ...(modo === "conta" ? (["tipo", "conta_id"] as const) : (["cartao_id"] as const)), "categoria_id"]
  return { ...f, escolhidos: escolher(f, ...vistos.filter((c) => f[c] !== null)) }
}

/** A frase não disse: pergunta ao lado do nome do campo */
const PERGUNTA_DO_QUE_FALTA: Partial<Record<Passo, string>> = { descricao: "o que foi?", valor: "quanto foi?", data: "você não disse o dia" }

const NOMES_PASSO: Record<Passo, string> = {
  descricao: "Descrição",
  tipo: "Despesa ou receita",
  valor: "Valor",
  data: "Data",
  hora: "Hora",
  categoria: "Categoria",
  conta: "Conta",
  cartao: "Cartão",
  entidade: "Pessoal ou empresa",
  observacao: "Observação",
  parcelas: "Parcelas",
  revisao: "Revisão",
  confirmarData: "Data",
}

// Nome curto de cada campo na fileira de progresso
const ROTULO_CURTO: Record<Passo, string> = {
  descricao: "Descrição",
  tipo: "Tipo",
  valor: "Valor",
  data: "Data",
  hora: "Hora",
  categoria: "Categoria",
  conta: "Conta",
  cartao: "Cartão",
  entidade: "Origem",
  observacao: "Obs.",
  parcelas: "Parcelas",
  revisao: "Revisão",
  confirmarData: "Data",
}

/** Lançamento contado no Assistente: a conversa passa a mostrar que foi salvo */
const marcarNaConversa = (fala: string, total: number) =>
  void import("@/lib/assistente/historico").then((m) => m.marcarLancada(fala, total)).catch(() => {
    /* sem internet para baixar: a conversa só não mostra o ✓ */
  })

/** "mercado extra" → "Mercado extra" */
const capitalizar = (s: string) => (s ? s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1) : s)

/** "Nenhum" nos atalhos de hora: fica sem hora (o campo vazio, sozinho, vira "agora" se for hoje) */
const SEM_HORA = "sem"
function horaDoForm(hora: string, data: string) {
  if (hora === SEM_HORA) return null
  return horaValida(hora) ?? (data === hojeISO() ? horaAgora() : null)
}

export function AdicaoRapida({
  aberto,
  onFechar,
  modoInicial = "conta",
  categoriaPadrao,
}: {
  aberto: boolean
  onFechar: () => void
  modoInicial?: ModoRapido
  categoriaPadrao?: string | null
}) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const config = useConfiguracoes()
  const criarCompra = useCriarCompra()
  // Relê ao abrir: as preferências podem ter chegado de outro aparelho
  const [ultimas, setUltimas] = useState(ultimasSalvas)
  useEffect(() => {
    if (aberto) setUltimas(ultimasSalvas())
  }, [aberto, config.data])
  const { contas, cartoes, categorias, carregando, ler, daFrase, completar } = useFrase(aberto, ultimas)

  const [modo, setModo] = useState<ModoRapido>(modoInicial)
  // Confirmando um previsto (escolhido nas sugestões da descrição)
  const [confirmando, setConfirmando] = useState<Transacao | null>(null)
  // Vindo de uma frase: direto na revisão, e só para no que faltou dizer
  const [frase, setFrase] = useState<FraseAberta | null>(null)
  const porFrase = !!frase
  /** Texto que não é para separar (tocou no × do "Entendi") */
  const [semFrase, setSemFrase] = useState<string | null>(null)
  /** Frase contada em outra tela (o Assistente). Vale até salvar: o "ontem" dela conta daquele dia */
  const [pedido, setPedido] = useState<Pedido | null>(null)
  /** Item da fila aberto para editar. Só sai de lá ao salvar: fechar sem salvar não o perde */
  const [editando, setEditando] = useState<NaFila | null>(null)
  /** Aviso do banco que está sendo lançado (sai da lista de avisos ao salvar) */
  const [aviso, setAviso] = useState<string | null>(null)
  const cfgConfirmar = config.data?.confirmarPrevisto ?? CONFIRMAR_PREVISTO_PADRAO
  const modoData = config.data?.dataAoConfirmar ?? "perguntar"
  const passos: Passo[] = useMemo(() => {
    if (confirmando) {
      const l = cfgConfirmar.passos
        // A pergunta da data só aparece se o previsto não é de hoje e a preferência é perguntar
        .filter((p) => p !== "data" || (modoData === "perguntar" && confirmando.data !== hojeISO()))
        .map((p): Passo => (p === "data" ? "confirmarData" : p))
      return [...l, "revisao"]
    }
    const cfg = config.data?.adicaoRapida ?? ADICAO_RAPIDA_PADRAO
    const l = (modo === "conta" ? cfg.conta : cfg.cartao) as Passo[]
    const etapas: Passo[] = l.length ? l : ["descricao", "valor"]
    return porFrase ? [...etapas.filter((p) => p !== "revisao"), "revisao"] : etapas
  }, [config.data, modo, confirmando, cfgConfirmar.passos, modoData, porFrase])

  // Previstos (para sugerir enquanto digita): da conta, de alguns dias atrás até alguns dias à frente
  const previstos = useQuery({
    queryKey: ["lancamentos", "previstos-rapida", cfgConfirmar.dias],
    enabled: aberto && cfgConfirmar.sugerir && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("*, categoria:categorias(id, nome)")
        .eq("status", "pendente")
        .not("conta_id", "is", null)
        .gte("data", somarDias(hojeISO(), -cfgConfirmar.dias))
        .lte("data", somarDias(hojeISO(), cfgConfirmar.dias))
        .order("data")
        .limit(300)
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar)
    },
  })

  const vazio = (): Form => ({
    descricao: "",
    tipo: "despesa",
    valor: null,
    data: hojeISO(),
    hora: "",
    categoria_id: null,
    conta_id: null,
    cartao_id: null,
    entidade: null,
    observacao: "",
    parcelas: 1,
    escolhidos: [],
  })
  // O que foi digitado/escolhido; o resto é preenchido logo abaixo, a cada mudança
  const [digitado, setForm] = useState<Form>(vazio)
  const auto = useMemo(() => completar(modo, digitado), [completar, modo, digitado])
  const form = useMemo<Form>(() => {
    // A categoria padrão (formulário aberto com o app) só entra quando a descrição não indica outra.
    // Pela frase não se passa pela etapa da categoria: melhor sem nenhuma do que com a padrão errada
    const reserva = !porFrase && !aviso && auto.valores.tipo === "despesa" && !(digitado.escolhidos ?? TODOS_ESCOLHIDOS).includes("categoria_id") ? (categoriaPadrao ?? null) : null
    return { ...digitado, ...auto.valores, categoria_id: auto.valores.categoria_id ?? reserva }
  }, [digitado, auto, categoriaPadrao, porFrase, aviso])
  const preenchido = useCallback((x: Pick<ItemDaVez, "modo" | "dados">): Form => ({ ...x.dados, ...completar(x.modo, x.dados).valores }), [completar])
  /** Todos os da frase, com o que está nos campos agora */
  const itensDaFrase = useMemo<ItemDaVez[]>(
    () =>
      frase
        ? frase.itens.map((x, k) => (k === frase.posicao ? { ...x, modo, dados: digitado, previsto: confirmando, semDia: x.semDia && digitado.data === x.dados.data } : x))
        : [],
    [frase, modo, digitado, confirmando],
  )
  // Depois de um flushSync, é por aqui que se lê o que acabou de mudar
  const itensAgora = useRef(itensDaFrase)
  useLayoutEffect(() => {
    itensAgora.current = itensDaFrase
  })
  const guardado = (): RascunhoRapida => ({ modo, form, i, confirmando, frase: frase && { ...frase, itens: itensDaFrase }, pedido, editando, aviso, ate })
  const [i, setI] = useState(0)
  /** Etapa mais adiante a que já se chegou: voltar não apaga o ✓ das que você já viu, e quem já viu
   *  a revisão volta direto para ela depois de mudar um campo */
  const [ate, setAte] = useState(0)
  // App fechado com o formulário aberto: reabre no mesmo passo, preenchido (ver lib/sessaoApp)
  useRetomavel(
    aberto,
    () => ({ tipo: "rapida" }),
    guardado,
  )
  // Campo aberto pela fileira de progresso que não é uma das etapas (ex.: Origem quando ela está
  // desligada nas configurações): aparece no lugar da etapa e, ao concluir, volta para ela
  const [avulso, setAvulso] = useState<Passo | null>(null)
  const fila = useSyncExternalStore(ouvirFila, lerFila)
  const [ok, setOk] = useState(0) // conta os sucessos (dispara a animação ✓)
  // "Mais opções": o mesmo lançamento no formulário completo (situação, etiquetas, repetir, empréstimo...)
  const [completo, setCompleto] = useState(false)
  // O que foi salvo nesta sessão do formulário (lista em cadeia)
  const [salvos, setSalvos] = useState<{ id: string; texto: string; valor: number; receita: boolean }[]>([])
  // Valor: em reais ("5" = R$ 5,00) ou em centavos (maquininha); o padrão vem das configurações
  const modoPadrao = config.data?.modoValor ?? "reais"
  const [modoValor, setModoValor] = useState<ModoValor>(modoPadrao)
  const salvarConfig = useSalvarConfiguracao()
  const tecladoSempre = (config.data?.adicaoRapida ?? ADICAO_RAPIDA_PADRAO).teclado !== "fecha"

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => ({ ...f, [k]: v, escolhidos: (CAMPOS_AUTOMATICOS as readonly string[]).includes(k) ? escolher(f, k as CampoAutomatico) : f.escolhidos }))
  const etapa: Passo = porFrase ? "revisao" : passos[Math.min(i, passos.length - 1)]
  /** O campo que está na tela: o avulso (aberto pela fileira de progresso) ou a etapa atual */
  const passo: Passo = avulso ?? etapa
  const rev = passos.indexOf("revisao")
  const revisou = !porFrase && rev >= 0 && ate >= rev
  // Depois de um flushSync, é por aqui que se lê como o formulário ficou
  const agora = useRef({ form, modo, passos })
  useLayoutEffect(() => {
    agora.current = { form, modo, passos }
  })
  const conta = contas.data?.find((c) => c.id === form.conta_id)
  const cartao = cartoes.data?.find((c) => c.id === form.cartao_id)
  const entidade: Entidade = form.entidade ?? "pessoal"

  // ---------- Lançamento por frase ----------
  const lendo = aberto && passo === "descricao" && !porFrase && !confirmando && !digitado.valor && digitado.descricao !== semFrase
  const hojeDaFrase = pedido?.hoje
  const leitura = useMemo(() => (lendo ? ler(digitado.descricao, hojeDaFrase) : null), [lendo, ler, digitado.descricao, hojeDaFrase])
  /** O Enter e o botão de baixo já usam a frase (a leitura fraca espera um toque nela) */
  const pronta = leitura?.forte && !leitura.foraDaqui ? leitura : null
  const montar = useCallback(
    (l: LeituraDaFrase, base: Form): ItemDaVez[] =>
      l.itens.map((x, k) => {
        const r = daFrase(x, modo, base.data)
        return { id: String(k), modo: r.modo, dados: juntar(base, r.campos), previsto: null, semDia: x.falta.includes("data"), dataDita: !!x.data }
      }),
    [modo, daFrase],
  )
  const mostrar = useCallback((x: ItemDaVez): ItemMostrado => ({ ...preenchido(x), id: x.id, modo: x.modo, faltam: faltaEm(x), previsto: !!x.previsto }), [preenchido])
  const previa = useMemo(() => (leitura && !leitura.foraDaqui ? montar(leitura, digitado).map(mostrar) : []), [leitura, montar, mostrar, digitado])
  const faltam = frase ? faltaEm(itensDaFrase[frase.posicao]) : []

  /** Coloca um dos itens nos campos; se faltou dizer algo dele, já abre o que falta */
  function colocarItem(itens: ItemDaVez[], posicao: number, f: Omit<FraseAberta, "itens" | "posicao">) {
    const x = itens[posicao]
    setFrase({ ...f, itens, posicao })
    setModo(x.modo)
    setForm(x.dados)
    setConfirmando(x.previsto)
    setAvulso(faltaEm(x)[0] ?? null)
  }
  /** Voltou ao texto da frase: se ele não mudar, o que você já tinha ajustado volta junto */
  const fraseDeAntes = useRef<FraseAberta | null>(null)
  const semCategoria = (itens: ItemDaVez[]) => itens.findIndex((x) => !x.previsto && !preenchido(x).categoria_id)
  /** `deFora`: contada em outra tela, talvez em outro dia */
  function abrirFrase(l: LeituraDaFrase, base: Form, deFora: boolean) {
    const itens = montar(l, base).map((x) => ({ ...x, id: crypto.randomUUID(), dataDita: x.dataDita || deFora }))
    const incompleto = itens.findIndex((x) => faltaEm(x).length)
    colocarItem(itens, incompleto >= 0 ? incompleto : Math.max(0, semCategoria(itens)), { texto: base.descricao, aviso: l.aviso, modoAntes: modo })
  }
  const abriuRevisao = useRef(0)
  function usarFrase(l: LeituraDaFrase) {
    const antes = fraseDeAntes.current
    fraseDeAntes.current = null
    flushSync(() => (antes?.texto === digitado.descricao ? colocarItem(antes.itens, antes.posicao, antes) : abrirFrase(l, digitado, !!pedido)))
    abriuRevisao.current = Date.now()
    focarPasso()
  }
  function irParaItem(k: number) {
    if (!frase) return
    flushSync(() => colocarItem(itensAgora.current, k, frase))
    focarPasso()
  }
  function tirarItem(k: number) {
    if (!frase) return
    const resto = itensAgora.current.filter((_, n) => n !== k)
    flushSync(() => colocarItem(resto, Math.min(k < frase.posicao ? frase.posicao - 1 : frase.posicao, resto.length - 1), frase))
    focarPasso()
  }
  /** Volta para o texto, para corrigir a frase */
  function voltarAoTexto(f: FraseAberta) {
    fraseDeAntes.current = { ...f, itens: itensAgora.current }
    flushSync(() => {
      setModo(f.modoAntes)
      setConfirmando(null)
      setForm({ ...vazio(), descricao: f.texto, data: pedido?.hoje ?? f.itens[0].dados.data })
      setFrase(null)
      setAvulso(null)
      setI(Math.max(0, passos.indexOf("descricao")))
    })
    focarPasso()
  }

  // Foco no campo do passo atual. Nos passos de botão o foco fica num campo invisível
  // ("segura"), para o teclado continuar aberto do começo ao fim do cadastro.
  const foco = useRef<HTMLInputElement | null>(null)
  const segura = useRef<HTMLInputElement | null>(null)
  const inicioToque = useRef<{ x: number; y: number } | null>(null)
  const focarPasso = () => {
    if (foco.current) focarComTeclado(foco.current)
    else if (tecladoSempre) focarComTeclado(segura.current)
    else (document.activeElement as HTMLElement | null)?.blur()
  }
  // Voltando de Configurações: restaura o rascunho guardado. Frase contada em outra tela: entra
  // assim que os bancos e o histórico chegarem (logo abaixo)
  useEffect(() => {
    if (!aberto) return
    const restaurar = () => {
      const p = pegarPedidoDeFrase()
      if (p) return setPedido(p)
      const r = pegarRascunhoRapida()
      if (!r) return
      setModo(r.modo)
      setConfirmando(r.confirmando as Transacao | null)
      setForm(r.form as Form)
      setFrase((r.frase as FraseAberta | null | undefined) ?? null)
      setPedido(r.pedido ?? null)
      setEditando((r.editando as NaFila | null | undefined) ?? null)
      setAviso(r.aviso ?? null)
      setAvulso(null)
      setI(r.i)
      setAte(r.ate ?? r.i)
    }
    restaurar()
    return ouvirReabrirRapida(restaurar)
  }, [aberto])
  // Sem internet, não espera para sempre
  const [cansou, setCansou] = useState(false)
  const esperando = !!pedido && !pedido.lido
  useEffect(() => {
    if (!esperando) return
    const t = setTimeout(() => setCansou(true), 3000)
    return () => clearTimeout(t)
  }, [esperando])
  useEffect(() => {
    if (!pedido || pedido.lido || (carregando && !cansou)) return
    const l = ler(pedido.texto, pedido.hoje)
    const base: Form = { ...vazio(), descricao: pedido.texto, data: pedido.hoje }
    setPedido({ ...pedido, lido: true })
    if (l && !l.foraDaqui) abrirFrase(l, base, true)
    else setForm(base)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido, carregando, cansou])
  useEffect(() => {
    if (!aberto) return
    const t = setTimeout(focarPasso, 60)
    return () => clearTimeout(t)
  }, [aberto, i, passo, modo])
  // A fileira de progresso acompanha: o campo atual fica à vista, no centro
  const progresso = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (aberto) centralizarMarcado(progresso.current)
  }, [aberto, i, avulso, modo])

  /**
   * Vai para outro passo já colocando o foco no campo dentro do mesmo toque/Enter:
   * no iPhone é a única forma de o teclado abrir (ou continuar aberto).
   */
  function irPara(k: number) {
    // Trocar a descrição refaz o que veio do histórico. Depois da revisão, o resto já foi visto: fica como está
    const { form: f, modo: m, passos: ps } = agora.current
    const fica = revisou && ps[k] === "descricao" && passo !== "descricao"
    flushSync(() => {
      if (fica) setForm(fixar(f, m))
      setI(k)
      setAte((a) => Math.max(a, k))
      setAvulso(null)
    })
    focarPasso()
  }
  /** Começa outro lançamento: nenhuma etapa vista */
  function recomecar() {
    flushSync(() => {
      setI(0)
      setAte(0)
      setAvulso(null)
    })
    fraseDeAntes.current = null
    focarPasso()
  }
  /** Direto para a revisão, de qualquer etapa. Se falta algo obrigatório, para nele antes */
  function irParaRevisao() {
    const { form: f, modo: m, passos: ps } = agora.current
    const r = ps.indexOf("revisao")
    const falta = r < 0 || confirmando ? null : obrigatorioQueFalta(m, f)
    const k = falta ? ps.indexOf(falta) : r
    flushSync(() => {
      setAte(r)
      setI(k >= 0 ? k : r)
      setAvulso(falta && k < 0 ? falta : null)
    })
    // Dois Enters seguidos sem querer não salvam sem você ver a revisão
    abriuRevisao.current = Date.now()
    focarPasso()
  }
  /** Terminou esta etapa: a próxima, ou a revisão se você já esteve nela */
  const seguir = () => (revisou ? irParaRevisao() : irPara(i + 1))
  /** Troca conta ↔ cartão sem perder o que foi preenchido nem o ponto em que estava */
  function trocarModo(novo: ModoRapido) {
    if (novo === modo) return
    const onde = passo
    const eraRevisao = revisou
    flushSync(() => {
      setModo(novo)
      setAvulso(null)
    })
    if (porFrase) return
    if (eraRevisao) return irParaRevisao()
    const k = Math.max(0, agora.current.passos.indexOf(onde))
    flushSync(() => {
      setI(k)
      setAte(k)
    })
    focarPasso()
  }
  /** Escolheu a categoria sugerida: o tipo acompanha. Subcategoria segue; categoria abre as subs para escolher */
  function escolherCategoria(c: { id: string; tipo: "despesa" | "receita" }) {
    flushSync(() => setForm((f) => ({ ...f, categoria_id: c.id, tipo: modo === "conta" ? c.tipo : f.tipo, escolhidos: escolher(f, "categoria_id", ...(modo === "conta" ? (["tipo"] as const) : [])) })))
    // A sugestão já é a escolha: segue para o próximo passo (mesmo sendo uma categoria sem sub).
    // As "mais usadas" e a lista é que abrem as subcategorias para escolher.
    if (avulso) fecharAvulso()
    else if (porFrase) {
      // Vários na mesma frase: já pergunta a do próximo que está sem
      const k = semCategoria(itensAgora.current)
      if (k >= 0) irParaItem(k)
    } else if (i < passos.length - 1) seguir()
  }
  /** Abre (ou fecha, com null) um campo que não é etapa, sem sair da etapa em que estava */
  function irParaAvulso(p: Passo | null) {
    flushSync(() => setAvulso(p))
    focarPasso()
  }
  /** O nome no aviso não era reconhecido como seu, mas o dinheiro só trocou de conta */
  async function irParaTransferencia() {
    try {
      const a = await buscarAviso(aviso!)
      if (!a) return
      onFechar()
      abrirTransferencia(a)
    } catch (e) {
      toast.error("Não foi possível abrir a transferência", { description: (e as Error).message })
    }
  }

  /** Terminou um campo aberto à parte: volta para a etapa (ou a revisão) ou, pela frase, vai ao que ainda falta nela */
  function fecharAvulso() {
    if (!frase) return revisou ? irParaRevisao() : irParaAvulso(null)
    const { posicao } = frase
    if (avulso === "data") flushSync(() => setFrase((f) => f && { ...f, itens: f.itens.map((x, k) => (k === posicao ? { ...x, semDia: false } : x)) }))
    const [proximo] = faltaEm(itensAgora.current[posicao])
    const outro = itensAgora.current.findIndex((x) => faltaEm(x).length)
    if (proximo || outro < 0) irParaAvulso(proximo ?? null)
    else irParaItem(outro)
  }

  function valido(p: Passo) {
    if (p === "descricao") return form.descricao.trim() !== ""
    if (p === "valor") return !!form.valor && form.valor > 0
    if (p === "data") return ehDataValida(form.data)
    if (p === "cartao") return !!form.cartao_id
    if (p === "conta") return !!form.conta_id
    if (p === "parcelas") return form.parcelas >= 1 && form.parcelas <= 72
    return true
  }
  const prontoParaSalvar = porFrase ? itensDaFrase.every((x) => !faltaEm(x).length && podeSalvar(x.modo, preenchido(x))) : podeSalvar(modo, form)

  function avancar() {
    if (!valido(passo)) return
    // "Mercado 45 ontem" e Enter: usa a frase inteira
    if (pronta) return usarFrase(pronta)
    // Dois Enters seguidos sem querer não salvam sem você ver a revisão
    if (passo === "revisao" && Date.now() - abriuRevisao.current < 600) return
    // Viu o que veio preenchido e seguiu: fica valendo, não muda mais sozinho
    const campoVisto = AUTOMATICO[passo]
    if (campoVisto) set(campoVisto, form[campoVisto])
    if (avulso) return fecharAvulso()
    if (!porFrase && i < passos.length - 1 && passo !== "revisao") seguir()
    else if (prontoParaSalvar) salvar()
  }
  const voltar = () => (avulso ? irParaAvulso(null) : frase ? voltarAoTexto(frase) : irPara(Math.max(0, i - 1)))
  /** Escolheu uma opção (Despesa/Receita, conta, cartão...): já avança */
  function escolherEAvancar<K extends keyof Form>(k: K, v: Form[K]) {
    flushSync(() => set(k, v))
    if (avulso) fecharAvulso()
    else if (!porFrase && i < passos.length - 1) seguir()
  }
  const aoEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      if (!e.repeat) avancar()
    }
  }

  // ---------- Salvar em segundo plano ----------
  async function gravar({ id, modo: m, dados: d, previsto, antigos }: NaFila) {
    if (!supabase) throw new Error("Supabase não configurado")
    if (antigos && (await chegouAoBanco(antigos))) {
      void qc.invalidateQueries() // ele ainda não aparecia nas listas
      throw new Error(`já estava salvo com os dados de antes. Corrija em ${m === "conta" ? "Lançamentos" : "Faturas"}`)
    }
    if (previsto) {
      // Confirma o previsto: vira pago com o valor/data/hora conferidos
      const r = await supabase
        .from("transacoes")
        .update(comHora({ status: "pago", valor: d.valor, data: d.data }, horaDoForm(d.hora, d.data)))
        .eq("id", previsto.id)
      if (r.error) throw new Error(r.error.message)
      // Era a volta prevista de um empréstimo: quita (ou atualiza quanto falta)
      await atualizarQuitacaoDe([previsto])
      await qc.invalidateQueries({ queryKey: ["lancamentos"] })
      await qc.invalidateQueries({ queryKey: ["emprestimos"] })
      avisarMudancaDeSituacao(previsto, "pago", d.data, d.valor ?? undefined)
      return
    }
    if (m === "conta") {
      const c = contas.data?.find((x) => x.id === d.conta_id)
      const r = await supabase.from("transacoes").insert(comHora({
        id,
        natureza: d.tipo,
        descricao: capitalizar(d.descricao.trim()),
        valor: d.valor,
        data: d.data,
        status: d.data > hojeISO() ? "pendente" : "pago",
        conta_id: d.conta_id,
        categoria_id: d.categoria_id,
        entidade: d.entidade ?? c?.entidade_padrao ?? "pessoal",
        observacao: d.observacao.trim() || null,
        etiquetas: [],
      }, horaDoForm(d.hora, d.data)))
      if (r.error && !jaEstavaSalvo(r.error)) throw new Error(r.error.message)
      await qc.invalidateQueries({ queryKey: ["lancamentos"] })
      if (d.data <= hojeISO() && d.conta_id)
        avisarLancado({ tipo: "conta", contaId: d.conta_id, delta: d.tipo === "receita" ? d.valor! : -d.valor!, descricao: capitalizar(d.descricao.trim()) })
    } else {
      const c = cartoes.data?.find((x) => x.id === d.cartao_id) as Cartao
      const n = Math.max(1, d.parcelas)
      await criarCompra.mutateAsync({
        id,
        cartao: c,
        descricao: capitalizar(d.descricao.trim()),
        valor: n > 1 ? dividirEmParcelas(d.valor!, n)[0] : d.valor!,
        data: d.data,
        data_processamento: null,
        hora: horaDoForm(d.hora, d.data),
        categoria_id: d.categoria_id,
        entidade: d.entidade ?? "pessoal",
        etiquetas: [],
        parcelamento:
          n > 1
            ? { atual: 1, total: n, lancarSeguintes: true, competenciaParcelaAtual: null, valores: dividirEmParcelas(d.valor!, n) }
            : null,
      })
    }
  }

  /** Salva um item da fila; devolve o motivo se não deu certo */
  async function enviar(item: NaFila): Promise<string | null> {
    mudarFila((l) => [...l.filter((x) => x.id !== item.id), { ...item, estado: "salvando", erro: undefined }])
    try {
      await gravar(item)
    } catch (e) {
      const erro = /failed to fetch|load failed|networkerror/i.test((e as Error).message) ? "sem conexão" : (e as Error).message
      mudarFila((l) => l.map((x) => (x.id === item.id ? { ...x, estado: "erro", erro } : x)))
      return erro
    }
    mudarFila((l) => l.filter((x) => x.id !== item.id))
    if (item.aviso) void marcarLancado(item.aviso, item.previsto?.id ?? item.id).catch(() => undefined).then(() => qc.invalidateQueries({ queryKey: ["avisos-banco"] }))
    if (item.fala) marcarNaConversa(item.fala.id, item.fala.total)
    setOk((n) => n + 1)
    setSalvos((l) => [
      ...l,
      {
        id: item.id,
        texto: item.dados.descricao.trim().split(/\s+/)[0] ?? "",
        valor: item.dados.valor ?? 0,
        receita: item.modo === "conta" && item.dados.tipo === "receita",
      },
    ])
    return null
  }

  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => void (montado.current = false)
  }, [])
  const semEditado = (l: NaFila[]) => l.filter((x) => x.id !== editando?.id)
  /** Um depois do outro: duas compras no mesmo cartão não disputam a mesma fatura. Com o formulário fechado, avisa no fim */
  async function enviarTodos(itens: NaFila[], fechando = false) {
    mudarFila((l) => [...semEditado(l), ...itens])
    const falhas: NaFila[] = []
    for (const x of itens) {
      const erro = await enviar(x)
      if (erro) falhas.push({ ...x, erro })
    }
    // Já estava previsto (mesmo com outro nome ou em outra conta)? Pergunta se é para dar baixa nele
    const novos = itens.filter((x) => x.modo === "conta" && !x.previsto && !falhas.some((f) => f.id === x.id))
    if (novos.length) void oferecerBaixa(novos.map((x) => x.id))
    const nomes = (l: NaFila[]) => l.map((x) => `${x.dados.descricao.trim()} · ${formatarMoeda(x.dados.valor)}`).join("; ")
    if (falhas.length && (fechando || !montado.current))
      toast.error(falhas.length > 1 ? `${falhas.length} lançamentos não foram salvos` : "Não foi possível salvar", {
        description: `${nomes(falhas)}: ${falhas[0].erro}. Fica guardado para tentar de novo.`,
        duration: 20_000,
        action: { label: "Abrir", onClick: abrirRapida },
      })
    else if (!falhas.length && fechando)
      toast.success(itens.length > 1 ? `${itens.length} lançamentos salvos` : itens[0].previsto ? "Previsto confirmado" : "Lançamento salvo", { description: nomes(itens) })
  }

  /** O que está no formulário, pronto para salvar: um só ou todos os da frase */
  function paraSalvar(): NaFila[] {
    const itens = frase ? itensDaFrase.map((x) => ({ ...x, dados: preenchido(x) })) : [{ id: crypto.randomUUID(), modo, dados: form, previsto: confirmando }]
    const antigos = [...(editando?.antigos ?? []), ...(editando?.estado === "erro" ? [editando.id] : [])]
    return itens.map((x) => ({
      id: x.id,
      modo: x.modo,
      dados: { ...x.dados, escolhidos: TODOS_ESCOLHIDOS },
      estado: "salvando",
      previsto: x.previsto ?? undefined,
      antigos: antigos.length ? antigos : undefined,
      fala: pedido ? { id: pedido.fala, total: pedido.total ?? itens.length } : undefined,
      aviso: aviso ?? undefined,
    }))
  }

  /** Banco e pessoal/empresa usados agora: o próximo lançamento já começa com eles */
  function lembrarOpcoes(itens: NaFila[]) {
    const novos = itens.filter((x) => !x.previsto)
    if (!novos.length) return
    const novas = novos.reduce((u, x) => comUltimas(u, x.modo, x.dados), ultimas)
    setUltimas(novas)
    gravarPreferencia(CHAVE_ULTIMAS, JSON.stringify(novas))
  }

  function salvar() {
    if (!prontoParaSalvar) return
    const itens = paraSalvar()
    lembrarOpcoes(itens)
    void enviarTodos(itens)
    // Já volta para a descrição do próximo (mesma data; o resto se preenche sozinho), com o teclado aberto.
    // O dia e o cartão ditos numa frase valem só para ela
    const manterData = !confirmando && !aviso && !frase?.itens.some((x) => x.dataDita)
    flushSync(() => {
      setForm((f) => (manterData ? { ...vazio(), data: f.data } : vazio()))
      setConfirmando(null)
      if (frase) setModo(frase.modoAntes)
      setFrase(null)
      setPedido(null)
      setEditando(null)
      setAviso(null)
    })
    recomecar()
  }

  /** Salva e fecha a adição rápida (o salvamento termina em segundo plano) */
  function salvarEFechar() {
    if (!prontoParaSalvar) return
    const itens = paraSalvar()
    lembrarOpcoes(itens)
    void enviarTodos(itens, true)
    ;(document.activeElement as HTMLElement | null)?.blur()
    onFechar()
  }

  /** Escolheu um previsto nas sugestões: preenche tudo e vai para as etapas de conferir */
  function escolherPrevisto(t: Transacao) {
    // Vindo de uma frase, o valor, o dia e a hora que você disse são os do pagamento
    const dito = frase?.itens[frase.posicao]
    flushSync(() => {
      if (dito) setFrase((f) => f && { ...f, itens: f.itens.map((x, k) => (k === f.posicao ? { ...x, antes: digitado, semDia: false } : x)) })
      setConfirmando(t)
      setForm({
        ...vazio(),
        descricao: nomeDe(t),
        tipo: ehEntrada(t.natureza) ? "receita" : "despesa",
        valor: (dito && digitado.valor) || t.valor,
        hora: dito ? digitado.hora : "",
        // Já vem escolhida a opção destacada nas configurações (padrão: usar hoje)
        data: dito?.dataDita ? digitado.data : modoData === "hoje" || (modoData === "perguntar" && (config.data?.destaqueDataConfirmar ?? "hoje") === "hoje") ? hojeISO() : t.data,
        conta_id: t.conta_id,
        categoria_id: t.categoria_id,
        entidade: t.entidade,
        observacao: t.observacao ?? "",
        escolhidos: TODOS_ESCOLHIDOS,
      })
    })
    if (dito) irParaAvulso(null)
    else recomecar()
  }
  /** Não era aquele previsto: volta a ser um lançamento novo */
  function lancarNovo() {
    const antes = frase?.itens[frase.posicao].antes
    flushSync(() => {
      setConfirmando(null)
      setForm(antes ?? vazio())
    })
    if (antes) irParaAvulso(null)
    else recomecar()
  }
  // Com a frase ainda por conferir, o previsto parecido aparece depois, na revisão
  const q = pronta ? "" : chaveNome(form.descricao)
  const parecidos =
    !confirmando && modo === "conta" && cfgConfirmar.sugerir && q.length >= 2
      ? (previstos.data ?? [])
          .filter((t) => chaveNome(`${nomeDe(t)} ${t.descricao}`).includes(q))
          .sort((a, b) => Math.abs(Date.parse(a.data) - Date.now()) - Math.abs(Date.parse(b.data) - Date.now()))
          .slice(0, 3)
      : []

  /** Abre um item da fila no formulário (o que estava sendo digitado vai para a fila como rascunho). */
  function editarDaFila(item: NaFila) {
    const temAlgo = porFrase || form.descricao.trim() !== "" || !!form.valor
    if (temAlgo) mudarFila((l) => [...semEditado(l), ...paraSalvar().map((x) => ({ ...x, estado: "rascunho" as const }))])
    const { conta: daConta, cartao: doCartao } = config.data?.adicaoRapida ?? ADICAO_RAPIDA_PADRAO
    const etapas: readonly string[] = item.modo === "conta" ? daConta : doCartao
    flushSync(() => {
      setFrase(null)
      setPedido(item.fala ? { texto: item.dados.descricao, hoje: item.dados.data, fala: item.fala.id, total: item.fala.total, lido: true } : null)
      setEditando(item)
      setAviso(item.aviso ?? null)
      setModo(item.modo)
      setForm(item.dados)
      setConfirmando(item.previsto ?? null)
      // Já completo: abre na revisão, e os campos de cima levam ao que for mudar
      const k = !item.previsto && podeSalvar(item.modo, item.dados) ? Math.max(0, etapas.indexOf("revisao")) : 0
      setI(k)
      setAte(k)
      setAvulso(null)
    })
    focarPasso()
  }

  /** Atalho para a revisão, com algo já preenchido. Depois de vista, o botão principal é que leva a ela */
  const podeIrParaRevisao = !porFrase && !pronta && !revisou && rev > i + 1 && passo !== "revisao" && form.descricao.trim() !== ""
  const varios = itensDaFrase.length > 1
  const salvarQuantos = varios ? `Salvar ${itensDaFrase.length}` : "Salvar"
  const botaoSalvar = cn("h-12 px-2", varios ? "text-[13px] tracking-tight" : "text-sm")
  const erros = semEditado(fila).filter((x) => x.estado !== "salvando")
  const salvando = fila.filter((x) => x.estado === "salvando").length

  // Pela frase não se passa pela etapa da categoria: se o histórico não disse, escolhe aqui com um toque
  const categoriaQueFalta = porFrase && !confirmando && !form.categoria_id && form.descricao.trim() !== "" && (
    <div className="grid gap-1.5 rounded-xl border border-dashed p-2.5">
      <SugestoesCategoria
        descricao={form.descricao}
        valor={null}
        soDespesa={modo === "cartao"}
        tipo={modo === "conta" ? form.tipo : "despesa"}
        onEscolher={escolherCategoria}
        semSugestao={<p className="text-xs text-muted-foreground">“{form.descricao.trim()}” está sem categoria.</p>}
      />
      <button type="button" onClick={() => irParaAvulso("categoria")} className="justify-self-start text-xs text-sky-300 underline decoration-dotted underline-offset-2">
        Escolher na lista
      </button>
    </div>
  )

  // ---------- Campos ----------
  function campo(p: Passo): ReactNode {
    switch (p) {
      case "descricao":
        return (
          <Input
            ref={foco}
            value={form.descricao}
            onChange={(e) => set("descricao", capitalizar(e.target.value))}
            onKeyDown={aoEnter}
            placeholder={modo === "conta" ? "Ex.: Mercado 45 ontem" : "Ex.: Tênis 360 em 3x"}
            autoCapitalize="sentences"
            autoComplete="off"
            enterKeyHint="next"
            className="h-14 text-xl"
          />
        )
      case "tipo":
        return (
          <Escolha
            opcoes={[
              { id: "despesa", rotulo: "Despesa", icone: <ArrowDownIcon />, classe: "border-rose-500/60 bg-rose-500/15 text-rose-300" },
              { id: "receita", rotulo: "Receita", icone: <ArrowUpIcon />, classe: "border-emerald-500/60 bg-emerald-500/15 text-emerald-300" },
            ]}
            valor={form.tipo}
            onChange={(v) => escolherEAvancar("tipo", v as Form["tipo"])}
          />
        )
      case "valor":
        return (
          <div className="grid gap-1.5" onKeyDown={aoEnter}>
            <MoneyInput
              ref={foco}
              value={form.valor}
              onValueChange={(v) => set("valor", v)}
              modo={modoValor}
              alternar
              onModoChange={(m) => {
                setModoValor(m)
                setTimeout(() => foco.current?.focus({ preventScroll: true }), 0)
              }}
              enterKeyHint="next"
              className={cn("h-16 text-3xl font-semibold", form.tipo === "receita" && modo === "conta" ? "text-emerald-400" : "text-rose-400")}
            />
            {modoValor !== modoPadrao ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  salvarConfig
                    .mutateAsync({ chave: "modo_valor", valor: modoValor })
                    .then(() => toast.success("Padrão salvo", { description: "Vale para os próximos e para todos os campos de valor do app" }))
                    .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
                }
                className="justify-self-start text-xs text-sky-300 underline decoration-dotted underline-offset-2"
              >
                Usar “{modoValor === "reais" ? "inteiro" : "centavos"}” como padrão daqui para frente
              </button>
            ) : (
              <p className="text-xs text-muted-foreground">
                {modoValor === "reais" ? "Inteiro: 5 = R$ 5,00 (vírgula para centavos) · padrão" : "Centavos: 500 = R$ 5,00 · padrão"}
              </p>
            )}
            {!confirmando && !form.valor && auto.modelo && auto.mesmaDescricao && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => escolherEAvancar("valor", auto.modelo!.valor)}
                className="flex h-8 w-fit items-center gap-1.5 rounded-full border px-3 text-sm text-muted-foreground active:bg-muted"
              >
                <HistoryIcon className="size-3.5" /> Igual ao último: {formatarMoeda(auto.modelo.valor)}
              </button>
            )}
          </div>
        )
      case "data":
        // Sem ref de foco: a roleta de data só abre quando você toca no campo (deslizar não abre)
        return <Input type="date" value={form.data} onChange={(e) => set("data", e.target.value)} onKeyDown={aoEnter} className="h-14 text-lg" />
      case "hora":
        return (
          <CampoHora
            ref={foco}
            value={form.hora === SEM_HORA ? "" : form.hora}
            onChange={(v) => set("hora", v)}
            onNenhum={() => set("hora", SEM_HORA)}
            onKeyDown={aoEnter}
            enterKeyHint="next"
            placeholder={form.hora === SEM_HORA ? "sem hora" : `agora (${horaAgora()})`}
            className="h-14 text-2xl"
          />
        )
      case "categoria":
        return (
          <div className="grid gap-3">
            {form.descricao.trim() && (
              <SugestoesCategoria descricao={form.descricao} valor={form.categoria_id} soDespesa={modo === "cartao"} tipo={modo === "conta" ? form.tipo : "despesa"} onEscolher={escolherCategoria} />
            )}
            <ChipsCategoria
              refBusca={foco}
              onConcluir={() => (avulso ? (porFrase ? irParaAvulso(null) : fecharAvulso()) : i < passos.length - 1 ? seguir() : undefined)}
              tipo={modo === "conta" ? form.tipo : "despesa"}
              valor={form.categoria_id}
              onChange={(v) => {
                set("categoria_id", v)
              }}
            />
          </div>
        )
      case "conta":
        return (
          <Escolha
            opcoes={(contas.data ?? []).map((c: Conta) => ({ id: c.id, rotulo: c.nome, icone: <BancoLogo banco={c.banco} de={c.id} tamanho="sm" /> }))}
            valor={form.conta_id}
            onChange={(v) => escolherEAvancar("conta_id", v)}
          />
        )
      case "cartao":
        return (
          <Escolha
            opcoes={(cartoes.data ?? []).map((c) => ({ id: c.id, rotulo: c.nome, icone: <BancoLogo banco={c.banco} de={c.id} tamanho="sm" /> }))}
            valor={form.cartao_id}
            onChange={(v) => escolherEAvancar("cartao_id", v)}
          />
        )
      case "entidade":
        return (
          <Escolha
            opcoes={[
              { id: "pessoal", rotulo: "Pessoal", classe: "border-sky-500/60 bg-sky-500/15 text-sky-300" },
              { id: "empresa", rotulo: "Empresa", classe: "border-amber-500/60 bg-amber-500/15 text-amber-300" },
            ]}
            valor={entidade}
            onChange={(v) => escolherEAvancar("entidade", v as Entidade)}
          />
        )
      case "observacao":
        return (
          <Input
            ref={foco}
            value={form.observacao}
            onChange={(e) => set("observacao", capitalizar(e.target.value))}
            onKeyDown={aoEnter}
            placeholder="Opcional"
            autoCapitalize="sentences"
            enterKeyHint="next"
            className="h-14 text-lg"
          />
        )
      case "parcelas":
        return (
          <div className="grid gap-2">
            <Input
              ref={foco}
              type="number"
              inputMode="numeric"
              min={1}
              max={72}
              value={form.parcelas}
              onChange={(e) => set("parcelas", Math.max(1, Number(e.target.value) || 1))}
              onKeyDown={aoEnter}
              enterKeyHint="next"
              className="h-14 text-2xl"
            />
            {form.parcelas > 1 && form.valor ? (
              <p className="text-sm text-muted-foreground">
                {form.parcelas}x de {formatarMoeda(dividirEmParcelas(form.valor, form.parcelas)[0])} (total {formatarMoeda(form.valor)})
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">1 = à vista</p>
            )}
          </div>
        )
      case "confirmarData":
        return (
          <Escolha
            opcoes={[
              { id: hojeISO(), rotulo: `Usar hoje (${dataCurta(hojeISO())})`, classe: "border-primary bg-primary text-primary-foreground" },
              { id: confirmando?.data ?? form.data, rotulo: `Manter ${dataCurta(confirmando?.data ?? form.data)}` },
            ]}
            valor={form.data}
            onChange={(v) => escolherEAvancar("data", v)}
          />
        )
      case "revisao":
        if (frase && itensDaFrase.length > 1)
          return (
            <div className="grid gap-2">
              <ListaDaFrase itens={itensDaFrase.map(mostrar)} posicao={frase.posicao} onAbrir={irParaItem} onTirar={tirarItem} />
              {categoriaQueFalta}
            </div>
          )
        return (
          <div className="grid gap-2">
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">
                {confirmando ? "Confirmando previsto · " : ""}
                {modo === "conta" ? (form.tipo === "receita" ? "Receita" : "Despesa") : "Compra no cartão"}
                {modo === "conta" && !confirmando && form.data > hojeISO() && " · fica como previsto"}
              </p>
              <p className="truncate text-lg font-medium">{form.descricao || "—"}</p>
              <p className={cn("text-3xl font-semibold tabular-nums", modo === "conta" && form.tipo === "receita" ? "text-emerald-400" : "text-rose-400")}>
                {formatarMoeda(form.valor)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {modo === "conta" ? conta?.nome : cartao?.nome} · {dataCurta(form.data)}{horaValida(form.hora) ? ` ${horaValida(form.hora)}` : ""} · {entidade === "empresa" ? "Empresa" : "Pessoal"}
                {resumo("categoria") && ` · ${resumo("categoria")}`}
                {modo === "cartao" && cartao && ` · fatura de ${nomeCompetencia(competenciaDaData(form.data, cartao.dia_fechamento))}`}
                {modo === "cartao" && form.parcelas > 1 && ` · ${form.parcelas}x`}
              </p>
            </div>
            {faltam.length > 0 && <FaltaDizer faltam={faltam} onDizer={() => irParaAvulso(faltam[0])} />}
            {categoriaQueFalta}
            {frase?.aviso && !confirmando && <AvisoDaFrase aviso={frase.aviso} onAbrir={() => (frase.aviso === "venda" ? (onFechar(), navigate("/brick")) : setCompleto(true))} />}
            {aviso && modo === "conta" && (
              <button type="button" data-sem-teclado onClick={() => void irParaTransferencia()} className="flex min-h-8 items-center justify-center text-xs text-sky-200">
                É entre as minhas contas: lançar como transferência
              </button>
            )}
            {confirmando ? (
              <p className="text-center text-xs text-muted-foreground">Confira e toque em Salvar</p>
            ) : (
              <button type="button" data-sem-teclado onClick={() => setCompleto(true)} className="flex min-h-8 items-center justify-center gap-1.5 text-xs text-sky-200">
                <SlidersHorizontalIcon className="size-3.5" /> {modo === "conta" ? "Mais opções: situação, etiquetas, repetir, empréstimo" : "Mais opções: apelido, etiquetas, parcelas, repetir"}
              </button>
            )}
          </div>
        )
    }
  }

  // Campos que não são etapas: aparecem na fileira de progresso e abrem ao toque
  const todos: Passo[] =
    modo === "conta"
      ? ["tipo", "data", "hora", "categoria", "conta", "entidade", "observacao"]
      : ["cartao", "parcelas", "data", "hora", "categoria", "entidade", "observacao"]
  const extras = todos.filter((p) => !passos.includes(p) && !(p === "data" && passos.includes("confirmarData")))

  /** O que já está preenchido em cada campo, para a fileira de progresso (null = em branco) */
  function resumo(p: Passo): string | null {
    switch (p) {
      case "descricao":
        return form.descricao.trim() || null
      case "tipo":
        return form.tipo === "receita" ? "Receita" : "Despesa"
      case "valor":
        return form.valor ? formatarMoeda(form.valor) : null
      case "data":
      case "confirmarData":
        return form.data === hojeISO() ? "Hoje" : ehDataValida(form.data) ? dataCurta(form.data) : null
      case "hora":
        return form.hora === SEM_HORA ? "Sem hora" : (horaValida(form.hora) ?? (form.data === hojeISO() ? "Agora" : "Sem hora"))
      case "categoria":
        return categorias.data?.find((c) => c.id === form.categoria_id)?.nome ?? null
      case "conta":
        return conta?.nome ?? null
      case "cartao":
        return cartao?.nome ?? null
      case "entidade":
        return entidade === "empresa" ? "Empresa" : "Pessoal"
      case "observacao":
        return form.observacao.trim() || null
      case "parcelas":
        return form.parcelas > 1 ? `${form.parcelas}x` : "À vista"
      default:
        return null
    }
  }

  // O que veio mesmo do último lançamento (o que você trocou não entra)
  const m = auto.modelo
  const doModelo = m
    ? [
        modo === "conta" ? m.conta_id === form.conta_id && conta?.nome : m.cartao_id === form.cartao_id && cartao?.nome,
        m.entidade === entidade && resumo("entidade"),
        modo === "conta" && m.receita === (form.tipo === "receita") && resumo("tipo"),
        m.categoria_id === form.categoria_id && resumo("categoria"),
      ].filter((x): x is string => !!x)
    : []

  if (aberto && completo) {
    const comum = {
      descricao: form.descricao,
      valor: form.valor,
      data: form.data,
      hora: form.hora,
      entidade,
      escolhidos: digitado.escolhidos ?? TODOS_ESCOLHIDOS,
      ...(form.categoria_id ? { categoriaId: form.categoria_id } : {}),
    }
    const aoMudar = (o: boolean) => !o && onFechar()
    const aoSalvar = () => {
      if (pedido) marcarNaConversa(pedido.fala, pedido.total ?? 1)
      mudarFila(semEditado)
    }
    // "Todo mês", "emprestei": o que a frase disse já vem ligado
    const repetir = frase?.aviso === "repetir" && form.parcelas < 2
    if (modo === "cartao" && cartao)
      return (
        <CompraDialog
          open
          onOpenChange={aoMudar}
          aoSalvar={aoSalvar}
          cartao={cartao}
          competenciaVista={competenciaDaData(hojeISO(), cartao.dia_fechamento)}
          inicial={{ ...comum, cartaoId: cartao.id, ...(repetir ? { recorrencia: { ...RECORRENCIA_INICIAL, ativo: true } } : {}), ...(form.parcelas > 1 ? { parcelada: true, modoValor: "total" as const, parcelaTotal: form.parcelas } : {}) }}
        />
      )
    if (modo === "conta" && conta)
      return (
        <Suspense fallback={null}>
          <LancamentoDialog
            open
            onOpenChange={aoMudar}
            aoSalvar={aoSalvar}
            conta={conta}
            contas={contas.data}
            inicial={{
              ...comum,
              natureza: form.tipo,
              contaId: conta.id,
              observacao: form.observacao,
              ...(repetir ? { recorrente: true } : {}),
              ...(frase?.aviso === "emprestimo" ? { emprestado: true, emprestimoCom: form.descricao } : {}),
            }}
          />
        </Suspense>
      )
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent
        showCloseButton={false}
        // Folha só da altura do conteúdo, encostada no teclado (sem sobra vazia embaixo)
        data-folha-baixa
        // Tocar num botão não tira o foco do campo: o teclado não fecha entre os passos
        onMouseDown={(e) => {
          const alvo = e.target as HTMLElement
          if (!alvo.closest("input, textarea, select, [contenteditable]")) e.preventDefault()
        }}
        // O iPhone só abre o teclado num toque: se ele estiver fechado (ex.: o formulário abriu
        // junto com o app, ou tocou em "OK" no teclado), qualquer toque na folha abre de novo.
        onTouchStart={(e) => {
          inicioToque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }}
        onTouchEnd={(e) => {
          const alvo = e.target as HTMLElement
          if (alvo.closest("input, textarea, select, [data-sem-teclado]")) return
          // Deslizar/rolar não é toque: não abre teclado nem seletor
          const t = e.changedTouches[0]
          const i = inicioToque.current
          if (i && Math.hypot(t.clientX - i.x, t.clientY - i.y) > 10) return
          if (!tecladoAberto()) focarPasso()
        }}
        className="gap-3 pb-[calc(var(--seguro-baixo)+0.75rem)] sm:max-w-md"
      >
        {/* Topo: modo e ações */}
        <div className="flex items-center gap-2">
          <DialogTitle className="sr-only">Adição rápida</DialogTitle>
          <DialogDescription className="sr-only">Um campo por vez; Enter avança</DialogDescription>
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border p-1">
            {(["conta", "cartao"] as ModoRapido[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => trocarModo(m)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-medium text-muted-foreground",
                  modo === m && "bg-primary text-primary-foreground",
                )}
              >
                {m === "conta" ? <WalletIcon className="size-4" /> : <CreditCardIcon className="size-4" />}
                {m === "conta" ? "Conta" : "Cartão"}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            data-sem-teclado
            aria-label="Configurar adição rápida"
            onClick={() => {
              // Guarda o que já foi preenchido: o formulário reabre igual ao sair de Configurações
              guardarRascunhoRapida(guardado())
              onFechar()
              navigate(linkConfig(confirmando ? "confirmar-previstos" : "adicao-rapida"))
            }}
          >
            <Settings2Icon />
          </Button>
          <Button variant="ghost" size="icon" data-sem-teclado aria-label="Fechar" onClick={onFechar}>
            <XIcon />
          </Button>
        </div>

        {/* Campo invisível que segura o teclado nos passos de botão (Enter avança) */}
        <input
          ref={segura}
          aria-hidden="true"
          tabIndex={-1}
          value=""
          onChange={() => {}}
          onKeyDown={aoEnter}
          enterKeyHint={passo === "revisao" ? "done" : "next"}
          autoComplete="off"
          className="pointer-events-none absolute bottom-0 left-0 size-px text-base opacity-0"
        />

        {/* Progresso: cada campo com o que já foi preenchido; tocar leva até ele. Os tracejados são
            campos que não fazem parte das etapas (valem mesmo assim, com o valor mostrado). */}
        <div ref={progresso} className="trilho -mx-4 flex gap-1.5 px-4">
          {passos
            .filter((p) => p !== "revisao")
            .map((p) => {
              const k = passos.indexOf(p)
              const atual = porFrase ? avulso === p : !avulso && k === i
              const visto = porFrase || k < i || k <= ate
              const valor = resumo(p)
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={atual}
                  onClick={() => (porFrase ? irParaAvulso(atual ? null : p) : irPara(k))}
                  className={cn(
                    "flex h-7 max-w-40 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs whitespace-nowrap",
                    atual ? "border-primary bg-primary font-medium text-primary-foreground" : visto && valor ? "border-foreground/25 bg-foreground/10" : "text-muted-foreground",
                  )}
                >
                  {visto && valor && !atual && <CheckIcon className="size-3 shrink-0 text-emerald-400" strokeWidth={3} />}
                  {valor ? <span className="truncate">{valor}</span> : ROTULO_CURTO[p]}
                </button>
              )
            })}
          {extras.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={avulso === p}
              onClick={() => irParaAvulso(avulso === p ? null : p)}
              className={cn(
                "flex h-7 max-w-40 shrink-0 items-center gap-1 rounded-full border border-dashed px-2.5 text-xs whitespace-nowrap text-muted-foreground",
                avulso === p && "border-solid border-primary bg-primary font-medium text-primary-foreground",
              )}
            >
              <span className="opacity-70">{ROTULO_CURTO[p]}</span>
              {resumo(p) && <span className="truncate text-foreground/90 [[aria-pressed=true]_&]:text-primary-foreground">{resumo(p)}</span>}
            </button>
          ))}
          {!confirmando && itensDaFrase.length < 2 && (
            <button type="button" data-sem-teclado onClick={() => setCompleto(true)} className="flex h-7 shrink-0 items-center gap-1 rounded-full border border-dashed border-sky-500/50 px-2.5 text-xs whitespace-nowrap text-sky-200">
              <SlidersHorizontalIcon className="size-3" /> Mais opções
            </button>
          )}
        </div>

        {confirmando && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-100">
            <CheckIcon className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 break-words">
              Confirmando previsto: <strong>{nomeDe(confirmando)}</strong> · {dataCurta(confirmando.data)}
            </span>
            <button
              type="button"
              onClick={lancarNovo}
              className="shrink-0 rounded-md border px-2 py-0.5 text-[11px]"
            >
              Lançar novo
            </button>
          </div>
        )}

        {/* Passo atual */}
        <div className="relative grid min-h-28 content-end gap-2">
          <p className="text-sm font-medium text-muted-foreground">
            {NOMES_PASSO[passo]}
            <span className="ml-1 text-xs opacity-60">
              {porFrase ? (itensDaFrase.length > 1 ? (avulso ? `de ${form.descricao.trim() || `${frase.posicao + 1} de ${itensDaFrase.length}`}` : `${itensDaFrase.length} lançamentos`) : "") : avulso ? "fora das etapas" : `${i + 1}/${passos.length}`}
            </span>
            {avulso && avulso in PERGUNTA_DO_QUE_FALTA && faltam.some((x) => x === avulso) && <span className="ml-1.5 text-xs text-amber-200">{PERGUNTA_DO_QUE_FALTA[avulso]}</span>}
          </p>
          {campo(passo)}
          {leitura &&
            (leitura.foraDaqui ? (
              <ForaDaqui qual={leitura.foraDaqui} />
            ) : (
              <EntendiFrase itens={previa} certo={!!pronta} onUsar={() => usarFrase(leitura)} onIgnorar={() => setSemFrase(digitado.descricao)} />
            ))}
          {(passo === "descricao" ? !porFrase : porFrase && passo === "revisao") && parecidos.length > 0 && (
            // Previsto parecido (ex.: "sal" → Salário do dia 5): tocar confirma ele em vez de criar outro
            <ul className="grid gap-1">
              {parecidos.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => escolherPrevisto(t)}
                    className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-left text-xs"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium break-words">{nomeDe(t)}</span>
                      <span className="text-[11px] text-sky-200/80">
                        Previsto · {dataCurta(t.data)}
                        {t.data < hojeISO() ? " (atrasado)" : t.data === hojeISO() ? " (hoje)" : ""} · toque para confirmar
                      </span>
                    </span>
                    <span className={cn("shrink-0 text-sm font-semibold tabular-nums", ehEntrada(t.natureza) ? "text-emerald-400" : "text-rose-400")}>
                      {formatarMoeda(t.valor)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {passo === "descricao" && !leitura && <ConferirDescricao texto={form.descricao} temValor={!!form.valor} onSeparar={(d, v) => setForm((f) => ({ ...f, descricao: d, valor: v }))} />}
          {passo === "descricao" && !pronta && (
            <SugestoesDescricao
              texto={form.descricao}
              origem={modo}
              onEscolher={(s) => {
                // O resto (categoria, conta, tipo, origem) vem do último lançamento igual
                flushSync(() => set("descricao", s.texto))
                if (avulso) fecharAvulso()
                else if (!porFrase && i < passos.length - 1) seguir()
              }}
            />
          )}
          {/* De onde veio o que já está preenchido */}
          {passo === "descricao" && !leitura && !confirmando && auto.modelo && doModelo.length > 0 && form.descricao.trim() && (
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <SparklesIcon className="size-3 shrink-0 text-amber-300" />
              <span className="truncate">
                {auto.mesmaDescricao ? "Como no último" : `Como em “${auto.modelo.texto}”`} ({dataCurta(auto.modelo.data)}):{" "}
                <span className="text-foreground/90">
                  {doModelo.join(" · ")}
                </span>
              </span>
            </p>
          )}
          {(passo === "descricao" ? !leitura : porFrase && passo === "revisao") && !confirmando && auto.noOutroModo && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setModo(modo === "conta" ? "cartao" : "conta")}
              className="flex w-fit max-w-full items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-left text-xs text-sky-200"
            >
              {modo === "conta" ? <CreditCardIcon className="size-3.5 shrink-0" /> : <WalletIcon className="size-3.5 shrink-0" />}
              <span className="truncate">
                O último foi {modo === "conta" ? "no cartão" : "na conta"}{" "}
                {(modo === "conta" ? cartoes.data?.find((c) => c.id === auto.noOutroModo!.cartao_id) : contas.data?.find((c) => c.id === auto.noOutroModo!.conta_id))?.nome} · trocar
              </span>
            </button>
          )}
          {/* ✓ de sucesso */}
          {ok > 0 && (
            <span key={ok} aria-live="polite" className="pointer-events-none absolute top-0 right-0 flex items-center gap-1 text-xs text-emerald-400 animate-in zoom-in-50 fade-in-0 duration-300">
              <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                <CheckIcon className="size-4" strokeWidth={3} />
              </span>
              salvo
            </span>
          )}
        </div>

        {/* O que já foi salvo agora (em cadeia) */}
        {salvos.length > 0 && (
          <div className="trilho -mx-4 px-4">
            <ul className="flex w-max gap-1.5">
              {salvos.map((x) => (
                <li
                  key={x.id}
                  className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 py-0.5 pr-2.5 pl-1 text-xs animate-in fade-in-0 slide-in-from-left-2"
                >
                  <CheckIcon className="size-3.5 rounded-full bg-emerald-500 p-0.5 text-white" strokeWidth={3} />
                  <span className="max-w-24 truncate">{x.texto}</span>
                  <span className={cn("tabular-nums", x.receita ? "text-emerald-300" : "text-muted-foreground")}>{formatarMoeda(x.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {/* Fila: salvando / com erro / rascunhos */}
        {(erros.length > 0 || salvando > 0) && (
          <div className="grid gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
            {salvando > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2Icon className="size-3.5 animate-spin" /> Salvando {salvando} em segundo plano…
              </p>
            )}
            {erros.map((x) => (
              <div key={x.id} className="flex min-w-0 items-center gap-1.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {x.dados.descricao || "(sem descrição)"} · {formatarMoeda(x.dados.valor)}
                  </span>
                  <span className={cn("line-clamp-2 text-[11px]", x.estado === "erro" ? "text-rose-300" : "text-muted-foreground")}>
                    {x.estado === "erro" ? `Não salvou: ${x.erro}` : "Rascunho guardado"}
                  </span>
                </span>
                {x.estado === "erro" && (
                  <Button size="icon-sm" variant="outline" aria-label="Tentar de novo" onClick={() => void enviar(x).then((erro) => (!erro && x.modo === "conta" && !x.previsto ? oferecerBaixa([x.id]) : undefined))}>
                    <RotateCcwIcon />
                  </Button>
                )}
                <Button size="icon-sm" variant="outline" aria-label="Continuar editando" onClick={() => editarDaFila(x)}>
                  <PencilIcon />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Descartar" onClick={() => mudarFila((l) => l.filter((y) => y.id !== x.id))}>
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Botões ao alcance do polegar */}
        <div className={cn("grid gap-2", podeIrParaRevisao ? "grid-cols-[auto_1fr_1fr]" : "grid-cols-[auto_1fr]")}>
          <Button type="button" variant="outline" size="lg" className="h-12" aria-label="Voltar" disabled={i === 0 && !avulso && !porFrase} onClick={voltar}>
            <ChevronLeftIcon />
          </Button>
          {podeIrParaRevisao && (
            <Button type="button" variant="outline" size="lg" className="h-12 px-2 text-sm" disabled={!valido(passo)} onClick={irParaRevisao}>
              <ListChecksIcon /> Revisar
            </Button>
          )}
          {avulso ? (
            <Button type="button" size="lg" className="h-12 text-base" disabled={!valido(passo)} onClick={avancar}>
              <CheckIcon /> Pronto
            </Button>
          ) : passo === "revisao" || i === passos.length - 1 ? (
            // Salvar este e fechar, ou salvar e já começar o próximo (formulário continua aberto).
            // A ordem é configurável; o da direita fica em destaque.
            <div className="grid grid-cols-2 gap-2">
              {(config.data?.botoesSalvar ?? "fechar-direita") === "fechar-direita" ? (
                <>
                  <Button type="button" variant="outline" size="lg" className={botaoSalvar} disabled={!prontoParaSalvar} onClick={salvar}>
                    {salvarQuantos} e próximo {!varios && <ChevronRightIcon />}
                  </Button>
                  <Button type="button" size="lg" className={botaoSalvar} disabled={!prontoParaSalvar} onClick={salvarEFechar}>
                    {!varios && <CheckIcon />} {salvarQuantos} e fechar
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" size="lg" className={botaoSalvar} disabled={!prontoParaSalvar} onClick={salvarEFechar}>
                    {!varios && <CheckIcon />} {salvarQuantos} e fechar
                  </Button>
                  <Button type="button" size="lg" className={botaoSalvar} disabled={!prontoParaSalvar} onClick={salvar}>
                    {salvarQuantos} e próximo {!varios && <ChevronRightIcon />}
                  </Button>
                </>
              )}
            </div>
          ) : passo === "categoria" && !form.categoria_id ? (
            // Etapa da categoria sem escolha: segue sem ela
            <Button type="button" variant="secondary" size="lg" className="h-12 text-base" onClick={avancar}>
              {revisou ? "Voltar à revisão" : "Ver depois"} <ChevronRightIcon />
            </Button>
          ) : (
            <Button type="button" size="lg" className="h-12 text-base" disabled={!valido(passo)} onClick={avancar}>
              {pronta ? "Conferir" : revisou ? "Voltar à revisão" : "Próximo"} <ChevronRightIcon />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Escolha por botões (sem teclado): tocar escolhe e já avança. A escolhida tem a borda girando.
 * Com mais de duas opções (contas, cartões) os botões ficam menores, em duas colunas, e a lista
 * rola por dentro: o botão Próximo continua à vista com o teclado aberto.
 */
function Escolha({
  opcoes,
  valor,
  onChange,
}: {
  opcoes: { id: string; rotulo: string; icone?: ReactNode; classe?: string }[]
  valor: string | null
  onChange: (id: string) => void
}) {
  const muitas = opcoes.length > 2
  return (
    <div className={cn("grid grid-cols-2", muitas ? "max-h-[9.5rem] gap-1.5 overflow-y-auto overscroll-contain" : "gap-2")}>
      {opcoes.map((o) => {
        const ativa = valor === o.id
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={ativa}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-xl border font-medium transition-colors",
              muitas ? "h-11 justify-start px-2.5 text-sm" : "h-14 justify-center text-base",
              ativa ? cn("borda-viva", o.classe ?? "border-primary bg-primary text-primary-foreground") : "text-muted-foreground",
            )}
          >
            <span className="shrink-0">{o.icone}</span>
            <span className="truncate">{o.rotulo}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Aviso sobre a descrição: parece valor, curta demais, ou "Mercado 50" (separa o valor) */
function ConferirDescricao({ texto, temValor, onSeparar }: { texto: string; temValor: boolean; onSeparar: (descricao: string, valor: number) => void }) {
  const { aviso, separar } = conferirDescricao(texto)
  if (separar && !temValor)
    return (
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onSeparar(separar.descricao, separar.valor)}
        className="w-fit rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-left text-xs text-sky-200"
      >
        Separar: “{separar.descricao}” e valor {formatarMoeda(separar.valor)}
      </button>
    )
  if (aviso) return <p className="text-xs text-amber-300">{aviso}</p>
  return null
}
