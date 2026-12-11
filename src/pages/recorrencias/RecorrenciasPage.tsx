import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDownIcon, PencilIcon, PinIcon, PinOffIcon, RepeatIcon, SearchIcon, WalletIcon, XCircleIcon } from "lucide-react"
import { EditarRecorrenciaDialog } from "./EditarRecorrencia"
import { ConfigPrevistos } from "@/pages/notificacoes/NotificacoesPage"
import { temLembretes } from "@/lib/hora"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { combinaTransacao } from "@/components/Pecas"
import { chaveNome } from "@/lib/categorias"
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
import { useCalendarioFixo } from "@/lib/prefRecorrencias"
import { areaDeRolagem } from "@/lib/rolagem"

type Filtro = "ativas" | "encerradas"

const mesCurto = (iso: string) =>
  new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 1)
    .toLocaleDateString("pt-BR", { month: "short", year: "2-digit" })
    .replace(". de ", "/")
    .replace(".", "")

/** Dia do mês em que a série cai (pela próxima; encerrada, pela última) */
const diaDa = (s: Serie) => Number((s.proxima?.data ?? s.ocorrencias.at(-1)?.data ?? s.fim).slice(8, 10))

/** Busca: nome, original, categoria, conta/cartão, valor, dia ("10", "dia 10") ou data ("10/12") */
function combinaSerie(q: string, s: Serie) {
  const texto = q.trim()
  if (!texto) return true
  if (combinaTransacao(texto, { descricao: s.descricao, apelido: s.apelido ?? s.nome, categoria: s.categoria ? { nome: s.categoria } : null }, s.valorAtual, chaveNome)) return true
  if (chaveNome(s.onde.nome).includes(chaveNome(texto))) return true
  const dia = texto.match(/^(?:dia\s*)?(\d{1,2})$/i)
  if (dia && Number(dia[1]) === diaDa(s)) return true
  if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(texto)) return s.ocorrencias.some((o) => dataCurta(o.data).startsWith(texto) || `${o.data.slice(8, 10)}/${o.data.slice(5, 7)}/${o.data.slice(0, 4)}`.startsWith(texto))
  return false
}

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

  const [busca, setBusca] = useState("")
  const lista = (filtro === "ativas" ? ativas : encerradas).filter((s) => combinaSerie(busca, s))
  // Agrupadas pelo dia do mês em que caem (1 → 31)
  const porDia = useMemo(() => {
    const mapa = new Map<number, Serie[]>()
    for (const s of lista) mapa.set(diaDa(s), [...(mapa.get(diaDa(s)) ?? []), s])
    return [...mapa.entries()].sort((a, b) => a[0] - b[0])
  }, [lista])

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

      <ToggleGroup type="single" variant="outline" size="sm" value={filtro} onValueChange={(v) => v && setFiltro(v as Filtro)} className="mb-3">
        <ToggleGroupItem value="ativas">Ativas ({ativas.length})</ToggleGroupItem>
        <ToggleGroupItem value="encerradas">Encerradas ({encerradas.length})</ToggleGroupItem>
      </ToggleGroup>

      <div className="relative mb-3">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, categoria, conta, valor, dia ou data" className="h-9 pl-9" />
      </div>

      {!recorrencias.isLoading && lista.length > 0 && <MapaDoMes porDia={porDia} />}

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
              {busca.trim()
                ? "Nada encontrado com essa busca."
                : filtro === "ativas"
                ? "Nenhuma recorrência ativa. Ligue “Repetir todo mês” ao lançar uma compra no cartão ou um lançamento na conta."
                : "Nenhuma recorrência encerrada."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {porDia.map(([dia, series]) => (
            <GrupoDoDia key={dia} dia={dia} series={series} onCancelar={setCancelando} onEditar={setEditando} />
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

/**
 * Os dias do mês (1 a 31) com bolinhas onde cai alguma recorrência; tocar leva ao dia.
 * Fixo (padrão, em Configurações): gruda logo abaixo do cabeçalho e só a lista rola.
 * O alfinete solta/prende na hora, sem mudar a configuração.
 */
function MapaDoMes({ porDia }: { porDia: [number, Serie[]][] }) {
  const hoje = Number(hojeISO().slice(8, 10))
  const mapa = new Map(porDia)
  const fixoConfig = useCalendarioFixo()
  const [fixo, setFixo] = useState(fixoConfig)
  useEffect(() => setFixo(fixoConfig), [fixoConfig])
  const ref = useRef<HTMLDivElement>(null)

  /** Rola até o dia deixando o título "Todo dia N" visível abaixo do cabeçalho (e do calendário fixo) */
  function irPara(d: number) {
    const area = areaDeRolagem()
    const alvo = document.getElementById(`rec-dia-${d}`)
    if (!area || !alvo) return
    const cab = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--altura-cabecalho")) || 0
    const cal = fixo ? (ref.current?.offsetHeight ?? 0) : 0
    const topo = area.scrollTop + alvo.getBoundingClientRect().top - area.getBoundingClientRect().top - cab - cal - 12
    area.scrollTo({ top: Math.max(0, topo), behavior: "smooth" })
  }

  return (
    <div ref={ref} className={cn("mb-4", fixo && "sticky top-[var(--altura-cabecalho,0px)] z-20 -mx-4 bg-background px-4 pb-2 md:-mx-8 md:px-8")}>
      <Card className="relative gap-0 py-0">
        <button
          type="button"
          onClick={() => setFixo((f) => !f)}
          aria-pressed={fixo}
          aria-label={fixo ? "Soltar o calendário (rola junto)" : "Fixar o calendário no topo"}
          title={fixo ? "Soltar o calendário (rola junto)" : "Fixar o calendário no topo"}
          className={cn(
            // No canto de baixo, onde sobram casas vazias depois do 31
            "absolute right-2 bottom-2 z-10 flex h-8 items-center gap-1 rounded-lg border bg-card px-2 text-[11px] shadow-sm",
            fixo ? "text-violet-300" : "text-muted-foreground",
          )}
        >
          {fixo ? <PinIcon className="size-3.5" /> : <PinOffIcon className="size-3.5" />}
          {fixo ? "Fixo" : "Solto"}
        </button>
        <CardContent className={cn("grid grid-cols-7 gap-1 sm:grid-cols-[repeat(16,minmax(0,1fr))]", fixo ? "p-2" : "p-3")}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
            const series = mapa.get(d) ?? []
            const saidas = series.filter((s) => s.natureza === "despesa").length
            const entradas = series.length - saidas
            return (
              <button
                key={d}
                type="button"
                disabled={!series.length}
                onClick={() => irPara(d)}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-lg text-xs tabular-nums",
                  // Fixo: mais baixo, para sobrar tela para a lista
                  fixo ? "h-9" : "aspect-square",
                  series.length ? "bg-muted/60 font-semibold text-foreground" : "text-muted-foreground/50",
                  d === hoje && "ring-2 ring-violet-500/70",
                )}
              >
                {d}
                <span className="flex h-1.5 gap-0.5">
                  {saidas > 0 && <span className="size-1.5 rounded-full bg-rose-400" />}
                  {entradas > 0 && <span className="size-1.5 rounded-full bg-emerald-400" />}
                  {series.length > 2 && <span className="size-1.5 rounded-full bg-muted-foreground" />}
                </span>
              </button>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}

function GrupoDoDia({ dia, series, onCancelar, onEditar }: { dia: number; series: Serie[]; onCancelar: (s: Serie) => void; onEditar: (s: Serie) => void }) {
  const hoje = Number(hojeISO().slice(8, 10))
  const saidas = series.filter((s) => s.natureza === "despesa").reduce((a, s) => a + s.valorAtual, 0)
  const entradas = series.filter((s) => s.natureza === "receita").reduce((a, s) => a + s.valorAtual, 0)
  return (
    <section id={`rec-dia-${dia}`} className="scroll-mt-24">
      <div className="mb-1.5 flex items-center gap-3 px-1">
        <span
          className={cn(
            "flex size-10 shrink-0 flex-col items-center justify-center rounded-xl border bg-card leading-none",
            dia === hoje && "border-violet-500/70 bg-violet-500/15",
          )}
        >
          <span className="text-[9px] text-muted-foreground uppercase">dia</span>
          <span className="text-base font-semibold tabular-nums">{String(dia).padStart(2, "0")}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            Todo dia {dia}
            {dia === hoje && <Badge className="ml-2 h-4 px-1.5 text-[10px]">Hoje</Badge>}
            {dia > hoje && dia - hoje <= 3 && <span className="ml-2 text-xs text-amber-300">em {dia - hoje} dia{dia - hoje > 1 ? "s" : ""}</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            {series.length} recorrência{series.length > 1 ? "s" : ""}
            {saidas > 0 && <span className="text-rose-400"> · − {formatarMoeda(saidas)}</span>}
            {entradas > 0 && <span className="text-emerald-400"> · + {formatarMoeda(entradas)}</span>}
          </p>
        </div>
      </div>
      <div className="grid gap-2 border-l-2 border-muted pl-3 ml-5">
        {series.map((s) => (
          <SerieCard key={s.id} serie={s} onCancelar={() => onCancelar(s)} onEditar={() => onEditar(s)} />
        ))}
      </div>
    </section>
  )
}

function SituacaoNoMes({ serie: s }: { serie: Serie }) {
  const hoje = hojeISO()
  const o = s.ocorrencias.find((x) => primeiroDiaDoMes(x.data) === primeiroDiaDoMes(hoje))
  if (!o) return null
  const [rotulo, classe] =
    o.status === "pago"
      ? ["paga este mês", "border-emerald-500/40 text-emerald-400"]
      : o.data < hoje
        ? ["atrasada", "border-amber-500/50 text-amber-400"]
        : o.data === hoje
          ? ["vence hoje", "border-violet-500/60 text-violet-300"]
          : ["em aberto", "border-dashed border-indigo-400/60 text-indigo-300"]
  return (
    <Badge variant="outline" className={cn("h-5 px-1.5", classe)}>
      {rotulo}
    </Badge>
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
            <SituacaoNoMes serie={s} />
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
