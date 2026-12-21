import { useCallback, useEffect, useRef, useState } from "react"
import { apagarRascunho, avisarRascunhoRecuperado, gravarRascunho, lerRascunho } from "@/lib/rascunhoForm"
import { useRetomavel } from "@/lib/sessaoApp"
import { MinusCircleIcon, PencilIcon, PlusIcon, RepeatIcon, RotateCcwIcon, Trash2Icon, UsersIcon } from "lucide-react"
import { toast } from "sonner"

import { CampoRecorrencia, fimDaRecorrencia, RECORRENCIA_INICIAL, type EstadoRecorrencia } from "@/components/CampoRecorrencia"
import { CampoEtiquetas } from "@/components/campos"
import { CampoHoraNovo, horaAceita, horaDoForm, SEM_HORA } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { temColunaHora, temEmprestimos } from "@/lib/hora"
import { EditorDivisao, linhasDe, novaLinha, paraPartes, type LinhaDivisao } from "@/components/DividirRegistro"
import { problemaDaDivisao, sobraParaMim } from "@/lib/divisao"
import { BlocoOrcamento, textoEscolha } from "@/components/OrcamentoDoGasto"
import { ESCOLHA_VAZIA, escolhaVazia, partesValidas, type EscolhaOrc } from "@/lib/orcamento"
import { useContas } from "@/lib/api-lancamentos"
import { flushSync } from "react-dom"
import { BotaoFluxo } from "@/components/ConfigFluxo"
import { RevisaoLancamento, type LinhaRevisao } from "@/components/RevisaoLancamento"
import { useCategoriasTodas } from "@/lib/api-config"
import { FLUXO_PADRAO, useConfiguracoes } from "@/lib/api-extrato"
import { editarDaRevisao } from "@/lib/editarDaRevisao"
import { PistaDoUltimo, ValorDoUltimo } from "@/components/PistaDoUltimo"
import { CAMPOS_AUTOMATICOS, lembrarUltimas, type CampoAutomatico } from "@/lib/preenchimentoRapido"
import { usePreenchimento } from "@/lib/usePreenchimento"
import { SugestoesDescricao } from "@/components/SugestoesDescricao"
import { CampoCategoria } from "@/components/campos"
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
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCartoes, useCriarCompra, type NovaCompra } from "@/lib/api"
import { BancoLogo } from "@/components/BancoLogo"
import { datasDaRecorrencia } from "@/lib/api-lancamentos"
import {
  competenciaDaData,
  datasDaFatura,
  dataCurta,
  ehDataValida,
  hojeISO,
  nomeCompetencia,
  nomeMes,
  somarMeses,
} from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Cartao, Entidade } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const SEM_CATEGORIA = "__nenhuma__"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Salvou (antes de fechar) */
  aoSalvar?: () => void
  cartao: Cartao
  /** Fatura que o usuário está vendo (usada para parcelas de compras antigas). */
  competenciaVista: string
  /** Abre já preenchido (ex.: vindo de "Acertar a diferença"); com ele, o rascunho guardado não é usado */
  inicial?: Partial<EstadoCompra>
  /** Fechar sem salvar devolve o formulário a quem abriu (em vez de perguntar se descarta) */
  aoFecharSemSalvar?: (estado: EstadoCompra, pronto: CompraPronta | null) => void
}

/** Compra pronta para salvar (com o cartão escolhido no formulário) */
export type CompraPronta = { cartao: Cartao; dados: Omit<NovaCompra, "cartao"> }

type NaoSalvos = { lista: number; formulario: boolean }

export type EstadoCompra = {
  cartaoId: string
  descricao: string
  apelido: string
  valor: number | null
  credito: boolean
  data: string
  /** "HH:MM", "" (agora, se for hoje) ou SEM_HORA */
  hora: string
  outraData: boolean
  processamento: string
  categoriaId: string
  entidade: Entidade
  etiquetas: string[]
  parcelada: boolean
  modoValor: "parcela" | "total"
  parcelaAtual: number
  parcelaTotal: number
  lancarSeguintes: boolean
  ajustes: Record<number, number | null>
  recorrencia: EstadoRecorrencia
  /** Dividir com outras pessoas (só compra à vista) */
  dividir?: boolean
  divisao?: LinhaDivisao[]
  orc?: EscolhaOrc
  rascunhos: Rascunho[]
  /** Campos que você escolheu; os outros se preenchem pelo histórico */
  escolhidos?: CampoAutomatico[]
}

export function CompraDialog(props: Props) {
  const fluxo = useConfiguracoes().data?.fluxoFormulario ?? FLUXO_PADRAO
  const naoSalvos = useRef<NaoSalvos>({ lista: 0, formulario: false })
  const [confirmando, setConfirmando] = useState<NaoSalvos | null>(null)
  const chaveRascunho = `compra-cartao:${props.cartao.id}`
  const estadoAtualRef = useRef<() => EstadoCompra>(null)
  const prontoRef = useRef<() => CompraPronta | null>(null)
  const [geracao, setGeracao] = useState(0)
  // App fechado com o formulário aberto: reabre preenchido (ver lib/sessaoApp)
  useRetomavel(
    props.open && !props.aoFecharSemSalvar,
    () => ({ tipo: "compra-cartao", chave: chaveRascunho, args: { cartaoId: props.cartao.id, competenciaVista: props.competenciaVista } }),
    () => estadoAtualRef.current?.() ?? null,
  )
  const recomecar = useCallback(() => {
    apagarRascunho(chaveRascunho)
    naoSalvos.current = { lista: 0, formulario: false }
    setGeracao((g) => g + 1)
  }, [chaveRascunho])

  function pedirParaFechar() {
    const p = naoSalvos.current
    // Aberto por outra tela: o que foi preenchido volta para ela (sem perguntar)
    const estado = props.aoFecharSemSalvar ? estadoAtualRef.current?.() : null
    if (estado && estado.rascunhos.length === 0) {
      naoSalvos.current = { lista: 0, formulario: false }
      props.aoFecharSemSalvar!(estado, prontoRef.current?.() ?? null)
      return
    }
    if (p.lista > 0 || p.formulario) setConfirmando({ ...p })
    else props.onOpenChange(false)
  }

  return (
    <>
      <Dialog open={props.open} onOpenChange={(o) => (o ? props.onOpenChange(true) : pedirParaFechar())}>
        <DialogContent data-fluxo={fluxo.cartao.join(",")} className="overflow-x-hidden overflow-y-auto sm:max-w-md">
          {props.open && (
            <CompraForm key={geracao} {...props} estadoAtualRef={estadoAtualRef} prontoRef={prontoRef} onRecomecar={recomecar} onPedirParaFechar={pedirParaFechar} onNaoSalvos={(n) => (naoSalvos.current = n)} />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmando} onOpenChange={(o) => !o && setConfirmando(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar o que não foi salvo?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmando && confirmando.lista > 0
                ? `${confirmando.lista} compra${confirmando.lista > 1 ? "s" : ""} na lista ainda não ${confirmando.lista > 1 ? "foram salvas" : "foi salva"}`
                : "O formulário está preenchido e ainda não foi salvo"}
              {confirmando && confirmando.lista > 0 && confirmando.formulario && ", além do que está no formulário"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                const estado = estadoAtualRef.current?.()
                if (estado) gravarRascunho(chaveRascunho, estado)
                naoSalvos.current = { lista: 0, formulario: false }
                setConfirmando(null)
                props.onOpenChange(false)
              }}
            >
              Salvar rascunho
            </AlertDialogAction>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                apagarRascunho(chaveRascunho)
                naoSalvos.current = { lista: 0, formulario: false }
                setConfirmando(null)
                props.onOpenChange(false)
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** Divisão padrão de um total em N parcelas: centavos que sobram vão para a 1ª (como as lojas fazem). */
export function dividirEmParcelas(total: number, n: number): number[] {
  const centavos = Math.round(total * 100)
  const base = Math.floor(centavos / n)
  const resto = centavos - base * n
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + resto : base) / 100)
}

type Rascunho = {
  chave: string
  /** Cada compra da lista guarda o seu cartão */
  cartao: Cartao
  dados: Omit<NovaCompra, "cartao">
  resumo: { nome: string; valor: number; credito: boolean; detalhe: string }
}

function CompraForm({
  onOpenChange,
  aoSalvar,
  onPedirParaFechar,
  onNaoSalvos,
  cartao: cartaoDaTela,
  competenciaVista,
  inicial,
  aoFecharSemSalvar,
  estadoAtualRef,
  prontoRef,
  onRecomecar,
}: Props & {
  prontoRef: React.RefObject<(() => CompraPronta | null) | null>
  onPedirParaFechar: () => void
  onNaoSalvos: (n: NaoSalvos) => void
  estadoAtualRef: React.RefObject<(() => EstadoCompra) | null>
  onRecomecar: () => void
}) {
  // Dá para trocar o cartão aqui mesmo, sem perder o que já foi preenchido
  const cartoes = useCartoes()
  // Rascunho guardado ao sair ("Salvar rascunho"): volta como estava (por cartão)
  const chaveRascunho = `compra-cartao:${cartaoDaTela.id}`
  const [salvo] = useState(() => (inicial ?? lerRascunho<Partial<EstadoCompra>>(chaveRascunho)))
  function ini<K extends keyof EstadoCompra>(k: K, padrao: EstadoCompra[K]): EstadoCompra[K] {
    return salvo && k in salvo ? (salvo[k] as EstadoCompra[K]) : padrao
  }
  useEffect(() => {
    if (salvo && !inicial) avisarRascunhoRecuperado(onRecomecar)
  }, [salvo, inicial, onRecomecar])
  const [cartaoId, setCartaoId] = useState(ini("cartaoId", cartaoDaTela.id))
  const cartao = cartoes.data?.find((c) => c.id === cartaoId) ?? cartaoDaTela
  const criar = useCriarCompra()
  const comRevisao = (useConfiguracoes().data?.fluxoFormulario ?? FLUXO_PADRAO).revisao
  const [revisando, setRevisando] = useState(false)
  const nomesCategorias = useCategoriasTodas().data
  const descricaoRef = useRef<HTMLInputElement>(null)

  const [descricao, setDescricao] = useState(ini("descricao", ""))
  const [apelido, setApelido] = useState(ini("apelido", ""))
  const [valor, setValor] = useState<number | null>(ini("valor", null))
  const [credito, setCredito] = useState(ini("credito", false))
  const [data, setData] = useState(ini("data", hojeISO()))
  const [hora, setHora] = useState(ini("hora", ""))
  const [outraData, setOutraData] = useState(ini("outraData", false))
  const [processamento, setProcessamento] = useState(ini("processamento", hojeISO()))
  const [categoriaEscolhida, setCategoriaId] = useState(ini("categoriaId", SEM_CATEGORIA))
  const [entidadeEscolhida, setEntidade] = useState<Entidade>(ini("entidade", "pessoal"))
  // Categoria e dono se preenchem pela última compra igual, até você escolher (o cartão é o da tela)
  const [escolhidos, setEscolhidos] = useState<CampoAutomatico[]>(() => [
    ...(salvo?.escolhidos ?? [...(salvo?.categoriaId ? (["categoria_id"] as const) : []), ...(salvo?.entidade ? (["entidade"] as const) : [])]),
    "cartao_id",
  ])
  const escolheu = (c: CampoAutomatico) => setEscolhidos((e) => [...new Set([...e, c])])
  const auto = usePreenchimento(
    "cartao",
    { descricao, tipo: "despesa", categoria_id: categoriaEscolhida === SEM_CATEGORIA ? null : categoriaEscolhida, conta_id: null, cartao_id: cartaoId, entidade: entidadeEscolhida },
    escolhidos,
  )
  const categoriaId = auto.valores.categoria_id ?? SEM_CATEGORIA
  const entidade: Entidade = auto.valores.entidade ?? "pessoal"
  const [etiquetas, setEtiquetas] = useState<string[]>(ini("etiquetas", []))
  const [parcelada, setParcelada] = useState(ini("parcelada", false))
  const [modoValor, setModoValor] = useState<"parcela" | "total">(ini("modoValor", "parcela"))
  const [parcelaAtual, setParcelaAtual] = useState(ini("parcelaAtual", 1))
  const [parcelaTotal, setParcelaTotal] = useState(ini("parcelaTotal", 2))
  const [lancarSeguintes, setLancarSeguintes] = useState(ini("lancarSeguintes", true))
  /** Valores ajustados à mão, por número da parcela */
  const [ajustes, setAjustes] = useState<Record<number, number | null>>(ini("ajustes", {}))
  const [recorrencia, setRecorrencia] = useState<EstadoRecorrencia>(ini("recorrencia", RECORRENCIA_INICIAL))
  const [rascunhos, setRascunhos] = useState<Rascunho[]>(ini("rascunhos", []))
  const [dividir, setDividir] = useState(ini("dividir", false) ?? false)
  const [linhasDiv, setLinhasDiv] = useState<LinhaDivisao[]>(() => ini("divisao", undefined) ?? [novaLinha()])
  const [orc, setOrc] = useState<EscolhaOrc>(() => ini("orc", undefined) ?? ESCOLHA_VAZIA)
  const contas = useContas()
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    estadoAtualRef.current = () => ({
      cartaoId, descricao, apelido, valor, credito, data, hora, outraData, processamento, categoriaId, entidade, etiquetas,
      parcelada, modoValor, parcelaAtual, parcelaTotal, lancarSeguintes, ajustes, recorrencia, dividir, divisao: linhasDiv, orc, rascunhos, escolhidos,
    })
    prontoRef.current = () => (formValido ? compraAtual() : null)
  })

  // ---------- Regras ----------
  const dataOk = ehDataValida(data)
  const processamentoOk = !outraData || ehDataValida(processamento)
  const ehParcelada = parcelada && !credito
  const parcelasValidas =
    !ehParcelada || (parcelaTotal >= 2 && parcelaTotal <= 72 && parcelaAtual >= 1 && parcelaAtual <= parcelaTotal)
  const parcelaAntiga = ehParcelada && parcelaAtual > 1
  const competenciaDestino = parcelaAntiga
    ? competenciaVista
    : competenciaDaData(outraData ? processamento : data, cartao.dia_fechamento)
  const { fechamento } = datasDaFatura(competenciaDestino, cartao.dia_fechamento, cartao.dia_vencimento)
  const ultima = lancarSeguintes ? parcelaTotal : parcelaAtual
  const qtdSeguintes = parcelaTotal - parcelaAtual

  // Valor de cada parcela: padrão (igual ou divisão do total) + ajustes manuais
  const padrao =
    parcelasValidas && ehParcelada && valor
      ? modoValor === "total"
        ? dividirEmParcelas(valor, parcelaTotal)
        : Array.from({ length: parcelaTotal }, () => valor)
      : []
  const valoresParcelas = padrao.map((v, i) => ajustes[i + 1] ?? v)
  const somaParcelas = Math.round(valoresParcelas.reduce((a, v) => a + v, 0) * 100) / 100
  const somaBate = modoValor !== "total" || !valor || Math.abs(somaParcelas - valor) < 0.005
  const parcelasLancadas = valoresParcelas.slice(parcelaAtual - 1, ultima)
  const parcelasPositivas = parcelasLancadas.every((v) => v > 0)
  const ajustado = Object.values(ajustes).some((v) => v != null)

  const recorrenteAte = ehParcelada || !dataOk ? null : fimDaRecorrencia(data, recorrencia)
  const recorrenciaValida = !recorrenteAte || datasDaRecorrencia(data, recorrenteAte).length > 1

  // Dividir: compra à vista paga inteira, com parte de outras pessoas
  const podeDividirAqui = !credito && !ehParcelada && !recorrenteAte && temEmprestimos()
  const dividindo = dividir && podeDividirAqui
  // Orçamento: tipo e nível desta compra (pessoal; as partes de outro nível só à vista)
  const podeOrcAqui = !credito && entidade === "pessoal"
  const minhaParteDoValor = dividindo ? sobraParaMim(valor ?? 0, paraPartes(linhasDiv)) : (valor ?? 0)
  const formValido =
    descricao.trim() !== "" &&
    !!valor &&
    valor > 0 &&
    dataOk &&
    horaAceita(hora) &&
    processamentoOk &&
    parcelasValidas &&
    (!ehParcelada || (somaBate && parcelasPositivas)) &&
    recorrenciaValida &&
    (!dividindo || !problemaDaDivisao(valor ?? 0, paraPartes(linhasDiv))) &&
    (!podeOrcAqui || ehParcelada || partesValidas(orc, minhaParteDoValor))
  const formVazio = descricao.trim() === "" && !valor && !apelido.trim()

  // Avisa o diálogo do que ainda não foi salvo
  const qtdNaLista = rascunhos.length
  useEffect(() => {
    onNaoSalvos({ lista: qtdNaLista, formulario: !formVazio })
  }, [qtdNaLista, formVazio, onNaoSalvos])

  // ---------- Montagem ----------
  function compraAtual(): Rascunho {
    const valorBase = ehParcelada ? valoresParcelas[parcelaAtual - 1] : valor!
    const dados: Omit<NovaCompra, "cartao"> = {
      descricao: descricao.trim(),
      apelido: apelido.trim() || null,
      credito,
      valor: valorBase,
      data,
      hora: horaDoForm(hora, data),
      data_processamento: outraData && !parcelaAntiga ? processamento : null,
      categoria_id: categoriaId === SEM_CATEGORIA ? null : categoriaId,
      entidade,
      etiquetas,
      parcelamento: ehParcelada
        ? {
            atual: parcelaAtual,
            total: parcelaTotal,
            lancarSeguintes,
            competenciaParcelaAtual: parcelaAntiga ? competenciaVista : null,
            valores: valoresParcelas,
          }
        : null,
      recorrenteAte,
      divisao: dividindo ? paraPartes(linhasDiv) : undefined,
      orc: podeOrcAqui && !escolhaVazia(orc) ? (ehParcelada ? { ...orc, partes: [] } : orc) : undefined,
    }
    const qtdRec = recorrenteAte ? datasDaRecorrencia(data, recorrenteAte).length : 1
    return {
      chave: crypto.randomUUID(),
      cartao,
      dados,
      resumo: {
        nome: apelido.trim() || descricao.trim(),
        valor: ehParcelada ? parcelasLancadas.reduce((a, v) => a + v, 0) : valor!,
        credito,
        detalhe: ehParcelada
          ? `${parcelasLancadas.length > 1 ? `parcelas ${parcelaAtual} a ${ultima}` : `parcela ${parcelaAtual}`} de ${parcelaTotal}`
          : qtdRec > 1
            ? `${qtdRec} meses`
            : dataCurta(data),
      },
    }
  }

  function limparParaProximo() {
    setDescricao("")
    setApelido("")
    setValor(null)
    setHora("")
    setCredito(false)
    setParcelada(false)
    setModoValor("parcela")
    setParcelaAtual(1)
    setParcelaTotal(2)
    setLancarSeguintes(true)
    setAjustes({})
    setRecorrencia(RECORRENCIA_INICIAL)
    setEtiquetas([])
    setEscolhidos(["cartao_id"])
    setDividir(false)
    setLinhasDiv([novaLinha()])
    setOrc(ESCOLHA_VAZIA)
    descricaoRef.current?.focus()
  }

  function adicionarALista() {
    if (!formValido) return
    setRascunhos((r) => [...r, compraAtual()])
    lembrarUltimas("cartao", { conta_id: null, cartao_id: cartaoId, entidade })
    limparParaProximo()
  }

  function editarRascunho(r: Rascunho) {
    const d = r.dados
    setRascunhos((l) => l.filter((x) => x.chave !== r.chave))
    setCartaoId(r.cartao.id)
    setDescricao(d.descricao)
    setApelido(d.apelido ?? "")
    setCredito(!!d.credito)
    setData(d.data)
    setHora(d.hora ?? (d.hora === null && d.data === hojeISO() ? SEM_HORA : ""))
    setOutraData(!!d.data_processamento)
    if (d.data_processamento) setProcessamento(d.data_processamento)
    setEscolhidos([...CAMPOS_AUTOMATICOS])
    setCategoriaId(d.categoria_id ?? SEM_CATEGORIA)
    setEntidade(d.entidade)
    setEtiquetas(d.etiquetas ?? [])
    setDividir(!!d.divisao?.length)
    setLinhasDiv(linhasDe(d.divisao))
    setOrc(d.orc ?? ESCOLHA_VAZIA)
    if (d.parcelamento) {
      const p = d.parcelamento
      setParcelada(true)
      setParcelaAtual(p.atual)
      setParcelaTotal(p.total)
      setLancarSeguintes(p.lancarSeguintes)
      // Volta como "valor da parcela" com os valores de cada parcela preservados
      setModoValor("parcela")
      setValor(p.valores?.[p.atual - 1] ?? d.valor)
      setAjustes(Object.fromEntries((p.valores ?? []).map((v, i) => [i + 1, v])))
    } else {
      setParcelada(false)
      setValor(d.valor)
      setAjustes({})
    }
  }

  const paraSalvar = [...rascunhos, ...(formValido ? [compraAtual()] : [])]

  async function salvarTudo() {
    if (paraSalvar.length === 0) return
    setSalvando(true)
    let compras = 0
    let lancamentos = 0
    try {
      // Uma de cada vez: compras parceladas criam o parcelamento antes das parcelas
      for (const r of paraSalvar) {
        lancamentos += await criar.mutateAsync({ cartao: r.cartao, ...r.dados })
        compras++
        setRascunhos((l) => l.filter((x) => x.chave !== r.chave))
      }
      apagarRascunho(chaveRascunho)
      if (formValido) lembrarUltimas("cartao", { conta_id: null, cartao_id: cartaoId, entidade })
      toast.success(
        compras > 1 ? `${compras} compras salvas` : paraSalvar[0].dados.credito ? "Crédito lançado" : "Compra lançada",
        { description: lancamentos > compras ? `${lancamentos} lançamentos nas faturas` : undefined },
      )
      aoSalvar?.()
      onOpenChange(false)
    } catch (e) {
      toast.error(compras ? `${compras} salva(s); as demais falharam` : "Não foi possível salvar", {
        description: (e as Error).message,
      })
    } finally {
      setSalvando(false)
    }
  }

  if (revisando) {
    const cat = nomesCategorias?.find((c) => c.id === categoriaId)
    const pai = cat?.categoria_pai_id ? nomesCategorias?.find((c) => c.id === cat.categoria_pai_id) : null
    const compra = formValido ? compraAtual() : null
    const linhas: LinhaRevisao[] = [
      { passo: "cartao", rotulo: "Cartão", valor: cartao.nome },
      { passo: "data", rotulo: "Fatura", valor: nomeCompetencia(competenciaDestino) },
      { passo: "categoria", rotulo: "Categoria", valor: cat ? (pai ? `${pai.nome} › ${cat.nome}` : cat.nome) : "Sem categoria", falta: !cat },
      ...(ehParcelada ? [{ passo: "parcelas", rotulo: "Parcelas", valor: `${parcelaAtual} de ${parcelaTotal} · total ${formatarMoeda(somaParcelas)}` }] : []),
      { passo: "data", rotulo: "Data", valor: data === hojeISO() ? `Hoje (${dataCurta(data)})` : `${dataCurta(data)}/${data.slice(0, 4)}` },
      ...(temColunaHora() ? [{ passo: "hora", rotulo: "Hora", valor: horaDoForm(hora, data) ?? "Sem hora" }] : []),
      { passo: "entidade", rotulo: "De quem", valor: entidade === "empresa" ? "Empresa" : "Pessoal" },
      ...(apelido.trim() ? [{ passo: "apelido", rotulo: "Nome personalizado", valor: apelido.trim() }] : []),
      ...(etiquetas.length ? [{ passo: "etiquetas", rotulo: "Etiquetas", valor: etiquetas.join(", ") }] : []),
      ...(recorrenteAte ? [{ passo: "repetir", rotulo: "Repetir", valor: `até ${nomeCompetencia(recorrenteAte).toLowerCase()}` }] : []),
      ...(podeOrcAqui && !escolhaVazia(orc) ? [{ passo: "orcamento", rotulo: "Orçamento", valor: textoEscolha(orc) }] : []),
      ...(dividindo
        ? [{ passo: "dividir", rotulo: "Dividir", valor: `Sua parte ${formatarMoeda(sobraParaMim(valor ?? 0, paraPartes(linhasDiv)))} · ${linhasDiv.map((l) => l.nome.trim()).join(", ")}` }]
        : []),
    ]
    return (
      <RevisaoLancamento
        atual={compra ? { tipo: credito ? "Crédito na fatura" : ehParcelada ? "Compra parcelada (valor da parcela)" : "Compra no cartão", nome: descricao.trim(), valor: compra.dados.valor, entrada: credito } : null}
        linhas={linhas}
        lista={rascunhos.map((r) => ({ chave: r.chave, nome: r.resumo.nome, detalhe: `${r.resumo.detalhe} · ${r.cartao.nome}`, valor: r.resumo.valor, entrada: r.resumo.credito }))}
        salvando={salvando}
        onVoltar={() => setRevisando(false)}
        onEditar={(passo) => editarDaRevisao(passo, setRevisando)}
        onOutro={() => {
          flushSync(() => {
            adicionarALista()
            setRevisando(false)
          })
          descricaoRef.current?.focus()
        }}
        onSalvar={() => void salvarTudo()}
      />
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-1">
          Nova compra <BotaoFluxo modo="cartao" />
        </DialogTitle>
        <DialogDescription>Adicione várias à lista e salve todas no final</DialogDescription>
      </DialogHeader>

      {(cartoes.data?.length ?? 0) > 1 && (
        <div className="trilho -mx-6 px-6">
          <div className="flex w-max gap-1.5" role="radiogroup" aria-label="Cartão" data-passo="cartao" data-nome="Cartão">
            {cartoes.data!.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={c.id === cartao.id}
                onClick={() => setCartaoId(c.id)}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-sm transition-colors",
                  c.id === cartao.id ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/50",
                )}
              >
                <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-6" />
                {c.nome}
              </button>
            ))}
          </div>
        </div>
      )}

      <form
        className="grid min-w-0 grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          adicionarALista()
        }}
      >
        <div data-campo className="grid gap-2">
          <Label htmlFor="descricao">Descrição</Label>
          <Input
            id="descricao"
            data-passo="descricao"
            ref={descricaoRef}
            autoComplete="off"
            placeholder="Ex.: Mercado Extra"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
          <SugestoesDescricao
            texto={descricao}
            origem="cartao"
            onEscolher={(s) => {
              // O resto vem da última compra igual; já segue para o valor
              setDescricao(s.texto)
              document.getElementById("valor")?.focus()
            }}
          />
          <PistaDoUltimo auto={auto} descricao={descricao} modo="cartao" />
        </div>
        <div className="grid grid-cols-2 items-start gap-3">
          <div data-campo className="grid gap-2">
            <Label htmlFor="valor">
              {credito ? "Valor do crédito" : ehParcelada ? (modoValor === "total" ? "Valor total" : "Valor da parcela") : "Valor"}
            </Label>
            <MoneyInput
              id="valor"
              data-passo="valor"
              value={valor}
              onValueChange={(v) => {
                setValor(v)
                setAjustes({})
              }}
              placeholder="0,00"
              className={cn(credito && "text-emerald-400")}
            />
            {!valor && !credito && !ehParcelada && <ValorDoUltimo auto={auto} onUsar={setValor} />}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="data">Data da compra</Label>
            <Input
              id="data"
              data-passo="data"
              type="date"
              value={data}
              aria-invalid={!dataOk}
              onChange={(e) => setData(e.target.value)}
            />
          </div>
        </div>
        {!dataOk && <p className="-mt-2 text-xs text-destructive">Data incompleta ou inválida.</p>}
        {temColunaHora() && (
          <div className="grid gap-2">
            <Label htmlFor="hora">Hora</Label>
            <CampoHoraNovo id="hora" data-passo="hora" value={hora} onChange={setHora} data={data} />
          </div>
        )}

        <div className="grid gap-2">
          <Label htmlFor="apelido">Nome personalizado</Label>
          <Input
            id="apelido"
            data-passo="apelido"
            autoComplete="off"
            placeholder="Opcional: como quer ver na lista"
            value={apelido}
            onChange={(e) => setApelido(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <Label htmlFor="credito" className="flex items-center gap-2 font-normal">
            <MinusCircleIcon className="size-4 text-emerald-400" />
            <span>
              Valor negativo (crédito)
              <span className="block text-xs text-muted-foreground">Reembolso, cashback ou ajuste: diminui a fatura</span>
            </span>
          </Label>
          <Switch
            id="credito"
            checked={credito}
            onCheckedChange={(v) => {
              setCredito(v)
              if (v) setParcelada(false)
            }}
          />
        </div>

        {!parcelaAntiga && (
          <div className="grid gap-2 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="outra-data" className="font-normal">
                Processada em outra data
              </Label>
              <Switch id="outra-data" checked={outraData} onCheckedChange={setOutraData} />
            </div>
            {outraData && (
              <Input type="date" value={processamento} aria-invalid={!processamentoOk} onChange={(e) => setProcessamento(e.target.value)} />
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label>Categoria</Label>
            <CampoCategoria
              tipo={"despesa"}
              descricao={descricao}
              valor={categoriaId === SEM_CATEGORIA ? null : categoriaId}
              onChange={(v) => {
                setCategoriaId(v ?? SEM_CATEGORIA)
                escolheu("categoria_id")
              }}
            />
          </div>
          <div className="grid gap-2">
            <Label>De quem</Label>
            <ToggleGroup type="single" variant="outline" data-passo="entidade" data-nome="De quem" value={entidade} onValueChange={(v) => {
                if (!v) return
                setEntidade(v as Entidade)
                escolheu("entidade")
              }} className="w-full">
              <ToggleGroupItem value="pessoal" className="flex-1">
                Pessoal
              </ToggleGroupItem>
              <ToggleGroupItem value="empresa" className="flex-1">
                Empresa
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <div className="grid gap-2">
          <Label>Etiquetas</Label>
          <CampoEtiquetas valor={etiquetas} onChange={setEtiquetas} />
        </div>

        {podeOrcAqui && (
          <BlocoOrcamento valor={orc} onChange={setOrc} categoriaId={categoriaId === SEM_CATEGORIA ? null : categoriaId} total={minhaParteDoValor} semPartes={ehParcelada} />
        )}

        {podeDividirAqui && (
          <div data-passo="dividir" className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="compra-dividir" className="flex min-w-0 items-start gap-2 font-normal">
                <UsersIcon className="mt-0.5 size-4 shrink-0 text-sky-300" />
                <span className="min-w-0">
                  Dividir com outras pessoas
                  <span className="block text-[11px] text-muted-foreground">
                    Pagou a conta toda e os outros te mandam a parte deles (ex.: restaurante). Nos gastos fica só a sua parte.
                  </span>
                </span>
              </Label>
              <Switch id="compra-dividir" checked={dividir} onCheckedChange={setDividir} />
            </div>
            {dividir && (
              <EditorDivisao
                total={valor ?? 0}
                linhas={linhasDiv}
                onChange={setLinhasDiv}
                dataBase={data}
                contaPadrao={contas.data?.find((c) => c.id === cartao.conta_pagamento_id)?.id ?? null}
                descricao={descricao}
              />
            )}
          </div>
        )}

        {!ehParcelada && (
          <div data-passo="repetir">
            <CampoRecorrencia data={dataOk ? data : hojeISO()} valor={recorrencia} onChange={setRecorrencia} textoFuturos="Cada mês cai na fatura correspondente." />
          </div>
        )}

        {!credito && (
          <div data-passo="parcelas" className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="parcelada" className="font-normal">
                Compra parcelada
              </Label>
              <Switch
                id="parcelada"
                checked={parcelada}
                onCheckedChange={(v) => {
                  setParcelada(v)
                  setAjustes({})
                  if (v) setRecorrencia((r) => ({ ...r, ativo: false }))
                }}
              />
            </div>
            {parcelada && (
              <>
                <div className="grid gap-1.5">
                  <Label className="text-xs text-muted-foreground">O valor informado é</Label>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    value={modoValor}
                    onValueChange={(v) => {
                      if (!v) return
                      setModoValor(v as typeof modoValor)
                      setAjustes({})
                    }}
                    className="w-full"
                  >
                    <ToggleGroupItem value="parcela" className="flex-1">
                      De cada parcela
                    </ToggleGroupItem>
                    <ToggleGroupItem value="total" className="flex-1">
                      Da compra toda
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  Parcela
                  <Input
                    type="number"
                    min={1}
                    className="w-16 tabular-nums"
                    value={parcelaAtual}
                    onChange={(e) => {
                      setParcelaAtual(Number(e.target.value))
                      setAjustes({})
                    }}
                  />
                  de
                  <Input
                    type="number"
                    min={2}
                    max={72}
                    className="w-16 tabular-nums"
                    value={parcelaTotal}
                    onChange={(e) => {
                      setParcelaTotal(Number(e.target.value))
                      setAjustes({})
                    }}
                  />
                </div>
                {qtdSeguintes > 0 && parcelasValidas && (
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="seguintes" className="font-normal text-muted-foreground">
                      {qtdSeguintes === 1
                        ? `Lançar também a parcela ${parcelaTotal} na próxima fatura`
                        : `Lançar também as parcelas ${parcelaAtual + 1} a ${parcelaTotal} nas próximas faturas`}
                    </Label>
                    <Switch id="seguintes" checked={lancarSeguintes} onCheckedChange={setLancarSeguintes} />
                  </div>
                )}

                {valoresParcelas.length > 0 && (
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs text-muted-foreground">Valor de cada parcela (ajuste se a loja dividiu diferente)</Label>
                      {ajustado && (
                        <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setAjustes({})}>
                          <RotateCcwIcon /> Padrão
                        </Button>
                      )}
                    </div>
                    <ul className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1">
                      {valoresParcelas.map((v, i) => {
                        const n = i + 1
                        const lancada = n >= parcelaAtual && n <= ultima
                        return (
                          <li key={n} className={cn("grid gap-1", !lancada && "opacity-50")}>
                            <span className="text-[11px] text-muted-foreground">
                              {n}ª{!lancada && (n < parcelaAtual ? " · já cobrada" : " · não lança")}
                              {ajustes[n] != null && " · ajustada"}
                            </span>
                            <MoneyInput
                              aria-label={`Valor da parcela ${n}`}
                              value={v}
                              onValueChange={(nv) => setAjustes((a) => ({ ...a, [n]: nv }))}
                              className="h-8"
                            />
                          </li>
                        )
                      })}
                    </ul>
                    <p className={cn("text-xs", somaBate && parcelasPositivas ? "text-muted-foreground" : "text-destructive")}>
                      {!parcelasPositivas
                        ? "Toda parcela lançada precisa ter valor."
                        : modoValor === "total"
                          ? somaBate
                            ? `Soma das parcelas: ${formatarMoeda(somaParcelas)} = total da compra`
                            : `Soma das parcelas ${formatarMoeda(somaParcelas)} ≠ total ${formatarMoeda(valor)} (diferença ${formatarMoeda((valor ?? 0) - somaParcelas)})`
                          : `Total da compra: ${formatarMoeda(somaParcelas)}`}
                      {lancarSeguintes && qtdSeguintes > 0 && somaBate && ` · última em ${nomeMes(somarMeses(competenciaDestino, qtdSeguintes))}`}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <p className={cn("rounded-lg px-3 py-2 text-sm", credito ? "bg-emerald-500/10" : "bg-muted")}>
          {credito ? "Crédito entra" : ehParcelada ? `Parcela ${parcelaAtual} vai` : "Vai"} na fatura de{" "}
          <strong>{nomeCompetencia(competenciaDestino)}</strong>{" "}
          <span className="text-muted-foreground">(fecha {dataCurta(fechamento)})</span>
        </p>

        <Button type="submit" variant="secondary" disabled={!formValido}>
          <PlusIcon /> Adicionar à lista
        </Button>

        {rascunhos.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-1.5">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Na lista ({rascunhos.length})</p>
            <ul className="divide-y rounded-lg border">
              {rascunhos.map((r) => (
                <li key={r.chave} className="flex min-w-0 items-center gap-1.5 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{r.resumo.nome}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      {r.dados.recorrenteAte && <RepeatIcon className="size-3 text-violet-400" />}
                      {r.resumo.detalhe}
                      {rascunhos.some((x) => x.cartao.id !== r.cartao.id) && <span className="ml-1">· {r.cartao.nome}</span>}
                    </p>
                  </div>
                  <span className={cn("shrink-0 font-medium whitespace-nowrap tabular-nums", r.resumo.credito ? "text-emerald-400" : "text-rose-400")}>
                    {r.resumo.credito ? "− " : ""}
                    {formatarMoeda(r.resumo.valor)}
                  </span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Editar" onClick={() => editarRascunho(r)}>
                    <PencilIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remover"
                    onClick={() => setRascunhos((l) => l.filter((x) => x.chave !== r.chave))}
                  >
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onPedirParaFechar}>
            {aoFecharSemSalvar ? "Voltar (guarda)" : "Cancelar"}
          </Button>
          <Button
            type="button"
            data-concluir={comRevisao ? "Revisar" : "Salvar"}
            onClick={() => (comRevisao ? setRevisando(true) : void salvarTudo())}
            disabled={paraSalvar.length === 0 || salvando || (!formVazio && !formValido)}
          >
            {salvando ? "Salvando..." : comRevisao ? (paraSalvar.length > 1 ? `Revisar (${paraSalvar.length})` : "Revisar") : paraSalvar.length > 1 ? `Salvar todas (${paraSalvar.length})` : "Salvar"}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
