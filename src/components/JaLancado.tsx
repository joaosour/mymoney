// "Isso já estava previsto?": evita dar baixa duas vezes na mesma coisa.
// - Ao lançar algo parecido com um previsto em aberto, pergunta se é ele (`oferecerBaixa`).
// - Na pendência, mostra o lançamento que já parece ser ela e deixa escolher outro.
// Nos dois casos o lançamento feito fica no lugar do previsto: nada é somado de novo.
import { useMemo, useState, useSyncExternalStore } from "react"
import { ArrowDownIcon, CheckIcon, Link2Icon } from "lucide-react"
import { toast } from "sonner"

import { ehCancelamento } from "@/components/ExclusaoBrick"
import { CaixaSelecao } from "@/components/selecao"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useContas } from "@/lib/api-lancamentos"
import { darBaixa, paresDosLancados, useLancadosAvulsos } from "@/lib/api-previstoJaLancado"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { ordenarParaEscolher, parear, podeDarBaixa, type Par } from "@/lib/previstoJaLancado"
import { ehEntrada, nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/** Dá baixa nos pares e avisa (com Desfazer). Devolve se deu certo */
async function baixar(pares: Par[]): Promise<boolean> {
  const marco = await marcoSeguro()
  let feitos = 0
  try {
    for (const par of pares) {
      await darBaixa(par)
      feitos++
    }
  } catch (e) {
    if (!ehCancelamento(e)) toast.error("Não foi possível dar baixa", { description: (e as Error).message })
  }
  await recarregarTudo()
  if (feitos)
    avisarComDesfazer(
      feitos > 1 ? `${feitos} previstos com baixa` : `Baixa em “${nomeDe(pares[0].previsto)}”`,
      marco,
      "Ficou o lançamento que já existia. O saldo não muda.",
    )
  return feitos === pares.length
}

function useNomeDaConta() {
  const contas = useContas()
  return (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? "Conta"
}

// ---------- Ao lançar ----------

type Pedido = { pares: Par[]; responder: (v: Par[]) => void }
let atual: Pedido | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

function perguntarPares(pares: Par[]): Promise<Par[]> {
  return new Promise((resolver) => {
    atual?.responder([])
    atual = {
      pares,
      responder: (v) => {
        atual = null
        avisar()
        resolver(v)
      },
    }
    avisar()
  })
}

/**
 * Chamar depois de salvar lançamentos: se algum parece um previsto em aberto, pergunta se é ele.
 * `avisoAnterior`: aviso de "salvo" cujo Desfazer apaga o lançamento; sai da tela ao dar baixa,
 * senão desfazer por ele perderia também o previsto.
 */
export async function oferecerBaixa(ids: string[], avisoAnterior?: string | number): Promise<void> {
  try {
    const pares = await paresDosLancados(ids)
    if (!pares.length) return
    const escolhidos = await perguntarPares(pares)
    if (!escolhidos.length) return
    if (avisoAnterior !== undefined) toast.dismiss(avisoAnterior)
    await baixar(escolhidos)
  } catch {
    // Já está salvo; a pergunta é só uma ajuda, e a pendência continua oferecendo a baixa
  }
}

/** Montado uma vez no app (AppLayout) */
export function JaEstavaPrevisto() {
  const p = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => atual,
    () => null,
  )
  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && p?.responder([])}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">{p && <Pergunta key={p.pares.map((x) => x.real.id).join()} {...p} />}</DialogContent>
    </Dialog>
  )
}

function Pergunta({ pares, responder }: Pedido) {
  const nomeConta = useNomeDaConta()
  const [fora, setFora] = useState<Set<string>>(new Set())
  const um = pares.length === 1
  const escolhidos = pares.filter((x) => !fora.has(x.real.id))
  return (
    <>
      <DialogHeader>
        <DialogTitle>{um ? "É este que estava previsto?" : "São estes que estavam previstos?"}</DialogTitle>
        <DialogDescription>
          {um ? "Se for, o previsto recebe baixa e não aparece mais como pendente." : "Os marcados recebem baixa e não aparecem mais como pendentes."} O saldo não muda.
        </DialogDescription>
      </DialogHeader>
      <ul className="grid min-w-0 gap-2">
        {pares.map(({ real, previsto }) => {
          const marcado = !fora.has(real.id)
          const conteudo = (
            <span className="grid min-w-0 flex-1 gap-1">
              <LinhaDoPar rotulo="Lançado" t={real} conta={nomeConta(real.conta_id)} />
              <ArrowDownIcon className="size-3.5 text-muted-foreground" />
              <LinhaDoPar rotulo={previsto.recorrencia_id ? "Previsto (recorrente)" : "Previsto"} t={previsto} conta={nomeConta(previsto.conta_id)} />
            </span>
          )
          return (
            <li key={real.id} className="min-w-0">
              {um ? (
                <div className="flex min-w-0 rounded-lg border p-3">{conteudo}</div>
              ) : (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={marcado}
                  onClick={() =>
                    setFora((s) => {
                      const n = new Set(s)
                      if (!n.delete(real.id)) n.add(real.id)
                      return n
                    })
                  }
                  className={cn("flex w-full min-w-0 items-center gap-3 rounded-lg border p-3 text-left", marcado && "border-primary bg-primary/5")}
                >
                  <CaixaSelecao marcado={marcado} />
                  {conteudo}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <DialogFooter>
        <Button variant="outline" onClick={() => responder([])}>
          {um ? "Não, é outro" : "Nenhum deles"}
        </Button>
        <Button disabled={!escolhidos.length} onClick={() => responder(escolhidos)}>
          <CheckIcon /> {um ? "Sim, dar baixa" : `Dar baixa (${escolhidos.length})`}
        </Button>
      </DialogFooter>
    </>
  )
}

function LinhaDoPar({ rotulo, t, conta }: { rotulo: string; t: Transacao; conta: string }) {
  return (
    <span className="flex min-w-0 items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-[11px] text-muted-foreground">{rotulo}</span>
        <span className="block truncate text-sm font-medium">{nomeDe(t)}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {dataCurta(t.data)} · {conta}
        </span>
      </span>
      <span className={cn("shrink-0 text-sm font-semibold tabular-nums", ehEntrada(t.natureza) ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(t.valor)}</span>
    </span>
  )
}

// ---------- Na pendência ----------

/** Para cada previsto da lista, o lançamento que já parece ser ele (sem repetir) */
export function useJaLancados(previstos: Transacao[]): Map<string, Transacao> {
  const alvos = previstos.filter(podeDarBaixa)
  const desde = alvos.length ? somarDias(alvos.reduce((m, t) => (t.data < m ? t.data : m), alvos[0].data), -45) : null
  const lancados = useLancadosAvulsos(desde).data
  return useMemo(
    () => new Map(parear(lancados ?? [], previstos.filter(podeDarBaixa)).map((x) => [x.previsto.id, x.real])),
    [lancados, previstos],
  )
}

/** Faixa "parece que já está lançado", com a baixa num toque */
export function SugestaoJaLancado({ previsto, real, onBaixa }: { previsto: Transacao; real: Transacao; onBaixa?: () => void }) {
  const nomeConta = useNomeDaConta()
  const [salvando, setSalvando] = useState(false)
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] p-2">
      <div className="min-w-0 flex-1 text-xs">
        <span className="block text-muted-foreground">Parece que já está lançado:</span>
        <span className="block truncate font-medium">{nomeDe(real)}</span>
        <span className="block truncate text-muted-foreground tabular-nums">
          {formatarMoeda(real.valor)} · {dataCurta(real.data)} · {nomeConta(real.conta_id)}
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        className="h-7 shrink-0"
        disabled={salvando}
        onClick={() => {
          setSalvando(true)
          void baixar([{ real, previsto }])
            .then((ok) => ok && onBaixa?.())
            .finally(() => setSalvando(false))
        }}
      >
        <Link2Icon /> É este
      </Button>
    </div>
  )
}

/** Escolher à mão qual lançamento já feito é o previsto */
export function EscolherJaLancado({ previsto, onFechar, onBaixa }: { previsto: Transacao; onFechar: () => void; onBaixa?: () => void }) {
  const nomeConta = useNomeDaConta()
  const [busca, setBusca] = useState("")
  const [salvando, setSalvando] = useState(false)
  const lancados = useLancadosAvulsos(somarDias(previsto.data, -45))
  const entrada = ehEntrada(previsto.natureza)
  const lista = useMemo(() => {
    const q = chaveNome(busca)
    return ordenarParaEscolher(previsto, lancados.data ?? [])
      .filter((t) => !q || chaveNome(`${nomeDe(t)} ${t.descricao} ${formatarMoeda(t.valor)} ${dataCurta(t.data)}`).includes(q))
      .slice(0, 30)
  }, [previsto, lancados.data, busca])
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Qual lançamento é este?</DialogTitle>
          <DialogDescription className="break-words">
            {nomeDe(previsto)} · {formatarMoeda(previsto.valor)}, previsto para {dataCurta(previsto.data)}. O previsto recebe baixa e o saldo não muda.
          </DialogDescription>
        </DialogHeader>
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, valor ou data" aria-label="Buscar lançamento" />
        <ul className="grid max-h-[50dvh] min-w-0 grid-cols-1 gap-1.5 overflow-y-auto">
          {lista.map((t) => (
            <li key={t.id} className="min-w-0">
              <button
                type="button"
                disabled={salvando}
                onClick={() => {
                  setSalvando(true)
                  void baixar([{ real: t, previsto }])
                    .then((ok) => {
                      if (!ok) return
                      onFechar()
                      onBaixa?.()
                    })
                    .finally(() => setSalvando(false))
                }}
                className="flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left hover:bg-muted/50 disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{nomeDe(t)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {dataCurta(t.data)} · {nomeConta(t.conta_id)}
                  </span>
                </span>
                <span className={cn("shrink-0 text-sm font-semibold tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(t.valor)}</span>
              </button>
            </li>
          ))}
          {!lista.length && (
            <li className="py-6 text-center text-sm text-muted-foreground">
              {lancados.isPending ? "Procurando..." : lancados.error ? "Não foi possível carregar os lançamentos." : `Nenhum${entrada ? " recebimento" : " pagamento"} encontrado.`}
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
