// Lembretes com notificação no celular: bloco usado nos detalhes do registro, na fatura e no
// Acerto de contas; diálogo para criar/editar (também pelos três pontinhos de cada registro);
// e o cartão de notificações deste aparelho.
import { useEffect, useState } from "react"
import { BellIcon, BellOffIcon, BellPlusIcon, CheckIcon, PencilIcon, SendIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { temLembretes } from "@/lib/hora"
import {
  ativarNotificacoes,
  atualizarLembrete,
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
import { ehEntrada, nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { useContas } from "@/lib/api-lancamentos"

function dataLocal(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const horaLocal = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
export const quandoTexto = (iso: string) => {
  const d = new Date(iso)
  return `${dataCurta(dataLocal(d))} às ${horaLocal(d)}`
}

/** Título e texto da notificação de um registro: explica o que é, sem ficar longo */
export function textoDoRegistro(item: Transacao, contas?: Conta[]) {
  const conta = contas?.find((c) => c.id === item.conta_id)?.nome
  const valor = formatarMoeda(item.valor)
  const quando = dataCurta(item.data)
  const onde = conta ? ` no ${conta}` : item.cartao_id ? " no cartão" : ""
  const entra = ehEntrada(item.natureza)
  const previsto = item.status === "pendente"
  const corpo = previsto
    ? entra
      ? `Receber ${valor}${onde} · previsto para ${quando}`
      : `Pagar ${valor}${onde} · vence ${quando}`
    : `${entra ? "Entrada" : "Saída"} de ${valor}${onde} em ${quando}`
  return { titulo: nomeDe(item), corpo: item.categoria?.nome ? `${corpo} · ${item.categoria.nome}` : corpo }
}

/** Este aparelho recebe notificações? */
function useInscrito() {
  const [inscrito, setInscrito] = useState<boolean | null>(null)
  const atualizar = () => void inscricaoAtual().then((s) => setInscrito(!!s)).catch(() => setInscrito(false))
  useEffect(atualizar, [])
  return { inscrito, atualizar }
}

// ---------------------------------------------------------------------------
// Criar / editar

export type DadosLembrete = {
  vinculo: VinculoLembrete
  tituloPadrao: string
  corpoPadrao?: string
  url?: string
  /** Data do registro/vencimento (sugestões "no dia" e "1 dia antes") */
  dataBase?: string
}

export function LembreteDialog({
  aberto,
  onFechar,
  dados,
  editar,
}: {
  aberto: boolean
  onFechar: () => void
  dados: DadosLembrete
  /** Lembrete que já existe (editar) */
  editar?: Lembrete | null
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-sm">{aberto && <FormLembrete dados={dados} editar={editar} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormLembrete({ dados, editar, onFechar }: { dados: DadosLembrete; editar?: Lembrete | null; onFechar: () => void }) {
  const invalidar = useInvalidarLembretes()
  const hoje = hojeISO()
  const base = dados.dataBase && dados.dataBase >= hoje ? dados.dataBase : hoje
  const inicial = editar ? new Date(editar.quando) : null
  const [titulo, setTitulo] = useState(editar?.titulo ?? dados.tituloPadrao)
  const [corpo, setCorpo] = useState(editar?.corpo ?? dados.corpoPadrao ?? "")
  const [data, setData] = useState(inicial ? dataLocal(inicial) : base)
  const [hora, setHora] = useState(inicial ? horaLocal(inicial) : "09:00")
  const [salvando, setSalvando] = useState(false)
  const db_ = dados.dataBase
  const daqui1h = new Date(Date.now() + 3600_000)
  const sugestoes: [string, string, string][] = [
    ...(db_ && db_ > hoje ? ([["1 dia antes, 9h", somarDias(db_, -1), "09:00"]] as [string, string, string][]) : []),
    ...(db_ && db_ >= hoje ? ([["No dia, 9h", db_, "09:00"]] as [string, string, string][]) : []),
    ["Daqui 1h", dataLocal(daqui1h), horaLocal(daqui1h)],
    ["Amanhã, 9h", somarDias(hoje, 1), "09:00"],
  ]

  async function salvar() {
    setSalvando(true)
    try {
      const quando = new Date(`${data}T${hora}:00`)
      if (Number.isNaN(quando.getTime())) throw new Error("Data ou hora inválida")
      const t = titulo.trim() || dados.tituloPadrao
      if (editar) {
        const antes = editar
        await atualizarLembrete(editar.id, { titulo: t, corpo: corpo.trim() || null, quando })
        await invalidar()
        avisarFeito({
          mensagem: "Lembrete alterado",
          linhas: [`${t} — ${quandoTexto(quando.toISOString())}`],
          descricaoSaldo: t,
          desfazer: () => atualizarLembrete(antes.id, { titulo: antes.titulo, corpo: antes.corpo, quando: new Date(antes.quando) }),
        })
      } else {
        const l = await criarLembrete({ ...dados.vinculo, titulo: t, corpo: corpo.trim() || null, quando, url: dados.url ?? null })
        await invalidar()
        const inscrito = !!(await inscricaoAtual().catch(() => null))
        avisarFeito({
          mensagem: "Lembrete criado",
          linhas: [`${l.titulo} — ${quandoTexto(l.quando)}`, ...(inscrito ? [] : ["Ative as notificações neste aparelho para receber (Mais → Notificações)"])],
          descricaoSaldo: l.titulo,
          desfazer: () => excluirLembrete(l.id),
        })
      }
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editar ? "Editar lembrete" : "Novo lembrete"}</DialogTitle>
        <DialogDescription>Chega como notificação no celular na data e hora escolhidas.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="lb-titulo">Título</Label>
          <Input id="lb-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="lb-corpo">Texto</Label>
          <Input id="lb-corpo" value={corpo} onChange={(e) => setCorpo(e.target.value)} placeholder="Opcional" />
        </div>
        <div className="grid gap-1.5">
          <Label>Quando</Label>
          <div className="flex flex-wrap gap-1">
            {sugestoes.map(([r, d, h]) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setData(d)
                  setHora(h)
                }}
                className={cn(
                  "rounded-md border border-dashed px-2 py-1 text-[11px] font-medium text-muted-foreground",
                  data === d && hora === h && "border-solid border-primary bg-primary text-primary-foreground",
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Input type="date" className="campo-compacto h-9" value={data} onChange={(e) => setData(e.target.value)} />
            <Input type="time" step={60} className="campo-compacto h-9 w-28" value={hora} onChange={(e) => setHora(e.target.value)} />
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : editar ? "Salvar" : "Criar lembrete"}
        </Button>
      </DialogFooter>
    </>
  )
}

// ---------------------------------------------------------------------------
// Bloco nos detalhes (lista, criar, editar, excluir)

export function LembretesDoItem(dados: DadosLembrete) {
  const lembretes = useLembretes(dados.vinculo)
  const invalidar = useInvalidarLembretes()
  const { inscrito, atualizar } = useInscrito()
  const [dialogo, setDialogo] = useState<{ editar: Lembrete | null } | null>(null)
  if (!temLembretes()) return null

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
        <Button size="sm" variant="outline" onClick={() => setDialogo({ editar: null })}>
          <BellPlusIcon /> Lembrar
        </Button>
      </div>
      {lista.length > 0 && <ListaLembretes lista={lista} onEditar={(l) => setDialogo({ editar: l })} onExcluir={(l) => void remover(l)} mostrarEnviado />}
      {inscrito === false && lista.length > 0 && <AtivarAqui onAtivado={atualizar} />}
      <LembreteDialog aberto={!!dialogo} editar={dialogo?.editar} dados={dados} onFechar={() => setDialogo(null)} />
    </section>
  )
}

/** Aviso + botão para ativar as notificações neste aparelho */
export function AtivarAqui({ onAtivado }: { onAtivado: () => void }) {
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

export function ListaLembretes({
  lista,
  onEditar,
  onExcluir,
  mostrarEnviado = false,
}: {
  lista: Lembrete[]
  onEditar: (l: Lembrete) => void
  onExcluir: (l: Lembrete) => void
  mostrarEnviado?: boolean
}) {
  return (
    <ul className="grid gap-1">
      {lista.map((l) => (
        <li key={l.id} className="flex min-w-0 items-center gap-1.5 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
          {mostrarEnviado && l.enviado_em ? <CheckIcon className="size-3.5 shrink-0 text-emerald-400" /> : <BellIcon className="size-3.5 shrink-0 text-amber-300" />}
          <span className="min-w-0 flex-1 break-words">
            {l.titulo}
            <span className="block text-[11px] text-muted-foreground">
              {quandoTexto(l.quando)}
              {mostrarEnviado && l.enviado_em ? " · enviado" : l.corpo ? ` · ${l.corpo}` : ""}
            </span>
          </span>
          <Button variant="ghost" size="icon-sm" className="size-7" aria-label="Editar lembrete" onClick={() => onEditar(l)}>
            <PencilIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" className="size-7" aria-label="Excluir lembrete" onClick={() => onExcluir(l)}>
            <Trash2Icon />
          </Button>
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------------------
// Este aparelho (ativar, testar)

export function ConfigNotificacoes() {
  const { inscrito, atualizar } = useInscrito()
  const proximos = useProximosLembretes()
  const invalidar = useInvalidarLembretes()
  const [testando, setTestando] = useState(false)
  const [editando, setEditando] = useState<Lembrete | null>(null)
  return (
    <div className="grid gap-3 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
      <div>
        <p className="text-sm font-medium">Notificações neste aparelho</p>
        <p className="text-xs text-muted-foreground">
          Lembretes e avisos automáticos chegam como notificação do iPhone (app instalado na Tela de Início, iOS 16.4+). Tudo é gerenciado em Mais
          → Notificações.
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
              <ListaLembretes lista={proximos.data!} onEditar={setEditando} onExcluir={(l) => void excluirLembrete(l.id).then(invalidar)} />
            </div>
          )}
        </>
      )}
      <LembreteDialog aberto={!!editando} editar={editando} dados={{ vinculo: {}, tituloPadrao: editando?.titulo ?? "" }} onFechar={() => setEditando(null)} />
    </div>
  )
}

/** Lembretes de um registro (transação), com título e texto já explicativos */
export function LembretesDoRegistro({ item, url }: { item: Transacao; url: string }) {
  const contas = useContas()
  const t = textoDoRegistro(item, contas.data)
  return <LembretesDoItem vinculo={{ transacao_id: item.id }} tituloPadrao={t.titulo} corpoPadrao={t.corpo} url={url} dataBase={item.data} />
}

/** Diálogo de novo lembrete para um registro (usado pelos três pontinhos e ao segurar) */
export function LembreteDoRegistroDialog({ item, url, onFechar }: { item: Transacao | null; url: string; onFechar: () => void }) {
  const contas = useContas()
  if (!item) return null
  const t = textoDoRegistro(item, contas.data)
  return (
    <LembreteDialog
      aberto
      onFechar={onFechar}
      dados={{ vinculo: { transacao_id: item.id }, tituloPadrao: t.titulo, corpoPadrao: t.corpo, url, dataBase: item.data }}
    />
  )
}
