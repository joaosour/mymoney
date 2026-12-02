// Lembretes com notificação no celular: bloco usado nos detalhes do registro, na fatura e no
// Acerto de contas, e o cartão de Configurações para ativar as notificações neste aparelho.
import { useEffect, useState } from "react"
import { BellIcon, BellOffIcon, BellPlusIcon, CheckIcon, SendIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { temLembretes } from "@/lib/hora"
import {
  ativarNotificacoes,
  criarLembrete,
  desativarNotificacoes,
  enviarTeste,
  excluirLembrete,
  inscricaoAtual,
  precisaInstalar,
  suportaNotificacoes,
  useInvalidarLembretes,
  useLembretes,
  useProximosLembretes,
  type Lembrete,
  type VinculoLembrete,
} from "@/lib/notificacoes"
import { cn } from "@/lib/utils"

const quandoTexto = (iso: string) => {
  const d = new Date(iso)
  return `${dataCurta(toISODataLocal(d))} às ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
function toISODataLocal(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Este aparelho recebe notificações? (para avisar no bloco de lembretes) */
function useInscrito() {
  const [inscrito, setInscrito] = useState<boolean | null>(null)
  const atualizar = () => void inscricaoAtual().then((s) => setInscrito(!!s)).catch(() => setInscrito(false))
  useEffect(atualizar, [])
  return { inscrito, atualizar }
}

export function LembretesDoItem({
  vinculo,
  tituloPadrao,
  corpoPadrao,
  url,
  dataBase,
}: {
  vinculo: VinculoLembrete
  tituloPadrao: string
  corpoPadrao?: string
  url?: string
  /** Data do registro/vencimento (sugestões "no dia" e "1 dia antes") */
  dataBase?: string
}) {
  const lembretes = useLembretes(vinculo)
  const invalidar = useInvalidarLembretes()
  const { inscrito, atualizar } = useInscrito()
  const [criando, setCriando] = useState(false)
  const base = dataBase && dataBase >= hojeISO() ? dataBase : hojeISO()
  const [titulo, setTitulo] = useState(tituloPadrao)
  const [data, setData] = useState(base)
  const [hora, setHora] = useState("09:00")
  if (!temLembretes()) return null

  const sugestoes: [string, string, string][] = [
    ...(dataBase && dataBase > hojeISO() ? ([["1 dia antes, 9h", somarDias(dataBase, -1), "09:00"]] as [string, string, string][]) : []),
    ...(dataBase && dataBase >= hojeISO() ? ([["No dia, 9h", dataBase, "09:00"]] as [string, string, string][]) : []),
    ["Amanhã, 9h", somarDias(hojeISO(), 1), "09:00"],
  ]

  async function salvar() {
    try {
      const quando = new Date(`${data}T${hora}:00`)
      if (Number.isNaN(quando.getTime())) throw new Error("Data ou hora inválida")
      const l = await criarLembrete({ ...vinculo, titulo: titulo.trim() || tituloPadrao, corpo: corpoPadrao ?? null, quando, url: url ?? null })
      await invalidar()
      setCriando(false)
      avisarFeito({
        mensagem: "Lembrete criado",
        linhas: [`${l.titulo} — ${quandoTexto(l.quando)}`, ...(inscrito ? [] : ["Ative as notificações neste aparelho para receber"])],
        descricaoSaldo: l.titulo,
        desfazer: () => excluirLembrete(l.id),
      })
    } catch (e) {
      toast.error("Não foi possível criar", { description: (e as Error).message })
    }
  }

  async function remover(l: Lembrete) {
    try {
      await excluirLembrete(l.id)
      await invalidar()
      avisarFeito({
        mensagem: "Lembrete excluído",
        linhas: [`${l.titulo} — ${quandoTexto(l.quando)}`],
        descricaoSaldo: l.titulo,
        desfazer: () =>
          criarLembrete({
            titulo: l.titulo,
            corpo: l.corpo,
            quando: new Date(l.quando),
            url: l.url,
            ...(l.transacao_id ? { transacao_id: l.transacao_id } : {}),
            ...(l.fatura_id ? { fatura_id: l.fatura_id } : {}),
            ...(l.emprestimo_id ? { emprestimo_id: l.emprestimo_id } : {}),
          }),
      })
    } catch (e) {
      toast.error("Não foi possível excluir", { description: (e as Error).message })
    }
  }

  const lista = lembretes.data ?? []
  return (
    <section className="grid min-w-0 gap-2 overflow-hidden rounded-xl border p-3 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <BellIcon className="size-4 shrink-0 text-amber-300" />
        <span className="min-w-0 flex-1 font-medium">Lembretes</span>
        {!criando && (
          <Button size="sm" variant="outline" onClick={() => setCriando(true)}>
            <BellPlusIcon /> Lembrar
          </Button>
        )}
      </div>
      {lista.length > 0 && (
        <ul className="grid gap-1">
          {lista.map((l) => (
            <li key={l.id} className="flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
              {l.enviado_em ? <CheckIcon className="size-3.5 shrink-0 text-emerald-400" /> : <BellIcon className="size-3.5 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 flex-1 break-words">
                {l.titulo}
                <span className="block text-[11px] text-muted-foreground">
                  {quandoTexto(l.quando)}
                  {l.enviado_em && " · enviado"}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" className="size-7" aria-label="Excluir lembrete" onClick={() => void remover(l)}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {criando && (
        <div className="grid gap-2 rounded-lg bg-muted/40 p-2.5">
          <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Do que lembrar" />
          <div className="flex flex-wrap gap-1">
            {sugestoes.map(([r, d, h]) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setData(d)
                  setHora(h)
                }}
                className={cn("rounded-md border px-2 py-1 text-[11px] font-medium text-muted-foreground", data === d && hora === h && "border-primary bg-primary/15 text-foreground")}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
            <Input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </div>
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setCriando(false)}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void salvar()}>
              Salvar lembrete
            </Button>
          </div>
        </div>
      )}
      {inscrito === false && (lista.length > 0 || criando) && (
        <AtivarAqui
          onAtivado={() => {
            atualizar()
          }}
        />
      )}
    </section>
  )
}

/** Aviso + botão para ativar as notificações neste aparelho */
function AtivarAqui({ onAtivado }: { onAtivado: () => void }) {
  if (!suportaNotificacoes() && !precisaInstalar()) return <p className="text-[11px] text-muted-foreground">Este navegador não recebe notificações.</p>
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-[11px]">
      <span className="min-w-0 flex-1">
        {precisaInstalar() ? "Para receber no iPhone, abra o app pela Tela de Início (instalado)." : "Este aparelho ainda não recebe as notificações."}
      </span>
      {!precisaInstalar() && (
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          onClick={() =>
            void ativarNotificacoes()
              .then(() => {
                toast.success("Notificações ativadas neste aparelho")
                onAtivado()
              })
              .catch((e: Error) => toast.error("Não foi possível ativar", { description: e.message }))
          }
        >
          Ativar
        </Button>
      )}
    </div>
  )
}

/** Configurações: ativar neste aparelho, testar e ver os próximos lembretes */
export function ConfigNotificacoes() {
  const { inscrito, atualizar } = useInscrito()
  const proximos = useProximosLembretes()
  const invalidar = useInvalidarLembretes()
  const [testando, setTestando] = useState(false)
  return (
    <div className="grid gap-3 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
      <div>
        <p className="text-sm font-medium">Notificações no celular</p>
        <p className="text-xs text-muted-foreground">
          Lembretes de transações, faturas e acertos chegam como notificação do iPhone na data e hora marcadas (app instalado na Tela de
          Início, iOS 16.4+).
        </p>
      </div>
      {!temLembretes() ? (
        <p className="rounded-lg border border-dashed p-2.5 text-xs text-muted-foreground">
          Rode no Supabase a migração 20261202000100_lembretes.sql para usar os lembretes.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {inscrito ? (
              <>
                <span className="flex items-center gap-1 text-emerald-400">
                  <CheckIcon className="size-3.5" /> Este aparelho recebe notificações
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={testando}
                  onClick={() => {
                    setTestando(true)
                    void enviarTeste()
                      .then((r) => toast.success("Teste enviado", { description: `${r.ok ?? 0} de ${r.aparelhos ?? 0} aparelho(s)` }))
                      .catch((e: Error) => toast.error("Não foi possível enviar", { description: e.message }))
                      .finally(() => setTestando(false))
                  }}
                >
                  <SendIcon /> Enviar teste
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void desativarNotificacoes()
                      .then(() => {
                        toast.success("Notificações desativadas neste aparelho")
                        atualizar()
                      })
                      .catch((e: Error) => toast.error("Não foi possível desativar", { description: e.message }))
                  }
                >
                  <BellOffIcon /> Desativar
                </Button>
              </>
            ) : precisaInstalar() ? (
              <span className="text-amber-300">No iPhone: Compartilhar → Adicionar à Tela de Início, abra o app por lá e volte aqui.</span>
            ) : !suportaNotificacoes() ? (
              <span className="text-muted-foreground">Este navegador não recebe notificações.</span>
            ) : (
              <Button
                size="sm"
                onClick={() =>
                  void ativarNotificacoes()
                    .then(() => {
                      toast.success("Notificações ativadas neste aparelho")
                      atualizar()
                    })
                    .catch((e: Error) => toast.error("Não foi possível ativar", { description: e.message }))
                }
              >
                <BellIcon /> Ativar notificações neste aparelho
              </Button>
            )}
          </div>
          {(proximos.data?.length ?? 0) > 0 && (
            <div className="grid gap-1">
              <p className="text-xs font-medium text-muted-foreground">Próximos lembretes</p>
              <ul className="grid gap-1">
                {proximos.data!.map((l) => (
                  <li key={l.id} className="flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                    <BellIcon className="size-3.5 shrink-0 text-amber-300" />
                    <span className="min-w-0 flex-1 break-words">
                      {l.titulo}
                      <span className="block text-[11px] text-muted-foreground">{quandoTexto(l.quando)}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="size-7"
                      aria-label="Excluir lembrete"
                      onClick={() =>
                        void excluirLembrete(l.id)
                          .then(invalidar)
                          .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
                      }
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}
