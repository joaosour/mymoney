// Notificações: este aparelho, avisos automáticos (resumo do dia, saldos, atrasados, previstos e
// faturas), próximos lembretes e enviados, e o que foi silenciado.
import { useState } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { AlertTriangleIcon, ArrowLeftRightIcon, BellRingIcon, CalendarClockIcon, CreditCardIcon, LandmarkIcon, ListIcon, PiggyBankIcon, PlusIcon, Trash2Icon, Undo2Icon, XIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"

import { ConfigAvisosBanco } from "@/components/AvisosBanco"
import { ConfigNotificacoes, LembreteDialog, ListaLembretes } from "@/components/Lembretes"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { temLembretes } from "@/lib/hora"
import { excluirLembrete, useInvalidarLembretes, useProximosLembretes, type Lembrete } from "@/lib/notificacoes"
import { descreverRegra, horasDoAviso, useNotificacoesAuto, type AvisoDiario as AvisoDiarioT, type NotificacoesAuto, type RegraLembrete } from "@/lib/notificacoesAuto"
import { supabase } from "@/lib/supabase"
import { ALERTA_BANCO_PADRAO } from "@/lib/alertaBanco"
import { DESCRICOES } from "@/navigation"
import { cn } from "@/lib/utils"

export function NotificacoesPage() {
  return (
    <>
      <PageHeader titulo="Notificações" descricao={DESCRICOES.notificacoes} />
      <div className="grid min-w-0 gap-4">
        <ConfigNotificacoes />
        <ConfigAvisosBanco />
        {temLembretes() && (
          <>
            <AvisosAutomaticos />
            <Lembretes />
          </>
        )}
      </div>
    </>
  )
}

function Cartao({ titulo, descricao, children }: { titulo: string; descricao?: string; children: import("react").ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
      <div>
        <p className="text-sm font-medium">{titulo}</p>
        {descricao && <p className="text-xs text-muted-foreground">{descricao}</p>}
      </div>
      {children}
    </section>
  )
}

/** Liga/desliga + horários de um aviso diário (dá para ter vários no dia) */
function AvisoDiario({
  titulo,
  descricao,
  valor,
  onMudar,
}: {
  titulo: string
  descricao: string
  valor: AvisoDiarioT
  onMudar: (v: AvisoDiarioT) => void
}) {
  const horas = horasDoAviso(valor)
  const [nova, setNova] = useState("")
  // O 1º horário continua em `hora` (o servidor antigo e a chave do aviso usam ele)
  const mudarHoras = (lista: string[]) => {
    const ordenada = [...new Set(lista)].sort()
    if (!ordenada.length) return
    // Mantém o 1º horário original na frente, se ainda existir (não repete o aviso de hoje)
    const primeiro = ordenada.includes(valor.hora) ? valor.hora : ordenada[0]
    onMudar({ ...valor, hora: primeiro, horas: [primeiro, ...ordenada.filter((h) => h !== primeiro)] })
  }
  return (
    <div className="grid gap-2 rounded-lg bg-muted/40 p-3">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0">
          {titulo}
          <span className="block text-xs text-muted-foreground">{descricao}</span>
        </span>
        <Switch checked={valor.ativo} onCheckedChange={(ativo) => onMudar({ ...valor, ativo })} />
      </label>
      {valor.ativo && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          Todo dia às
          {[...horas].sort().map((h) => (
            <span key={h} className="inline-flex h-7 items-center gap-0.5 rounded-full border bg-background pr-0.5 pl-2.5 font-medium text-foreground tabular-nums">
              {h}
              <button
                type="button"
                aria-label={`Tirar ${h}`}
                disabled={horas.length === 1}
                onClick={() => mudarHoras(horas.filter((x) => x !== h))}
                className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30"
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <Input type="time" step={60} className="campo-compacto h-7 w-24" value={nova} onChange={(e) => setNova(e.target.value)} aria-label="Novo horário" />
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2"
              disabled={!nova || horas.includes(nova)}
              onClick={() => {
                mudarHoras([...horas, nova])
                setNova("")
              }}
            >
              <PlusIcon /> Horário
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}

/** Lista de regras ("1 dia antes às 9h", "1h antes"...) com adicionar/remover */
export function EditorRegras({ regras, onMudar, comHoras }: { regras: RegraLembrete[]; onMudar: (r: RegraLembrete[]) => void; comHoras: boolean }) {
  const [tipo, setTipo] = useState<RegraLembrete["tipo"]>("dias_antes")
  const [dias, setDias] = useState(1)
  const [horas, setHoras] = useState(1)
  const [hora, setHora] = useState("09:00")
  const nova = (): RegraLembrete => (tipo === "dias_antes" ? { tipo, dias, hora } : tipo === "no_dia" ? { tipo, hora } : { tipo, horas })
  const tipos: [RegraLembrete["tipo"], string][] = [
    ["dias_antes", "Dias antes"],
    ["no_dia", "No dia"],
    ...(comHoras ? ([["horas_antes", "Horas antes"]] as [RegraLembrete["tipo"], string][]) : []),
  ]
  return (
    <div className="grid gap-2">
      {regras.length > 0 ? (
        <ul className="grid gap-1">
          {regras.map((r, i) => (
            <li key={i} className="flex items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
              <BellRingIcon className="size-3.5 text-amber-300" />
              <span className="min-w-0 flex-1">{descreverRegra(r)}</span>
              <Button variant="ghost" size="icon-sm" className="size-7" aria-label="Remover regra" onClick={() => onMudar(regras.filter((_, k) => k !== i))}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Nenhuma regra: adicione abaixo.</p>
      )}
      <div className="grid gap-2 rounded-lg border border-dashed p-2">
        <div className="flex flex-wrap gap-1">
          {tipos.map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => setTipo(v)}
              className={cn(
                "rounded-md border border-dashed px-2 py-1 text-[11px] font-medium text-muted-foreground",
                tipo === v && "border-solid border-primary bg-primary text-primary-foreground",
              )}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {tipo === "dias_antes" && (
            <>
              <Input type="number" min={1} max={30} className="campo-compacto h-8 w-16" value={dias} onChange={(e) => setDias(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
              dia(s) antes, às
            </>
          )}
          {tipo === "no_dia" && "No dia, às"}
          {tipo !== "horas_antes" && <Input type="time" step={60} className="campo-compacto h-8 w-28" value={hora} onChange={(e) => e.target.value && setHora(e.target.value)} />}
          {tipo === "horas_antes" && (
            <>
              <Input type="number" min={1} max={24} className="campo-compacto h-8 w-16" value={horas} onChange={(e) => setHoras(Math.max(1, Math.min(24, Number(e.target.value) || 1)))} />
              hora(s) antes do horário do registro
            </>
          )}
          <Button size="sm" variant="outline" className="h-8" onClick={() => onMudar([...regras, nova()])}>
            <PlusIcon /> Adicionar
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Regras dos previstos/recorrentes (também usado na tela Recorrências) */
export function ConfigPrevistos() {
  const { atual, gravar } = useNotificacoesAuto()
  const mudar = (p: NotificacoesAuto["previstos"]) =>
    void gravar({ ...atual, previstos: p })
      .then(() => toast.success("Notificações dos previstos salvas"))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: (e as Error).message }))
  const p = atual.previstos
  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0">
          Avisar dos previstos em aberto
          <span className="block text-xs text-muted-foreground">Contas a pagar e a receber ainda não confirmadas. Os sem hora usam as regras por dia.</span>
        </span>
        <Switch checked={p.ativo} onCheckedChange={(ativo) => mudar({ ...p, ativo })} />
      </label>
      {p.ativo && (
        <>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["recorrentes", "Só os recorrentes"],
                ["todos", "Todos os previstos"],
              ] as const
            ).map(([v, r]) => (
              <button
                key={v}
                type="button"
                onClick={() => mudar({ ...p, alcance: v })}
                className={cn(
                  "rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                  p.alcance === v && "border-solid border-primary bg-primary text-primary-foreground",
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <EditorRegras regras={p.regras} comHoras onMudar={(regras) => mudar({ ...p, regras })} />
        </>
      )}
    </div>
  )
}

function AvisosAutomaticos() {
  const { atual, gravar } = useNotificacoesAuto()
  const alerta = { ...ALERTA_BANCO_PADRAO, ...(atual.alertaBanco ?? {}) }
  const orc = atual.orcamento ?? { ativo: false, limites: [80, 100] }
  const [novoLimite, setNovoLimite] = useState("")
  const salvar = (novo: NotificacoesAuto) =>
    void gravar(novo)
      .then(() => toast.success("Notificações salvas"))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
  return (
    <>
      <Cartao titulo="Avisos de todo dia" descricao="Chegam nos horários escolhidos (no fuso deste aparelho). Dá para ter mais de um horário em cada aviso.">
        <AvisoDiario
          titulo="Resumo do dia"
          descricao="Quanto entrou e saiu hoje (e no cartão)."
          valor={atual.resumoDia}
          onMudar={(resumoDia) => salvar({ ...atual, resumoDia })}
        />
        <AvisoDiario
          titulo="Saldo de cada banco"
          descricao="Para conferir com o app do banco sem abrir o MyMoney."
          valor={atual.saldos}
          onMudar={(saldos) => salvar({ ...atual, saldos })}
        />
        <AvisoDiario
          titulo="Pendências atrasadas"
          descricao="Previstos vencidos e faturas vencidas não pagas."
          valor={atual.atrasados}
          onMudar={(atrasados) => salvar({ ...atual, atrasados })}
        />
      </Cartao>
      <Cartao titulo="Previstos e recorrentes" descricao="Antes da data de cada conta a pagar ou a receber em aberto.">
        <ConfigPrevistos />
      </Cartao>
      <Cartao titulo="Alerta de banco (Pessoal × Empresa)" descricao="Quando um banco não vai dar conta da sua parte num dia (a mesma conta da Projeção). Agendado ao abrir o Início neste aparelho.">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Avisar antes</span>
          <Switch checked={alerta.ativo} onCheckedChange={(ativo) => salvar({ ...atual, alertaBanco: { ...alerta, ativo } })} />
        </label>
        {alerta.ativo && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Input
              type="number"
              min={1}
              max={10}
              className="campo-compacto h-8 w-16"
              value={alerta.dias}
              onChange={(e) => salvar({ ...atual, alertaBanco: { ...alerta, dias: Math.max(1, Math.min(10, Number(e.target.value) || 3)) } })}
            />
            dia(s) antes, às
            <Input type="time" step={60} className="campo-compacto h-8 w-28" value={alerta.hora} onChange={(e) => e.target.value && salvar({ ...atual, alertaBanco: { ...alerta, hora: e.target.value } })} />
          </label>
        )}
      </Cartao>
      <Cartao titulo="Orçamento" descricao="Quando uma categoria passa de uma parte do orçado no mês (ex.: “Alimentação já usou 80%”). Um aviso por categoria e limite no mês, das 8h às 22h.">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Avisar</span>
          <Switch checked={orc.ativo} onCheckedChange={(ativo) => salvar({ ...atual, orcamento: { ...orc, ativo } })} />
        </label>
        {orc.ativo && (
          <div className="flex flex-wrap items-center gap-1.5">
            {[...orc.limites]
              .sort((a, b) => a - b)
              .map((l) => (
                <span key={l} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2.5 text-xs tabular-nums">
                  {l}%
                  <button
                    type="button"
                    aria-label={`Tirar o limite de ${l}%`}
                    className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                    onClick={() => salvar({ ...atual, orcamento: { ...orc, limites: orc.limites.filter((x) => x !== l) } })}
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ))}
            <Input
              inputMode="numeric"
              placeholder="%"
              aria-label="Novo limite em %"
              className="campo-compacto h-7 w-14 text-xs"
              value={novoLimite}
              onChange={(e) => setNovoLimite(e.target.value.replace(/\D/g, ""))}
            />
            <Button
              size="xs"
              variant="outline"
              disabled={!novoLimite || Number(novoLimite) < 1 || orc.limites.includes(Number(novoLimite))}
              onClick={() => {
                salvar({ ...atual, orcamento: { ...orc, limites: [...orc.limites, Math.min(300, Number(novoLimite))] } })
                setNovoLimite("")
              }}
            >
              <PlusIcon /> Limite
            </Button>
          </div>
        )}
      </Cartao>
      <Cartao titulo="Faturas" descricao="Antes do vencimento das faturas ainda não pagas.">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Avisar das faturas</span>
          <Switch checked={atual.faturas.ativo} onCheckedChange={(ativo) => salvar({ ...atual, faturas: { ...atual.faturas, ativo } })} />
        </label>
        {atual.faturas.ativo && (
          <EditorRegras regras={atual.faturas.regras} comHoras={false} onMudar={(regras) => salvar({ ...atual, faturas: { ...atual.faturas, regras } })} />
        )}
      </Cartao>
      {atual.silenciados.length > 0 && (
        <Cartao titulo="Silenciados" descricao="Registros que não geram mais avisos automáticos.">
          <ul className="grid gap-1">
            {atual.silenciados.map((id) => (
              <li key={id} className="flex items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                <span className="min-w-0 flex-1 truncate">
                  <NomeSilenciado id={id} />
                </span>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => salvar({ ...atual, silenciados: atual.silenciados.filter((x) => x !== id) })}>
                  <Undo2Icon /> Voltar a avisar
                </Button>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </>
  )
}

/** Nome de um registro silenciado (transação, recorrência ou fatura) */
function NomeSilenciado({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["lembretes", "silenciado", id],
    enabled: !!supabase,
    queryFn: async () => {
      const t = await supabase!.from("transacoes").select("descricao, apelido").or(`id.eq.${id},recorrencia_id.eq.${id}`).limit(1)
      const x = t.data?.[0]
      if (x) return (x.apelido as string) || (x.descricao as string)
      const f = await supabase!.from("vw_faturas_resumo").select("cartao_nome, competencia").eq("id", id).maybeSingle()
      return f.data ? `Fatura ${f.data.cartao_nome} (${String(f.data.competencia).slice(0, 7)})` : "Registro"
    },
  })
  return <>{q.data ?? "…"}</>
}

function Lembretes() {
  const proximos = useProximosLembretes()
  const invalidar = useInvalidarLembretes()
  const [editando, setEditando] = useState<Lembrete | null>(null)
  return (
    <>
      <Cartao titulo="Próximos lembretes" descricao="Criados nos registros, faturas e acertos (também pelos três pontinhos). Toque no lápis para editar.">
        {(proximos.data?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum lembrete agendado.</p>
        ) : (
          <ListaLembretes lista={proximos.data!} onEditar={setEditando} onExcluir={(l) => void excluirLembrete(l.id).then(invalidar)} />
        )}
      </Cartao>
      <Historico />
      <LembreteDialog aberto={!!editando} editar={editando} dados={{ vinculo: {}, tituloPadrao: editando?.titulo ?? "" }} onFechar={() => setEditando(null)} />
    </>
  )
}

const POR_PAGINA = 30

/** Tipo do aviso pela chave (ex.: "saldos:2026-12-12") ou lembrete criado por você */
function tipoDoAviso(l: Lembrete): { icone: LucideIcon; cor: string; rotulo: string } {
  const chave = (l as Lembrete & { chave?: string | null }).chave ?? ""
  if (chave.startsWith("orc:")) return { icone: PiggyBankIcon, cor: "text-amber-300 bg-amber-500/15", rotulo: "Orçamento" }
  if (chave.startsWith("alerta-banco")) return { icone: ArrowLeftRightIcon, cor: "text-rose-300 bg-rose-500/15", rotulo: "Alerta de banco" }
  if (chave.startsWith("resumo")) return { icone: ListIcon, cor: "text-sky-300 bg-sky-500/15", rotulo: "Resumo do dia" }
  if (chave.startsWith("saldos")) return { icone: LandmarkIcon, cor: "text-emerald-300 bg-emerald-500/15", rotulo: "Saldos" }
  if (chave.startsWith("atrasados")) return { icone: AlertTriangleIcon, cor: "text-amber-300 bg-amber-500/15", rotulo: "Atrasados" }
  if (chave.startsWith("fat")) return { icone: CreditCardIcon, cor: "text-violet-300 bg-violet-500/15", rotulo: "Fatura" }
  if (chave.startsWith("prev")) return { icone: CalendarClockIcon, cor: "text-rose-300 bg-rose-500/15", rotulo: "Previsto" }
  return { icone: BellRingIcon, cor: "text-foreground bg-muted", rotulo: "Lembrete" }
}

/** Histórico de tudo que foi enviado (avisos automáticos e lembretes), por dia; tocar abre a tela do aviso */
function Historico() {
  const navigate = useNavigate()
  const q = useInfiniteQuery({
    queryKey: ["lembretes", "historico"],
    enabled: !!supabase,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase!
        .from("lembretes")
        .select("*")
        .not("enviado_em", "is", null)
        .order("enviado_em", { ascending: false })
        .range(pageParam, pageParam + POR_PAGINA - 1)
      if (error) throw new Error(error.message)
      return (data ?? []) as Lembrete[]
    },
    getNextPageParam: (ultima, todas) => (ultima.length < POR_PAGINA ? undefined : todas.length * POR_PAGINA),
  })
  const itens = q.data?.pages.flat() ?? []
  const dias = new Map<string, Lembrete[]>()
  for (const l of itens) {
    const d = new Date(l.enviado_em!).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })
    dias.set(d, [...(dias.get(d) ?? []), l])
  }
  return (
    <Cartao titulo="Histórico de notificações" descricao="Tudo que chegou no celular, do mais novo para o mais antigo. Toque para abrir.">
      {q.isLoading ? (
        <p className="text-xs text-muted-foreground">Carregando…</p>
      ) : itens.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhuma notificação enviada ainda.</p>
      ) : (
        <div className="grid gap-3">
          {[...dias.entries()].map(([dia, lista]) => (
            <section key={dia} className="grid gap-1">
              <h3 className="px-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{dia}</h3>
              <ul className="grid gap-1">
                {lista.map((l) => {
                  const t = tipoDoAviso(l)
                  const Icone = t.icone
                  const hora = new Date(l.enviado_em!).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        onClick={() => l.url && navigate(l.url)}
                        className="flex w-full min-w-0 items-start gap-2.5 rounded-lg bg-muted/30 px-2.5 py-2 text-left transition-colors hover:bg-muted/50"
                      >
                        <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", t.cor)}>
                          <Icone className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-xs font-medium">{l.titulo}</span>
                            <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{hora}</span>
                          </span>
                          {l.corpo && <span className="block text-[11px] leading-snug break-words text-muted-foreground">{l.corpo}</span>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {q.hasNextPage && (
            <Button size="sm" variant="outline" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              {q.isFetchingNextPage ? "Carregando…" : "Carregar mais antigas"}
            </Button>
          )}
        </div>
      )}
    </Cartao>
  )
}
