// Notificações: este aparelho, avisos automáticos (resumo do dia, saldos, atrasados, previstos e
// faturas), próximos lembretes e enviados, e o que foi silenciado.
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { BellRingIcon, PlusIcon, Trash2Icon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { ConfigNotificacoes, LembreteDialog, ListaLembretes, quandoTexto } from "@/components/Lembretes"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { temLembretes } from "@/lib/hora"
import { excluirLembrete, useInvalidarLembretes, useProximosLembretes, type Lembrete } from "@/lib/notificacoes"
import { descreverRegra, useNotificacoesAuto, type NotificacoesAuto, type RegraLembrete } from "@/lib/notificacoesAuto"
import { supabase } from "@/lib/supabase"
import { DESCRICOES } from "@/navigation"
import { cn } from "@/lib/utils"

export function NotificacoesPage() {
  return (
    <>
      <PageHeader titulo="Notificações" descricao={DESCRICOES.notificacoes} />
      <div className="grid min-w-0 gap-4">
        <ConfigNotificacoes />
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

/** Liga/desliga + horário de um aviso diário */
function AvisoDiario({
  titulo,
  descricao,
  valor,
  onMudar,
}: {
  titulo: string
  descricao: string
  valor: { ativo: boolean; hora: string }
  onMudar: (v: { ativo: boolean; hora: string }) => void
}) {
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
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Todo dia às
          <Input type="time" step={60} className="campo-compacto h-8 w-28" value={valor.hora} onChange={(e) => e.target.value && onMudar({ ...valor, hora: e.target.value })} />
        </label>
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
  const salvar = (novo: NotificacoesAuto) =>
    void gravar(novo)
      .then(() => toast.success("Notificações salvas"))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
  return (
    <>
      <Cartao titulo="Avisos de todo dia" descricao="Chegam no horário escolhido (no fuso deste aparelho).">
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
  const enviados = useQuery({
    queryKey: ["lembretes", "enviados"],
    enabled: !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!.from("lembretes").select("*").not("enviado_em", "is", null).order("enviado_em", { ascending: false }).limit(20)
      if (error) throw new Error(error.message)
      return (data ?? []) as Lembrete[]
    },
  })
  return (
    <>
      <Cartao titulo="Próximos lembretes" descricao="Criados nos registros, faturas e acertos (também pelos três pontinhos). Toque no lápis para editar.">
        {(proximos.data?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum lembrete agendado.</p>
        ) : (
          <ListaLembretes lista={proximos.data!} onEditar={setEditando} onExcluir={(l) => void excluirLembrete(l.id).then(invalidar)} />
        )}
      </Cartao>
      {(enviados.data?.length ?? 0) > 0 && (
        <Cartao titulo="Enviados recentemente">
          <ul className="grid gap-1">
            {enviados.data!.map((l) => (
              <li key={l.id} className="rounded-md bg-muted/30 px-2 py-1.5 text-xs">
                <span className="block break-words">{l.titulo}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {quandoTexto(l.enviado_em!)}
                  {l.corpo ? ` · ${l.corpo}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
      <LembreteDialog aberto={!!editando} editar={editando} dados={{ vinculo: {}, tituloPadrao: editando?.titulo ?? "" }} onFechar={() => setEditando(null)} />
    </>
  )
}
