import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, PencilLineIcon, PlusCircleIcon, RotateCcwIcon, Trash2Icon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/PageHeader"
import { DetalheTransacao, LinhaTransacao } from "@/components/transacoes"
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
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { normalizar, SELECT_COM_FATURA } from "@/lib/api-movimentos"
import { dataCurta } from "@/lib/datas"
import { recarregarTudo, reverter } from "@/lib/desfazer"
import { ehCancelamento, excluirComBrick } from "@/components/ExclusaoBrick"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"
import { DESCRICOES } from "@/navigation"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

type Aba = "adicionados" | "alterados" | "excluidos"
const POR_PAGINA = 20

type Historico = {
  id: number
  tabela: string
  registro_id: string
  operacao: "UPDATE" | "DELETE"
  antes: Record<string, unknown> | null
  depois: Record<string, unknown> | null
  campos_alterados: string[] | null
  criado_em: string
}

const NOMES_CAMPO: Record<string, string> = {
  valor: "valor",
  data: "data",
  data_processamento: "processamento",
  descricao: "descrição",
  apelido: "nome personalizado",
  categoria_id: "categoria",
  entidade: "pessoal/empresa",
  status: "situação",
  natureza: "tipo",
  observacao: "observação",
  etiquetas: "etiquetas",
  fatura_id: "fatura",
  fatura_manual: "fatura manual",
  parcela_total: "total de parcelas",
  fatura_paga_id: "fatura paga",
  conta_id: "conta",
}

function quando(iso: string) {
  const d = new Date(iso)
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
}

function formatar(campo: string, v: unknown) {
  if (v === null || v === undefined || v === "") return "—"
  if (campo === "valor") return formatarMoeda(Number(v))
  if (campo === "data" || campo === "data_processamento") return dataCurta(String(v))
  if (Array.isArray(v)) return v.join(", ") || "—"
  if (campo.endsWith("_id")) return "alterada"
  return String(v)
}

/** Últimos registros adicionados, alterados e excluídos — com desfazer. */
export function AtividadePage() {
  const [aba, setAba] = useState<Aba>("adicionados")
  const [pagina, setPagina] = useState(0)
  const [aberto, setAberto] = useState<Transacao | null>(null)
  const [confirmar, setConfirmar] = useState<null | { titulo: string; texto: string; acao: () => Promise<unknown> }>(null)

  const adicionados = useQuery({
    queryKey: ["lancamentos", "atividade", "adicionados", pagina],
    enabled: aba === "adicionados",
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const de = pagina * POR_PAGINA
      const { data, error, count } = await db()
        .from("transacoes")
        .select(SELECT_COM_FATURA, { count: "exact" })
        .order("criado_em", { ascending: false })
        .range(de, de + POR_PAGINA - 1)
      if (error) throw new Error(error.message)
      return { itens: (data ?? []).map(normalizar), total: count ?? 0 }
    },
  })

  const historico = useQuery({
    queryKey: ["historico", "atividade", aba, pagina],
    enabled: aba !== "adicionados",
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const de = pagina * POR_PAGINA
      const { data, error, count } = await db()
        .from("historico_alteracoes")
        .select("*", { count: "exact" })
        .eq("operacao", aba === "alterados" ? "UPDATE" : "DELETE")
        .order("id", { ascending: false })
        .range(de, de + POR_PAGINA - 1)
      if (error) throw new Error(error.message)
      return { itens: (data ?? []) as Historico[], total: count ?? 0 }
    },
  })

  async function abrirPorId(id: string) {
    const { data } = await db().from("transacoes").select(SELECT_COM_FATURA).eq("id", id).maybeSingle()
    if (data) setAberto(normalizar(data))
    else toast.error("Este registro não existe mais (foi excluído)")
  }

  const total = (aba === "adicionados" ? adicionados.data?.total : historico.data?.total) ?? 0
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const carregando = aba === "adicionados" ? adicionados.isLoading : historico.isLoading

  return (
    <>
      <PageHeader titulo="Atividade recente" descricao={DESCRICOES.atividade}>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={aba}
          onValueChange={(v) => {
            if (!v) return
            setAba(v as Aba)
            setPagina(0)
          }}
          className="w-full"
        >
          <ToggleGroupItem value="adicionados" className="flex-1">
            <PlusCircleIcon /> Adicionados
          </ToggleGroupItem>
          <ToggleGroupItem value="alterados" className="flex-1">
            <PencilLineIcon /> Alterados
          </ToggleGroupItem>
          <ToggleGroupItem value="excluidos" className="flex-1">
            <Trash2Icon /> Excluídos
          </ToggleGroupItem>
        </ToggleGroup>
      </PageHeader>

      {carregando ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : (
        <Card className="py-1">
          <CardContent className="px-2">
            {aba === "adicionados" ? (
              (adicionados.data?.itens.length ?? 0) === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Nada adicionado ainda.</p>
              ) : (
                <ul className="grid min-w-0 grid-cols-1">
                  {adicionados.data!.itens.map((t) => (
                    <div key={t.id} className="min-w-0">
                      <p className="px-2 pt-2 text-[11px] text-muted-foreground">adicionado em {quando(t.criado_em)}</p>
                      <LinhaTransacao
                        item={t}
                        mostrarData
                        onAbrir={setAberto}
                        acao={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Desfazer (excluir este registro)"
                            title="Desfazer: excluir"
                            className="shrink-0 text-muted-foreground"
                            onClick={() =>
                              setConfirmar({
                                titulo: "Desfazer este cadastro?",
                                texto: `O registro “${t.apelido ?? t.descricao}” (${formatarMoeda(t.valor)}) será excluído. Dá para restaurar depois na aba Excluídos.`,
                                acao: async () => {
                                  await excluirComBrick([t.id], async () => {
                                    const r = await db().from("transacoes").delete().eq("id", t.id)
                                    if (r.error) throw new Error(r.error.message)
                                  })
                                },
                              })
                            }
                          >
                            <Undo2Icon />
                          </Button>
                        }
                      />
                    </div>
                  ))}
                </ul>
              )
            ) : (historico.data?.itens.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {aba === "alterados" ? "Nenhuma alteração ainda." : "Nada excluído."}
              </p>
            ) : (
              <ul className="grid min-w-0 grid-cols-1 divide-y">
                {historico.data!.itens.map((h) => {
                  const antes = h.antes ?? {}
                  const nome = String(antes.apelido ?? antes.descricao ?? "Registro")
                  const campos = (h.campos_alterados ?? []).filter((c) => c !== "atualizado_em")
                  return (
                    <li key={h.id} className="flex min-w-0 items-start gap-1 px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() => void abrirPorId(h.registro_id)}
                        disabled={aba === "excluidos"}
                        className="min-w-0 flex-1 text-left disabled:cursor-default"
                      >
                        <p className="truncate text-sm">{nome}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {aba === "alterados" ? "alterado" : "excluído"} em {quando(h.criado_em)}
                          {aba === "excluidos" && ` · ${formatarMoeda(Number(antes.valor))} · ${dataCurta(String(antes.data))}`}
                        </p>
                        {aba === "alterados" && campos.length > 0 && (
                          <ul className="mt-1 grid gap-0.5 text-xs">
                            {campos.slice(0, 4).map((c) => (
                              <li key={c} className="truncate text-muted-foreground">
                                <span className="text-foreground/80">{NOMES_CAMPO[c] ?? c}:</span> {formatar(c, antes[c])} →{" "}
                                {formatar(c, h.depois?.[c])}
                              </li>
                            ))}
                          </ul>
                        )}
                      </button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0"
                        onClick={() =>
                          setConfirmar({
                            titulo: aba === "alterados" ? "Desfazer esta alteração?" : "Restaurar este registro?",
                            texto:
                              aba === "alterados"
                                ? `“${nome}” volta a ter os valores de antes (${campos.map((c) => NOMES_CAMPO[c] ?? c).join(", ")}).`
                                : `“${nome}” volta para a lista como estava antes de ser excluído.`,
                            acao: () => reverter(h),
                          })
                        }
                      >
                        {aba === "alterados" ? <Undo2Icon /> : <RotateCcwIcon />} {aba === "alterados" ? "Desfazer" : "Restaurar"}
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="mt-1 flex items-center justify-between border-t px-1 pt-2 pb-1">
              <Button variant="ghost" size="sm" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>
                <ChevronLeftIcon /> Mais novos
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {pagina + 1} de {paginas}
              </span>
              <Button variant="ghost" size="sm" disabled={pagina + 1 >= paginas} onClick={() => setPagina((p) => p + 1)}>
                Mais antigos <ChevronRightIcon />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!confirmar} onOpenChange={(o) => !o && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmar?.titulo}</AlertDialogTitle>
            <AlertDialogDescription>{confirmar?.texto}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const c = confirmar
                setConfirmar(null)
                if (!c) return
                c.acao()
                  .then(() => recarregarTudo())
                  .then(() => toast.success("Feito"))
                  .catch((e: Error) => !ehCancelamento(e) && toast.error("Não foi possível desfazer", { description: e.message }))
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {aberto && <DetalheTransacao item={aberto} onFechar={() => setAberto(null)} />}
    </>
  )
}
