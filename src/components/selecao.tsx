// Seleção de vários registros de uma vez para mudar categoria (e outros campos) em massa.
import { useCallback, useState, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CalendarClockIcon, Link2Icon, PencilIcon, CheckIcon, EllipsisVerticalIcon, ListChecksIcon, TagIcon, TagsIcon, Trash2Icon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { ehCancelamento, excluirComBrick } from "@/components/ExclusaoBrick"
import { ExcluirRegistro } from "@/components/ExcluirRegistro"

import { AdiarDialog } from "@/components/AdiarDialog"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { EdicaoEmLoteDialog } from "@/components/EdicaoEmLote"
import { JuntarRecebimentoDialog } from "@/components/RecebimentoJunto"
import { motivoParaNaoJuntar } from "@/lib/recebimentoJunto"
import { registrarCategoriaRecente } from "@/lib/categoriasRecentes"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { supabase } from "@/lib/supabase"
import { recalcularFaturasDe } from "@/lib/situacaoFatura"
import { atualizarQuitacaoDe } from "@/lib/emprestimos"
import { avisarSaldos } from "@/lib/avisoAcao"
import { hojeISO } from "@/lib/datas"
import { valorComSinal } from "@/lib/api-extrato"
import { ehEntrada, type Entidade, type Transacao } from "@/lib/tipos"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export type Selecao = {
  ativo: boolean
  ids: Set<string>
  iniciar: () => void
  sair: () => void
  alternar: (id: string) => void
  definir: (ids: string[]) => void
}

export function useSelecao(): Selecao {
  const [ativo, setAtivo] = useState(false)
  const [ids, setIds] = useState<Set<string>>(new Set())
  const alternar = useCallback(
    (id: string) =>
      setIds((s) => {
        const n = new Set(s)
        if (n.has(id)) n.delete(id)
        else n.add(id)
        return n
      }),
    [],
  )
  return {
    ativo,
    ids,
    iniciar: () => setAtivo(true),
    sair: () => {
      setAtivo(false)
      setIds(new Set())
    },
    alternar,
    definir: (l) => setIds(new Set(l)),
  }
}

/** Bolinha de marcação mostrada no começo da linha no modo seleção. */
export function CaixaSelecao({ marcado }: { marcado: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
        marcado ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50",
      )}
    >
      {marcado && <CheckIcon className="size-3" strokeWidth={3} />}
    </span>
  )
}

/** Botão ⋮ com "Selecionar vários" e outras opções da tela (para não apertar o título). */
export function MenuSelecao({
  selecao,
  className,
  itens = [],
}: {
  selecao: Selecao
  className?: string
  itens?: { rotulo: string; icone: ReactNode; onSelect: () => void }[]
}) {
  if (selecao.ativo) {
    return (
      <Button variant="outline" size="sm" onClick={selecao.sair} className={className}>
        <XIcon /> Sair
      </Button>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Mais opções" className={className}>
          <EllipsisVerticalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {itens.map((i) => (
          <DropdownMenuItem key={i.rotulo} onSelect={i.onSelect}>
            {i.icone} {i.rotulo}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={selecao.iniciar}>
          <ListChecksIcon /> Selecionar vários
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Atualiza vários registros; parcelas da mesma compra recebem a mesma categoria/uso. */
export function useAtualizarEmLote() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      itens,
      campos,
      etiqueta,
    }: {
      itens: Transacao[]
      campos?: { categoria_id?: string | null; entidade?: Entidade }
      /** Adiciona (true) ou tira (false) a etiqueta iPhone */
      etiqueta?: { nome: string; incluir: boolean }
    }) => {
      if (!supabase) throw new Error("Supabase não configurado")
      const ids = itens.map((t) => t.id)
      if (campos) {
        const r = await supabase.from("transacoes").update(campos).in("id", ids)
        if (r.error) throw new Error(r.error.message)
        const parcelamentos = [...new Set(itens.map((t) => t.parcelamento_id).filter(Boolean))] as string[]
        if (parcelamentos.length) {
          const r2 = await supabase.from("transacoes").update(campos).in("parcelamento_id", parcelamentos)
          if (r2.error) throw new Error(r2.error.message)
        }
      }
      if (etiqueta) {
        // Etiquetas são uma lista por registro: atualiza um a um
        for (const t of itens) {
          const tem = t.etiquetas.includes(etiqueta.nome)
          if (tem === etiqueta.incluir) continue
          const nova = etiqueta.incluir ? [...t.etiquetas, etiqueta.nome] : t.etiquetas.filter((e) => e !== etiqueta.nome)
          const r = await supabase.from("transacoes").update({ etiquetas: nova }).eq("id", t.id)
          if (r.error) throw new Error(r.error.message)
        }
      }
      return ids.length
    },
    onSuccess: () =>
      Promise.all(
        ["lancamentos", "itens", "fatura", "faturas-a-pagar", "historico", "categorias"].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  })
}

/** Barra fixa embaixo com as ações para os selecionados. */
export function BarraSelecao({
  selecao,
  itens,
  todosIds,
}: {
  selecao: Selecao
  /** Registros visíveis (para achar os selecionados) */
  itens: Transacao[]
  /** Para o "marcar todos" */
  todosIds: string[]
}) {
  const lote = useAtualizarEmLote()
  const [escolhendo, setEscolhendo] = useState(false)
  const [editando, setEditando] = useState(false)
  const [juntando, setJuntando] = useState(false)
  const [adiando, setAdiando] = useState(false)
  const [confirmarExcluir, setConfirmarExcluir] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [categoria, setCategoria] = useState<string | null>(null)
  if (!selecao.ativo) return null
  const selecionados = itens.filter((t) => selecao.ids.has(t.id))
  const n = selecionados.length
  // Um só, e recorrente: pergunta se é só este ou toda a recorrência
  const soUmRecorrente = n === 1 && !!selecionados[0].recorrencia_id
  // Soma com sinal: entradas (e estornos) somam, saídas subtraem
  const soma = selecionados.reduce((a, t) => a + (ehEntrada(t.natureza) || t.natureza === "estorno" ? t.valor : -t.valor), 0)
  const todos = n > 0 && n === todosIds.length

  async function aplicar(args: Parameters<typeof lote.mutateAsync>[0], ok: string) {
    try {
      const marco = await marcoSeguro()
      const q = await lote.mutateAsync(args)
      avisarComDesfazer(`${ok} (${q} registro${q > 1 ? "s" : ""})`, marco)
      selecao.sair()
    } catch (e) {
      toast.error("Não foi possível alterar", { description: (e as Error).message })
    }
  }

  const todosIphone = n > 0 && selecionados.every((t) => t.etiquetas.includes("iPhone"))
  // Receitas usam as categorias de receita
  const tipoCategoria = n > 0 && selecionados.every((t) => t.natureza === "receita") ? "receita" : "despesa"

  return (
    <>
      <div className="fixed inset-x-2 bottom-[calc(max(env(safe-area-inset-bottom)-12px,6px)+4.5rem-var(--ajuste-barra,0px))] z-40 mx-auto grid max-w-xl gap-2 rounded-2xl border bg-card/95 p-2 shadow-xl backdrop-blur md:bottom-4">
        <div className="flex items-center justify-between gap-2 px-1 text-sm">
          <button type="button" className="text-primary" onClick={() => selecao.definir(todos ? [] : todosIds)}>
            {todos ? "Desmarcar todos" : "Marcar todos"}
          </button>
          <span className="grid justify-items-center leading-tight">
            <span className="font-medium tabular-nums">
              {n} selecionado{n === 1 ? "" : "s"}
            </span>
            {n > 0 && (
              <span className={cn("text-[11px] tabular-nums", soma < 0 ? "text-rose-400" : "text-emerald-400")}>
                soma {soma < 0 ? "−" : "+"}
                {formatarMoeda(Math.abs(soma))}
              </span>
            )}
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="Sair da seleção" onClick={selecao.sair}>
            <XIcon />
          </Button>
        </div>
        {n >= 2 && !motivoParaNaoJuntar(selecionados) && (
          <Button size="sm" variant="outline" className="border-emerald-500/40 text-emerald-300" disabled={lote.isPending} onClick={() => setJuntando(true)}>
            <Link2Icon /> {ehEntrada(selecionados[0].natureza) ? "Recebi junto" : "Paguei junto"} (um Pix de {formatarMoeda(selecionados.reduce((a, t) => a + t.valor, 0))})
          </Button>
        )}
        <div className="grid grid-cols-6 gap-1 [&>button]:min-w-0 [&>button]:gap-1 [&>button]:px-1 [&>button]:text-[11px] max-sm:[&>button>svg]:hidden">
          <Button size="sm" disabled={!n || lote.isPending} onClick={() => setEditando(true)}>
            <PencilIcon /> Editar
          </Button>
          <Button size="sm" variant="outline" disabled={!n || lote.isPending} onClick={() => setEscolhendo(true)}>
            <TagsIcon /> Categoria
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!n || lote.isPending}
            onClick={() => {
              const paraEmpresa = selecionados.some((t) => t.entidade !== "empresa")
              void aplicar({ itens: selecionados, campos: { entidade: paraEmpresa ? "empresa" : "pessoal" } }, paraEmpresa ? "Marcado como empresa" : "Marcado como pessoal")
            }}
          >
            {selecionados.some((t) => t.entidade !== "empresa") ? "→ Empresa" : "→ Pessoal"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!n || lote.isPending}
            onClick={() =>
              void aplicar(
                { itens: selecionados, etiqueta: { nome: "iPhone", incluir: !todosIphone } },
                todosIphone ? "Etiqueta iPhone removida" : "Etiqueta iPhone aplicada",
              )
            }
          >
            <TagIcon /> {todosIphone ? "− iPhone" : "+ iPhone"}
          </Button>
          <Button size="sm" variant="outline" disabled={!n || lote.isPending} onClick={() => setAdiando(true)}>
            <CalendarClockIcon /> Adiar
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-destructive/50 text-destructive"
            disabled={!n || lote.isPending || excluindo}
            onClick={() => setConfirmarExcluir(true)}
          >
            <Trash2Icon /> Excluir
          </Button>
        </div>
      </div>

      <AdiarDialog
        itens={adiando ? selecionados : null}
        onFechar={() => setAdiando(false)}
        onFeito={() => {
          setAdiando(false)
          selecao.sair()
        }}
      />

      {juntando && (
        <JuntarRecebimentoDialog
          itens={selecionados}
          onFechar={() => setJuntando(false)}
          onFeito={() => {
            setJuntando(false)
            selecao.sair()
          }}
        />
      )}

      <ExcluirRegistro item={confirmarExcluir && soUmRecorrente ? selecionados[0] : null} onFechar={() => setConfirmarExcluir(false)} onExcluido={() => selecao.sair()} />
      <Dialog open={confirmarExcluir && !soUmRecorrente} onOpenChange={setConfirmarExcluir}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Excluir {n} registro{n === 1 ? "" : "s"}?</DialogTitle>
            <DialogDescription>
              {selecionados.some((t) => t.parcela_numero)
                ? "Parcelas selecionadas saem só daquela fatura; as outras parcelas continuam."
                : "Eles saem das listas."}{" "}
              {selecionados.some((t) => t.recorrencia_id) && "Dos recorrentes, saem só os selecionados; os outros meses continuam. "}
              Logo depois dá para desfazer, e tudo fica no histórico (Atividade recente).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmarExcluir(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={excluindo}
              onClick={async () => {
                setExcluindo(true)
                try {
                  if (!supabase) throw new Error("Supabase não configurado")
                  const marco = await marcoSeguro()
                  const db = supabase
                  const brick = await excluirComBrick(
                    selecionados.map((t) => t.id),
                    async () => {
                      const r = await db.from("transacoes").delete().in("id", selecionados.map((t) => t.id))
                      if (r.error) throw new Error(r.error.message)
                    },
                    { avisar: false },
                  )
                  {
                    await recalcularFaturasDe(selecionados)
                    await atualizarQuitacaoDe(selecionados)
                    // Confirmados nas contas: oferece tirar do saldo do banco (uma oferta por conta)
                    const hoje = hojeISO()
                    avisarSaldos(
                      selecionados
                        .filter((t) => t.status === "pago" && t.conta_id && t.data <= hoje)
                        .map((t) => ({ contaId: t.conta_id!, delta: -valorComSinal(t.natureza, t.valor) })),
                      `${selecionados.length} registro(s) excluído(s)`,
                    )
                  }
                  await recarregarTudo()
                  avisarComDesfazer(
                    `${n} registro${n === 1 ? "" : "s"} excluído${n === 1 ? "" : "s"}`,
                    marco,
                    brick ?? undefined,
                  )
                  setConfirmarExcluir(false)
                  selecao.sair()
                } catch (e) {
                  if (ehCancelamento(e)) return setConfirmarExcluir(false)
                  toast.error("Não foi possível excluir", { description: (e as Error).message })
                } finally {
                  setExcluindo(false)
                }
              }}
            >
              {excluindo ? "Excluindo..." : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editando && (
        <EdicaoEmLoteDialog
          itens={selecionados}
          tipoCategoria={tipoCategoria}
          onFechar={() => setEditando(false)}
          onConcluido={() => {
            setEditando(false)
            selecao.sair()
          }}
        />
      )}

      <Dialog open={escolhendo} onOpenChange={setEscolhendo}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Categoria para {n} registro{n === 1 ? "" : "s"}</DialogTitle>
            <DialogDescription>Escolha a categoria (e a subcategoria, se quiser).</DialogDescription>
          </DialogHeader>
          <div
            className="grid min-w-0"
            onMouseDown={(e) => {
              if (!(e.target as HTMLElement).closest("input, textarea")) e.preventDefault()
            }}
          >
            <ChipsCategoria
              tipo={tipoCategoria}
              valor={categoria}
              onChange={setCategoria}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEscolhendo(false)}>
              Cancelar
            </Button>
            <Button
              disabled={lote.isPending}
              onClick={() => {
                if (!escolhendo) return
                setEscolhendo(false)
                registrarCategoriaRecente(categoria)
                void aplicar({ itens: selecionados, campos: { categoria_id: categoria } }, categoria ? "Categoria alterada" : "Categoria removida")
              }}
            >
              Aplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
