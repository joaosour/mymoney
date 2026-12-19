// Cadastro e edição de um aparelho do Brick (public.produtos), com fotos/documentos e devolução.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { CameraIcon, ChevronLeftIcon, ChevronRightIcon, FileTextIcon, Loader2Icon, StarIcon, Trash2Icon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { CampoTextoLongo } from "@/components/CampoTextoLongo"
import { FaixaTrava } from "@/components/FaixaTrava"
import { MoneyInput } from "@/components/MoneyInput"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { avisarFeito } from "@/lib/avisoAcao"
import { apagarRascunho, avisarRascunhoRecuperado, gravarRascunho, lerRascunho, perguntarAoSair } from "@/lib/rascunhoForm"
import { useRetomavel } from "@/lib/sessaoApp"
import { guardarArquivosRascunho, lerArquivosRascunho } from "@/lib/rascunhoArquivos"
import { abrirTransacaoDaVenda } from "@/components/VendaGlobal"
import { barrarSe } from "@/components/Pecas"
import { abrirAlbum } from "@/components/Album"
import { salvarPagamentos, useCarteira, valorNaCarteira, type LinhaPagamento, type MetodoPagamento } from "@/lib/api-carteira"
import { ligarProdutoAoItem, nomeDoItem, usePagamentosBrick, usePedidos, type Pedido, type PedidoItem } from "@/lib/api-pedidos"
import { useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { dataCurta, hojeISO } from "@/lib/datas"
import { nomeDe } from "@/lib/tipos"
import {
  CATEGORIAS_BRICK,
  STATUS_BRICK,
  atualizarProduto,
  criarProduto,
  enviarArquivo,
  moverNaLista,
  ordenarArquivos,
  excluirProduto,
  excluirProdutoCompleto,
  removerArquivo,
  useCustosInteiros,
  useInvalidarBrick,
  useInvalidarTudo,
  type ArquivoBrick,
  type CamposProduto,
  type ProdutoBrick,
  type ProdutoCompleto,
  type StatusBrick,
} from "@/lib/api-brick"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { EscolherTransacao } from "./EscolherTransacao"
import { BotaoLocalizacaoAtual, linkMapa } from "./BotaoLocalizacao"
import { PagamentoDividido, motivosDoPagamento } from "./PagamentoDividido"
import { CustosAdicionaisDialog } from "./CustosAdicionais"
import { registrarCustoInicial, semDetalhe, useCustosAdicionais } from "@/lib/api-custos-adicionais"

type Form = {
  produto: string
  categoria: string
  custo: number | null
  custo_adicional: number | null
  desc_adicional: string
  preco_venda: number | null
  dtcompra: string
  compra_transacao_id: string | null
  status: StatusBrick
  obsprod: string
  obsprod2: string
  dados_exdono: string
  vendedor_endereco: string
  devolvido_em: string
  devolucao_motivo: string
  troca_prevista: string
}

const vazio = (): Form => ({
  produto: "",
  categoria: "Celular",
  custo: null,
  custo_adicional: null,
  desc_adicional: "",
  preco_venda: null,
  dtcompra: hojeISO(),
  compra_transacao_id: null,
  status: "disponivel",
  obsprod: "",
  obsprod2: "",
  dados_exdono: "",
  vendedor_endereco: "",
  devolvido_em: hojeISO(),
  devolucao_motivo: "",
  troca_prevista: "",
})

/** Formulário em branco, já ligado à compra quando o cadastro começou por uma transação */
/** Cadastro já ligado a uma compra (rascunhos antigos ainda podem trazer) */
export type CompraParaCadastro = { transacaoId: string; data: string; nome: string; custoSugerido: number }

const inicialDe = (compra?: CompraParaCadastro | null): Form =>
  compra ? { ...vazio(), compra_transacao_id: compra.transacaoId, dtcompra: compra.data, custo: compra.custoSugerido || null } : vazio()

const doProduto = (p: ProdutoBrick): Form => ({
  produto: p.produto ?? "",
  categoria: p.categoria ?? "Celular",
  custo: p.custo,
  custo_adicional: p.custo_adicional,
  desc_adicional: p.desc_adicional ?? "",
  preco_venda: p.preco_venda,
  dtcompra: p.dtcompra?.slice(0, 10) ?? hojeISO(),
  compra_transacao_id: p.compra_transacao_id ?? null,
  status: (p.status as StatusBrick) ?? "disponivel",
  obsprod: p.obsprod ?? "",
  obsprod2: p.obsprod2 ?? "",
  dados_exdono: p.dados_exdono ?? "",
  vendedor_endereco: p.vendedor_endereco ?? "",
  devolvido_em: p.devolvido_em?.slice(0, 10) ?? hojeISO(),
  devolucao_motivo: p.devolucao_motivo ?? "",
  troca_prevista: p.troca_prevista?.slice(0, 10) ?? "",
})

/** O que o rascunho do cadastro/edição de produto guarda */
type RascunhoProduto = { form: Form; linhasPag: LinhaPagamento[]; venderAgora: boolean; lancarCompra: boolean }
const chaveRascunhoDe = (editar: ProdutoCompleto | null, compraInicial?: CompraParaCadastro | null) =>
  `produto:${editar?.id ?? (compraInicial ? `compra-${compraInicial.transacaoId}` : "novo")}`

export function ProdutoDialog({
  aberto,
  editar,
  statusInicial,
  compraInicial,
  travado,
  irParaSituacao,
  onFechar,
  onVenderAgora,
}: {
  aberto: boolean
  /** Abrir já destravado e rolado até a Situação (botão "Status" do cartão) */
  irParaSituacao?: boolean
  editar: ProdutoCompleto | null
  /** Abrir já com um status (ex.: "devolvido" pelo botão Devolver) */
  statusInicial?: StatusBrick
  /** Cadastrar já ligado a uma compra */
  compraInicial?: CompraParaCadastro | null
  /** Abrir só para consulta: os campos ficam travados até tocar na faixa do topo */
  travado?: boolean
  onFechar: () => void
  onVenderAgora: (p: ProdutoBrick) => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        {aberto && <FormProduto key={editar?.id ?? compraInicial?.transacaoId ?? "novo"} editar={editar} statusInicial={statusInicial} compraInicial={compraInicial} travado={travado && !irParaSituacao} irParaSituacao={irParaSituacao} onFechar={onFechar} onVenderAgora={onVenderAgora} />}
      </DialogContent>
    </Dialog>
  )
}

const r2 = (v: number) => Math.round(v * 100) / 100

/** Leva o cursor para o próximo campo do formulário (depois de aceitar uma sugestão) */
function irParaProximoCampo(id: string) {
  setTimeout(() => {
    const atual = document.getElementById(id)
    const caixa = atual?.closest("[role=dialog]")
    if (!atual || !caixa) return
    const campos = [...caixa.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([type=file]):not([disabled]), textarea:not([disabled])")].filter(
      (e) => e.offsetParent !== null,
    )
    const proximo = campos[campos.indexOf(atual) + 1]
    if (!proximo) return atual.blur()
    proximo.focus()
    if (proximo instanceof HTMLInputElement && proximo.type !== "date") proximo.select()
  }, 60)
}

/** Sugestão abaixo do campo: o valor que está no pedido; tocar preenche o campo */
function Sugestao({ valor, atual, texto, origem, onUsar }: { valor: number | null; atual: number | null; texto?: string; origem: string; onUsar: () => void }) {
  if (valor == null || !(valor > 0) || (atual != null && Math.abs(atual - valor) < 0.005)) return null
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onUsar}
      className="min-w-0 justify-self-start rounded-md border border-sky-500/30 bg-sky-500/5 px-2 py-1 text-left text-[11px] leading-tight text-sky-100 active:scale-95"
    >
      Usar <strong className="tabular-nums">{texto ?? formatarMoeda(valor)}</strong>
      <span className="block text-[10px] text-muted-foreground">{origem}</span>
    </button>
  )
}

function Secao({ titulo, id, children }: { titulo: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3">
      <p className="-mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{titulo}</p>
      {children}
    </section>
  )
}

function FormProduto({
  editar,
  statusInicial,
  compraInicial,
  travado,
  irParaSituacao,
  onFechar,
  onVenderAgora,
}: {
  irParaSituacao?: boolean
  editar: ProdutoCompleto | null
  statusInicial?: StatusBrick
  compraInicial?: CompraParaCadastro | null
  travado?: boolean
  onFechar: () => void
  onVenderAgora: (p: ProdutoBrick) => void
}) {
  const comTrava = !!travado && !!editar
  const [bloqueado, setBloqueado] = useState(comTrava)
  // Botão "Status": rola até a Situação e destaca por um instante
  useEffect(() => {
    if (!irParaSituacao) return
    const t = setTimeout(() => {
      const el = document.getElementById("bp-situacao")
      el?.scrollIntoView({ behavior: "smooth", block: "center" })
      el?.classList.add("ring-2", "ring-primary")
      setTimeout(() => el?.classList.remove("ring-2", "ring-primary"), 1600)
    }, 250)
    return () => clearTimeout(t)
  }, [irParaSituacao])
  const invalidar = useInvalidarBrick()
  const invalidarTudo = useInvalidarTudo()
  const carteira = useCarteira()
  const pagamentosSalvos = usePagamentosBrick()
  const [linhasPag, setLinhasPag] = useState<LinhaPagamento[]>(() => lerRascunho<RascunhoProduto>(chaveRascunhoDe(editar, compraInicial))?.linhasPag ?? [])
  const [carregouPag, setCarregouPag] = useState(() => !!lerRascunho<RascunhoProduto>(chaveRascunhoDe(editar, compraInicial)))
  // Edição: traz como a compra foi paga (uma vez)
  if (editar && !carregouPag && pagamentosSalvos.data) {
    setCarregouPag(true)
    setLinhasPag(pagamentosSalvos.data.filter((p) => p.produto_id === editar.id && p.tipo === "compra" && p.metodo).map((p) => ({ metodo: p.metodo as MetodoPagamento, valor: p.valor })))
  }
  const transacoes = useTransacoesEmpresa()
  const pedidos = usePedidos()
  const custosInteiros = useCustosInteiros()
  // Cadastro novo: item de pedido escolhido (ainda sem aparelho ligado)
  const [itemEscolhido, setItemEscolhido] = useState<number | null>(null)
  const inicial = editar ? { ...doProduto(editar), ...(statusInicial ? { status: statusInicial } : {}) } : inicialDe(compraInicial)
  // Rascunho guardado ao sair ("Salvar rascunho"): volta preenchido (as fotos ainda não enviadas não ficam)
  const chaveRascunho = chaveRascunhoDe(editar, compraInicial)
  const [salvo] = useState(() => lerRascunho<RascunhoProduto>(chaveRascunho))
  const [form, setForm] = useState<Form>(() => (salvo ? { ...inicial, ...salvo.form } : inicial))
  const [original] = useState(JSON.stringify(editar ? doProduto(editar) : inicialDe(compraInicial)))
  const [arquivos, setArquivos] = useState<ArquivoBrick[]>(editar?.arquivos ?? [])
  const [pendentes, setPendentes] = useState<File[]>([])
  const [enviando, setEnviando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [venderAgora, setVenderAgora] = useState(salvo?.venderAgora ?? false)
  // Lançar a compra no extrato ao salvar (abre a transação da compra já preenchida)
  // (no cadastro já vem ligado; na edição fica desligado até você ligar)
  const [lancarCompra, setLancarCompra] = useState(salvo?.lancarCompra ?? !editar)
  // Editando: o custo adicional vem do histórico (lançado pela janela de custos, que já grava)
  const historicoCustos = useCustosAdicionais()
  const custosDoProduto = editar ? (historicoCustos.data?.get(editar.id) ?? []) : []
  const comHistorico = !!editar && historicoCustos.data != null
  const [vendoCustos, setVendoCustos] = useState(false)
  // O que a janela de custos já gravou (o custo total e o lucro no banco já contam isso)
  const [jaGravado, setJaGravado] = useState(0)
  // Fotos escolhidas no cadastro (enviadas só ao salvar): guardadas neste aparelho com o rascunho,
  // voltam se o app fechar sozinho ou recarregar
  const [carregouPendentes, setCarregouPendentes] = useState(!!editar)
  useEffect(() => {
    if (editar) return
    let valendo = true
    void lerArquivosRascunho(chaveRascunho).then((fs) => {
      if (!valendo) return
      if (fs.length) {
        setPendentes(fs)
        toast("Fotos recuperadas", { id: "fotos-recuperadas", description: `${fs.length} arquivo(s) escolhido(s) antes voltaram ao cadastro.` })
      }
      setCarregouPendentes(true)
    })
    return () => {
      valendo = false
    }
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!editar && carregouPendentes) void guardarArquivosRascunho(chaveRascunho, pendentes)
  }, [pendentes, carregouPendentes, editar, chaveRascunho])
  const previasPendentes = useMemo(() => pendentes.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : null)), [pendentes])
  useEffect(() => () => previasPendentes.forEach((u) => u && URL.revokeObjectURL(u)), [previasPendentes])
  // App fechado com o cadastro aberto: reabre preenchido (as fotos escolhidas voltam pelo IndexedDB)
  useRetomavel(
    true,
    () => ({ tipo: "produto", chave: chaveRascunho, args: { editar, statusInicial, compraInicial, travado: bloqueado } }),
    (): RascunhoProduto => ({ form, linhasPag, venderAgora, lancarCompra }),
  )
  useEffect(() => {
    if (salvo)
      avisarRascunhoRecuperado(() => {
        apagarRascunho(chaveRascunho)
        setForm(inicial)
        setLinhasPag([])
        setVenderAgora(false)
        setPendentes([])
      })
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [escolhendoCompra, setEscolhendoCompra] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const compra = form.compra_transacao_id ? transacoes.data?.find((t) => t.id === form.compra_transacao_id) : undefined

  const custoTotal = r2((form.custo ?? 0) + (form.custo_adicional ?? 0))
  // O que sai da conta (vai para o extrato): sem pagamento detalhado, o custo todo; com ele, tudo
  // menos o dinheiro (sai da carteira) e o cartão (vai para a fatura)
  const foraDaConta = r2(linhasPag.filter((l) => l.metodo !== "pix" && l.valor > 0).reduce((a, l) => a + l.valor, 0))
  const valorNoExtrato = Math.max(0, r2(custoTotal - foraDaConta))
  const comCompraNoExtrato = lancarCompra && !form.compra_transacao_id && valorNoExtrato > 0
  // Pedido de fornecedor deste aparelho: na edição, o item ligado a ele; no cadastro, o item escolhido
  const itensLivres: { pedido: Pedido; item: PedidoItem }[] = editar
    ? []
    : (pedidos.data ?? []).filter((p) => p.status !== "cancelado").flatMap((p) => p.itens.filter((i) => !i.produto_id && !i.devolvido_em).map((item) => ({ pedido: p, item })))
  const doPedido = (() => {
    for (const pedido of pedidos.data ?? []) {
      const item = pedido.itens.find((i) => (editar ? i.produto_id === editar.id : i.id === itemEscolhido && !i.produto_id))
      if (item) return { pedido, item }
    }
    return null
  })()
  const origem = doPedido ? `do pedido #${doPedido.pedido.id}${doPedido.pedido.fornecedor_nome ? ` · ${doPedido.pedido.fornecedor_nome}` : ""}` : ""
  const extraDoPedido = doPedido ? r2(doPedido.item.frete_diluido + doPedido.item.juros_diluido) : 0
  const sujo = JSON.stringify(form) !== original || pendentes.length > 0 || linhasPag.length > 0
  const vendido = editar?.status === "vendido"
  const devolvido = form.status === "devolvido"
  const emTroca = form.status === "em_troca"
  const saiu = devolvido || emTroca
  const jaEmDinheiro = editar ? valorNaCarteira(carteira.data?.movs ?? [], { produtoId: editar.id }, "compra") : 0
  const limiteDinheiro = (carteira.data?.saldo ?? 0) + jaEmDinheiro
  const motivosSalvar = [
    !form.produto.trim() && "informe o nome do produto",
    !form.categoria && "escolha a categoria",
    !(form.custo != null && form.custo >= 0) && "informe o custo",
    form.preco_venda == null && "informe o preço previsto",
    !form.dtcompra && "informe a data da compra",
    saiu && !form.devolvido_em && "informe a data da devolução/troca",
    saiu && !form.devolucao_motivo.trim() && "informe o motivo da devolução/troca",
    ...motivosDoPagamento(linhasPag, custoTotal, limiteDinheiro),
  ]

  const campos = (): CamposProduto => ({
    produto: form.produto.trim(),
    categoria: form.categoria,
    custo: form.custo ?? 0,
    custo_adicional: form.custo_adicional ?? 0,
    // Com histórico de custos, a descrição é o resumo dele (gravado pela janela de custos)
    ...(comHistorico && custosDoProduto.length ? {} : { desc_adicional: form.desc_adicional.trim() || null }),
    custo_total: custoTotal,
    // Vendido: o lucro acompanha a correção do custo (só a diferença, para não desfazer a conta de uma venda com troca)
    ...(vendido && editar?.preco_venda_final != null && Math.abs(custoTotal - ((editar.custo_total ?? 0) + jaGravado)) > 0.004
      ? { lucro: r2((editar.lucro ?? editar.preco_venda_final - (editar.custo_total ?? 0)) - jaGravado - (custoTotal - ((editar.custo_total ?? 0) + jaGravado))) }
      : {}),
    preco_venda: form.preco_venda ?? 0,
    dtcompra: form.dtcompra,
    compra_transacao_id: form.compra_transacao_id,
    // Vendido só muda pela tela de venda
    ...(vendido ? {} : { status: form.status }),
    obsprod: form.obsprod.trim() || null,
    obsprod2: form.obsprod2.trim() || null,
    dados_exdono: form.dados_exdono.trim() || null,
    vendedor_endereco: form.vendedor_endereco.trim(),
    devolvido_em: saiu ? form.devolvido_em : null,
    devolucao_motivo: saiu ? form.devolucao_motivo.trim() : null,
    troca_prevista: emTroca && form.troca_prevista ? form.troca_prevista : null,
  })

  /** Pagamento dividido da compra: o dinheiro sai da carteira (sem deixar negativo) */
  async function salvarPagamentoDaCompra(id: number) {
    if (!linhasPag.length) return
    await salvarPagamentos({ produtoId: id }, "compra", linhasPag, form.dtcompra, `Compra: ${form.produto.trim()}`)
  }

  async function enviarPendentes(id: number) {
    const falhas: string[] = []
    for (const f of pendentes) {
      try {
        await enviarArquivo(id, f)
      } catch (e) {
        falhas.push((e as Error).message)
      }
    }
    setPendentes([])
    if (falhas.length) toast.error(`${falhas.length} arquivo(s) não foram enviados`, { description: falhas.join(" · ") })
  }

  async function salvar(depois: "fechar" | "limpar") {
    setSalvando(true)
    try {
      if (editar) {
        const antes = { ...editar }
        await atualizarProduto(editar.id, campos())
        try {
          await salvarPagamentoDaCompra(editar.id)
        } catch (e) {
          const { id: _i, arquivos: _a, adicionais: _d, ...volta } = antes
          void _i
          void _a
          void _d
          await atualizarProduto(antes.id, volta)
          throw e
        }
        await enviarPendentes(editar.id)
        await invalidar()
        const lancarAgora = comCompraNoExtrato
        avisarFeito({
          mensagem: devolvido && editar.status !== "devolvido" ? "Marcado como devolvido" : "Produto atualizado",
          linhas: [form.produto.trim()],
          descricaoSaldo: form.produto,
          desfazer: async () => {
            const { id: _i, arquivos: _a, adicionais: _d, ...volta } = antes
            void _i
            void _a
            void _d
            await atualizarProduto(antes.id, volta)
          },
        })
        onFechar()
        // Lançar a compra também na edição: abre a transação da compra já preenchida
        if (lancarAgora) abrirTransacaoDaVenda({ produto: { ...editar, ...campos() }, valor: valorNoExtrato, data: form.dtcompra, tipo: "compra" })
      } else {
        const novo = await criarProduto(campos())
        try {
          // O custo adicional do cadastro vira o 1º lançamento do histórico (frete/juros do pedido ou outro)
          await registrarCustoInicial(novo.id, form.custo_adicional ?? 0, form.dtcompra, form.desc_adicional || null, doPedido && /frete|juros/i.test(form.desc_adicional) ? "frete" : "outro")
          await salvarPagamentoDaCompra(novo.id)
          if (doPedido) await ligarProdutoAoItem(doPedido.item.id, novo.id)
        } catch (e) {
          await excluirProduto(novo.id)
          throw e
        }
        setItemEscolhido(null)
        await enviarPendentes(novo.id)
        await invalidar()
        apagarRascunho(chaveRascunho)
        avisarFeito({
          mensagem: "Produto cadastrado",
          linhas: [`${novo.produto} · custo ${formatarMoeda(custoTotal)}`],
          descricaoSaldo: form.produto,
          desfazer: () => excluirProduto(novo.id),
        })
        // Lançar a compra: abre a transação da compra (já preenchida) e, se marcou Vendido, a venda depois
        const comCompra = comCompraNoExtrato
        if (comCompra) {
          // "Salvar e limpar": o formulário continua aberto (limpo) por baixo da transação
          if (depois === "limpar" && !venderAgora) {
            setForm(inicialDe(compraInicial))
            setArquivos([])
          } else onFechar()
          abrirTransacaoDaVenda(
            { produto: novo, valor: valorNoExtrato, data: form.dtcompra, tipo: "compra" },
            venderAgora ? () => onVenderAgora(novo) : undefined,
          )
        } else if (venderAgora) {
          onFechar()
          onVenderAgora(novo)
        } else if (depois === "limpar") {
          setForm(inicialDe(compraInicial))
          setArquivos([])
        } else onFechar()
      }
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  async function excluir() {
    if (!editar) return
    const jaVendido = editar.status === "vendido"
    const ok = await perguntar({
      titulo: jaVendido ? "Excluir um aparelho já vendido?" : "Excluir este aparelho?",
      descricao: jaVendido
        ? `“${editar.produto}” foi vendido. Excluir apaga também a venda, os adicionais lançados (voltam ao estoque), o dinheiro da carteira e as fotos. Isso não tem volta. As transações do extrato não são tocadas.`
        : `“${editar.produto}” sai do estoque com as fotos e documentos. As transações do extrato não são tocadas.`,
      sim: "Excluir",
      nao: "Cancelar",
      destaque: "nao",
      espera: jaVendido ? 5 : 0,
    })
    if (!ok) return
    setSalvando(true)
    try {
      await excluirProdutoCompleto(editar)
      await invalidarTudo()
      toast.success("Aparelho excluído", { description: editar.produto ?? undefined })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível excluir", { description: /negativ/i.test((e as Error).message) ? "Tirar o dinheiro dessa venda deixaria a carteira negativa." : (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  async function sair() {
    if (sujo) {
      const r = await perguntarAoSair()
      if (r === "continuar") return
      if (r === "rascunho") gravarRascunho<RascunhoProduto>(chaveRascunho, { form, linhasPag, venderAgora, lancarCompra })
      else apagarRascunho(chaveRascunho)
    }
    onFechar()
  }

  async function adicionarArquivos(lista: FileList | null) {
    if (!lista?.length) return
    const files = [...lista]
    if (!editar) {
      setPendentes((p) => [...p, ...files])
      return
    }
    setEnviando(true)
    const falhas: string[] = []
    for (const f of files) {
      try {
        const a = await enviarArquivo(editar.id, f)
        setArquivos((l) => [...l, a])
      } catch (e) {
        falhas.push((e as Error).message)
      }
    }
    setEnviando(false)
    await invalidar()
    if (falhas.length) toast.error(`${falhas.length} arquivo(s) não foram enviados`, { description: falhas.join(" · ") })
    else toast.success(files.length > 1 ? `${files.length} arquivos enviados` : "Arquivo enviado")
  }

  /** Reordena as fotos já enviadas (a primeira foto é a capa): grava na hora */
  async function mover(de: number, para: number) {
    const nova = moverNaLista(arquivos, de, para)
    if (nova === arquivos) return
    const antes = arquivos
    setArquivos(nova)
    try {
      await ordenarArquivos(nova)
      await invalidar()
    } catch (e) {
      setArquivos(antes)
      toast.error("Não foi possível mudar a ordem", { description: (e as Error).message })
    }
  }
  const capaId = arquivos.find((a) => a.ehImagem)?.id
  const capaPendente = pendentes.findIndex((f) => f.type.startsWith("image/"))

  async function remover(a: ArquivoBrick) {
    if (!(await perguntar({ titulo: "Remover este arquivo?", descricao: "A foto ou documento sai do produto e do armazenamento.", sim: "Remover", nao: "Cancelar" }))) return
    try {
      await removerArquivo(a)
      setArquivos((l) => l.filter((x) => x.id !== a.id))
      await invalidar()
      toast.success("Arquivo removido")
    } catch (e) {
      toast.error("Não foi possível remover", { description: (e as Error).message })
    }
  }

  // Cadastro novo: "Vendido" é uma opção também; ao salvar, abre a venda deste produto (que pergunta
  // se lança a transação no extrato) — o produto só vira vendido quando a venda é registrada.
  const statusOpcoes = (Object.keys(STATUS_BRICK) as StatusBrick[]).filter((s) => s !== "vendido" || !editar)

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editar ? "Editar produto" : "Cadastrar produto"}</DialogTitle>
        <DialogDescription>{editar ? `#${editar.id}` : "Aparelho comprado que entra no estoque."}</DialogDescription>
      </DialogHeader>
      {comTrava && <FaixaTrava travado={bloqueado} onMudar={setBloqueado} />}
      {/* fieldset desabilitado trava todos os campos de uma vez */}
      <fieldset disabled={bloqueado} className="grid min-w-0 gap-4">
        <Secao titulo="Produto">
          <div className="grid gap-1.5">
            <Label htmlFor="bp-produto">Produto *</Label>
            <Input id="bp-produto" value={form.produto} onChange={(e) => set("produto", e.target.value)} placeholder="Ex.: iPhone 13 128GB Azul" />
            {doPedido && !editar && !form.produto.trim() && (
              <Sugestao
                valor={1}
                atual={null}
                texto={nomeDoItem(doPedido.item)}
                origem={origem}
                onUsar={() => {
                  set("produto", nomeDoItem(doPedido.item))
                  irParaProximoCampo("bp-produto")
                }}
              />
            )}
          </div>
          {itensLivres.length > 0 && (
            <div className="grid gap-1.5">
              <p className="text-[11px] text-muted-foreground">Veio de um pedido de fornecedor? Escolha o item para puxar os valores e ligar o aparelho ao pedido.</p>
              <div className="flex flex-wrap gap-1">
                {itensLivres.map(({ pedido, item }) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={itemEscolhido === item.id}
                    onClick={() => setItemEscolhido(itemEscolhido === item.id ? null : item.id)}
                    className={cn(
                      "rounded-lg border border-dashed px-2 py-1 text-left text-[11px] text-muted-foreground",
                      itemEscolhido === item.id && "border-solid border-sky-500/50 bg-sky-500/10 text-sky-100",
                    )}
                  >
                    #{pedido.id} · {nomeDoItem(item)} · {formatarMoeda(item.custo_bruto)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {CATEGORIAS_BRICK.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set("categoria", c)}
                className={cn(
                  "rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                  form.categoria === c && "border-solid border-primary bg-primary text-primary-foreground",
                )}
              >
                {c === "Acessorio" ? "Acessório" : c}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 items-start gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bp-data">Data da compra *</Label>
              <Input id="bp-data" type="date" value={form.dtcompra} onChange={(e) => set("dtcompra", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-preco">Preço previsto *</Label>
              <MoneyInput id="bp-preco" value={form.preco_venda} onValueChange={(v) => set("preco_venda", v)} />
              {doPedido && (
                <Sugestao
                  valor={doPedido.item.preco_venda_previsto}
                  atual={form.preco_venda}
                  origem={origem}
                  onUsar={() => {
                    set("preco_venda", r2(doPedido.item.preco_venda_previsto))
                    irParaProximoCampo("bp-preco")
                  }}
                />
              )}
            </div>
          </div>
        </Secao>

        <Secao titulo="Transação da compra">
          {doPedido && (
            <div className="grid gap-1 rounded-lg border border-sky-500/30 bg-sky-500/5 p-2.5 text-xs tabular-nums">
              <p className="text-[10px] font-semibold tracking-wide text-sky-200 uppercase">Valores {origem}</p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">
                  Na compra: aparelho {formatarMoeda(doPedido.item.custo_bruto)} + juros {formatarMoeda(doPedido.item.juros_diluido)}
                </span>
                <strong className="shrink-0">{formatarMoeda(r2(doPedido.item.custo_bruto + doPedido.item.juros_diluido))}</strong>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Custo total: + frete diluído {formatarMoeda(doPedido.item.frete_diluido)}</span>
                <span className="shrink-0 font-medium">{formatarMoeda(doPedido.item.custo_final)}</span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                Para ligar à transação do cartão, vale o valor <strong className="text-foreground">na compra</strong> (sem o frete, que é pago em outra transação).
              </p>
            </div>
          )}
          {form.compra_transacao_id ? (
            <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-background/50 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{compra ? nomeDe(compra) : "Transação ligada"}</span>
                {compra && (
                  <span className="block text-xs text-muted-foreground">
                    {dataCurta(compra.data)} · {formatarMoeda(compra.valor)}
                    {compra.parcela_total ? ` · parcela ${compra.parcela_numero}/${compra.parcela_total}` : ""}
                  </span>
                )}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => setEscolhendoCompra(true)}>
                Trocar
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => set("compra_transacao_id", null)}>
                Remover
              </Button>
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setEscolhendoCompra(true)}>
                Ligar a uma transação (extrato ou cartão)
              </Button>
              <p className="text-[11px] text-muted-foreground">Opcional. Vários aparelhos podem ser da mesma transação.</p>
              <label className="mt-1 flex items-center justify-between gap-3 rounded-lg border p-2.5 text-sm">
                <span className="min-w-0">
                  Lançar a compra no extrato
                  <span className="block text-xs text-muted-foreground">
                    {custoTotal > 0 && valorNoExtrato === 0
                      ? "Pago todo em dinheiro (carteira) ou cartão: nada sai da conta."
                      : `Ao salvar, abre a transação da compra já preenchida (conta, ${valorNoExtrato > 0 ? formatarMoeda(valorNoExtrato) : "valor"}, data) e liga ao aparelho.${foraDaConta > 0 ? " O que foi em dinheiro ou cartão fica de fora." : ""}`}
                  </span>
                </span>
                <Switch checked={lancarCompra && !(custoTotal > 0 && valorNoExtrato === 0)} disabled={custoTotal > 0 && valorNoExtrato === 0} onCheckedChange={setLancarCompra} />
              </label>
            </div>
          )}
        </Secao>

        <Secao titulo="Custos">
          <div className="grid grid-cols-2 items-start gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bp-custo">Custo *</Label>
              <MoneyInput id="bp-custo" value={form.custo} onValueChange={(v) => set("custo", v)} />
              {doPedido && (
                <Sugestao
                  valor={doPedido.item.custo_bruto}
                  atual={form.custo}
                  origem={origem}
                  onUsar={() => {
                    set("custo", r2(doPedido.item.custo_bruto))
                    irParaProximoCampo("bp-custo")
                  }}
                />
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-adic">Custo adicional</Label>
              {comHistorico ? (
                <Button id="bp-adic" type="button" variant="outline" className="min-w-0 justify-between gap-1 px-2.5 tabular-nums" onClick={() => setVendoCustos(true)}>
                  <span className="truncate">{formatarMoeda(form.custo_adicional ?? 0)}</span>
                  <span className="shrink-0 text-[11px] font-normal text-muted-foreground">{custosDoProduto.length ? `${custosDoProduto.length}×` : "ver"} ›</span>
                </Button>
              ) : (
                <MoneyInput id="bp-adic" value={form.custo_adicional} onValueChange={(v) => set("custo_adicional", v)} />
              )}
              {doPedido && (
                <Sugestao
                  valor={extraDoPedido}
                  atual={form.custo_adicional}
                  origem={`frete + juros ${origem}`}
                  onUsar={() => {
                    setForm((f) => ({ ...f, custo_adicional: extraDoPedido, desc_adicional: f.desc_adicional.trim() || `Frete e juros do pedido #${doPedido.pedido.id}` }))
                    irParaProximoCampo("bp-adic")
                  }}
                />
              )}
            </div>
          </div>
          {comHistorico && editar && (
            <CustosAdicionaisDialog
              produto={vendoCustos ? { ...editar, custo_adicional: form.custo_adicional, desc_adicional: form.desc_adicional || null } : null}
              onFechar={() => setVendoCustos(false)}
              onMudou={(v) => {
                setJaGravado((g) => g + (v - (form.custo_adicional ?? 0)))
                setForm((f) => ({ ...f, custo_adicional: v }))
              }}
            />
          )}
          {comHistorico && editar && (form.custo_adicional ?? 0) > 0 && semDetalhe({ custo_adicional: form.custo_adicional }, custosDoProduto) <= 0.004 ? null : (form.custo_adicional ?? 0) > 0 && (
            <Input value={form.desc_adicional} onChange={(e) => set("desc_adicional", e.target.value)} placeholder="Descrição do custo adicional (ex.: troca de tela)" />
          )}
          <p className="text-xs text-muted-foreground">
            Custo total: <strong className="text-foreground tabular-nums">{formatarMoeda(custoTotal)}</strong>
            {form.preco_venda != null && <> · lucro previsto {formatarMoeda((form.preco_venda ?? 0) - custoTotal)}</>}
            {custosInteiros && (
              <span className="block text-[11px] text-amber-400">
                O banco ainda guarda o custo em reais inteiros: os centavos serão arredondados até rodar a migração 20261206000100 no Supabase.
              </span>
            )}
          </p>
        </Secao>

        <Secao titulo="Situação" id="bp-situacao">
          {vendido ? (
            <p className="text-xs text-muted-foreground">Vendido: para mudar, use “Editar venda” ou “Desfazer venda” no histórico.</p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {statusOpcoes.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === "vendido" ? venderAgora : !venderAgora && form.status === s}
                  onClick={() => {
                    if (s === "vendido") {
                      setVenderAgora(true)
                      set("status", "disponivel")
                    } else {
                      setVenderAgora(false)
                      set("status", s)
                    }
                  }}
                  className={cn(
                    "rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                    (s === "vendido" ? venderAgora : !venderAgora && form.status === s) && "border-solid border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {STATUS_BRICK[s].rotulo}
                </button>
              ))}
            </div>
          )}
          {venderAgora && (
            <p className="text-xs text-muted-foreground">
              Ao salvar, abre a venda deste produto. Depois de registrar a venda, o app pergunta se quer lançar a transação no extrato.
            </p>
          )}
          {saiu && (
            <div className={cn("grid gap-2 rounded-lg border p-2.5", emTroca ? "border-amber-400/40 bg-amber-400/5" : "border-red-500/40 bg-red-600/5")}>
              <p className={cn("text-xs", emTroca ? "text-amber-200" : "text-red-200")}>
                {emTroca ? "Em troca: devolvido ao fornecedor, que vai mandar outro. A compra continua a pagar até o novo chegar." : "Devolvido ao antigo dono/fornecedor: fica no histórico com o custo, mas sai do estoque."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="bp-dev-data">Data da devolução *</Label>
                  <Input id="bp-dev-data" type="date" value={form.devolvido_em} onChange={(e) => set("devolvido_em", e.target.value)} />
                </div>
                {emTroca && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="bp-troca-prev">Chega em (previsto)</Label>
                    <Input id="bp-troca-prev" type="date" value={form.troca_prevista} onChange={(e) => set("troca_prevista", e.target.value)} />
                  </div>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="bp-dev-motivo">Motivo *</Label>
                <Input id="bp-dev-motivo" value={form.devolucao_motivo} onChange={(e) => set("devolucao_motivo", e.target.value)} placeholder="Ex.: defeito na câmera" />
              </div>
            </div>
          )}
        </Secao>

        <Secao titulo="Identificação">
          <div className="grid gap-1.5">
            <Label htmlFor="bp-obs">Observações (IMEI, bateria, condições)</Label>
            <CampoTextoLongo id="bp-obs" value={form.obsprod} onChange={(e) => set("obsprod", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-serial">Serial</Label>
            <Input id="bp-serial" value={form.obsprod2} onChange={(e) => set("obsprod2", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-exdono">Dados do ex-dono</Label>
            <CampoTextoLongo id="bp-exdono" value={form.dados_exdono} onChange={(e) => set("dados_exdono", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-end">Local / endereço do vendedor</Label>
            <div className="flex gap-1.5">
              <Input id="bp-end" value={form.vendedor_endereco} onChange={(e) => set("vendedor_endereco", e.target.value)} placeholder="Endereço ou latitude, longitude" />
              <BotaoLocalizacaoAtual onLocal={(c) => set("vendedor_endereco", c)} />
              {form.vendedor_endereco.trim() && (
                <Button asChild variant="outline" size="sm" className="h-9 shrink-0">
                  <a href={linkMapa(form.vendedor_endereco)} target="_blank" rel="noreferrer">
                    Mapa
                  </a>
                </Button>
              )}
            </div>
          </div>
        </Secao>

        <Secao titulo="Pagamento da compra">
          <PagamentoDividido
            total={custoTotal}
            linhas={linhasPag}
            onChange={setLinhasPag}
            limiteDinheiro={limiteDinheiro}
            rotulo="Se pagou parte em dinheiro (da carteira), Pix ou cartão, detalhe o valor de cada. O dinheiro sai da carteira e ela nunca fica negativa."
          />
        </Secao>

        <Secao titulo="Fotos e documentos">
          {(arquivos.length > 0 || pendentes.length > 0) && (
            <div className="grid grid-cols-4 gap-1.5">
              {arquivos.map((a, k) => (
                <div key={a.id} className={cn("relative aspect-square overflow-hidden rounded-md bg-muted", a.id === capaId && "ring-2 ring-amber-400")}>
                  {/* div em vez de botão: continua abrindo com o formulário travado */}
                  <div role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.click()} aria-label="Abrir no álbum" onClick={() => abrirAlbum(arquivos, k, form.produto || "Fotos e documentos")} className="cursor-pointer flex size-full items-center justify-center text-muted-foreground">
                    {a.ehImagem ? <img src={a.url} alt="" loading="lazy" className="size-full object-cover" /> : <FileTextIcon className="size-6" />}
                  </div>
                  <button type="button" aria-label="Remover arquivo" onClick={() => void remover(a)} className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white">
                    <Trash2Icon className="size-3.5" />
                  </button>
                  {a.id === capaId && <span className="absolute top-1 left-1 rounded bg-amber-400 px-1 text-[9px] font-semibold text-black">CAPA</span>}
                  <ControlesOrdem
                    capa={a.id === capaId}
                    podeCapa={a.ehImagem}
                    primeiro={k === 0}
                    ultimo={k === arquivos.length - 1}
                    onCapa={() => void mover(k, 0)}
                    onMover={(d) => void mover(k, k + d)}
                  />
                </div>
              ))}
              {pendentes.map((f, i) => (
                <div key={`${f.name}-${i}`} className={cn("relative aspect-square overflow-hidden rounded-md border border-dashed bg-muted", i === capaPendente && "ring-2 ring-amber-400")}>
                  {previasPendentes[i] ? (
                    <img src={previasPendentes[i]!} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center p-1 text-center text-[10px] break-all text-muted-foreground">{f.name}</div>
                  )}
                  <button type="button" aria-label="Tirar arquivo" onClick={() => setPendentes((l) => l.filter((_, j) => j !== i))} className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white">
                    <XIcon className="size-3.5" />
                  </button>
                  {i === capaPendente && <span className="absolute top-1 left-1 rounded bg-amber-400 px-1 text-[9px] font-semibold text-black">CAPA</span>}
                  <ControlesOrdem
                    capa={i === capaPendente}
                    podeCapa={f.type.startsWith("image/")}
                    primeiro={i === 0}
                    ultimo={i === pendentes.length - 1}
                    onCapa={() => setPendentes((l) => moverNaLista(l, i, 0))}
                    onMover={(d) => setPendentes((l) => moverNaLista(l, i, i + d))}
                  />
                </div>
              ))}
            </div>
          )}
          <input ref={entrada} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => void adicionarArquivos(e.target.files).finally(() => (e.target.value = ""))} />
          <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={enviando} onClick={() => entrada.current?.click()}>
            {enviando ? <Loader2Icon className="animate-spin" /> : <CameraIcon />} {enviando ? "Enviando..." : "Adicionar fotos ou PDF"}
          </Button>
          {(arquivos.length > 1 || pendentes.length > 1) && (
            <p className="text-[11px] text-muted-foreground">A primeira foto é a capa: toque na ★ para escolher outra, ou use ‹ › para mudar a ordem.</p>
          )}
          {!editar && pendentes.length > 0 && <p className="text-[11px] text-muted-foreground">Os arquivos são enviados ao salvar (ficam guardados neste aparelho até lá).</p>}
        </Secao>

        {!editar && (
          <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
            <span>
              Registrar venda agora
              <span className="block text-xs text-muted-foreground">Depois de salvar, abre a tela de venda deste produto.</span>
            </span>
            <Switch
              checked={venderAgora}
              onCheckedChange={(v) => {
                setVenderAgora(v)
                if (v) set("status", "disponivel")
              }}
            />
          </label>
        )}
      </fieldset>
      <DialogFooter className={cn("flex-wrap", bloqueado && "hidden")}>
        {editar && (
          <Button variant="ghost" className="mr-auto text-destructive" disabled={salvando} onClick={() => void excluir()}>
            <Trash2Icon /> Excluir
          </Button>
        )}
        <Button variant="outline" onClick={() => void sair()}>
          Cancelar
        </Button>
        {!editar && (
          <Button variant="ghost" onClick={() => setForm(inicialDe(compraInicial))} disabled={!sujo}>
            Limpar
          </Button>
        )}
        {!editar && !venderAgora && (
          <Button variant="outline" disabled={salvando} onClickCapture={barrarSe(motivosSalvar)} onClick={() => void salvar("limpar")}>
            Salvar e limpar
          </Button>
        )}
        <Button disabled={salvando} onClickCapture={barrarSe(motivosSalvar)} onClick={() => void salvar("fechar")}>
          {salvando ? "Salvando..." : venderAgora ? "Salvar e vender" : "Salvar"}
        </Button>
      </DialogFooter>
      {bloqueado && (
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Fechar
          </Button>
        </DialogFooter>
      )}
      <EscolherTransacao
        aberto={escolhendoCompra}
        titulo="Transação da compra"
        descricao="Escolha a compra (Pix, cartão, parcelada) em que este aparelho foi comprado."
        sentido="saida"
        onFechar={() => setEscolhendoCompra(false)}
        onEscolher={(c) => {
          setEscolhendoCompra(false)
          setForm((f) => ({
            ...f,
            compra_transacao_id: c.principal.id,
            ...(editar ? {} : { dtcompra: c.principal.data, custo: f.custo ?? r2(c.total) }),
          }))
        }}
      />
    </>
  )
}

/** ★ (vira capa) e ‹ › (muda a ordem) na miniatura da foto */
function ControlesOrdem({
  capa,
  podeCapa,
  primeiro,
  ultimo,
  onCapa,
  onMover,
}: {
  capa: boolean
  podeCapa: boolean
  primeiro: boolean
  ultimo: boolean
  onCapa: () => void
  onMover: (d: -1 | 1) => void
}) {
  const botao = "rounded p-0.5 text-white disabled:opacity-30"
  return (
    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-0.5">
      <button type="button" aria-label="Mover para a esquerda" disabled={primeiro} onClick={() => onMover(-1)} className={botao}>
        <ChevronLeftIcon className="size-4" />
      </button>
      {podeCapa && (
        <button type="button" aria-label={capa ? "É a capa" : "Definir como capa"} title={capa ? "É a capa" : "Definir como capa"} disabled={capa} onClick={onCapa} className={cn(botao, "disabled:opacity-100")}>
          <StarIcon className={cn("size-4", capa && "fill-amber-400 text-amber-400")} />
        </button>
      )}
      <button type="button" aria-label="Mover para a direita" disabled={ultimo} onClick={() => onMover(1)} className={botao}>
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  )
}
