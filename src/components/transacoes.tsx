// Peças compartilhadas para "explicar um número": lista das transações envolvidas,
// linha de transação e a tela de detalhe certa (cartão ou conta), com edição e exclusão.
import { formatarHora } from "@/lib/hora"
import { lazy, Suspense, useState, type ReactNode } from "react"
import { useNavigate } from "react-router"
import { ArrowLeftIcon, CreditCardIcon, InfoIcon, Link2Icon, RepeatIcon, TagIcon, TagsIcon, ReceiptTextIcon } from "lucide-react"
import { toast } from "sonner"

import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"

import { BancoLogo } from "@/components/BancoLogo"
import { CategoriaDialog } from "@/components/AcoesRapidasRegistro"
import { Deslizavel } from "@/components/Deslizavel"
import { BarraSelecao, CaixaSelecao, MenuSelecao, useSelecao } from "@/components/selecao"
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
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useCartoes, useExcluirTransacao, useRaizesDeCategoria } from "@/lib/api"
import { useContas, useExcluirLancamento } from "@/lib/api-lancamentos"
import { dataEfetiva, ehIphone, useFaturaDaTransacao } from "@/lib/api-movimentos"
import { dataLonga, nomeMes } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ehEntrada, ehTransferencia, nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { LogoTransacao } from "@/lib/logos"
import { ehCancelamento } from "@/components/ExclusaoBrick"
// As telas de detalhe só carregam quando alguém toca numa transação (o Início abre mais leve)
const DetalheItemFatura = lazy(() => import("@/pages/faturas/DetalheItemFatura").then((m) => ({ default: m.DetalheItemFatura })))
const DetalheLancamento = lazy(() => import("@/pages/lancamentos/DetalheLancamento").then((m) => ({ default: m.DetalheLancamento })))

/** Link para a fatura de uma compra de cartão. */
export function linkFatura(cartaoId: string, competencia?: string | null) {
  const p = new URLSearchParams({ cartao: cartaoId })
  if (competencia) p.set("competencia", competencia)
  return `/faturas?${p}`
}

/** Valor com sinal do ponto de vista do dinheiro: entrada +, saída −. */
export function valorComSinal(t: Transacao) {
  if (t.cartao_id) return t.natureza === "estorno" ? t.valor : -t.valor
  return ehEntrada(t.natureza) ? t.valor : -t.valor
}

// ---------------------------------------------------------------------------
// Linha
// ---------------------------------------------------------------------------

export function LinhaTransacao({
  item,
  onAbrir,
  mostrarData,
  acao,
  marcado,
  destacado,
  elemento = "li",
}: {
  item: Transacao
  onAbrir: (t: Transacao) => void
  mostrarData?: boolean
  /** Botão extra à direita (ex.: ir para a fatura) */
  acao?: ReactNode
  /** No modo seleção: se está marcado (undefined = fora do modo seleção) */
  marcado?: boolean
  /** Destaca a linha e rola até ela ao aparecer */
  destacado?: boolean
  /** "div" quando a linha vai dentro de outro item (ex.: no Deslizavel) */
  elemento?: "li" | "div"
}) {
  const Tag = elemento
  const cartoes = useCartoes()
  const contas = useContas()
  const raizDe = useRaizesDeCategoria()
  const raiz = raizDe(item.categoria_id)
  // "Alimentação › Padaria" quando é subcategoria
  const nomeCategoria = item.categoria?.nome ? (raiz && raiz.nome !== item.categoria.nome ? `${raiz.nome} › ${item.categoria.nome}` : item.categoria.nome) : null
  const cartao = item.cartao_id ? cartoes.data?.find((c) => c.id === item.cartao_id) : undefined
  const conta = item.conta_id ? contas.data?.find((c) => c.id === item.conta_id) : undefined
  const v = valorComSinal(item)
  const transf = ehTransferencia(item.natureza)
  const origem = cartao ? cartao.nome : (conta?.nome ?? "")

  return (
    <Tag
      className="flex min-w-0 items-center gap-1"
      ref={(el: HTMLElement | null) => {
        // Rola até a linha destacada (uma vez, quando ela aparece)
        if (el && destacado && !el.dataset.rolou) {
          el.dataset.rolou = "1"
          requestAnimationFrame(() => el.scrollIntoView({ block: "center", behavior: "smooth" }))
        }
      }}
    >
      <button
        type="button"
        onClick={() => onAbrir(item)}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/50 active:bg-muted",
          marcado && "bg-primary/10",
          destacado && "bg-amber-500/15 ring-1 ring-amber-500/50",
        )}
      >
        {marcado !== undefined && <CaixaSelecao marcado={marcado} />}
        <LogoTransacao item={item} reserva={<BancoLogo banco={cartao?.banco ?? conta?.banco} de={cartao?.id ?? conta?.id} tamanho="sm" className="size-8 shrink-0" />} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{nomeDe(item)}</span>
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            {mostrarData && (
              <span className="shrink-0 tabular-nums">
                {dataLonga(dataEfetiva(item)).replace(/ de \d{4}$/, "")}
                {formatarHora(item.hora) ? `, ${formatarHora(item.hora)}` : ""} ·
              </span>
            )}
            {cartao && <CreditCardIcon className="size-3 shrink-0" />}
            <span className="truncate">
              {[origem, nomeCategoria, item.parcela_numero ? `${item.parcela_numero}/${item.parcela_total}` : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {item.recorrencia_id && <RepeatIcon className="size-3 shrink-0 text-violet-400" />}
            {item.recebimento_id && <Link2Icon aria-label="Recebido junto com outros" className="size-3 shrink-0 text-emerald-400" />}
            {ehIphone(item) && <TagIcon className="size-3 shrink-0 text-fuchsia-400" />}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span
            className={cn(
              "text-sm font-medium whitespace-nowrap tabular-nums",
              transf ? "text-muted-foreground" : v > 0 ? "text-emerald-400" : "text-rose-400",
            )}
          >
            {v > 0 ? "+ " : "− "}
            {formatarMoeda(Math.abs(v))}
          </span>
          {item.status === "pendente" && <span className="text-[10px] text-amber-400">previsto</span>}
        </span>
      </button>
      {marcado === undefined && acao}
    </Tag>
  )
}

/** Botão "fatura" ao lado de uma compra de cartão. */
export function BotaoIrParaFatura({ item }: { item: Transacao }) {
  const navigate = useNavigate()
  // Lançamento de conta: abre o registro no extrato (mesmo tamanho do botão do cartão, alinha os valores)
  if (!item.cartao_id)
    return item.conta_id ? (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Ver no extrato"
        title="Ver no extrato"
        onClick={() => navigate(`/extrato?conta=${item.conta_id}&mes=${item.data.slice(0, 7)}-01&destaque=${item.id}`)}
        className="shrink-0 text-muted-foreground"
      >
        <ReceiptTextIcon />
      </Button>
    ) : (
      <span className="size-8 shrink-0" />
    )
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Abrir fatura${item.fatura ? ` de ${nomeMes(item.fatura.competencia)}` : ""}`}
      title="Abrir fatura"
      onClick={() => navigate(linkFatura(item.cartao_id!, item.fatura?.competencia))}
      className="shrink-0 text-muted-foreground"
    >
      <CreditCardIcon />
    </Button>
  )
}

// ---------------------------------------------------------------------------
// Detalhe (cartão ou conta)
// ---------------------------------------------------------------------------

/** Abre a tela de detalhe certa para a transação: compra de cartão ou lançamento da conta. */
export function DetalheTransacao({ item, onFechar }: { item: Transacao; onFechar: () => void }) {
  const cartoes = useCartoes()
  const contas = useContas()
  const fatura = useFaturaDaTransacao(item.cartao_id && !item.fatura ? item.fatura_id : null)
  const excluirCompra = useExcluirTransacao()
  const excluirLancamento = useExcluirLancamento()
  const [excluindo, setExcluindo] = useState<Transacao | null>(null)

  const confirmacao = (
    <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir “{excluindo ? nomeDe(excluindo) : ""}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {excluindo?.parcela_numero
              ? "Só esta parcela será excluída; as outras continuam nas suas faturas."
              : excluindo?.recorrencia_id
                ? "Só este mês será excluído; os outros da recorrência continuam."
                : "O registro sai da lista. Ele fica guardado no histórico de alterações."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              const alvo = excluindo
              setExcluindo(null)
              if (!alvo) return
              void marcoSeguro()
                .then(async (marco) => {
                  await (alvo.cartao_id ? excluirCompra.mutateAsync(alvo.id) : excluirLancamento.mutateAsync({ item: alvo, escopo: "este" }))
                  avisarComDesfazer("Excluído", marco)
                  onFechar()
                })
                .catch((e: Error) => !ehCancelamento(e) && toast.error("Não foi possível excluir", { description: e.message }))
            }}
          >
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  if (item.cartao_id) {
    const cartao = cartoes.data?.find((c) => c.id === item.cartao_id)
    const competencia = item.fatura?.competencia ?? fatura.data?.competencia
    if (!cartao || !competencia) return null
    return (
      <Suspense fallback={null}>
        <DetalheItemFatura
          key={item.id}
          item={item}
          cartao={cartao}
          competenciaFatura={competencia}
          editarAoAbrir={false}
          onFechar={onFechar}
          onExcluir={setExcluindo}
        />
        {confirmacao}
      </Suspense>
    )
  }

  const conta = contas.data?.find((c) => c.id === item.conta_id)
  if (!conta) return null
  return (
    <Suspense fallback={null}>
      <DetalheLancamento key={item.id} item={item} conta={conta} editarAoAbrir={false} onFechar={onFechar} onExcluir={setExcluindo} />
      {confirmacao}
    </Suspense>
  )
}

// ---------------------------------------------------------------------------
// Painel "de onde vem este número"
// ---------------------------------------------------------------------------

export type ConteudoPainel = {
  titulo: string
  subtitulo?: string
  /** Como o número foi calculado */
  explicacao?: ReactNode
  /** Composição do valor (ex.: compras − estornos = total) */
  linhas?: { rotulo: string; valor: number | string; destaque?: boolean; classe?: string }[]
  /** Gráfico ou outro bloco antes da lista */
  extra?: ReactNode
  itens: Transacao[]
  carregando?: boolean
  /** Texto da lista vazia (null: não mostra nada, quando o conteúdo é só o extra) */
  vazio?: string | null
  /** Registro para destacar e rolar até ele ao abrir */
  destaque?: string
}

/** Tela cheia (painel no desktop) que explica um indicador e lista as transações dele. */
export function PainelTransacoes({ conteudo, onFechar }: { conteudo: ConteudoPainel | null; onFechar: () => void }) {
  const [aberto, setAberto] = useState<Transacao | null>(null)
  // Deslizar para a direita → Classificar: abre a categoria já com a busca focada
  const [classificando, setClassificando] = useState<Transacao | null>(null)
  const selecao = useSelecao()
  const fechar = () => {
    selecao.sair()
    onFechar()
  }
  // Agrupa por dia (data efetiva), mais recentes primeiro
  const grupos = new Map<string, Transacao[]>()
  for (const t of [...(conteudo?.itens ?? [])].sort((a, b) => dataEfetiva(b).localeCompare(dataEfetiva(a)))) {
    const d = dataEfetiva(t)
    grupos.set(d, [...(grupos.get(d) ?? []), t])
  }

  return (
    <>
      <Dialog open={!!conteudo} onOpenChange={(o) => !o && fechar()}>
        <DialogContent
          showCloseButton={false}
          data-tela-cheia
          className={cn(
            "flex flex-col gap-0 overflow-hidden p-0",
            "inset-x-0 top-[var(--vv-topo,0px)] bottom-auto h-[var(--vv-altura,100dvh)] max-h-none max-w-none translate-x-0 translate-y-0 rounded-none pb-0",
            "sm:inset-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:h-auto sm:max-h-tela sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
          )}
        >
          <header className="flex items-center gap-2 border-b px-2 pt-[calc(env(safe-area-inset-top)+1rem)] pb-2 sm:pt-2">
            <Button variant="ghost" size="sm" onClick={fechar} className="gap-1">
              <ArrowLeftIcon /> Voltar
            </Button>
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate text-sm font-semibold">{conteudo?.titulo}</DialogTitle>
              <DialogDescription className="truncate text-xs">{conteudo?.subtitulo ?? "Transações envolvidas"}</DialogDescription>
            </div>
            {(conteudo?.itens.length ?? 0) > 0 && <MenuSelecao selecao={selecao} />}
          </header>

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            {conteudo?.explicacao && (
              <div className="mb-4 flex gap-2 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
                <InfoIcon className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0">{conteudo.explicacao}</div>
              </div>
            )}

            {conteudo?.linhas && conteudo.linhas.length > 0 && (
              <dl className="mb-4 grid gap-1.5 rounded-xl border px-3 py-2.5 text-sm">
                {conteudo.linhas.map((l) => (
                  <div
                    key={l.rotulo}
                    className={cn("flex items-baseline justify-between gap-3", l.destaque && "mt-1 border-t pt-2 font-semibold")}
                  >
                    <dt className={cn(!l.destaque && "text-muted-foreground")}>{l.rotulo}</dt>
                    <dd className={cn("tabular-nums", l.classe)}>{typeof l.valor === "number" ? formatarMoeda(l.valor) : l.valor}</dd>
                  </div>
                ))}
              </dl>
            )}

            {conteudo?.extra}

            {conteudo?.carregando ? (
              <div className="grid gap-2">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : grupos.size === 0 ? (
              conteudo?.vazio === null ? null : <p className="py-6 text-center text-sm text-muted-foreground">{conteudo?.vazio ?? "Nenhuma transação."}</p>
            ) : (
              <>
                <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {conteudo!.itens.length} transaç{conteudo!.itens.length > 1 ? "ões" : "ão"} · toque para ver · deslize → para classificar
                </p>
                {[...grupos.entries()].map(([dia, itens]) => (
                  <section key={dia} className="mb-2">
                    <h3 className="sticky top-0 z-10 -mx-1 bg-background/90 px-1 py-1 text-xs text-muted-foreground backdrop-blur">
                      {dataLonga(dia)}
                    </h3>
                    <ul className="grid">
                      {itens.map((t) => (
                        <li key={t.id}>
                          <Deslizavel
                            direita={selecao.ativo || ehTransferencia(t.natureza) ? null : [{ id: "classificar", rotulo: "Classificar", icone: <TagsIcon className="size-5" />, classe: "bg-violet-600" }]}
                            onAcao={() => setClassificando(t)}
                          >
                            <LinhaTransacao
                              elemento="div"
                              destacado={conteudo?.destaque === t.id}
                              item={t}
                              onAbrir={selecao.ativo ? (x) => selecao.alternar(x.id) : setAberto}
                              marcado={selecao.ativo ? selecao.ids.has(t.id) : undefined}
                              acao={<BotaoIrParaFatura item={t} />}
                            />
                          </Deslizavel>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </>
            )}
            {selecao.ativo && <div className="h-36" />}
          </div>
          <BarraSelecao selecao={selecao} itens={conteudo?.itens ?? []} todosIds={(conteudo?.itens ?? []).map((t) => t.id)} />
        </DialogContent>
      </Dialog>
      {aberto && <DetalheTransacao item={aberto} onFechar={() => setAberto(null)} />}
      {classificando && <CategoriaDialog item={classificando} focarBusca onFechar={() => setClassificando(null)} onReabrir={() => setClassificando(classificando)} />}
    </>
  )
}
