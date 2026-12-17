// Registrar (ou editar) a venda de um aparelho do Brick, com adicionais do estoque.
// Pagamento por enquanto é texto (como no Brick); a ligação com o extrato vem depois.
import { useEffect, useState, type ReactNode } from "react"
import { ArrowLeftRightIcon, FileTextIcon, MinusIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { CampoTextoLongo } from "@/components/CampoTextoLongo"
import { MoneyInput } from "@/components/MoneyInput"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { avisarFeito } from "@/lib/avisoAcao"
import { apagarRascunho, avisarRascunhoRecuperado, gravarRascunho, lerRascunho, perguntarAoSair } from "@/lib/rascunhoForm"
import { useRetomavel } from "@/lib/sessaoApp"
import { FaixaTrava } from "@/components/FaixaTrava"
import { barrarSe } from "@/components/Pecas"
import { abrirAlbum } from "@/components/Album"
import { recebimentosPorData, removerPagamentos, resumoPagamentos, salvarPagamentos, type LinhaPagamento, type MetodoPagamento } from "@/lib/api-carteira"
import { ligarTransacao, usePagamentosBrick } from "@/lib/api-pedidos"
import { VENDA_TRANSACAO_PADRAO, useConfiguracoes } from "@/lib/api-extrato"
import { abrirRecebimentos, prepararTransacaoDaVenda } from "@/components/VendaGlobal"
import type { Transacao } from "@/lib/tipos"
import { BotaoLocalizacaoAtual, linkMapa } from "./BotaoLocalizacao"
import { PagamentoDividido, motivosDoPagamento } from "./PagamentoDividido"
import {
  STATUS_BRICK,
  editarVenda,
  podeVender,
  registrarVenda,
  useEstoqueAdicionais,
  useInvalidarBrick,
  useProdutosBrick,
  type AdicionalNaVenda,
  type ProdutoBrick,
  type StatusBrick,
} from "@/lib/api-brick"
import { dataCurta, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export function VendaDialog({
  aberto,
  produto,
  transacao,
  travado,
  onTrocarAparelho,
  onFechar,
}: {
  aberto: boolean
  produto: ProdutoBrick | null
  /** Venda a partir de uma receita já lançada (ex.: Pix recebido): valor/data dela e fica ligada */
  transacao?: Transacao | null
  /** Editando uma venda: trocar só o aparelho (abre a escolha do aparelho certo) */
  onTrocarAparelho?: (p: ProdutoBrick) => void
  /** Abrir só para consulta: os campos ficam travados até tocar na faixa do topo */
  travado?: boolean
  onFechar: () => void
}) {
  // A transação da venda abre logo depois de salvar: já deixa o formulário dela baixado
  useEffect(() => {
    if (aberto) prepararTransacaoDaVenda()
  }, [aberto])
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        {aberto && <FormVenda key={produto?.id ?? transacao?.id ?? "escolher"} inicial={produto} transacao={transacao ?? null} travado={travado} onTrocarAparelho={onTrocarAparelho} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3">
      <p className="-mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{titulo}</p>
      {children}
    </section>
  )
}

function Linha({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <p className="flex justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className={cn("tabular-nums", destaque && "font-semibold text-foreground")}>{valor}</span>
    </p>
  )
}

type RascunhoVenda = {
  produtoId: number | null
  valor: number | null
  data: string
  obs: string
  comprador: string
  compradorContato: string
  compradorEndereco: string
  negociante: string
  negocianteContato: string
  pagamento: string
  adicionais: AdicionalNaVenda[]
  linhasPag: LinhaPagamento[]
}

function FormVenda({
  inicial,
  transacao,
  travado,
  onTrocarAparelho,
  onFechar,
}: {
  inicial: ProdutoBrick | null
  transacao: Transacao | null
  travado?: boolean
  onTrocarAparelho?: (p: ProdutoBrick) => void
  onFechar: () => void
}) {
  const [bloqueado, setBloqueado] = useState(!!travado)
  const config = useConfiguracoes()
  const produtos = useProdutosBrick()
  const estoque = useEstoqueAdicionais()
  const invalidar = useInvalidarBrick()
  const editando = inicial?.status === "vendido"
  // Rascunho guardado ao sair ("Salvar rascunho"): a venda volta preenchida
  const chaveRascunho = `venda:${inicial?.id ?? (transacao ? `transacao-${transacao.id}` : "nova")}`
  const [salvo] = useState(() => lerRascunho<Partial<RascunhoVenda>>(chaveRascunho))
  function ini<K extends keyof RascunhoVenda>(k: K, padrao: RascunhoVenda[K]): RascunhoVenda[K] {
    return salvo && k in salvo ? (salvo[k] as RascunhoVenda[K]) : padrao
  }
  useEffect(() => {
    if (salvo) avisarRascunhoRecuperado(() => apagarRascunho(chaveRascunho))
  }, [salvo, chaveRascunho])
  const [produtoId, setProdutoId] = useState<number | null>(ini("produtoId", inicial?.id ?? null))
  const produto = produtos.data?.find((p) => p.id === produtoId) ?? (inicial && inicial.id === produtoId ? { ...inicial, arquivos: [], adicionais: [] } : null)
  const [valor, setValor] = useState<number | null>(ini("valor", inicial?.preco_venda_final ?? inicial?.preco_venda ?? transacao?.valor ?? null))
  const [data, setData] = useState(ini("data", inicial?.data_venda?.slice(0, 10) ?? transacao?.data ?? hojeISO()))
  const [obs, setObs] = useState(ini("obs", inicial?.obsvenda ?? ""))
  const [comprador, setComprador] = useState(ini("comprador", inicial?.comprador ?? ""))
  const [compradorContato, setCompradorContato] = useState(ini("compradorContato", inicial?.comprador_contato ?? ""))
  const [compradorEndereco, setCompradorEndereco] = useState(ini("compradorEndereco", inicial?.comprador_endereco ?? ""))
  const [negociante, setNegociante] = useState(ini("negociante", inicial?.negociante ?? ""))
  const [negocianteContato, setNegocianteContato] = useState(ini("negocianteContato", inicial?.negociante_contato ?? ""))
  const [pagamento, setPagamento] = useState(ini("pagamento", inicial?.forma_pagamento ?? ""))
  const [adicionais, setAdicionais] = useState<AdicionalNaVenda[]>(ini("adicionais", []))
  const [salvando, setSalvando] = useState(false)
  const pagamentosSalvos = usePagamentosBrick()
  const [linhasPag, setLinhasPag] = useState<LinhaPagamento[]>(ini("linhasPag", []))
  const [carregouPag, setCarregouPag] = useState(!!salvo?.linhasPag)
  // Edição: traz como a venda foi paga (uma vez, quando os pagamentos chegam)
  if (editando && !carregouPag && pagamentosSalvos.data) {
    setCarregouPag(true)
    // (as transações ligadas à venda ficam de fora: não são "como foi pago", são o lançamento)
    setLinhasPag(pagamentosSalvos.data.filter((p) => p.produto_id === inicial!.id && p.tipo === "venda" && p.metodo && !p.transacao_id).map((p) => ({ metodo: p.metodo as MetodoPagamento, valor: p.valor, ...(p.data && p.data.slice(0, 10) !== inicial!.data_venda?.slice(0, 10) ? { data: p.data.slice(0, 10) } : {}) })))
  }

  const disponiveis = (produtos.data ?? []).filter((p) => podeVender(p.status))
  // Só um aparelho em estoque: já vem escolhido
  const [autoEscolheu, setAutoEscolheu] = useState(false)
  if (!inicial && !autoEscolheu && produtoId == null && disponiveis.length === 1) {
    setAutoEscolheu(true)
    setProdutoId(disponiveis[0].id)
    if (valor == null) setValor(disponiveis[0].preco_venda)
  }
  const custoTotal = produto?.custo_total ?? 0
  const lucroAparelho = (valor ?? 0) - custoTotal
  const lucroAdic = adicionais.reduce((a, x) => a + (x.preco_venda_unitario - x.custo_unitario) * x.quantidade, 0)
  const valorAdic = adicionais.reduce((a, x) => a + x.preco_venda_unitario * x.quantidade, 0)
  const valorAdicJa = produto && "adicionais" in produto ? produto.adicionais.reduce((a, x) => a + x.preco_venda_unitario * x.quantidade, 0) : 0
  const totalVenda = (valor ?? 0) + valorAdic + valorAdicJa
  const excede = adicionais.some((a) => a.quantidade > a.item.quantidade_estoque)
  const motivosSalvar = [
    !produto && "escolha o aparelho",
    !!produto && !editando && !podeVender(produto.status) && "este aparelho não está em estoque",
    !(valor != null && valor > 0) && "informe o valor final",
    !data && "informe a data da venda",
    excede && "um adicional passa da quantidade em estoque",
    ...motivosDoPagamento(linhasPag, totalVenda),
  ]

  function adicionar(itemId: string) {
    const item = estoque.data?.find((i) => String(i.id) === itemId)
    if (!item || adicionais.some((a) => a.item.id === item.id)) return
    setAdicionais((l) => [...l, { item, quantidade: 1, custo_unitario: item.custo, preco_venda_unitario: item.preco_venda }])
  }
  const mudar = (id: number, c: Partial<AdicionalNaVenda>) => setAdicionais((l) => l.map((a) => (a.item.id === id ? { ...a, ...c } : a)))

  async function salvar() {
    if (!produto) return
    setSalvando(true)
    const campos = {
      preco_venda_final: valor,
      data_venda: `${data}T12:00:00`,
      obsvenda: obs.trim() || null,
      comprador: comprador.trim() || null,
      comprador_contato: compradorContato.trim() || null,
      comprador_endereco: compradorEndereco.trim(),
      negociante: negociante.trim() || null,
      negociante_contato: negocianteContato.trim() || null,
      forma_pagamento: resumoPagamentos(linhasPag) || pagamento.trim() || null,
    }
    try {
      const desfazerProduto = editando ? await editarVenda(produto, campos) : await registrarVenda(produto, campos, adicionais)
      // Só mexe na carteira/pagamentos se foram detalhados (ou se já havia detalhe a limpar)
      let desfazer = desfazerProduto
      if (linhasPag.length || (editando && carregouPag)) {
        try {
          await salvarPagamentos({ produtoId: produto.id }, "venda", linhasPag, data, `Venda: ${produto.produto ?? "aparelho"}`)
        } catch (e) {
          await desfazerProduto()
          throw e
        }
        desfazer = async () => {
          await desfazerProduto()
          await removerPagamentos({ produtoId: produto.id }, "venda")
        }
      }
      // Veio de uma receita: a venda fica ligada a ela
      if (transacao && !editando) {
        try {
          await ligarTransacao({ produtoId: produto.id }, "venda", transacao, transacao.valor)
        } catch (e) {
          toast.warning("Venda registrada, mas não foi ligada à transação", { description: (e as Error).message })
        }
      }
      await invalidar()
      apagarRascunho(chaveRascunho)
      avisarFeito({
        mensagem: editando ? "Venda atualizada" : "Venda registrada",
        linhas: [
          `${produto.produto} · ${formatarMoeda(valor!)}`,
          `Lucro do aparelho ${formatarMoeda(lucroAparelho)}${adicionais.length ? ` · adicionais ${formatarMoeda(lucroAdic)}` : ""}`,
          ...(adicionais.length ? [`${adicionais.reduce((a, x) => a + x.quantidade, 0)} adicional(is) baixado(s) do estoque`] : []),
        ],
        descricaoSaldo: produto.produto ?? "Venda",
        desfazer,
      })
      onFechar()
      // Venda nova sem transação: pergunta se quer lançar a do recebimento (já preenchida)
      const cfg = { ...VENDA_TRANSACAO_PADRAO, ...(config.data?.vendaTransacao ?? {}) }
      if (!editando && !transacao && cfg.perguntar) {
        // O que não foi em dinheiro (dinheiro vai para a carteira, não para a conta)
        // Um recebimento por data em que o dinheiro cai (ex.: cartão no dia útil seguinte)
        const grupos = recebimentosPorData(linhasPag, data, totalVenda)
        const sugerido = grupos.reduce((a, g) => a + g.valor, 0)
        const emOutroDia = grupos.filter((g) => g.data !== data)
        if (sugerido > 0) {
          const vendido = { ...produto, ...campos, status: "vendido" }
          setTimeout(() => {
            void perguntar({
              titulo: "Lançar a transação da venda?",
              descricao: `${formatarMoeda(sugerido)} de ${produto.produto ?? "aparelho"}. Abre o formulário já preenchido (conta, hora, descrição) para conferir e salvar.${
                emOutroDia.length ? ` ${emOutroDia.map((g) => `${formatarMoeda(g.valor)} cai em ${dataCurta(g.data)}`).join(", ")}: entra no extrato nessa data${grupos.length > 1 ? " (uma transação por data)" : ""}.` : ""
              }`,
              sim: "Lançar transação",
              nao: "Agora não",
            }).then((sim) => sim && abrirRecebimentos({ produto: vendido }, grupos, data))
          }, 250)
        }
      }
    } catch (e) {
      toast.error("Não foi possível salvar a venda", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  // App fechado com a venda aberta: reabre preenchida (ver lib/sessaoApp)
  useRetomavel(
    true,
    () => ({ tipo: "venda", chave: chaveRascunho, args: { produto: inicial, transacao, travado: bloqueado } }),
    (): RascunhoVenda => ({ produtoId, valor, data, obs, comprador, compradorContato, compradorEndereco, negociante, negocianteContato, pagamento, adicionais, linhasPag }),
  )

  async function sair() {
    const sujo = adicionais.length > 0 || comprador.trim() !== (inicial?.comprador ?? "") || valor !== (inicial?.preco_venda_final ?? inicial?.preco_venda ?? null)
    if (sujo) {
      const r = await perguntarAoSair("Sair da venda sem salvar?")
      if (r === "continuar") return
      if (r === "rascunho")
        gravarRascunho<RascunhoVenda>(chaveRascunho, {
          produtoId, valor, data, obs, comprador, compradorContato, compradorEndereco, negociante, negocianteContato, pagamento, adicionais, linhasPag,
        })
      else apagarRascunho(chaveRascunho)
    }
    onFechar()
  }

  const mapa = (end: string) =>
    end.trim() ? (
      <Button asChild variant="outline" size="sm" className="h-9 shrink-0">
        <a href={linkMapa(end)} target="_blank" rel="noreferrer">
          Mapa
        </a>
      </Button>
    ) : null

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editando ? "Editar venda" : "Registrar venda"}</DialogTitle>
        <DialogDescription>
          {editando
            ? "Os adicionais já lançados continuam como estão."
            : transacao
              ? `A partir de “${transacao.apelido?.trim() || transacao.descricao}” (${formatarMoeda(transacao.valor)}): escolha o aparelho. A venda fica ligada a essa transação.`
              : "Produto em estoque que foi vendido."}
        </DialogDescription>
      </DialogHeader>
      {travado && <FaixaTrava travado={bloqueado} onMudar={setBloqueado} />}
      {/* fieldset desabilitado trava todos os campos de uma vez */}
      <fieldset disabled={bloqueado} className="grid min-w-0 gap-4">
        <Secao titulo="Produto">
          {!inicial && (
            <Select value={produtoId ? String(produtoId) : ""} onValueChange={(v) => {
              // O iPhone (preenchimento automático dos outros campos) às vezes "limpa" a lista
              // escondida do seletor: valor vazio não desmarca o aparelho escolhido
              if (!v) return
              setProdutoId(Number(v))
              const p = disponiveis.find((x) => String(x.id) === v)
              if (p) setValor(p.preco_venda)
            }}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={produtos.isLoading ? "Carregando..." : disponiveis.length ? "Escolha o aparelho" : "Nenhum aparelho em estoque"} />
              </SelectTrigger>
              <SelectContent position="popper">
                {disponiveis.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.produto} · {STATUS_BRICK[p.status as StatusBrick]?.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {produto && (
            <div className="grid gap-1.5">
              <p className="text-sm font-medium break-words">{produto.produto}</p>
              {(produto.obsprod || produto.obsprod2) && (
                <p className="text-xs break-words whitespace-pre-line text-muted-foreground">
                  {[produto.obsprod, produto.obsprod2 && `Serial: ${produto.obsprod2}`].filter(Boolean).join("\n")}
                </p>
              )}
              {"arquivos" in produto && produto.arquivos.filter((a) => a.ehImagem).length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto">
                  {/* div em vez de botão: continua abrindo com o formulário travado */}
                  {produto.arquivos.map((a, k) => (
                    <div role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.click()} key={a.id} onClick={() => abrirAlbum(produto.arquivos, k, produto.produto ?? "Fotos")} className="cursor-pointer size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                      {a.ehImagem ? <img src={a.url} alt="" loading="lazy" className="size-full object-cover" /> : <FileTextIcon className="m-auto size-5 text-muted-foreground" />}
                    </div>
                  ))}
                </div>
              )}
              <Linha rotulo="Preço previsto" valor={formatarMoeda(produto.preco_venda ?? 0)} />
              <Linha rotulo="Custo total" valor={formatarMoeda(custoTotal)} />
              {editando && onTrocarAparelho && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => {
                    onFechar()
                    onTrocarAparelho(inicial!)
                  }}
                >
                  <ArrowLeftRightIcon /> Trocar aparelho (registrei no errado)
                </Button>
              )}
            </div>
          )}
        </Secao>

        <Secao titulo="Venda">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bv-valor">Valor final *</Label>
              <MoneyInput id="bv-valor" value={valor} onValueChange={setValor} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bv-data">Data da venda *</Label>
              <Input id="bv-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
          </div>
          {produto && valor != null && (
            <p className={cn("text-xs", lucroAparelho >= 0 ? "text-emerald-400" : "text-rose-400")}>Lucro do aparelho: {formatarMoeda(lucroAparelho)}</p>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="bv-pag">Forma de pagamento</Label>
            <PagamentoDividido
              total={totalVenda}
              linhas={linhasPag}
              onChange={setLinhasPag}
              dataVenda={data}
              rotulo="Detalhe como foi pago (Pix, cartão, dinheiro ou dividido). O que for em dinheiro entra na carteira; o cartão cai no dia útil seguinte (dá para mudar a data)."
            />
            <Input id="bv-pag" value={pagamento} onChange={(e) => setPagamento(e.target.value)} placeholder="Anotação livre (ex.: cartão em 2x)" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bv-obs">Observação da venda</Label>
            <CampoTextoLongo id="bv-obs" value={obs} onChange={(e) => setObs(e.target.value)} />
          </div>
        </Secao>

        <Secao titulo="Comprador e negociante">
          <div className="grid grid-cols-2 gap-3">
            <Input value={comprador} onChange={(e) => setComprador(e.target.value)} placeholder="Comprador" />
            <Input value={compradorContato} onChange={(e) => setCompradorContato(e.target.value)} placeholder="Contato" />
          </div>
          <div className="flex gap-1.5">
            <Input value={compradorEndereco} onChange={(e) => setCompradorEndereco(e.target.value)} placeholder="Endereço ou local do comprador" />
            <BotaoLocalizacaoAtual onLocal={setCompradorEndereco} />
            {mapa(compradorEndereco)}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input value={negociante} onChange={(e) => setNegociante(e.target.value)} placeholder="Negociante" />
            <Input value={negocianteContato} onChange={(e) => setNegocianteContato(e.target.value)} placeholder="Contato do negociante" />
          </div>
        </Secao>

        {!editando && (
          <Secao titulo="Adicionais vendidos">
            {adicionais.map((a) => (
              <div key={a.item.id} className="grid gap-2 rounded-lg bg-background/50 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm break-words">{a.item.nome}</span>
                  <span className="text-[11px] text-muted-foreground">{a.item.quantidade_estoque} em estoque</span>
                  <Button variant="ghost" size="icon-sm" aria-label="Tirar" onClick={() => setAdicionais((l) => l.filter((x) => x.item.id !== a.item.id))}>
                    <Trash2Icon />
                  </Button>
                </div>
                <div className="grid grid-cols-[auto_1fr_1fr] items-end gap-2">
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="icon-sm" aria-label="Menos" disabled={a.quantidade <= 1} onClick={() => mudar(a.item.id, { quantidade: a.quantidade - 1 })}>
                      <MinusIcon />
                    </Button>
                    <span className="w-6 text-center text-sm tabular-nums">{a.quantidade}</span>
                    <Button variant="outline" size="icon-sm" aria-label="Mais" disabled={a.quantidade >= a.item.quantidade_estoque} onClick={() => mudar(a.item.id, { quantidade: a.quantidade + 1 })}>
                      <PlusIcon />
                    </Button>
                  </div>
                  <div className="grid gap-1">
                    <Label className="text-[11px]">Custo un.</Label>
                    <MoneyInput value={a.custo_unitario} onValueChange={(v) => mudar(a.item.id, { custo_unitario: v ?? 0 })} />
                  </div>
                  <div className="grid gap-1">
                    <Label className="text-[11px]">Venda un.</Label>
                    <MoneyInput value={a.preco_venda_unitario} onValueChange={(v) => mudar(a.item.id, { preco_venda_unitario: v ?? 0 })} />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">Lucro: {formatarMoeda((a.preco_venda_unitario - a.custo_unitario) * a.quantidade)}</p>
                {a.quantidade > a.item.quantidade_estoque && <p className="text-[11px] text-rose-400">Mais do que tem no estoque.</p>}
              </div>
            ))}
            <Select value="" onValueChange={(v) => v && adicionar(v)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={estoque.isLoading ? "Carregando..." : "Adicionar item (carregador, cabo...)"} />
              </SelectTrigger>
              <SelectContent position="popper">
                {(estoque.data ?? [])
                  .filter((i) => i.quantidade_estoque > 0 && !adicionais.some((a) => a.item.id === i.id))
                  .map((i) => (
                    <SelectItem key={i.id} value={String(i.id)}>
                      {i.nome} · {i.quantidade_estoque} un. · {formatarMoeda(i.preco_venda)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {adicionais.length > 0 && <Linha rotulo="Lucro dos adicionais" valor={formatarMoeda(lucroAdic)} />}
          </Secao>
        )}

        {produto && valor != null && (
          <div className="grid gap-1 rounded-xl border p-3">
            <Linha rotulo="Valor total da venda" valor={formatarMoeda((valor ?? 0) + valorAdic)} />
            <Linha rotulo="Lucro total" valor={formatarMoeda(lucroAparelho + lucroAdic)} destaque />
          </div>
        )}
      </fieldset>
      <DialogFooter>
        <Button variant="outline" onClick={() => void sair()}>
          {bloqueado ? "Fechar" : "Cancelar"}
        </Button>
        <Button className={cn(bloqueado && "hidden")} disabled={salvando} onClickCapture={barrarSe(motivosSalvar)} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : editando ? "Salvar venda" : "Registrar venda"}
        </Button>
      </DialogFooter>
    </>
  )
}
