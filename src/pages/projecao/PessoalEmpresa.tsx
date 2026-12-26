// Projeção → aba "Pessoal × Empresa": projeção lado a lado do banco pessoal (ex.: Nubank) e do banco da empresa
// (ex.: Mercado Pago). Cada saída tem dono (pessoal ou empresa); quando um banco paga algo do
// outro uso (ex.: iPhone na fatura do Nubank), o banco dono repassa essa parte no mesmo dia.
// Se um banco não der conta da sua parte, aparece um alerta no dia com quanto falta, por quê e
// o que pode cobrir (saldo do outro banco, venda de aparelhos marcada).
import { useEffect, useMemo, useRef, useState } from "react"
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
import { useReservasOrcamento } from "@/lib/api-orcamento"
import { nomeDoItem, usePedidos } from "@/lib/api-pedidos"
import { dataCurta, ehDataValida, hojeISO, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { contaPagadora, ehContaFlash, movimentosDe, periodoNecessario, type Simulacao } from "@/lib/projecao"
import { areaDeRolagem } from "@/lib/rolagem"
import { diaParaRolar, rolarComMola } from "@/lib/rolagemMola"
import type { Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { RegistrarRepasse, type PedidoRepasse } from "./RegistrarRepasse"
import { bancosPadrao, entradasDe, faltasDoBanco, outroUso, r2, simular, type DiaSim, type Entrada, type Uso } from "@/lib/pessoalEmpresa"

type ItemVenda = { chave: string; nome: string; preco: number; fonte: Fonte; nota: string; disponivel: string | null }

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
  const fimPedido = fimDoMes < hoje ? hoje : fimDoMes
  const todas = useMemo(() => contas.data ?? [], [contas.data])
  const candidatas = todas.filter((c) => !ehContaFlash(c))
  // Banco de cada uso: o primeiro da conta com aquele uso padrão (dá para trocar)
  const [escolha, setEscolha] = useState<Partial<Record<Uso, string>>>({})
  const banco = bancosPadrao(todas, escolha)
  const [repasse, setRepasse] = useState<PedidoRepasse | null>(null)
  const [comRepasse, setComRepasse] = useState(true)
  const [fontes, setFontes] = useState<Record<Fonte, boolean>>({ estoque: true, troca: false, caminho: false })
  const [dataVenda, setDataVenda] = useState<string | null>(null)
  const [vendasAbertas, setVendasAbertas] = useState(false)

  const { desde, ate } = periodoNecessario(todas, hoje, fimPedido)
  const lancamentos = useLancamentos(desde, ate, null, { semModo: true })
  const faturas = useFaturasAPagar(desde, ate, { semModo: true })
  const reservas = useReservasOrcamento(fimPedido)

  // Trocou de mês: enquanto os dados dele não chegam, a tela continua com o período anterior inteiro
  // (dados e data final juntos, para a conta nunca misturar os dois). Trocar pelo esqueleto encolhia
  // a página e jogava a rolagem para o topo.
  const chegou = lancamentos.data && faturas.data ? { mes, fim: fimPedido, lancamentos: lancamentos.data, faturas: faturas.data } : null
  const [ultimo, setUltimo] = useState(chegou)
  if (chegou && (ultimo?.mes !== mes || ultimo.fim !== chegou.fim || ultimo.lancamentos !== chegou.lancamentos || ultimo.faturas !== chegou.faturas)) setUltimo(chegou)
  const dados = chegou ?? ultimo
  const fim = dados?.fim ?? fimPedido

  const itens = useMemo((): ItemVenda[] => itensParaVender(produtos.data ?? [], pedidos.data ?? []), [produtos.data, pedidos.data])

  // Simulação sem vendas (para achar o prazo) e com as vendas marcadas
  const base = useMemo(() => {
    if (!dados || !banco.pessoal || !banco.empresa || banco.pessoal.id === banco.empresa.id) return null
    const movs = movimentosDe([...dados.lancamentos, ...reservas], dados.faturas, contaPagadora(cartoes.data ?? [], todas))
    return { movs }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados?.lancamentos, dados?.faturas, reservas, cartoes.data, todas, banco.pessoal?.id, banco.empresa?.id])

  const semVenda = useMemo(() => (base ? simular(base.movs, banco as Record<Uso, Conta>, hoje, fim, comRepasse, []) : null), [base, banco.pessoal?.id, banco.empresa?.id, hoje, fim, comRepasse]) // eslint-disable-line react-hooks/exhaustive-deps
  const primeiroAlertaEmpresa = semVenda?.find((d) => d.alertas.some((a) => a.uso === "empresa"))?.data
  const prazoPadrao = primeiroAlertaEmpresa ? (somarDias(primeiroAlertaEmpresa, -1) < hoje ? hoje : somarDias(primeiroAlertaEmpresa, -1)) : hoje
  const quandoVender = dataVenda && ehDataValida(dataVenda) ? dataVenda : prazoPadrao
  // Aparelhos marcados = simulações com origem do aparelho (as mesmas da aba Geral)
  const marcados = new Set(simulacoes.map((s) => s.origem))
  const quandoDo = (i: ItemVenda, base = quandoVender) => (i.disponivel && i.disponivel > base ? i.disponivel : base)
  const simDoItem = (i: ItemVenda, data = quandoDo(i)): Simulacao => ({ id: `sim-${i.chave}`, origem: i.chave, nome: i.nome, valor: i.preco, data, contaId: banco.empresa!.id })
  const entradas: Entrada[] = entradasDe(simulacoes)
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

  const carregando = contas.isLoading || (!dados && (lancamentos.isLoading || faturas.isLoading))
  const visiveis = (dias ?? []).filter((d, i) => i === 0 || d.partes.pessoal.length || d.partes.empresa.length || d.entradas.length)

  // Escolheu outro mês: assim que ele aparece, rola até o começo dele, com um pedaço do último dia do
  // mês anterior à vista; voltando ao mês atual, rola até hoje
  const barra = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLOListElement>(null)
  const mesRolado = useRef(mes)
  const mesNaTela = dias ? dados?.mes : undefined
  const diasNaTela = visiveis.map((d) => d.data)
  useEffect(() => {
    if (mesNaTela !== mes || mesRolado.current === mes) return
    mesRolado.current = mes
    const dia = diaParaRolar(diasNaTela, mes, hoje)
    if (!dia) return
    return rolarComMola(() => {
      const area = areaDeRolagem()
      const el = lista.current?.querySelector<HTMLElement>(`[data-dia="${dia}"]`)
      if (!area || !el || !barra.current) return null
      // O cabeçalho e a faixa dos bancos ficam presos no topo
      const preso = (parseFloat(getComputedStyle(barra.current).top) || 0) + barra.current.offsetHeight + 8
      const anterior = mes.slice(0, 7) > hoje.slice(0, 7) ? (el.previousElementSibling as HTMLElement | null) : null
      const espiada = anterior ? Math.min(anterior.offsetHeight + 12, (area.clientHeight - preso) * 0.3) : 0
      const y = area.scrollTop + el.getBoundingClientRect().top - area.getBoundingClientRect().top - preso - espiada
      return Math.max(0, Math.min(y, area.scrollHeight - area.clientHeight))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesNaTela, mes])
  const menor = (u: Uso) => (dias ?? []).reduce((m, d) => Math.min(m, d.saldo[u]), Number.POSITIVE_INFINITY)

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
              const neg = faltasDoBanco(dias, u)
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
                    <SelectContent position="popper" align="start">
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
                      <p className="text-lg leading-tight font-semibold text-rose-400 tabular-nums">{formatarMoeda(neg.primeira.falta)}</p>
                      <p className="text-[11px] text-muted-foreground">faltam em {dataCurta(neg.primeira.data)}</p>
                      {neg.pior && (
                        <p className="text-[11px] text-muted-foreground">
                          Pior dia: {dataCurta(neg.pior.data)}, faltam <span className="text-rose-300 tabular-nums">{formatarMoeda(neg.pior.falta)}</span>
                        </p>
                      )}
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
          <div ref={barra} className="sticky top-[var(--altura-cabecalho,0px)] z-10 -mx-4 grid grid-cols-2 gap-2 border-b bg-background px-4 py-2 md:-mx-8 md:px-8">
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
          <ol ref={lista} className="grid gap-3">
            {visiveis.map((d, i) => (
              <li key={d.data} data-dia={d.data} className="grid gap-1.5">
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
                          <div key={r.de} className="grid gap-1">
                            <Linha
                              nome={sai ? `Manda para o ${banco[outroUso(u)]!.nome}` : `Recebe do ${banco[outroUso(u)]!.nome}`}
                              icone={<ArrowLeftRightIcon className="size-3 text-sky-300" />}
                              valor={sai ? -r.valor : r.valor}
                              nota={`parte ${r.de === "empresa" ? "da empresa" : "pessoal"}: ${[...new Set(r.motivos)].join(", ")}`}
                              className="rounded-md bg-sky-500/10 px-1.5 py-1"
                            />
                            {/* Só no banco que manda: vira transferência prevista (com revisão antes) */}
                            {sai && (
                              <Button
                                size="xs"
                                variant="outline"
                                className="h-6 justify-center border-sky-500/40 text-[11px] text-sky-200"
                                onClick={() => setRepasse({ de: r.de, valor: r.valor, data: d.data, motivos: r.motivos })}
                              >
                                <CheckIcon className="size-3" /> Registrar repasse
                              </Button>
                            )}
                          </div>
                        )
                      })}
                      {Math.abs(d.repasseRegistrado) > 0.005 && (u === "empresa") === d.repasseRegistrado > 0 && (
                        <p className="px-1.5 text-[10px] text-emerald-300">
                          ✓ Repasse de {formatarMoeda(Math.abs(d.repasseRegistrado))} já registrado
                        </p>
                      )}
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
      {repasse && banco.pessoal && banco.empresa && <RegistrarRepasse pedido={repasse} bancos={banco as Record<Uso, Conta>} onFechar={() => setRepasse(null)} />}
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
