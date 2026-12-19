// Adição rápida: um campo por vez, Enter avança, revisão e salvar em segundo plano.
// Serve para lançamento na conta e para compra no cartão; os passos são configuráveis
// (Configurações → Preferências) e o resto fica em "Mais campos", recolhido.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { toast } from "sonner"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronLeftIcon,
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
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { MoneyInput } from "@/components/MoneyInput"
import { SugestoesDescricao } from "@/components/SugestoesDescricao"
import { SugestoesCategoria, useLancamentosFeitos } from "@/components/PerguntaCategoria"
import { conferirDescricao } from "@/lib/sugestaoCategoria"
import { contaSalva } from "@/components/SeletorConta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCartoes, useCriarCompra } from "@/lib/api"
import { ADICAO_RAPIDA_PADRAO, CONFIRMAR_PREVISTO_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ModoValor, type PassoCartao, type PassoConta } from "@/lib/api-extrato"
import { normalizar } from "@/lib/api-movimentos"
import { chaveNome } from "@/lib/categorias"
import { useCategoriasTodas } from "@/lib/api-config"
import { useContas } from "@/lib/api-lancamentos"
import { competenciaDaData, dataCurta, ehDataValida, hojeISO, nomeCompetencia, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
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
import { CAMPOS_AUTOMATICOS, CHAVE_ULTIMAS, comUltimas, preencher, ultimasSalvas, type CampoAutomatico } from "@/lib/preenchimentoRapido"
import { atualizarQuitacaoDe } from "@/lib/emprestimos"
import { guardarRascunhoRapida, pegarRascunhoRapida } from "@/lib/rascunhoRapida"
import { useRetomavel } from "@/lib/sessaoApp"

const LancamentoDialog = lazy(() => import("@/pages/lancamentos/LancamentoDialog").then((m) => ({ default: m.LancamentoDialog })))

export type ModoRapido = "conta" | "cartao"
type Passo = PassoConta | PassoCartao | "confirmarData"

type Form = {
  descricao: string
  tipo: "despesa" | "receita"
  valor: number | null
  data: string
  /** "HH:MM"; vazio = hora do registro (se a data for hoje) */
  hora: string
  categoria_id: string | null
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade | null
  observacao: string
  parcelas: number
  /** Campos que você escolheu; os outros se preenchem sozinhos. Sem a lista (rascunho antigo): tudo escolhido */
  escolhidos?: CampoAutomatico[]
}

/** Etapa → campo que se preenche sozinho */
const AUTOMATICO: Partial<Record<Passo, CampoAutomatico>> = { tipo: "tipo", categoria: "categoria_id", conta: "conta_id", cartao: "cartao_id", entidade: "entidade" }
const TODOS_ESCOLHIDOS = [...CAMPOS_AUTOMATICOS]
const escolher = (f: Form, ...campos: CampoAutomatico[]) => [...new Set([...(f.escolhidos ?? TODOS_ESCOLHIDOS), ...campos])]

type NaFila = {
  id: string
  modo: ModoRapido
  dados: Form
  estado: "salvando" | "erro" | "rascunho"
  erro?: string
  /** Confirmando um previsto (em vez de criar um novo) */
  previsto?: Transacao
}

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
  const contas = useContas()
  const cartoes = useCartoes()
  const criarCompra = useCriarCompra()
  const categorias = useCategoriasTodas()

  const [modo, setModo] = useState<ModoRapido>(modoInicial)
  // Confirmando um previsto (escolhido nas sugestões da descrição)
  const [confirmando, setConfirmando] = useState<Transacao | null>(null)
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
    return l.length ? l : ["descricao", "valor"]
  }, [config.data, modo, confirmando, cfgConfirmar.passos, modoData])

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

  const contaPadrao = useMemo(() => {
    const salva = contaSalva()
    const lista = contas.data ?? []
    return (lista.find((c) => c.id === salva) ?? lista.find((c) => c.entidade_padrao === "pessoal") ?? lista[0])?.id ?? null
  }, [contas.data])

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
  const feitos = useLancamentosFeitos(aberto)
  // Relê ao abrir: as preferências podem ter chegado de outro aparelho
  const [ultimas, setUltimas] = useState(ultimasSalvas)
  useEffect(() => {
    if (aberto) setUltimas(ultimasSalvas())
  }, [aberto, config.data])
  const auto = useMemo(
    () =>
      preencher({
        form: digitado,
        escolhidos: digitado.escolhidos ?? TODOS_ESCOLHIDOS,
        modo,
        historico: feitos.data ?? [],
        categorias: categorias.data ?? [],
        contas: contas.data ?? [],
        cartoes: cartoes.data ?? [],
        contaInicial: contaPadrao,
        ultimas,
        hoje: hojeISO(),
      }),
    [digitado, modo, feitos.data, categorias.data, contas.data, cartoes.data, contaPadrao, ultimas],
  )
  const form = useMemo<Form>(() => {
    // A categoria padrão (formulário aberto com o app) só entra quando a descrição não indica outra
    const reserva = auto.valores.tipo === "despesa" && !(digitado.escolhidos ?? TODOS_ESCOLHIDOS).includes("categoria_id") ? (categoriaPadrao ?? null) : null
    return { ...digitado, ...auto.valores, categoria_id: auto.valores.categoria_id ?? reserva }
  }, [digitado, auto, categoriaPadrao])
  const [i, setI] = useState(0)
  // App fechado com o formulário aberto: reabre no mesmo passo, preenchido (ver lib/sessaoApp)
  useRetomavel(
    aberto,
    () => ({ tipo: "rapida" }),
    () => ({ modo, form, i, confirmando }),
  )
  // Campo aberto pela fileira de progresso que não é uma das etapas (ex.: Origem quando ela está
  // desligada nas configurações): aparece no lugar da etapa e, ao concluir, volta para ela
  const [avulso, setAvulso] = useState<Passo | null>(null)
  const [fila, setFila] = useState<NaFila[]>([])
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
  const etapa = passos[Math.min(i, passos.length - 1)]
  /** O campo que está na tela: o avulso (aberto pela fileira de progresso) ou a etapa atual */
  const passo: Passo = avulso ?? etapa
  const conta = contas.data?.find((c) => c.id === form.conta_id)
  const cartao = cartoes.data?.find((c) => c.id === form.cartao_id)
  const entidade: Entidade = form.entidade ?? "pessoal"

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
  // Voltando de Configurações: restaura o rascunho guardado
  useEffect(() => {
    if (!aberto) return
    const r = pegarRascunhoRapida()
    if (!r) return
    setModo(r.modo)
    setConfirmando(r.confirmando as Transacao | null)
    setForm(r.form as Form)
    setI(r.i)
  }, [aberto])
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
    flushSync(() => {
      setI(k)
      setAvulso(null)
    })
    focarPasso()
  }
  /** Escolheu a categoria sugerida: o tipo acompanha. Subcategoria segue; categoria abre as subs para escolher */
  function escolherCategoria(c: { id: string; tipo: "despesa" | "receita" }) {
    flushSync(() => setForm((f) => ({ ...f, categoria_id: c.id, tipo: modo === "conta" ? c.tipo : f.tipo, escolhidos: escolher(f, "categoria_id", ...(modo === "conta" ? (["tipo"] as const) : [])) })))
    // A sugestão já é a escolha: segue para o próximo passo (mesmo sendo uma categoria sem sub).
    // As "mais usadas" e a lista é que abrem as subcategorias para escolher.
    if (avulso) irParaAvulso(null)
    else if (i < passos.length - 1) irPara(i + 1)
  }
  /** Abre (ou fecha, com null) um campo que não é etapa, sem sair da etapa em que estava */
  function irParaAvulso(p: Passo | null) {
    flushSync(() => setAvulso(p))
    focarPasso()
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
  const prontoParaSalvar =
    form.descricao.trim() !== "" && !!form.valor && form.valor > 0 && ehDataValida(form.data) && (modo === "conta" ? !!form.conta_id : !!form.cartao_id)

  function avancar() {
    if (!valido(passo)) return
    // Viu o que veio preenchido e seguiu: fica valendo, não muda mais sozinho
    const campoVisto = AUTOMATICO[passo]
    if (campoVisto) set(campoVisto, form[campoVisto])
    if (avulso) return irParaAvulso(null)
    if (i < passos.length - 1 && passo !== "revisao") irPara(i + 1)
    else if (prontoParaSalvar) salvar()
  }
  const voltar = () => (avulso ? irParaAvulso(null) : irPara(Math.max(0, i - 1)))
  /** Escolheu uma opção (Despesa/Receita, conta, cartão...): já avança */
  function escolherEAvancar<K extends keyof Form>(k: K, v: Form[K]) {
    flushSync(() => set(k, v))
    if (avulso) irParaAvulso(null)
    else if (i < passos.length - 1) irPara(i + 1)
  }
  const aoEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      avancar()
    }
  }

  // ---------- Salvar em segundo plano ----------
  async function gravar(m: ModoRapido, d: Form, previsto?: Transacao) {
    if (!supabase) throw new Error("Supabase não configurado")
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
      if (r.error) throw new Error(r.error.message)
      await qc.invalidateQueries({ queryKey: ["lancamentos"] })
      if (d.data <= hojeISO() && d.conta_id)
        avisarLancado({ tipo: "conta", contaId: d.conta_id, delta: d.tipo === "receita" ? d.valor! : -d.valor!, descricao: capitalizar(d.descricao.trim()) })
    } else {
      const c = cartoes.data?.find((x) => x.id === d.cartao_id) as Cartao
      const n = Math.max(1, d.parcelas)
      await criarCompra.mutateAsync({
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

  function enviar(item: NaFila) {
    setFila((l) => [...l.filter((x) => x.id !== item.id), { ...item, estado: "salvando", erro: undefined }])
    gravar(item.modo, item.dados, item.previsto)
      .then(() => {
        setFila((l) => l.filter((x) => x.id !== item.id))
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
      })
      .catch((e: Error) => setFila((l) => l.map((x) => (x.id === item.id ? { ...x, estado: "erro", erro: e.message } : x))))
  }

  /** Banco e pessoal/empresa usados agora: o próximo lançamento já começa com eles */
  function lembrarOpcoes() {
    if (confirmando) return
    const novas = comUltimas(ultimas, modo, form)
    setUltimas(novas)
    gravarPreferencia(CHAVE_ULTIMAS, JSON.stringify(novas))
  }

  function salvar() {
    if (!prontoParaSalvar) return
    lembrarOpcoes()
    enviar({ id: crypto.randomUUID(), modo, dados: { ...form, escolhidos: TODOS_ESCOLHIDOS }, estado: "salvando", previsto: confirmando ?? undefined })
    // Já volta para a descrição do próximo (mesma data; o resto se preenche sozinho), com o teclado aberto
    flushSync(() => {
      setForm((f) => (confirmando ? vazio() : { ...vazio(), data: f.data }))
      setConfirmando(null)
    })
    irPara(0)
  }

  /** Salva só este e fecha a adição rápida (o salvamento termina em segundo plano) */
  function salvarEFechar() {
    if (!prontoParaSalvar) return
    lembrarOpcoes()
    const dados = form
    const previsto = confirmando ?? undefined
    gravar(modo, dados, previsto)
      .then(() => toast.success(previsto ? "Previsto confirmado" : "Lançamento salvo", { description: `${dados.descricao.trim()} · ${formatarMoeda(dados.valor)}` }))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
    ;(document.activeElement as HTMLElement | null)?.blur()
    onFechar()
  }

  /** Escolheu um previsto nas sugestões: preenche tudo e vai para as etapas de conferir */
  function escolherPrevisto(t: Transacao) {
    flushSync(() => {
      setConfirmando(t)
      setForm({
        ...vazio(),
        descricao: nomeDe(t),
        tipo: ehEntrada(t.natureza) ? "receita" : "despesa",
        valor: t.valor,
        // Já vem escolhida a opção destacada nas configurações (padrão: usar hoje)
        data: modoData === "hoje" || (modoData === "perguntar" && (config.data?.destaqueDataConfirmar ?? "hoje") === "hoje") ? hojeISO() : t.data,
        conta_id: t.conta_id,
        categoria_id: t.categoria_id,
        entidade: t.entidade,
        observacao: t.observacao ?? "",
        escolhidos: TODOS_ESCOLHIDOS,
      })
    })
    irPara(0)
  }
  const q = chaveNome(form.descricao)
  const parecidos =
    !confirmando && modo === "conta" && cfgConfirmar.sugerir && q.length >= 2
      ? (previstos.data ?? [])
          .filter((t) => chaveNome(`${nomeDe(t)} ${t.descricao}`).includes(q))
          .sort((a, b) => Math.abs(Date.parse(a.data) - Date.now()) - Math.abs(Date.parse(b.data) - Date.now()))
          .slice(0, 3)
      : []

  /** Abre um item da fila no formulário (o que estava sendo digitado vai para a fila como rascunho). */
  function editarDaFila(item: NaFila) {
    const temAlgo = form.descricao.trim() !== "" || !!form.valor
    setFila((l) => [
      ...l.filter((x) => x.id !== item.id),
      ...(temAlgo ? [{ id: crypto.randomUUID(), modo, dados: form, estado: "rascunho" as const }] : []),
    ])
    setModo(item.modo)
    setForm(item.dados)
    setI(0)
    setAvulso(null)
  }

  const erros = fila.filter((x) => x.estado !== "salvando")
  const salvando = fila.filter((x) => x.estado === "salvando").length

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
            placeholder={modo === "conta" ? "Ex.: Mercado, Salário..." : "Ex.: Farmácia, Uber..."}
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
              onConcluir={() => (avulso ? irParaAvulso(null) : i < passos.length - 1 ? irPara(i + 1) : undefined)}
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
        return (
          <div className="grid gap-2">
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">
                {confirmando ? "Confirmando previsto · " : ""}
                {modo === "conta" ? (form.tipo === "receita" ? "Receita" : "Despesa") : "Compra no cartão"}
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
    if (modo === "cartao" && cartao)
      return (
        <CompraDialog
          open
          onOpenChange={aoMudar}
          cartao={cartao}
          competenciaVista={competenciaDaData(hojeISO(), cartao.dia_fechamento)}
          inicial={{ ...comum, cartaoId: cartao.id, ...(form.parcelas > 1 ? { parcelada: true, modoValor: "total" as const, parcelaTotal: form.parcelas } : {}) }}
        />
      )
    if (modo === "conta" && conta)
      return (
        <Suspense fallback={null}>
          <LancamentoDialog
            open
            onOpenChange={aoMudar}
            conta={conta}
            contas={contas.data}
            inicial={{ ...comum, natureza: form.tipo, contaId: conta.id, observacao: form.observacao }}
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
                onClick={() => {
                  setModo(m)
                  setI(0)
                  setAvulso(null)
                }}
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
              guardarRascunhoRapida({ modo, form, i, confirmando })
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
              const atual = !avulso && k === i
              const valor = resumo(p)
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={atual}
                  onClick={() => irPara(k)}
                  className={cn(
                    "flex h-7 max-w-40 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs whitespace-nowrap",
                    atual ? "border-primary bg-primary font-medium text-primary-foreground" : k < i && valor ? "border-foreground/25 bg-foreground/10" : "text-muted-foreground",
                  )}
                >
                  {k < i && valor && !atual && <CheckIcon className="size-3 shrink-0 text-emerald-400" strokeWidth={3} />}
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
          {!confirmando && (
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
              onClick={() => {
                flushSync(() => {
                  setConfirmando(null)
                  setForm(vazio())
                })
                irPara(0)
              }}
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
            <span className="ml-1 text-xs opacity-60">{avulso ? "fora das etapas" : `${i + 1}/${passos.length}`}</span>
          </p>
          {campo(passo)}
          {passo === "descricao" && parecidos.length > 0 && (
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
          {passo === "descricao" && <ConferirDescricao texto={form.descricao} temValor={!!form.valor} onSeparar={(d, v) => setForm((f) => ({ ...f, descricao: d, valor: v }))} />}
          {passo === "descricao" && (
            <SugestoesDescricao
              texto={form.descricao}
              origem={modo}
              onEscolher={(s) => {
                // O resto (categoria, conta, tipo, origem) vem do último lançamento igual
                flushSync(() => set("descricao", s.texto))
                if (i < passos.length - 1) irPara(i + 1)
              }}
            />
          )}
          {/* De onde veio o que já está preenchido */}
          {passo === "descricao" && !confirmando && auto.modelo && doModelo.length > 0 && form.descricao.trim() && (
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
          {passo === "descricao" && !confirmando && auto.noOutroModo && (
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
                  <span className={cn("block truncate text-[11px]", x.estado === "erro" ? "text-rose-300" : "text-muted-foreground")}>
                    {x.estado === "erro" ? `Não salvou: ${x.erro}` : "Rascunho guardado"}
                  </span>
                </span>
                {x.estado === "erro" && (
                  <Button size="icon-sm" variant="outline" aria-label="Tentar de novo" onClick={() => enviar(x)}>
                    <RotateCcwIcon />
                  </Button>
                )}
                <Button size="icon-sm" variant="outline" aria-label="Continuar editando" onClick={() => editarDaFila(x)}>
                  <PencilIcon />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Descartar" onClick={() => setFila((l) => l.filter((y) => y.id !== x.id))}>
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Botões ao alcance do polegar */}
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button type="button" variant="outline" size="lg" className="h-12" aria-label="Voltar" disabled={i === 0 && !avulso} onClick={voltar}>
            <ChevronLeftIcon />
          </Button>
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
                  <Button type="button" variant="outline" size="lg" className="h-12 px-2 text-sm" disabled={!prontoParaSalvar} onClick={salvar}>
                    Salvar e próximo <ChevronRightIcon />
                  </Button>
                  <Button type="button" size="lg" className="h-12 px-2 text-sm" disabled={!prontoParaSalvar} onClick={salvarEFechar}>
                    <CheckIcon /> Salvar e fechar
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" size="lg" className="h-12 px-2 text-sm" disabled={!prontoParaSalvar} onClick={salvarEFechar}>
                    <CheckIcon /> Salvar e fechar
                  </Button>
                  <Button type="button" size="lg" className="h-12 px-2 text-sm" disabled={!prontoParaSalvar} onClick={salvar}>
                    Salvar e próximo <ChevronRightIcon />
                  </Button>
                </>
              )}
            </div>
          ) : passo === "categoria" && !form.categoria_id ? (
            // Etapa da categoria sem escolha: segue sem ela
            <Button type="button" variant="secondary" size="lg" className="h-12 text-base" onClick={avancar}>
              Ver depois <ChevronRightIcon />
            </Button>
          ) : (
            <Button type="button" size="lg" className="h-12 text-base" disabled={!valido(passo)} onClick={avancar}>
              Próximo <ChevronRightIcon />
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
