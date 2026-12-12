// Projeção → aba "Pessoal × Empresa": projeção lado a lado do banco pessoal (ex.: Nubank) e do banco da empresa
// (ex.: Mercado Pago). Cada saída tem dono (pessoal ou empresa); quando um banco paga algo do
// outro uso (ex.: iPhone na fatura do Nubank), o banco dono repassa essa parte no mesmo dia.
// Se um banco não der conta da sua parte, aparece um alerta no dia com quanto falta, por quê e
// o que pode cobrir (saldo do outro banco, venda de aparelhos marcada).
import { useMemo, useState } from "react"
import { AlertTriangleIcon, ArrowLeftRightIcon, ArrowRightIcon, CheckCircle2Icon, CheckIcon, ChevronDownIcon, CreditCardIcon, FlaskConicalIcon, PackageIcon, PlusIcon, XIcon } from "lucide-react"
import type { ReactNode } from "react"

import { BancoLogo } from "@/components/BancoLogo"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useCartoes } from "@/lib/api"
import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { nomeDoItem, usePedidos } from "@/lib/api-pedidos"
import { dataCurta, ehDataValida, hojeISO, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ehEmpresa } from "@/lib/modo"
import { contaPagadora, ehContaFlash, movimentosDe, periodoNecessario, projetar, type Movimento, type Simulacao } from "@/lib/projecao"
import { ehTransferencia, nomeDe, type Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Uso = "pessoal" | "empresa"
const r2 = (v: number) => Math.round(v * 100) / 100
const outroUso = (u: Uso): Uso => (u === "pessoal" ? "empresa" : "pessoal")

/** Um pedaço de movimento num banco, com o uso a que pertence (fatura vira duas partes) */
type Parte = { chave: string; nome: string; valor: number; entrada: boolean; uso: Uso; previsto: boolean; fatura: boolean; detalhe?: string }
type Repasse = { de: Uso; valor: number; motivos: string[] }
type ItemVenda = { chave: string; nome: string; preco: number; fonte: Fonte; nota: string; disponivel: string | null }
/** Entrada simulada (venda de aparelho ou valor avulso), no banco da conta escolhida */
type Entrada = { chave: string; nome: string; valor: number; data: string; contaId: string; aparelho: boolean }
type Alerta = { uso: Uso; falta: number; porque: string; dicas: string[] }
type DiaSim = {
  data: string
  partes: Record<Uso, Parte[]>
  repasses: Repasse[]
  entradas: Entrada[]
  contas: Record<Uso, string>
  saldo: Record<Uso, number>
  alertas: Alerta[]
}

/** Divide um movimento do banco em partes por uso (fatura: parte pessoal e parte da empresa) */
function partesDe(m: Movimento, usoDoBanco: Uso): Parte[] {
  if (m.tipo === "fatura") {
    const f = m.fatura
    const empresa = r2(Math.min(m.valor, Math.max(0, f.composicao?.empresa ?? 0)))
    const pessoal = r2(m.valor - empresa)
    const nome = `Fatura ${f.cartao_nome}`
    const iphone = f.composicao?.iphone ?? 0
    return [
      pessoal > 0.005 && { chave: `${f.id}-p`, nome, valor: pessoal, entrada: false, uso: "pessoal" as Uso, previsto: true, fatura: true, detalhe: empresa > 0.005 ? "parte pessoal" : undefined },
      empresa > 0.005 && { chave: `${f.id}-e`, nome, valor: empresa, entrada: false, uso: "empresa" as Uso, previsto: true, fatura: true, detalhe: `parte da empresa${iphone > 0.005 ? ` (iPhone ${formatarMoeda(iphone)})` : ""}` },
    ].filter(Boolean) as Parte[]
  }
  const t = m.item
  // Transferência entre as suas contas não tem dono: é só dinheiro mudando de banco
  const uso: Uso = ehTransferencia(t.natureza) ? usoDoBanco : ehEmpresa(t) ? "empresa" : "pessoal"
  return [{ chave: t.id, nome: nomeDe(t), valor: m.valor, entrada: m.entrada, uso, previsto: m.previsto, fatura: false }]
}

export function PessoalEmpresa({
  mes,
  simulacoes,
  onMudarSimulacoes,
  onSimularAvulsa,
  onEditarSimulacao,
}: {
  mes: string
  /** As mesmas simulações da aba Geral (aparelhos e valores avulsos) */
  simulacoes: Simulacao[]
  onMudarSimulacoes: (f: (l: Simulacao[]) => Simulacao[]) => void
  onSimularAvulsa: () => void
  onEditarSimulacao: (s: Simulacao) => void
}) {
  const hoje = hojeISO()
  const contas = useContas()
  const cartoes = useCartoes()
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  const fimDoMes = somarDias(somarMeses(mes, 1), -1)
  const fim = fimDoMes < hoje ? hoje : fimDoMes
  const todas = useMemo(() => contas.data ?? [], [contas.data])
  const candidatas = todas.filter((c) => !ehContaFlash(c))
  // Banco de cada uso: o primeiro da conta com aquele uso padrão (dá para trocar)
  const [escolha, setEscolha] = useState<Partial<Record<Uso, string>>>({})
  const banco: Record<Uso, Conta | undefined> = {
    pessoal: candidatas.find((c) => c.id === escolha.pessoal) ?? candidatas.find((c) => c.entidade_padrao === "pessoal") ?? candidatas[0],
    empresa: candidatas.find((c) => c.id === escolha.empresa) ?? candidatas.find((c) => c.entidade_padrao === "empresa") ?? candidatas[1],
  }
  const [comRepasse, setComRepasse] = useState(true)
  const [fontes, setFontes] = useState<Record<Fonte, boolean>>({ estoque: true, troca: false, caminho: false })
  const [dataVenda, setDataVenda] = useState<string | null>(null)
  const [vendasAbertas, setVendasAbertas] = useState(false)

  const { desde, ate } = periodoNecessario(todas, hoje, fim)
  const lancamentos = useLancamentos(desde, ate, null, { semModo: true })
  const faturas = useFaturasAPagar(desde, ate, { semModo: true })

  const itens = useMemo((): ItemVenda[] => itensParaVender(produtos.data ?? [], pedidos.data ?? []), [produtos.data, pedidos.data])

  // Simulação sem vendas (para achar o prazo) e com as vendas marcadas
  const base = useMemo(() => {
    if (!lancamentos.data || !faturas.data || !banco.pessoal || !banco.empresa || banco.pessoal.id === banco.empresa.id) return null
    const movs = movimentosDe(lancamentos.data, faturas.data, contaPagadora(cartoes.data ?? [], todas))
    return { movs }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lancamentos.data, faturas.data, cartoes.data, todas, banco.pessoal?.id, banco.empresa?.id])

  const semVenda = useMemo(() => (base ? simular(base.movs, banco as Record<Uso, Conta>, hoje, fim, comRepasse, []) : null), [base, banco.pessoal?.id, banco.empresa?.id, hoje, fim, comRepasse]) // eslint-disable-line react-hooks/exhaustive-deps
  const primeiroAlertaEmpresa = semVenda?.find((d) => d.alertas.some((a) => a.uso === "empresa"))?.data
  const prazoPadrao = primeiroAlertaEmpresa ? (somarDias(primeiroAlertaEmpresa, -1) < hoje ? hoje : somarDias(primeiroAlertaEmpresa, -1)) : hoje
  const quandoVender = dataVenda && ehDataValida(dataVenda) ? dataVenda : prazoPadrao
  // Aparelhos marcados = simulações com origem do aparelho (as mesmas da aba Geral)
  const marcados = new Set(simulacoes.map((s) => s.origem))
  const quandoDo = (i: ItemVenda, base = quandoVender) => (i.disponivel && i.disponivel > base ? i.disponivel : base)
  const simDoItem = (i: ItemVenda, data = quandoDo(i)): Simulacao => ({ id: `sim-${i.chave}`, origem: i.chave, nome: i.nome, valor: i.preco, data, contaId: banco.empresa!.id })
  const entradas: Entrada[] = simulacoes.map((s) => ({ chave: s.id, nome: s.nome, valor: s.valor, data: s.data, contaId: s.contaId, aparelho: s.origem !== "avulsa" }))
  const avulsas = simulacoes.filter((s) => s.origem === "avulsa")
  const vendas = simulacoes.filter((s) => s.origem !== "avulsa")
  const foraDosBancos = entradas.filter((e) => e.contaId !== banco.pessoal?.id && e.contaId !== banco.empresa?.id)
  const dias = useMemo(
    () => (base ? simular(base.movs, banco as Record<Uso, Conta>, hoje, fim, comRepasse, entradas) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, banco.pessoal?.id, banco.empresa?.id, hoje, fim, comRepasse, entradas.map((v) => v.chave + v.data + v.valor + v.contaId).join()],
  )
  function alternarItem(i: ItemVenda) {
    onMudarSimulacoes((l) => (l.some((s) => s.origem === i.chave) ? l.filter((s) => s.origem !== i.chave) : [...l, simDoItem(i)]))
  }
  /** Nova data de venda: os aparelhos marcados passam a entrar nela (ou quando chegarem) */
  function mudarDataVenda(d: string) {
    setDataVenda(d)
    if (!ehDataValida(d)) return
    onMudarSimulacoes((l) =>
      l.map((s) => {
        const i = itens.find((x) => x.chave === s.origem)
        return i ? { ...s, data: quandoDo(i, d) } : s
      }),
    )
  }

  const carregando = contas.isLoading || lancamentos.isLoading || faturas.isLoading
  const visiveis = (dias ?? []).filter((d, i) => i === 0 || d.partes.pessoal.length || d.partes.empresa.length || d.entradas.length)
  const menor = (u: Uso) => (dias ?? []).reduce((m, d) => Math.min(m, d.saldo[u]), Number.POSITIVE_INFINITY)
  const primeiroNeg = (u: Uso) => (dias ?? []).find((d) => d.saldo[u] < -0.005)

  /** Sugere os aparelhos de maior valor (que chegam a tempo) até cobrir a falta da empresa */
  function sugerir() {
    const falta = Math.max(0, -menor("empresa"))
    const escolhidos: ItemVenda[] = []
    let soma = 0
    for (const i of itens.filter((x) => fontes[x.fonte] && !(x.disponivel && x.disponivel > prazoPadrao))) {
      if (soma >= falta) break
      escolhidos.push(i)
      soma += i.preco
    }
    onMudarSimulacoes((l) => [...l.filter((s) => s.origem === "avulsa"), ...escolhidos.map((i) => simDoItem(i))])
  }

  return (
    <>
      <p className="mb-3 px-1 text-xs text-muted-foreground">
        De hoje ({dataCurta(hoje)}) até {dataCurta(fim)}. Cada banco paga a sua parte; o que é do outro uso vira repasse no dia.
      </p>

      {carregando ? (
        <div className="grid gap-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : lancamentos.error || faturas.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{(lancamentos.error ?? faturas.error)!.message}</CardContent>
        </Card>
      ) : !dias ? (
        <Card className="border-dashed">
          <CardContent className="py-6 text-sm text-muted-foreground">Escolha dois bancos diferentes: um pessoal e um da empresa.</CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {/* Situação de cada banco (e qual banco é cada uso) */}
          <div className="grid grid-cols-2 gap-2">
            {(["pessoal", "empresa"] as Uso[]).map((u) => {
              const neg = primeiroNeg(u)
              const c = banco[u]!
              return (
                <div key={u} className={cn("grid min-w-0 content-start gap-2 rounded-xl border bg-card p-3 shadow-sm", neg ? "border-rose-500/40" : "border-emerald-500/30")}>
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{u === "pessoal" ? "Pessoal" : "Empresa"}</p>
                  <Select value={c.id} onValueChange={(v) => setEscolha((e) => ({ ...e, [u]: v }))}>
                    <SelectTrigger className="h-9 w-full min-w-0 gap-1.5 px-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5 shrink-0 rounded-full" />
                        <span className="truncate text-xs">{c.nome}</span>
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      {candidatas.map((x) => (
                        <SelectItem key={x.id} value={x.id}>
                          {x.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {neg ? (
                    <div className="grid gap-0.5">
                      <p className="flex items-center gap-1 text-xs font-medium text-rose-300">
                        <AlertTriangleIcon className="size-3.5 shrink-0" /> Não dá conta
                      </p>
                      <p className="text-lg leading-tight font-semibold text-rose-400 tabular-nums">{formatarMoeda(-menor(u))}</p>
                      <p className="text-[11px] text-muted-foreground">faltam a partir de {dataCurta(neg.data)}</p>
                    </div>
                  ) : (
                    <div className="grid gap-0.5">
                      <p className="flex items-center gap-1 text-xs font-medium text-emerald-300">
                        <CheckCircle2Icon className="size-3.5 shrink-0" /> Paga tudo
                      </p>
                      <p className="text-lg leading-tight font-semibold tabular-nums">{formatarMoeda(menor(u))}</p>
                      <p className="text-[11px] text-muted-foreground">menor saldo no período</p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2.5 text-sm shadow-sm">
            <span className="flex min-w-0 items-start gap-2">
              <ArrowLeftRightIcon className="mt-0.5 size-4 shrink-0 text-sky-300" />
              <span className="min-w-0">
                Repasses entre os bancos
                <span className="block text-[11px] text-muted-foreground">Desligado: cada banco como está na Projeção.</span>
              </span>
            </span>
            <Switch checked={comRepasse} onCheckedChange={setComRepasse} />
          </label>

          {/* Vendas previstas */}
          <Card className="gap-0 py-0">
            <div className="flex items-center gap-2 px-3 py-2.5">
              <button type="button" onClick={() => setVendasAbertas(!vendasAbertas)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <PackageIcon className="size-4 shrink-0 text-violet-300" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">Simulações: venda de aparelhos e entradas</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {simulacoes.length
                      ? `${vendas.length} aparelho${vendas.length === 1 ? "" : "s"}${avulsas.length ? ` + ${avulsas.length} avulsa${avulsas.length > 1 ? "s" : ""}` : ""} · + ${formatarMoeda(simulacoes.reduce((s, v) => s + v.valor, 0))}`
                      : "Nada simulado (vale também na aba Geral)"}
                  </span>
                </span>
                <ChevronDownIcon className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform", vendasAbertas && "rotate-180")} />
              </button>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => {
                  sugerir()
                  setVendasAbertas(true)
                }}
              >
                Sugerir
              </Button>
            </div>
            {vendasAbertas && (
              <div className="grid gap-2 border-t px-3 py-3">
                {(Object.keys(ROTULO_FONTE) as Fonte[]).map((f) => {
                  const n = itens.filter((i) => i.fonte === f)
                  return (
                    <label key={f} className="flex items-center justify-between gap-3 text-xs">
                      <span className="min-w-0">
                        {ROTULO_FONTE[f]}
                        <span className="block text-[11px] text-muted-foreground">
                          {n.length} aparelho{n.length === 1 ? "" : "s"} · {formatarMoeda(n.reduce((s, i) => s + i.preco, 0))}
                        </span>
                      </span>
                      <Switch checked={fontes[f]} onCheckedChange={(v) => setFontes((x) => ({ ...x, [f]: v }))} />
                    </label>
                  )
                })}
                <label className="flex items-center justify-between gap-3 text-xs">
                  <span>Vender até</span>
                  <Input type="date" className="h-8 w-40" value={quandoVender} min={hoje} onChange={(e) => mudarDataVenda(e.target.value)} />
                </label>
                <ul className="grid gap-1">
                  {itens
                    .filter((i) => fontes[i.fonte])
                    .map((i) => {
                      const on = marcados.has(i.chave)
                      const quando = simulacoes.find((s) => s.origem === i.chave)?.data ?? quandoDo(i)
                      return (
                        <li key={i.chave}>
                          <button
                            type="button"
                            onClick={() => alternarItem(i)}
                            className={cn(
                              "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
                              on ? "border-violet-400/50 bg-violet-500/10" : "border-transparent bg-muted/30 text-muted-foreground",
                            )}
                          >
                            <span className={cn("flex size-4 shrink-0 items-center justify-center rounded border", on && "border-violet-400 bg-violet-400 text-background")}>
                              {on && <CheckIcon className="size-3" strokeWidth={3} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block break-words">{i.nome}</span>
                              <span className="block text-[10px] text-muted-foreground">
                                {i.nota}
                                {on && ` · entra em ${dataCurta(quando)}`}
                              </span>
                            </span>
                            <span className="shrink-0 font-medium tabular-nums">{formatarMoeda(i.preco)}</span>
                          </button>
                        </li>
                      )
                    })}
                </ul>
                <div className="grid gap-1 border-t pt-2">
                  {avulsas.map((s) => {
                    const c = todas.find((x) => x.id === s.contaId)
                    return (
                      <div key={s.id} className="flex items-center gap-2 rounded-lg bg-violet-500/10 py-1 pr-1 pl-2.5 text-xs">
                        <FlaskConicalIcon className="size-3.5 shrink-0 text-violet-300" />
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onEditarSimulacao(s)}>
                          <span className="block break-words">{s.nome}</span>
                          <span className="block text-[10px] text-muted-foreground">
                            entrada avulsa · {c?.nome ?? "conta"} em {dataCurta(s.data)}
                          </span>
                        </button>
                        <span className="shrink-0 tabular-nums">{formatarMoeda(s.valor)}</span>
                        <Button size="icon-xs" variant="ghost" aria-label={`Remover ${s.nome}`} onClick={() => onMudarSimulacoes((l) => l.filter((x) => x.id !== s.id))}>
                          <XIcon />
                        </Button>
                      </div>
                    )
                  })}
                  <Button size="sm" variant="ghost" className="justify-start text-xs" onClick={onSimularAvulsa}>
                    <PlusIcon /> Entrada avulsa (valor sem aparelho)
                  </Button>
                  {foraDosBancos.length > 0 && (
                    <p className="text-[11px] text-amber-300">
                      {foraDosBancos.length === 1 ? "1 simulação está" : `${foraDosBancos.length} simulações estão`} em outra conta e não entra{foraDosBancos.length === 1 ? "" : "m"} aqui.
                    </p>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Dia a dia, lado a lado */}
          <div className="sticky top-[var(--altura-cabecalho,0px)] z-10 -mx-4 grid grid-cols-2 gap-2 border-b bg-background px-4 py-2 md:-mx-8 md:px-8">
            {(["pessoal", "empresa"] as Uso[]).map((u) => (
              <div key={u} className="flex min-w-0 items-center gap-1.5">
                <BancoLogo banco={banco[u]!.banco} de={banco[u]!.id} tamanho="sm" className="size-6 shrink-0 rounded-full" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium">{banco[u]!.nome}</span>
                  <span className="block text-[10px] text-muted-foreground">{u === "pessoal" ? "pessoal" : "empresa"}</span>
                </span>
              </div>
            ))}
          </div>
          <ol className="grid gap-3">
            {visiveis.map((d, i) => (
              <li key={d.data} className="grid gap-1.5">
                <p className="flex items-center gap-2 px-1 text-xs font-medium">
                  <span className="capitalize">{diaDaSemana(d.data)}</span>
                  <span className="text-muted-foreground tabular-nums">{dataCurta(d.data)}</span>
                  {d.data === hoje && <span className="rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">hoje</span>}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(["pessoal", "empresa"] as Uso[]).map((u) => (
                    <div key={u} className={cn("flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-2 shadow-sm", d.saldo[u] < -0.005 && "border-rose-500/40 bg-rose-500/5")}>
                      {i === 0 && (
                        <Linha nome="Antes de hoje" valor={inicialDe(d, u)} neutro className="bg-transparent text-muted-foreground" />
                      )}
                      {d.partes[u].map((p) => (
                        <Linha
                          key={p.chave}
                          nome={p.nome}
                          icone={p.fatura ? <CreditCardIcon className="size-3 text-orange-400" /> : undefined}
                          valor={p.entrada ? p.valor : -p.valor}
                          nota={p.detalhe ?? (p.uso !== u ? (p.uso === "empresa" ? "da empresa" : "pessoal") : undefined)}
                          notaAlerta={p.uso !== u}
                        />
                      ))}
                      {d.entradas
                        .filter((v) => v.contaId === banco[u]!.id)
                        .map((v) => (
                          <Linha
                            key={v.chave}
                            nome={v.aparelho ? `Venda ${v.nome}` : v.nome}
                            icone={v.aparelho ? <PackageIcon className="size-3 text-violet-300" /> : <FlaskConicalIcon className="size-3 text-violet-300" />}
                            valor={v.valor}
                            nota="simulação"
                            className="rounded-md bg-violet-500/10 px-1.5 py-1"
                          />
                        ))}
                      {d.repasses.map((r) => {
                        const sai = r.de === u
                        return (
                          <Linha
                            key={r.de}
                            nome={sai ? `Manda para o ${banco[outroUso(u)]!.nome}` : `Recebe do ${banco[outroUso(u)]!.nome}`}
                            icone={<ArrowLeftRightIcon className="size-3 text-sky-300" />}
                            valor={sai ? -r.valor : r.valor}
                            nota={`parte ${r.de === "empresa" ? "da empresa" : "pessoal"}: ${[...new Set(r.motivos)].join(", ")}`}
                            className="rounded-md bg-sky-500/10 px-1.5 py-1"
                          />
                        )
                      })}
                      {d.partes[u].length === 0 && !d.repasses.length && !d.entradas.some((v) => v.contaId === banco[u]!.id) && i !== 0 && (
                        <p className="px-1.5 text-[11px] text-muted-foreground/60">Sem movimento</p>
                      )}
                      <p className="mt-auto flex items-baseline justify-between gap-1 border-t px-1.5 pt-1.5 text-[11px]">
                        <span className="text-muted-foreground">Saldo</span>
                        <Dinheiro valor={d.saldo[u]} className={cn("text-sm font-semibold", d.saldo[u] >= 0 && "text-foreground")} />
                      </p>
                    </div>
                  ))}
                </div>
                {d.alertas.map((a) => (
                  <div key={a.uso} className="grid gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-100">
                    <p className="flex items-start gap-1.5 font-semibold text-rose-300">
                      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 break-words">
                        {banco[a.uso]!.nome} não dá conta: faltam {formatarMoeda(a.falta)}
                      </span>
                    </p>
                    <p className="break-words">{a.porque}</p>
                    {a.dicas.map((x) => (
                      <p key={x} className="flex items-start gap-1.5 break-words text-rose-100/80">
                        <ArrowRightIcon className="mt-0.5 size-3 shrink-0" />
                        <span className="min-w-0">{x}</span>
                      </p>
                    ))}
                  </div>
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  )
}

const diaDaSemana = (iso: string) =>
  new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")

/** Uma linha dentro da caixa do banco: nome (quebra em até 2 linhas), observação e valor */
function Linha({ nome, valor, icone, nota, notaAlerta, neutro, className }: { nome: string; valor: number; icone?: ReactNode; nota?: string; notaAlerta?: boolean; neutro?: boolean; className?: string }) {
  // Fundo leve em cada registro; nome e valor na mesma linha (o nome quebra, o valor fica no topo à direita)
  return (
    <div className={cn("grid min-w-0 gap-0.5 rounded-md bg-muted/40 px-1.5 py-1 text-[11px] leading-snug", className)}>
      <div className="flex min-w-0 items-start gap-1">
        {icone && <span className="mt-[3px] shrink-0">{icone}</span>}
        <span className="line-clamp-3 min-w-0 flex-1 break-words">{nome}</span>
        <span className={cn("shrink-0 font-medium whitespace-nowrap tabular-nums", neutro ? "" : valor >= 0 ? "text-emerald-400" : "text-rose-400")}>
          {neutro ? formatarMoeda(valor) : `${valor >= 0 ? "+" : "−"}${formatarMoeda(Math.abs(valor))}`}
        </span>
      </div>
      {nota && <p className={cn("min-w-0 break-words text-[10px]", icone && "pl-4", notaAlerta ? "text-amber-300" : "text-muted-foreground")}>{nota}</p>}
    </div>
  )
}

function Dinheiro({ valor, className }: { valor: number; className?: string }) {
  return <span className={cn("tabular-nums whitespace-nowrap", valor < -0.005 && "text-rose-400", className)}>{formatarMoeda(valor)}</span>
}

/** Saldo antes dos movimentos do dia (desfaz o dia) */
function inicialDe(d: DiaSim, u: Uso) {
  let s = d.saldo[u]
  for (const p of d.partes[u]) s -= p.entrada ? p.valor : -p.valor
  for (const r of d.repasses) s += r.de === u ? r.valor : -r.valor
  for (const v of d.entradas) if (v.contaId === (u === "pessoal" ? d.contas.pessoal : d.contas.empresa)) s -= v.valor
  return r2(s)
}

/** Dia a dia dos dois bancos, com repasses da parte do outro uso, vendas e alertas */
function simular(movs: Movimento[], banco: Record<Uso, Conta>, hoje: string, fim: string, comRepasse: boolean, entradas: Entrada[]): DiaSim[] {
  const usoDoBanco = (contaId: string | null): Uso | null => (contaId === banco.pessoal.id ? "pessoal" : contaId === banco.empresa.id ? "empresa" : null)
  // Saldo antes de hoje de cada banco (o mesmo cálculo da Projeção)
  const saldo = {} as Record<Uso, number>
  for (const u of ["pessoal", "empresa"] as Uso[]) {
    const p = projetar(banco[u], movs.filter((m) => m.contaId === banco[u].id), hoje, hoje)[0]
    saldo[u] = Number.isNaN(p?.saldo) ? 0 : r2(p.saldo - p.saldoDia)
  }
  const dias: DiaSim[] = []
  for (let d = hoje; d <= fim; d = somarDias(d, 1)) {
    const partes: Record<Uso, Parte[]> = { pessoal: [], empresa: [] }
    const deve: Record<Uso, { valor: number; motivos: string[] }> = { pessoal: { valor: 0, motivos: [] }, empresa: { valor: 0, motivos: [] } }
    for (const m of movs) {
      if (m.data !== d) continue
      const u = usoDoBanco(m.contaId)
      if (!u) continue
      for (const p of partesDe(m, u)) {
        partes[u].push(p)
        saldo[u] += p.entrada ? p.valor : -p.valor
        // Parte do outro uso: o banco dono acerta no mesmo dia (paga a saída / recebe a entrada)
        if (comRepasse && p.uso !== u) {
          const v = p.entrada ? -p.valor : p.valor
          deve[p.uso].valor += v
          deve[p.uso].motivos.push(p.nome)
        }
      }
    }
    // Repasse líquido entre os dois bancos
    const liquido = r2(deve.empresa.valor - deve.pessoal.valor) // > 0: empresa manda para o pessoal
    const repasses: Repasse[] = []
    if (Math.abs(liquido) > 0.005) {
      const de: Uso = liquido > 0 ? "empresa" : "pessoal"
      repasses.push({ de, valor: Math.abs(liquido), motivos: [...deve.empresa.motivos, ...deve.pessoal.motivos] })
      saldo[de] -= Math.abs(liquido)
      saldo[outroUso(de)] += Math.abs(liquido)
    }
    const doDia = entradas.filter((v) => v.data === d)
    for (const v of doDia) {
      const u = usoDoBanco(v.contaId)
      if (u) saldo[u] += v.valor
    }
    saldo.pessoal = r2(saldo.pessoal)
    saldo.empresa = r2(saldo.empresa)

    // Alerta: banco negativo num dia em que ele pagou algo (ou mandou repasse)
    const alertas: Alerta[] = []
    for (const u of ["pessoal", "empresa"] as Uso[]) {
      if (saldo[u] >= -0.005) continue
      const pagou = partes[u].some((p) => !p.entrada) || repasses.some((r) => r.de === u)
      if (!pagou) continue
      const r = repasses.find((x) => x.de === u)
      const maior = [...partes[u]].filter((p) => !p.entrada).sort((a, b) => b.valor - a.valor)[0]
      const porque = r
        ? `A parte ${u === "empresa" ? "da empresa" : "pessoal"} que está no ${banco[outroUso(u)].nome} (${formatarMoeda(r.valor)}: ${[...new Set(r.motivos)].join(", ")}) é maior que o saldo do ${banco[u].nome}.`
        : `As saídas do dia${maior ? ` (maior: ${maior.nome}, ${formatarMoeda(maior.valor)})` : ""} passam do saldo do ${banco[u].nome}.`
      const dicas: string[] = []
      const outro = outroUso(u)
      if (saldo[outro] > 0.005)
        dicas.push(`Dá para usar ${formatarMoeda(Math.min(saldo[outro], -saldo[u]))} do saldo do ${banco[outro].nome}${saldo[outro] >= -saldo[u] ? " (cobre tudo)" : " (não cobre tudo)"}.`)
      if (u === "empresa") dicas.push("Marque aparelhos em “Venda prevista” (ou toque em Sugerir) para ver se a venda cobre.")
      else if (saldo[outro] <= 0.005) dicas.push("Sem sobra no outro banco: vai precisar de dinheiro de fora ou de vendas que sobrem para a empresa.")
      alertas.push({ uso: u, falta: r2(-saldo[u]), porque, dicas })
    }
    dias.push({ data: d, partes, repasses, entradas: doDia, contas: { pessoal: banco.pessoal.id, empresa: banco.empresa.id }, saldo: { ...saldo }, alertas })
  }
  return dias
}

type Fonte = "estoque" | "troca" | "caminho"
const ROTULO_FONTE: Record<Fonte, string> = { estoque: "Em estoque", troca: "Voltando do fornecedor (troca)", caminho: "A caminho (pedidos)" }

function itensParaVender(
  produtos: { id: number; produto: string | null; status: string | null; preco_venda: number | null; troca_prevista?: string | null }[],
  pedidos: { id: number; status: string; data_entrega_prevista: string | null; itens: (Parameters<typeof nomeDoItem>[0] & { id: number; produto_id: number | null; devolvido_em: string | null; preco_venda_previsto: number })[] }[],
): ItemVenda[] {
  const lista: ItemVenda[] = []
  for (const p of produtos) {
    const troca = p.status === "em_troca"
    if (!emEstoque(p.status) && !troca) continue
    lista.push({
      chave: `p-${p.id}`,
      nome: `#${p.id} ${p.produto ?? "Aparelho"}`,
      preco: p.preco_venda ?? 0,
      fonte: troca ? "troca" : "estoque",
      nota: troca ? `em troca${p.troca_prevista ? `, volta ${dataCurta(p.troca_prevista)}` : ""}` : "em estoque",
      disponivel: troca ? (p.troca_prevista ?? null) : null,
    })
  }
  for (const ped of pedidos) {
    if (ped.status !== "pendente" && ped.status !== "em_transito") continue
    const chegada = (ped.data_entrega_prevista ?? "").slice(0, 10) || null
    for (const i of ped.itens) {
      if (i.produto_id || i.devolvido_em) continue
      lista.push({ chave: `i-${i.id}`, nome: nomeDoItem(i), preco: i.preco_venda_previsto ?? 0, fonte: "caminho", nota: `pedido #${ped.id}${chegada ? `, chega ${dataCurta(chegada)}` : ""}`, disponivel: chegada })
    }
  }
  return lista.filter((i) => i.preco > 0).sort((a, b) => b.preco - a.preco)
}
