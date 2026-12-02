import { useMemo, useState } from "react"
import { ChevronDownIcon, PencilIcon, RepeatIcon, WalletIcon, XCircleIcon } from "lucide-react"
import { EditarRecorrenciaDialog } from "./EditarRecorrencia"
import { ConfigPrevistos } from "@/pages/notificacoes/NotificacoesPage"
import { temLembretes } from "@/lib/hora"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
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
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  periodoDoCancelamento,
  useCancelarRecorrencia,
  useRecorrencias,
  type ModoCancelamento,
  type Serie,
} from "@/lib/api-recorrencias"
import { dataCurta, hojeISO, nomeCompetencia, primeiroDiaDoMes } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

type Filtro = "ativas" | "encerradas"

const mesCurto = (iso: string) =>
  new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 1)
    .toLocaleDateString("pt-BR", { month: "short", year: "2-digit" })
    .replace(". de ", "/")
    .replace(".", "")

export function RecorrenciasPage() {
  const recorrencias = useRecorrencias()
  const [filtro, setFiltro] = useState<Filtro>("ativas")
  const [cancelando, setCancelando] = useState<Serie | null>(null)
  const [editando, setEditando] = useState<Serie | null>(null)

  const { ativas, encerradas, totalDespesas, totalReceitas } = useMemo(() => {
    const todas = recorrencias.data ?? []
    const ativas = todas.filter((s) => s.futuras > 0).sort((a, b) => (a.proxima!.data < b.proxima!.data ? -1 : 1))
    const encerradas = todas.filter((s) => s.futuras === 0).sort((a, b) => (a.fim > b.fim ? -1 : 1))
    return {
      ativas,
      encerradas,
      totalDespesas: ativas.filter((s) => s.natureza === "despesa").reduce((a, s) => a + s.valorAtual, 0),
      totalReceitas: ativas.filter((s) => s.natureza === "receita").reduce((a, s) => a + s.valorAtual, 0),
    }
  }, [recorrencias.data])

  const lista = filtro === "ativas" ? ativas : encerradas

  return (
    <>
      <PageHeader titulo="Recorrências" descricao={DESCRICOES.recorrencias} />

      <Card className="mb-4 py-0">
        <CardContent className="grid grid-cols-3 gap-2 px-4 py-4">
          <div>
            <p className="text-xs text-muted-foreground">Ativas</p>
            <p className="text-base font-semibold tabular-nums">{ativas.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Saídas/mês</p>
            <p className="text-base font-semibold whitespace-nowrap text-rose-400 tabular-nums">{formatarMoeda(totalDespesas)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Entradas/mês</p>
            <p className="text-base font-semibold whitespace-nowrap text-emerald-400 tabular-nums">{formatarMoeda(totalReceitas)}</p>
          </div>
        </CardContent>
      </Card>

      <ToggleGroup type="single" variant="outline" size="sm" value={filtro} onValueChange={(v) => v && setFiltro(v as Filtro)} className="mb-4">
        <ToggleGroupItem value="ativas">Ativas ({ativas.length})</ToggleGroupItem>
        <ToggleGroupItem value="encerradas">Encerradas ({encerradas.length})</ToggleGroupItem>
      </ToggleGroup>

      {recorrencias.isLoading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : recorrencias.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{recorrencias.error.message}</CardContent>
        </Card>
      ) : lista.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-muted">
              <RepeatIcon className="size-5 text-muted-foreground" />
            </div>
            <p className="max-w-72 text-sm text-muted-foreground">
              {filtro === "ativas"
                ? "Nenhuma recorrência ativa. Ligue “Repetir todo mês” ao lançar uma compra no cartão ou um lançamento na conta."
                : "Nenhuma recorrência encerrada."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {lista.map((s) => (
            <SerieCard key={s.id} serie={s} onCancelar={() => setCancelando(s)} onEditar={() => setEditando(s)} />
          ))}
        </div>
      )}

      {temLembretes() && (
        <section className="mt-4 grid gap-3 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
          <div>
            <p className="text-sm font-medium">Notificações das recorrências</p>
            <p className="text-xs text-muted-foreground">Avisos no celular antes de cada conta recorrente em aberto (as mesmas regras de Mais → Notificações).</p>
          </div>
          <ConfigPrevistos />
        </section>
      )}

      <CancelarDialog serie={cancelando} onClose={() => setCancelando(null)} />
      <EditarRecorrenciaDialog serie={editando} onFechar={() => setEditando(null)} />
    </>
  )
}

function SerieCard({ serie: s, onCancelar, onEditar }: { serie: Serie; onCancelar: () => void; onEditar: () => void }) {
  const [aberto, setAberto] = useState(false)
  const hoje = hojeISO()
  const receita = s.natureza === "receita"

  return (
    <Card className="gap-0 py-0">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center gap-3 p-4 text-left">
        {s.onde.tipo === "cartao" ? (
          <BancoLogo banco={s.onde.banco} />
        ) : (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
            <WalletIcon className="size-4 text-muted-foreground" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{s.nome}</p>
          {s.apelido && <p className="truncate text-[11px] leading-tight text-muted-foreground/80">{s.descricao}</p>}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{s.onde.nome}</span>
            {s.categoria && <span>· {s.categoria}</span>}
            {s.entidade === "empresa" && (
              <Badge variant="outline" className="h-5 border-sky-500/40 px-1.5 text-sky-400">
                Empresa
              </Badge>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={cn("text-sm font-semibold whitespace-nowrap tabular-nums", receita ? "text-emerald-400" : "text-rose-400")}>
            {receita ? "+ " : "− "}
            {formatarMoeda(s.valorAtual)}
          </p>
          <p className="text-[11px] text-muted-foreground">por mês</p>
        </div>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
        <span>
          {mesCurto(s.inicio)} → {mesCurto(s.fim)}
          {s.proxima ? ` · próxima ${dataCurta(s.proxima.data)} · ${s.futuras} restante${s.futuras > 1 ? "s" : ""}` : " · encerrada"}
        </span>
        <span className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={onEditar} className="h-7">
            <PencilIcon /> Editar
          </Button>
          <Button variant="ghost" size="sm" onClick={onCancelar} className="h-7 text-rose-400 hover:text-rose-300">
            <XCircleIcon /> Cancelar
          </Button>
        </span>
      </div>

      {aberto && (
        <div className="flex flex-wrap gap-1.5 border-t px-4 py-3">
          {s.ocorrencias.map((o) => (
            <span
              key={o.id}
              title={`${dataCurta(o.data)} · ${formatarMoeda(o.valor)}`}
              className={cn(
                "rounded-md border px-1.5 py-0.5 text-[11px] tabular-nums",
                o.data < hoje ? "text-muted-foreground" : "border-foreground/20",
                primeiroDiaDoMes(o.data) === primeiroDiaDoMes(hoje) && "border-violet-500/60 text-violet-300",
              )}
            >
              {mesCurto(o.data)}
            </span>
          ))}
        </div>
      )}
    </Card>
  )
}

function CancelarDialog({ serie, onClose }: { serie: Serie | null; onClose: () => void }) {
  return (
    <Dialog open={!!serie} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">
        {serie && <CancelarForm key={serie.id} serie={serie} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function CancelarForm({ serie, onClose }: { serie: Serie; onClose: () => void }) {
  const cancelar = useCancelarRecorrencia()
  const mesAtual = primeiroDiaDoMes(hojeISO()).slice(0, 7)
  const [modo, setModo] = useState<ModoCancelamento["modo"]>("a-partir")
  const [mes, setMes] = useState(mesAtual < serie.inicio.slice(0, 7) ? serie.inicio.slice(0, 7) : mesAtual)
  const [de, setDe] = useState(mes)
  const [ate, setAte] = useState(mes)

  const cancelamento: ModoCancelamento =
    modo === "tudo" ? { modo } : modo === "a-partir" ? { modo, mes: `${mes}-01` } : { modo, de: `${de}-01`, ate: `${ate}-01` }
  const { de: inicio, ate: fim } = periodoDoCancelamento(cancelamento)
  const afetadas = serie.ocorrencias.filter((o) => (!inicio || o.data >= inicio) && (!fim || o.data <= fim))
  const passadas = afetadas.filter((o) => o.data < hojeISO())
  const valido = afetadas.length > 0 && (modo !== "intervalo" || de <= ate)

  async function confirmar() {
    try {
      const n = await cancelar.mutateAsync({ serie, cancelamento })
      toast.success(n > 1 ? `${n} lançamentos removidos` : "Lançamento removido")
      onClose()
    } catch (e) {
      toast.error("Não foi possível cancelar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Cancelar “{serie.nome}”</DialogTitle>
        <DialogDescription>
          {serie.ocorrencias.length} lançamentos, de {nomeCompetencia(serie.inicio).toLowerCase()} a{" "}
          {nomeCompetencia(serie.fim).toLowerCase()}. O que você quer remover?
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4">
        <ToggleGroup type="single" variant="outline" value={modo} onValueChange={(v) => v && setModo(v as typeof modo)} className="w-full">
          <ToggleGroupItem value="a-partir" className="flex-1">
            Daqui pra frente
          </ToggleGroupItem>
          <ToggleGroupItem value="intervalo" className="flex-1">
            Intervalo
          </ToggleGroupItem>
          <ToggleGroupItem value="tudo" className="flex-1">
            Tudo
          </ToggleGroupItem>
        </ToggleGroup>

        {modo === "a-partir" && (
          <div className="grid gap-2">
            <Label htmlFor="canc-mes">A partir do mês</Label>
            <Input id="canc-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
          </div>
        )}
        {modo === "intervalo" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="canc-de">De</Label>
              <Input id="canc-de" type="month" value={de} onChange={(e) => setDe(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="canc-ate">Até</Label>
              <Input id="canc-ate" type="month" value={ate} onChange={(e) => setAte(e.target.value)} />
            </div>
          </div>
        )}

        <div className={cn("rounded-lg px-3 py-2 text-sm", afetadas.length ? "bg-rose-500/10 text-rose-200" : "bg-muted")}>
          {afetadas.length === 0
            ? "Nenhum lançamento nesse período."
            : `Remove ${afetadas.length} lançamento${afetadas.length > 1 ? "s" : ""} (${formatarMoeda(afetadas.reduce((a, o) => a + o.valor, 0))}).`}
          {passadas.length > 0 && (
            <span className="block text-xs text-amber-300">
              {passadas.length} já passou{passadas.length > 1 ? "aram" : ""}: some{passadas.length > 1 ? "m" : ""} também das faturas e do
              saldo desses meses.
            </span>
          )}
          {modo === "intervalo" && de > ate && <span className="block text-xs">O mês inicial precisa ser antes do final.</span>}
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Voltar
        </Button>
        <Button variant="destructive" onClick={() => void confirmar()} disabled={!valido || cancelar.isPending}>
          {cancelar.isPending ? "Removendo..." : "Cancelar recorrência"}
        </Button>
      </DialogFooter>
    </>
  )
}
