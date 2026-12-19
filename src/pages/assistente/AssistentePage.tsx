// Chat com a IA: pergunta livre, por texto ou áudio. Ela escolhe o que consultar; as contas são
// feitas pelo app (src/lib/assistente/consultas.ts) e nada é alterado. "Gastei 45 no mercado" não
// vai para a IA: o app entende sozinho (src/lib/frase.ts) e oferece para conferir e salvar.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { ArrowUpIcon, BotMessageSquareIcon, EraserIcon, LoaderCircleIcon, MicIcon, RotateCcwIcon, SquareIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/PageHeader"
import { perguntarPara } from "@/lib/assistente/perguntar"
import { lerConversa, mudarEtapa, mudarFalas, ouvirConversa } from "@/lib/assistente/historico"
import { NOMES_CONSULTA, transcrever, type Fala } from "@/lib/assistente/conversa"
import { useBase } from "@/lib/assistente/useBase"
import { MAX_SEGUNDOS, mensagemDoMicrofone, temMicrofone, useGravador } from "@/lib/assistente/useGravador"
import { Button } from "@/components/ui/button"
import { hojeISO } from "@/lib/datas"
import { contaLancamento } from "@/lib/frase"
import { areaDeRolagem } from "@/lib/rolagem"
import { useFrase } from "@/lib/useFrase"
import { cn } from "@/lib/utils"
import { DESCRICOES } from "@/navigation"
import { LancamentoContado } from "@/pages/assistente/LancamentoContado"
import { RespostaFormatada } from "@/pages/assistente/RespostaFormatada"

const IDEIAS = ["Quanto gastei este mês e com o quê?", "O que vence nos próximos 7 dias?", "Quais parcelas estão perto de acabar?", "Como está o lucro do Brick comparado com o mês passado?"]

const SEM_ULTIMAS = {}
const relogio = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

export function AssistentePage() {
  const { falas, etapa } = useSyncExternalStore(ouvirConversa, lerConversa)
  const dados = useBase()
  const { ler } = useFrase(true, SEM_ULTIMAS)
  const dadosRef = useRef(dados)
  const lerRef = useRef(ler)
  useEffect(() => {
    dadosRef.current = dados
    lerRef.current = ler
  })
  const [texto, setTexto] = useState("")
  const controle = useRef<AbortController | null>(null)
  const ocupado = etapa !== null
  const campo = useRef<HTMLTextAreaElement>(null)

  /** Roda uma tarefa com "Parar": só uma por vez */
  const executar = useCallback(async (tarefa: (sinal: AbortSignal) => Promise<void>) => {
    if (lerConversa().etapa !== null) return
    const c = new AbortController()
    controle.current = c
    mudarEtapa("Pensando")
    try {
      await tarefa(c.signal)
    } catch (e) {
      if (!c.signal.aborted) mudarFalas((l) => [...l, { id: crypto.randomUUID(), de: "ia", texto: (e as Error).message, erro: true }])
    } finally {
      mudarEtapa(null)
    }
  }, [])

  const responder = useCallback(async (pergunta: string, anteriores: Fala[], sinal: AbortSignal) => {
    const resposta = await perguntarPara({
      pergunta,
      anteriores,
      sinal,
      dados: () => dadosRef.current,
      aoConsultar: (c) => mudarEtapa(NOMES_CONSULTA[c] ?? "Consultando"),
    })
    mudarFalas((l) => [...l, { id: crypto.randomUUID(), de: "ia", texto: resposta }])
  }, [])

  /** Põe na conversa o que ele disse. Conta um lançamento ("gastei 45 no mercado"): mostra para conferir, sem IA */
  const falar = useCallback((texto: string, audio?: boolean) => {
    const lancar = contaLancamento(texto, lerRef.current(texto)) ? { hoje: hojeISO() } : undefined
    mudarFalas((l) => [...l, { id: crypto.randomUUID(), de: "eu", texto, audio, lancar }])
    return !lancar
  }, [])

  const enviar = (pergunta: string) => {
    const p = pergunta.trim()
    if (!p || ocupado) return
    setTexto("")
    const anteriores = falas
    if (falar(p)) void executar((s) => responder(p, anteriores, s))
  }

  const eraPergunta = (f: Fala) => {
    if (ocupado) return
    const anteriores = falas.slice(0, falas.indexOf(f))
    mudarFalas((l) => l.map((x) => (x.id === f.id ? { ...x, lancar: undefined } : x)))
    void executar((s) => responder(f.texto, anteriores, s))
  }

  const tentarDeNovo = () => {
    const i = falas.findLastIndex((f) => f.de === "eu")
    if (i < 0 || ocupado) return
    if (dados.erro) dados.recarregar()
    mudarFalas((l) => l.slice(0, i + 1))
    void executar((s) => responder(falas[i].texto, falas.slice(0, i), s))
  }

  const gravador = useGravador((audio) => {
    void executar(async (sinal) => {
      mudarEtapa("Ouvindo o áudio")
      let p: string
      try {
        p = await transcrever(audio, sinal)
      } catch (e) {
        // Sem a transcrição não há pergunta na conversa: avisa e deixa gravar de novo
        if (!sinal.aborted) toast.error((e as Error).message)
        return
      }
      if (!p) return void toast.error("Não entendi o áudio. Grave de novo, mais perto do microfone.")
      const anteriores = lerConversa().falas
      if (!falar(p, true)) return
      mudarEtapa("Pensando")
      await responder(p, anteriores, sinal)
    })
   }, () => toast.error("O microfone não gravou nada. Tente de novo."))

  // Sempre no fim da conversa: ao abrir e a cada fala
  const abriu = useRef(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const area = areaDeRolagem()
      if (falas.length || etapa) area?.scrollTo({ top: area.scrollHeight, behavior: abriu.current ? "smooth" : "auto" })
      abriu.current = true
    })
    return () => cancelAnimationFrame(id)
  }, [falas.length, etapa])

  // O campo de escrever fica na base da tela mesmo com a conversa vazia
  const tela = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const area = areaDeRolagem()
    if (!area || !tela.current) return
    const ro = new ResizeObserver(() => {
      if (!tela.current) return
      const { paddingTop, paddingBottom } = getComputedStyle(area)
      tela.current.style.minHeight = `${area.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)}px`
    })
    ro.observe(area)
    return () => ro.disconnect()
  }, [])

  // O campo cresce com o texto, até umas 5 linhas
  useEffect(() => {
    const c = campo.current
    if (!c) return
    c.style.height = "auto"
    c.style.height = `${Math.min(c.scrollHeight, 132)}px`
  }, [texto])

  const ultima = falas.at(-1)
  const gravando = gravador.segundos !== null

  return (
    <div ref={tela} className="mx-auto flex max-w-3xl flex-col">
      <PageHeader
        titulo="Assistente"
        semModo
        descricao={DESCRICOES.assistente}
        acoes={
          falas.length > 0 && (
            <Button variant="outline" size="sm" disabled={ocupado} onClick={() => mudarFalas(() => [])}>
              <EraserIcon /> Limpar
            </Button>
          )
        }
      />

      <div className="flex flex-1 flex-col gap-3 pb-4" aria-live="polite">
        {!falas.length && !ocupado && (
          <div className="flex flex-col items-center gap-4 pt-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <BotMessageSquareIcon className="size-6" />
            </span>
            <p className="max-w-sm text-sm text-muted-foreground">
              Pergunte sobre gastos, saldos, contas a vencer, faturas, parcelas e Brick, ou conte um gasto: “mercado 45 ontem”. Por exemplo:
            </p>
            <div className="flex w-full max-w-md flex-col gap-2">
              {IDEIAS.map((i) => (
                <button key={i} type="button" onClick={() => enviar(i)} className="rounded-xl border bg-card px-3.5 py-3 text-left text-sm transition-colors active:bg-muted md:hover:bg-muted">
                  {i}
                </button>
              ))}
            </div>
          </div>
        )}

        {falas.map((f) => (
          <div key={f.id} className={cn("flex flex-col gap-1.5", f.de === "eu" ? "items-end" : "items-start")}>
            <div
              className={cn(
                "max-w-[88%] min-w-0 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere]",
                f.de === "eu" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-card",
                f.erro && "border-destructive/40 text-muted-foreground",
              )}
            >
              {f.de === "eu" ? (
                <p className="whitespace-pre-wrap">
                  {f.audio && <MicIcon className="mr-1.5 mb-0.5 inline size-3.5 opacity-70" aria-label="Por áudio" />}
                  {f.texto}
                </p>
              ) : (
                <RespostaFormatada texto={f.texto} />
              )}
              {f.erro && f === ultima && !ocupado && (
                <Button variant="outline" size="sm" className="mt-2" onClick={tentarDeNovo}>
                  <RotateCcwIcon /> Tentar de novo
                </Button>
              )}
            </div>
            {f.lancar && <LancamentoContado fala={f} lancar={f.lancar} onPergunta={f === ultima && !ocupado ? () => eraPergunta(f) : undefined} />}
          </div>
        ))}

        {ocupado && (
          <div className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" /> {etapa}…
          </div>
        )}
      </div>

      <div className="sticky -bottom-6 z-10 -mx-4 -mb-6 bg-background px-4 pt-2 pb-3 md:-bottom-10 md:mx-0 md:-mb-10 md:px-0 md:pb-5">
        {gravando ? (
          <div className="flex items-center gap-2 rounded-2xl border bg-card p-1.5">
            <Button variant="ghost" className="size-10 rounded-xl" aria-label="Descartar o áudio" onClick={gravador.cancelar}>
              <Trash2Icon className="size-5" />
            </Button>
            <span className="flex flex-1 items-center justify-center gap-2 text-sm tabular-nums">
              <span className="size-2.5 animate-pulse rounded-full bg-destructive" /> Gravando {relogio(gravador.segundos ?? 0)}
              {(gravador.segundos ?? 0) >= MAX_SEGUNDOS - 20 && <span className="text-muted-foreground">de {relogio(MAX_SEGUNDOS)}</span>}
            </span>
            <Button className="size-10 rounded-xl" aria-label="Enviar o áudio" onClick={gravador.enviar}>
              <ArrowUpIcon className="size-5" />
            </Button>
          </div>
        ) : (
          <form
            className="flex items-end gap-1.5 rounded-2xl border bg-card p-1.5 focus-within:border-ring"
            onSubmit={(e) => {
              e.preventDefault()
              enviar(texto)
            }}
          >
            <textarea
              ref={campo}
              data-sem-colar
              rows={1}
              value={texto}
              maxLength={1000}
              aria-label="Sua pergunta ou lançamento"
              placeholder="Pergunte ou conte um gasto"
              enterKeyHint="send"
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  enviar(texto)
                }
              }}
              className="min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-base leading-6 outline-none placeholder:text-muted-foreground"
            />
            {ocupado ? (
              <Button type="button" variant="secondary" className="size-10 rounded-xl" aria-label="Parar" onClick={() => controle.current?.abort()}>
                <SquareIcon className="size-4 fill-current" />
              </Button>
            ) : texto.trim() || !temMicrofone() ? (
              <Button type="submit" className="size-10 rounded-xl" aria-label="Enviar" disabled={!texto.trim()}>
                <ArrowUpIcon className="size-5" />
              </Button>
            ) : (
              <Button type="button" className="size-10 rounded-xl" aria-label="Gravar áudio" onClick={() => void gravador.gravar().catch((e) => toast.error(mensagemDoMicrofone(e)))}>
                <MicIcon className="size-5" />
              </Button>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
