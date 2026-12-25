// Lista de pendências com ações rápidas (pagar, editar valor, adiar) — usada na tela
// Pendências, no aviso ao abrir o app e na faixa do Início.
import { perguntarQuandoFoi } from "@/components/ConfirmarPrevisto"
import { confirmarPeloFlashSeFor } from "@/lib/pagarPeloFlash"
import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { BellOffIcon, BellRingIcon, CalendarClockIcon, CheckIcon, CreditCardIcon, Link2Icon, PencilIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { EscolherJaLancado, SugestaoJaLancado, useJaLancados } from "@/components/JaLancado"
import { MoneyInput } from "@/components/MoneyInput"
import { JuntarRecebimentoDialog } from "@/components/RecebimentoJunto"
import { CaixaSelecao } from "@/components/selecao"
import { DetalheTransacao, linkFatura } from "@/components/transacoes"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useAlterarVencimento, useCartoes } from "@/lib/api"
import { useAtualizarLancamento } from "@/lib/api-lancamentos"
import { diasDeAtraso, type Pendencia, reativarPendencia, silenciarPendencia } from "@/lib/api-pendencias"
import { dataCurta, dataLonga, ehDataValida, hojeISO, partesISO, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { moverProximosDaSerie, perguntarEscopoDaData } from "@/lib/dataRecorrente"
import { formatarMoeda } from "@/lib/format"
import { podeDarBaixa } from "@/lib/previstoJaLancado"
import { motivoParaNaoJuntar } from "@/lib/recebimentoJunto"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { PagarDialog } from "@/pages/faturas/PagamentoFatura"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

function textoAtraso(data: string) {
  const d = diasDeAtraso(data)
  return d <= 0 ? "vence hoje" : d === 1 ? "venceu ontem" : `venceu há ${d} dias`
}

/** Próxima segunda-feira depois de hoje. */
function proximaSemana(hoje = hojeISO()) {
  const { ano, mes, dia } = partesISO(hoje)
  const semana = new Date(ano, mes - 1, dia).getDay()
  return somarDias(hoje, ((8 - semana) % 7) || 7)
}

export function ListaPendencias({ itens, compacta, silenciadas }: { itens: Pendencia[]; compacta?: boolean; silenciadas?: boolean }) {
  const navigate = useNavigate()
  const cartoes = useCartoes()
  const atualizar = useAtualizarLancamento()
  const alterarVencimento = useAlterarVencimento()
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [editandoValor, setEditandoValor] = useState<string | null>(null)
  const [novoValor, setNovoValor] = useState<number | null>(null)
  const [adiando, setAdiando] = useState(false)
  const [pagandoFatura, setPagandoFatura] = useState<Pendencia | null>(null)
  const [aberto, setAberto] = useState<Pendencia | null>(null)

  // O que já parece lançado por fora (ex.: caiu em outra conta): dar baixa em vez de receber de novo
  const jaLancados = useJaLancados(useMemo(() => itens.flatMap((p) => (p.tipo === "lancamento" ? [p.item] : [])), [itens]))
  const [ligando, setLigando] = useState<Transacao | null>(null)

  const alternar = (chave: string) =>
    setSelecionados((s) => {
      const n = new Set(s)
      if (n.has(chave)) n.delete(chave)
      else n.add(chave)
      return n
    })
  const marcados = itens.filter((p) => selecionados.has(p.chave))
  // Recebi junto: 2 ou mais lançamentos marcados, da mesma conta e do mesmo sentido
  const [juntando, setJuntando] = useState(false)
  // No aviso (lista compacta) as caixas de marcar só aparecem quando pede para unir
  const [escolhendo, setEscolhendo] = useState(false)
  const lancamentosMarcados = marcados.flatMap((p) => (p.tipo === "lancamento" ? [p.item] : []))
  const podeJuntar = marcados.length >= 2 && lancamentosMarcados.length === marcados.length && !motivoParaNaoJuntar(lancamentosMarcados)
  const totalMarcado = lancamentosMarcados.reduce((a, t) => a + t.valor, 0)

  async function confirmar(p: Pendencia) {
    if (p.tipo === "fatura") return setPagandoFatura(p)
    // Conta paga pelo Flash (ex.: Energia): o fluxo lança as transferências e a conta
    if (await confirmarPeloFlashSeFor(p.item)) return
    const quando = await perguntarQuandoFoi(p.item)
    if (!quando) return
    const marco = await marcoSeguro()
    try {
      await atualizar.mutateAsync({ item: p.item, escopo: "este", campos: { status: "pago", ...quando } })
      avisarComDesfazer(p.entrada ? "Recebimento confirmado" : "Pagamento confirmado", marco, nomeDe(p.item))
    } catch (e) {
      toast.error("Não foi possível confirmar", { description: (e as Error).message })
    }
  }

  async function salvarValor(p: Pendencia) {
    if (p.tipo !== "lancamento" || !novoValor) return
    const marco = await marcoSeguro()
    try {
      await atualizar.mutateAsync({ item: p.item, escopo: "este", campos: { valor: novoValor } })
      avisarComDesfazer("Valor atualizado", marco)
      setEditandoValor(null)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      {!compacta && itens.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <button
            type="button"
            className="text-primary"
            onClick={() => setSelecionados(marcados.length === itens.length ? new Set() : new Set(itens.map((p) => p.chave)))}
          >
            {marcados.length === itens.length ? "Desmarcar todas" : "Marcar todas"}
          </button>
          <Button size="sm" variant="outline" disabled={marcados.length === 0} onClick={() => setAdiando(true)}>
            <CalendarClockIcon /> Adiar {marcados.length > 0 ? `(${marcados.length})` : ""}
          </Button>
        </div>
      )}
      {podeJuntar && (
        <Button size="sm" className="h-auto min-h-8 bg-emerald-600 py-1.5 whitespace-normal text-white hover:bg-emerald-600/90" onClick={() => setJuntando(true)}>
          <Link2Icon /> {marcados[0].entrada ? "Recebi junto" : "Paguei junto"} (um Pix de {formatarMoeda(totalMarcado)})
        </Button>
      )}
      {compacta && itens.filter((p) => p.tipo === "lancamento").length >= 2 && (
        <button
          type="button"
          className="justify-self-start px-1 text-left text-xs text-primary"
          onClick={() => {
            setEscolhendo(!escolhendo)
            setSelecionados(new Set())
          }}
        >
          {escolhendo ? "Cancelar: marque 2 ou mais da mesma conta que vieram num Pix só" : "Vieram vários num Pix só? Recebi junto"}
        </button>
      )}

      <ul className="grid min-w-0 grid-cols-1 gap-1.5">
        {itens.map((p) => {
          const atraso = diasDeAtraso(p.data)
          const cartao = p.tipo === "fatura" ? cartoes.data?.find((c) => c.id === p.fatura.cartao_id) : undefined
          const nome = p.tipo === "fatura" ? `Fatura ${p.fatura.cartao_nome}` : nomeDe(p.item)
          const marcado = selecionados.has(p.chave)
          return (
            <li
              key={p.chave}
              className={cn(
                "grid min-w-0 gap-2 rounded-xl border px-3 py-2.5",
                atraso > 0 ? "border-rose-500/30 bg-rose-500/[0.04]" : "border-amber-500/30 bg-amber-500/[0.04]",
                marcado && "ring-1 ring-primary",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {(!compacta || escolhendo) && (
                  <button type="button" aria-label={marcado ? "Desmarcar" : "Marcar"} onClick={() => alternar(p.chave)}>
                    <CaixaSelecao marcado={marcado} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (p.tipo === "fatura" ? navigate(linkFatura(p.fatura.cartao_id, p.fatura.competencia)) : setAberto(p))}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {p.tipo === "fatura" && <CreditCardIcon className="size-3.5 shrink-0 text-orange-400" />}
                    <span className="truncate">{nome}</span>
                  </span>
                  <span className={cn("block text-xs", atraso > 0 ? "text-rose-300" : "text-amber-300")}>
                    {dataCurta(p.data)} · {textoAtraso(p.data)}
                    {cartao && ` · ${cartao.nome}`}
                  </span>
                </button>
                <span className={cn("shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums", p.entrada ? "text-emerald-400" : "text-rose-400")}>
                  {p.entrada ? "+" : "−"} {formatarMoeda(p.valor)}
                </span>
              </div>

              {p.tipo === "lancamento" && jaLancados.has(p.item.id) && <SugestaoJaLancado previsto={p.item} real={jaLancados.get(p.item.id)!} />}

              {editandoValor === p.chave ? (
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <MoneyInput aria-label="Novo valor" value={novoValor} onValueChange={setNovoValor} className="h-8" />
                  </div>
                  <Button size="icon-sm" aria-label="Salvar valor" disabled={!novoValor} onClick={() => void salvarValor(p)}>
                    <CheckIcon />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Cancelar" onClick={() => setEditandoValor(null)}>
                    <XIcon />
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" className="h-7" onClick={() => void confirmar(p)}>
                    <CheckIcon /> {p.tipo === "fatura" ? "Pagar" : p.entrada ? "Recebi" : "Paguei"}
                  </Button>
                  {p.tipo === "lancamento" && podeDarBaixa(p.item) && (
                    <Button size="sm" variant="outline" className="h-7" onClick={() => setLigando(p.item)}>
                      <Link2Icon /> Já lancei
                    </Button>
                  )}
                  {p.tipo === "lancamento" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => {
                        setNovoValor(p.valor)
                        setEditandoValor(p.chave)
                      }}
                    >
                      <PencilIcon /> Valor
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7" onClick={() => navigate(linkFatura(p.fatura.cartao_id, p.fatura.competencia))}>
                      Ver fatura
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => {
                      setSelecionados(new Set([p.chave]))
                      setAdiando(true)
                    }}
                  >
                    <CalendarClockIcon /> Adiar
                  </Button>
                  {silenciadas ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => {
                        reativarPendencia(p.chave)
                        toast.success("Avisos de volta para esta pendência")
                      }}
                    >
                      <BellRingIcon /> Reativar
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-muted-foreground"
                      onClick={() => {
                        silenciarPendencia(p.chave)
                        toast("Pendência silenciada", {
                          description: "Não gera mais aviso no Início. Fica em “Silenciadas”, na tela Pendências.",
                          action: botaoDesfazer("Pendência silenciada", () => reativarPendencia(p.chave), "Ela volta a avisar no Início."),
                        })
                      }}
                    >
                      <BellOffIcon /> Silenciar
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <AdiarDialog
        aberto={adiando}
        itens={marcados}
        onFechar={() => setAdiando(false)}
        onAdiar={async (novaData) => {
          // Recorrentes: só estes ou toda a recorrência
          const mudancas = marcados.flatMap((p) => (p.tipo === "lancamento" ? [{ item: p.item, data: novaData(p) }] : []))
          const escopoData = await perguntarEscopoDaData(mudancas)
          if (!escopoData) return
          const marco = await marcoSeguro()
          try {
            for (const p of marcados) {
              const data = novaData(p)
              if (p.tipo === "lancamento") await atualizar.mutateAsync({ item: p.item, escopo: "este", campos: { data } })
              else {
                const cartao = cartoes.data?.find((c) => c.id === p.fatura.cartao_id)
                if (cartao) await alterarVencimento.mutateAsync({ cartao, competencia: p.fatura.competencia, data })
              }
            }
            const outros = escopoData === "serie" ? await moverProximosDaSerie(mudancas) : 0
            if (outros) await recarregarTudo()
            const base = marcados.length > 1 ? `${marcados.length} pendências adiadas` : "Pendência adiada"
            avisarComDesfazer(outros ? `${base} (+${outros} da recorrência)` : base, marco)
            setSelecionados(new Set())
            setAdiando(false)
          } catch (e) {
            toast.error("Não foi possível adiar", { description: (e as Error).message })
          }
        }}
      />

      {ligando && <EscolherJaLancado previsto={ligando} onFechar={() => setLigando(null)} />}
      {juntando && (
        <JuntarRecebimentoDialog
          itens={lancamentosMarcados}
          onFechar={() => setJuntando(false)}
          onFeito={() => {
            setJuntando(false)
            setEscolhendo(false)
            setSelecionados(new Set())
          }}
        />
      )}
      {pagandoFatura?.tipo === "fatura" && (
        <PagarDialog
          aberto
          fatura={pagandoFatura.fatura}
          cartao={cartoes.data!.find((c) => c.id === pagandoFatura.fatura.cartao_id)!}
          restante={pagandoFatura.fatura.restante}
          onFechar={() => setPagandoFatura(null)}
        />
      )}
      {aberto?.tipo === "lancamento" && <DetalheTransacao item={aberto.item} onFechar={() => setAberto(null)} />}
    </div>
  )
}

function AdiarDialog({
  aberto,
  itens,
  onFechar,
  onAdiar,
}: {
  aberto: boolean
  itens: Pendencia[]
  onFechar: () => void
  onAdiar: (novaData: (p: Pendencia) => string) => Promise<void>
}) {
  const hoje = hojeISO()
  const [alvo, setAlvo] = useState(somarDias(hoje, 1))
  const [unica, setUnica] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const maisAntiga = useMemo(() => itens.reduce((m, p) => (p.data < m ? p.data : m), itens[0]?.data ?? hoje), [itens, hoje])
  const desloc = Math.round((Date.parse(alvo) - Date.parse(maisAntiga)) / 86400000)
  const novaData = (p: Pendencia) => (unica || itens.length < 2 ? alvo : somarDias(p.data, desloc))
  const atalhos = [
    { rotulo: "Amanhã", data: somarDias(hoje, 1) },
    { rotulo: "+3 dias", data: somarDias(hoje, 3) },
    { rotulo: "+7 dias", data: somarDias(hoje, 7) },
    { rotulo: "Próxima semana", data: proximaSemana(hoje) },
  ]

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Adiar {itens.length > 1 ? `${itens.length} pendências` : "pendência"}</DialogTitle>
          <DialogDescription>Escolha para quando.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-1.5">
            {atalhos.map((a) => (
              <button
                key={a.rotulo}
                type="button"
                onClick={() => setAlvo(a.data)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm",
                  alvo === a.data ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/50",
                )}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="adiar-data">Ou escolha a data</Label>
            <Input id="adiar-data" type="date" value={alvo} min={hoje} onChange={(e) => setAlvo(e.target.value)} />
          </div>
          {itens.length > 1 && (
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <span>
                Todas na mesma data
                <span className="block text-xs text-muted-foreground">
                  {unica
                    ? `Todas vão para ${dataCurta(alvo)}.`
                    : `Cada uma anda ${desloc} dia${Math.abs(desloc) === 1 ? "" : "s"}, mantendo a distância entre elas.`}
                </span>
              </span>
              <Switch checked={unica} onCheckedChange={setUnica} />
            </label>
          )}
          <ul className="grid max-h-40 gap-1 overflow-y-auto text-xs text-muted-foreground">
            {itens.map((p) => (
              <li key={p.chave} className="flex justify-between gap-2">
                <span className="truncate">{p.tipo === "fatura" ? `Fatura ${p.fatura.cartao_nome}` : nomeDe(p.item)}</span>
                <span className="shrink-0 tabular-nums">
                  {dataCurta(p.data)} → <span className="text-foreground">{ehDataValida(alvo) ? dataCurta(novaData(p)) : "—"}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={!ehDataValida(alvo) || salvando || itens.length === 0}
            onClick={() => {
              setSalvando(true)
              void onAdiar(novaData).finally(() => setSalvando(false))
            }}
          >
            {salvando ? "Adiando..." : `Adiar para ${ehDataValida(alvo) ? dataLonga(alvo) : "—"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

