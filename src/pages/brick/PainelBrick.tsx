// Painel do Brick: faturamento, lucro, quantidade vendida, investimento, estoque e meta do mês.
// A meta é comparada com o LUCRO (aparelhos + adicionais), como no Brick original.
import { useMemo, useState } from "react"
import { BoxIcon, CircleDollarSignIcon, PackageIcon, PencilIcon, TargetIcon, Trash2Icon, TrendingUpIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"

import { MesNavegador } from "@/components/MesNavegador"
import { MoneyInput } from "@/components/MoneyInput"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { emEstoque, excluirMeta, salvarMeta, totaisDaVenda, useInvalidarBrick, useMetas, type ProdutoCompleto } from "@/lib/api-brick"
import { hojeISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const noMes = (data: string | null | undefined, mes: string) => !!data && data.slice(0, 7) === mes.slice(0, 7)
const nomeMesCurto = (mes: string) =>
  new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")

/** Números de um mês (vendas pela data da venda, compras pela data da compra) */
export function numerosDoMes(produtos: ProdutoCompleto[], mes: string) {
  const vendidos = produtos.filter((p) => p.status === "vendido" && noMes(p.data_venda, mes))
  const t = vendidos.map(totaisDaVenda)
  const soma = (f: (x: ReturnType<typeof totaisDaVenda>) => number) => t.reduce((a, x) => a + f(x), 0)
  const comprados = produtos.filter((p) => noMes(p.dtcompra, mes))
  return {
    qtdAparelhos: vendidos.length,
    qtdAdicionais: soma((x) => x.qtdAdic),
    faturamentoAparelhos: soma((x) => x.valorAparelho),
    faturamentoAdicionais: soma((x) => x.valorAdic),
    faturamento: soma((x) => x.valorTotal),
    lucroAparelhos: soma((x) => x.lucroAparelho),
    lucroAdicionais: soma((x) => x.lucroAdic),
    lucro: soma((x) => x.lucroTotal),
    qtdComprados: comprados.length,
    investido: comprados.reduce((a, p) => a + (p.custo_total ?? 0), 0),
  }
}

function Indicador({ titulo, valor, linhas, icon: Icon, classe }: { titulo: string; valor: string; linhas: string[]; icon: LucideIcon; classe?: string }) {
  return (
    <Card className="gap-1 px-4 py-3">
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {titulo} <Icon className="size-4 shrink-0" />
      </p>
      <p className={cn("text-lg font-semibold tracking-tight tabular-nums", classe)}>{valor}</p>
      {linhas.map((l) => (
        <p key={l} className="text-[11px] leading-snug text-muted-foreground">
          {l}
        </p>
      ))}
    </Card>
  )
}

export function PainelBrick({ produtos }: { produtos: ProdutoCompleto[] }) {
  const [mes, setMes] = useState(primeiroDiaDoMes(hojeISO()))
  const metas = useMetas()
  const [editandoMeta, setEditandoMeta] = useState(false)
  const [listaMetas, setListaMetas] = useState(false)
  const m = useMemo(() => numerosDoMes(produtos, mes), [produtos, mes])
  const estoque = useMemo(() => {
    const e = produtos.filter((p) => emEstoque(p.status))
    const custo = e.reduce((a, p) => a + (p.custo_total ?? 0), 0)
    const previsto = e.reduce((a, p) => a + (p.preco_venda ?? 0), 0)
    return { qtd: e.length, custo, previsto, lucroEstimado: previsto - custo }
  }, [produtos])
  const meta = metas.data?.find((x) => x.data.slice(0, 7) === mes.slice(0, 7))
  const pct = meta && meta.meta > 0 ? Math.round((m.lucro / meta.meta) * 100) : 0
  // Últimos 6 meses (até o escolhido)
  const seis = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => somarMeses(mes, i - 5)).map((x) => ({
        mes: x,
        ...numerosDoMes(produtos, x),
        meta: metas.data?.find((mm) => mm.data.slice(0, 7) === x.slice(0, 7))?.meta ?? 0,
      })),
    [produtos, mes, metas.data],
  )
  const maior = Math.max(1, ...seis.map((s) => Math.max(s.faturamento, s.meta)))

  return (
    <div className="grid min-w-0 gap-3">
      <MesNavegador mes={mes} onChange={setMes} solto />

      {/* Meta do mês (comparada com o lucro) */}
      <Card className="gap-2 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <TargetIcon className="size-4 text-muted-foreground" /> Meta de lucro do mês
          </p>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="h-7" onClick={() => setEditandoMeta(true)}>
              <PencilIcon /> {meta ? "Alterar" : "Definir"}
            </Button>
            <Button variant="ghost" size="sm" className="h-7" onClick={() => setListaMetas(true)}>
              Metas
            </Button>
          </div>
        </div>
        {meta ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-lg font-semibold tabular-nums">
                {formatarMoeda(m.lucro)} <span className="text-sm font-normal text-muted-foreground">de {formatarMoeda(meta.meta)}</span>
              </p>
              <span className={cn("text-sm font-medium", pct >= 100 ? "text-emerald-400" : "text-muted-foreground")}>{pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={cn("h-full rounded-full", pct >= 100 ? "bg-emerald-500" : "bg-primary")} style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">
              {m.lucro >= meta.meta ? "Meta batida." : `Faltam ${formatarMoeda(meta.meta - m.lucro)}.`} Conta o lucro dos aparelhos e dos adicionais (como no Brick).
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Sem meta para este mês.</p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Indicador
          titulo="Faturamento"
          valor={formatarMoeda(m.faturamento)}
          icon={CircleDollarSignIcon}
          linhas={[`Aparelhos ${formatarMoeda(m.faturamentoAparelhos)}`, `Adicionais ${formatarMoeda(m.faturamentoAdicionais)}`]}
        />
        <Indicador
          titulo="Lucro"
          valor={formatarMoeda(m.lucro)}
          icon={TrendingUpIcon}
          classe={m.lucro > 0 ? "text-emerald-400" : undefined}
          linhas={[`Aparelhos ${formatarMoeda(m.lucroAparelhos)}`, `Adicionais ${formatarMoeda(m.lucroAdicionais)}`]}
        />
        <Indicador
          titulo="Vendidos no mês"
          valor={`${m.qtdAparelhos} aparelho${m.qtdAparelhos === 1 ? "" : "s"}`}
          icon={PackageIcon}
          linhas={[`${m.qtdAdicionais} adicional(is)`, m.faturamento > 0 ? `Margem ${((m.lucro / m.faturamento) * 100).toFixed(1)}%` : "—"]}
        />
        <Indicador
          titulo="Investido no mês"
          valor={formatarMoeda(m.investido)}
          icon={BoxIcon}
          linhas={[`Custo total de ${m.qtdComprados} comprado(s) no mês`, "Inclui custos adicionais e devolvidos"]}
        />
      </div>

      <Card className="gap-1.5 px-4 py-3">
        <p className="text-sm font-medium">Estoque agora</p>
        <p className="text-xs text-muted-foreground">Disponíveis, reservados e em consignação ({estoque.qtd} aparelho{estoque.qtd === 1 ? "" : "s"}). Devolvidos e vendidos ficam fora.</p>
        <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
          <div>
            <span className="block text-muted-foreground">A custo</span>
            <span className="font-medium tabular-nums">{formatarMoeda(estoque.custo)}</span>
          </div>
          <div>
            <span className="block text-muted-foreground">Preço previsto</span>
            <span className="font-medium tabular-nums">{formatarMoeda(estoque.previsto)}</span>
          </div>
          <div>
            <span className="block text-muted-foreground">Lucro estimado</span>
            <span className="font-medium text-emerald-400 tabular-nums">{formatarMoeda(estoque.lucroEstimado)}</span>
          </div>
        </div>
      </Card>

      {/* Últimos 6 meses: faturamento (barra), lucro (parte verde) e meta (traço) */}
      <Card className="gap-2 px-4 py-3">
        <p className="text-sm font-medium">Últimos 6 meses</p>
        <div className="flex h-36 items-end gap-2">
          {seis.map((s) => (
            <button key={s.mes} type="button" onClick={() => setMes(s.mes)} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <div className="relative flex w-full flex-1 items-end">
                <div className={cn("relative w-full rounded-t-md bg-muted", s.mes === mes && "ring-1 ring-primary")} style={{ height: `${(s.faturamento / maior) * 100}%` }}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-md bg-emerald-500/70" style={{ height: s.faturamento > 0 ? `${Math.max(0, Math.min(100, (s.lucro / s.faturamento) * 100))}%` : 0 }} />
                </div>
                {s.meta > 0 && <div className="absolute inset-x-0 border-t-2 border-dashed border-amber-300" style={{ bottom: `${(s.meta / maior) * 100}%` }} />}
              </div>
              <span className={cn("text-[10px] text-muted-foreground", s.mes === mes && "font-semibold text-foreground")}>{nomeMesCurto(s.mes)}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">Barra: faturamento · verde: lucro · traço: meta. Toque num mês para ver os números.</p>
      </Card>

      <MetaDialog aberto={editandoMeta} mes={mes} valorAtual={meta?.meta ?? null} onFechar={() => setEditandoMeta(false)} />
      <ListaMetasDialog aberto={listaMetas} onFechar={() => setListaMetas(false)} />
    </div>
  )
}

function MetaDialog({ aberto, mes, valorAtual, onFechar }: { aberto: boolean; mes: string; valorAtual: number | null; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{aberto && <FormMeta mesInicial={mes} valorAtual={valorAtual} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormMeta({ mesInicial, valorAtual, onFechar }: { mesInicial: string; valorAtual: number | null; onFechar: () => void }) {
  const invalidar = useInvalidarBrick()
  const [mes, setMes] = useState(mesInicial.slice(0, 7))
  const [valor, setValor] = useState<number | null>(valorAtual)
  const [salvando, setSalvando] = useState(false)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Meta do mês</DialogTitle>
        <DialogDescription>Uma meta por mês. Ela é comparada com o lucro (aparelhos + adicionais). Salvar outra no mesmo mês substitui.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="meta-mes">Mês</Label>
          <Input id="meta-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meta-valor">Valor da meta</Label>
          <MoneyInput id="meta-valor" value={valor} onValueChange={setValor} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={!valor || valor <= 0 || !mes || salvando}
          onClick={() => {
            setSalvando(true)
            void salvarMeta(mes, valor!)
              .then(() => invalidar())
              .then(() => {
                toast.success("Meta salva")
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Salvar
        </Button>
      </DialogFooter>
    </>
  )
}

function ListaMetasDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const metas = useMetas()
  const invalidar = useInvalidarBrick()
  const [editando, setEditando] = useState<{ mes: string; valor: number } | null>(null)
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Metas</DialogTitle>
          <DialogDescription>Meta de lucro de cada mês.</DialogDescription>
        </DialogHeader>
        {(metas.data?.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma meta cadastrada.</p>
        ) : (
          <ul className="grid gap-1">
            {metas.data!.map((mt) => (
              <li key={mt.id} className="flex items-center gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
                <span className="flex-1">
                  {mt.data.slice(5, 7)}/{mt.data.slice(0, 4)}
                </span>
                <span className="tabular-nums">{formatarMoeda(mt.meta)}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Editar meta" onClick={() => setEditando({ mes: mt.data, valor: mt.meta })}>
                  <PencilIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Excluir meta"
                  onClick={async () => {
                    if (!(await perguntar({ titulo: "Excluir esta meta?", descricao: `${mt.data.slice(5, 7)}/${mt.data.slice(0, 4)} · ${formatarMoeda(mt.meta)}`, sim: "Excluir", nao: "Cancelar" }))) return
                    void excluirMeta(mt.id)
                      .then(() => invalidar())
                      .then(() => toast.success("Meta excluída"))
                      .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
                  }}
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setEditando({ mes: primeiroDiaDoMes(hojeISO()), valor: 0 })}>
            Nova meta
          </Button>
        </DialogFooter>
        <MetaDialog aberto={!!editando} mes={editando?.mes ?? hojeISO()} valorAtual={editando?.valor || null} onFechar={() => setEditando(null)} />
      </DialogContent>
    </Dialog>
  )
}
