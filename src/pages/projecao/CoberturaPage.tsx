// Cobertura do saldo: projeção lado a lado do banco pessoal (ex.: Nubank) e do banco da empresa
// (ex.: Mercado Pago). Cada saída tem dono (pessoal ou empresa); quando um banco paga algo do
// outro uso (ex.: iPhone na fatura do Nubank), o banco dono repassa essa parte no mesmo dia.
// Se um banco não der conta da sua parte, aparece um alerta no dia com quanto falta, por quê e
// o que pode cobrir (saldo do outro banco, venda de aparelhos marcada).
import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { AlertTriangleIcon, ArrowLeftRightIcon, CheckCircle2Icon, CreditCardIcon, PackageIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { MesNavegador } from "@/components/MesNavegador"
import { salvarConta } from "@/components/SeletorConta"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useCartoes } from "@/lib/api"
import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { nomeDoItem, usePedidos } from "@/lib/api-pedidos"
import { dataCurta, ehDataValida, hojeISO, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ehEmpresa } from "@/lib/modo"
import { contaPagadora, movimentosDe, periodoNecessario, projetar, type Movimento } from "@/lib/projecao"
import { ehTransferencia, nomeDe, type Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Uso = "pessoal" | "empresa"
const r2 = (v: number) => Math.round(v * 100) / 100
const ehFlash = (c: Conta) => /flash/i.test(`${c.banco ?? ""} ${c.nome}`)
const outroUso = (u: Uso): Uso => (u === "pessoal" ? "empresa" : "pessoal")

/** Um pedaço de movimento num banco, com o uso a que pertence (fatura vira duas partes) */
type Parte = { chave: string; nome: string; valor: number; entrada: boolean; uso: Uso; previsto: boolean; fatura: boolean; detalhe?: string }
type Repasse = { de: Uso; valor: number; motivos: string[] }
type ItemVenda = { chave: string; nome: string; preco: number; fonte: Fonte; nota: string; disponivel: string | null }
type Alerta = { uso: Uso; falta: number; porque: string; dicas: string[] }
type DiaSim = {
  data: string
  partes: Record<Uso, Parte[]>
  repasses: Repasse[]
  vendas: { item: ItemVenda; data: string }[]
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

export function CoberturaPage() {
  const hoje = hojeISO()
  const navigate = useNavigate()
  const contas = useContas()
  const cartoes = useCartoes()
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  const [mes, setMes] = useState(primeiroDiaDoMes(hoje))
  const fim = somarDias(somarMeses(mes, 1), -1)
  const todas = useMemo(() => contas.data ?? [], [contas.data])
  const candidatas = todas.filter((c) => !ehFlash(c))
  // Banco de cada uso: o primeiro da conta com aquele uso padrão (dá para trocar)
  const [escolha, setEscolha] = useState<Partial<Record<Uso, string>>>({})
  const banco: Record<Uso, Conta | undefined> = {
    pessoal: candidatas.find((c) => c.id === escolha.pessoal) ?? candidatas.find((c) => c.entidade_padrao === "pessoal") ?? candidatas[0],
    empresa: candidatas.find((c) => c.id === escolha.empresa) ?? candidatas.find((c) => c.entidade_padrao === "empresa") ?? candidatas[1],
  }
  const [comRepasse, setComRepasse] = useState(true)
  const [fontes, setFontes] = useState<Record<Fonte, boolean>>({ estoque: true, troca: false, caminho: false })
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [dataVenda, setDataVenda] = useState<string | null>(null)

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
  const vendas = itens
    .filter((i) => fontes[i.fonte] && marcados.has(i.chave))
    .map((item) => ({ item, data: item.disponivel && item.disponivel > quandoVender ? item.disponivel : quandoVender }))
  const dias = useMemo(
    () => (base ? simular(base.movs, banco as Record<Uso, Conta>, hoje, fim, comRepasse, vendas) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, banco.pessoal?.id, banco.empresa?.id, hoje, fim, comRepasse, vendas.map((v) => v.item.chave + v.data).join()],
  )

  const carregando = contas.isLoading || lancamentos.isLoading || faturas.isLoading
  const visiveis = (dias ?? []).filter((d, i) => i === 0 || d.partes.pessoal.length || d.partes.empresa.length || d.vendas.length)
  const menor = (u: Uso) => (dias ?? []).reduce((m, d) => Math.min(m, d.saldo[u]), Number.POSITIVE_INFINITY)
  const primeiroNeg = (u: Uso) => (dias ?? []).find((d) => d.saldo[u] < -0.005)

  /** Sugere os aparelhos de maior valor (que chegam a tempo) até cobrir a falta da empresa */
  function sugerir() {
    const falta = Math.max(0, -menor("empresa"))
    const n = new Set<string>()
    let soma = 0
    for (const i of itens.filter((x) => fontes[x.fonte] && !(x.disponivel && x.disponivel > prazoPadrao))) {
      if (soma >= falta) break
      n.add(i.chave)
      soma += i.preco
    }
    setMarcados(n)
  }

  return (
    <>
      <PageHeader
        titulo="Cobertura do saldo"
        descricao="Banco pessoal e banco da empresa lado a lado, dia a dia: cada um paga a sua parte, o que é do outro vira repasse, e um alerta mostra quando algum não dá conta."
      >
        <MesNavegador mes={mes} onChange={(m) => setMes(m < primeiroDiaDoMes(hoje) ? primeiroDiaDoMes(hoje) : m)} solto />
      </PageHeader>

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
        <div className="grid gap-4">
          {/* Bancos */}
          <div className="grid grid-cols-2 gap-2">
            {(["pessoal", "empresa"] as Uso[]).map((u) => (
              <div key={u} className="grid gap-1">
                <span className="px-1 text-[11px] text-muted-foreground">{u === "pessoal" ? "Banco pessoal" : "Banco da empresa"}</span>
                <Select value={banco[u]!.id} onValueChange={(v) => setEscolha((e) => ({ ...e, [u]: v }))}>
                  <SelectTrigger className="h-9 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {candidatas.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          {/* Resposta: cada um consegue pagar a sua parte? */}
          <Card className="py-0">
            <CardContent className="grid gap-2 p-4 text-sm">
              {(["pessoal", "empresa"] as Uso[]).map((u) => {
                const neg = primeiroNeg(u)
                const c = banco[u]!
                return (
                  <p key={u} className="flex items-start gap-2">
                    {neg ? <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-rose-400" /> : <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-400" />}
                    <span>
                      <strong>{u === "pessoal" ? "Pessoal" : "Empresa"}</strong> ({c.nome}):{" "}
                      {neg ? (
                        <>
                          não dá conta a partir de <strong>{dataCurta(neg.data)}</strong>; falta até{" "}
                          <strong className="text-rose-300 tabular-nums">{formatarMoeda(-menor(u))}</strong>.
                        </>
                      ) : (
                        <>paga tudo; menor saldo {formatarMoeda(menor(u))}.</>
                      )}
                    </span>
                  </p>
                )
              })}
              <label className="mt-1 flex items-center justify-between gap-3 border-t pt-2 text-xs text-muted-foreground">
                <span>
                  Repasses entre os bancos
                  <span className="block text-[10px]">Desligado: cada banco como está na Projeção, sem ninguém mandar a parte do outro.</span>
                </span>
                <Switch checked={comRepasse} onCheckedChange={setComRepasse} />
              </label>
            </CardContent>
          </Card>

          {/* Vendas previstas */}
          <Card className="gap-0 py-0">
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <PackageIcon className="size-4 text-violet-300" />
              <p className="min-w-0 flex-1 text-sm font-medium">Venda prevista de aparelhos</p>
              <Button size="sm" variant="outline" onClick={sugerir}>
                Sugerir
              </Button>
            </div>
            <div className="grid gap-1.5 px-4 py-3">
              {(Object.keys(ROTULO_FONTE) as Fonte[]).map((f) => {
                const n = itens.filter((i) => i.fonte === f)
                return (
                  <label key={f} className="flex items-center justify-between gap-3 text-xs">
                    <span>
                      {ROTULO_FONTE[f]} <span className="text-muted-foreground">({n.length} · {formatarMoeda(n.reduce((s, i) => s + i.preco, 0))})</span>
                    </span>
                    <Switch checked={fontes[f]} onCheckedChange={(v) => setFontes((x) => ({ ...x, [f]: v }))} />
                  </label>
                )
              })}
              <label className="flex items-center justify-between gap-3 text-xs">
                <span>Vender até</span>
                <Input type="date" className="h-8 w-40" value={quandoVender} min={hoje} onChange={(e) => setDataVenda(e.target.value)} />
              </label>
              <ul className="mt-1 grid gap-1">
                {itens
                  .filter((i) => fontes[i.fonte])
                  .map((i) => {
                    const on = marcados.has(i.chave)
                    const quando = i.disponivel && i.disponivel > quandoVender ? i.disponivel : quandoVender
                    return (
                      <li key={i.chave}>
                        <button
                          type="button"
                          onClick={() =>
                            setMarcados((s) => {
                              const n = new Set(s)
                              if (n.has(i.chave)) n.delete(i.chave)
                              else n.add(i.chave)
                              return n
                            })
                          }
                          className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs", on ? "bg-violet-500/15" : "bg-muted/30 text-muted-foreground")}
                        >
                          <span className={cn("size-3.5 shrink-0 rounded border", on && "border-violet-400 bg-violet-400")} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{i.nome}</span>
                            <span className="block text-[10px] text-muted-foreground">
                              {i.nota}
                              {on && ` · entra no ${banco.empresa!.nome} em ${dataCurta(quando)}`}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums">{formatarMoeda(i.preco)}</span>
                        </button>
                      </li>
                    )
                  })}
              </ul>
            </div>
          </Card>

          {/* Lado a lado */}
          <Card className="gap-0 py-0">
            <div className="sticky top-[var(--altura-cabecalho,0px)] z-10 grid grid-cols-2 gap-2 rounded-t-xl border-b bg-card px-3 py-2">
              {(["pessoal", "empresa"] as Uso[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    salvarConta(banco[u]!.id)
                    navigate("/projecao")
                  }}
                  className="flex min-w-0 items-center gap-1.5 text-left text-xs font-medium"
                  title="Abrir na Projeção"
                >
                  <BancoLogo banco={banco[u]!.banco} de={banco[u]!.id} tamanho="sm" className="size-5 shrink-0 rounded-full" />
                  <span className="truncate">{banco[u]!.nome}</span>
                </button>
              ))}
            </div>
            <ul className="divide-y">
              {visiveis.map((d, i) => (
                <li key={d.data} className="grid gap-1.5 px-3 py-2.5">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {dataCurta(d.data)}
                    {d.data === hoje && " · hoje"}
                  </p>
                  {i === 0 && (
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                      {(["pessoal", "empresa"] as Uso[]).map((u) => (
                        <span key={u} className="flex justify-between gap-1">
                          antes de hoje <Dinheiro valor={inicialDe(d, u)} />
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {(["pessoal", "empresa"] as Uso[]).map((u) => (
                      <div key={u} className="grid min-w-0 content-start gap-1">
                        {d.partes[u].map((p) => (
                          <div key={p.chave} className="min-w-0 text-[11px]">
                            <div className="flex flex-wrap items-start gap-x-1">
                              {p.fatura && <CreditCardIcon className="mt-0.5 size-3 shrink-0 text-orange-400" />}
                              <span className="min-w-0 flex-1 basis-[calc(100%-1rem)] truncate">{p.nome}</span>
                              <span className={cn("ml-auto shrink-0 tabular-nums", p.entrada ? "text-emerald-400" : "text-rose-400")}>
                                {p.entrada ? "+" : "−"}
                                {formatarMoeda(p.valor)}
                              </span>
                            </div>
                            {(p.detalhe || p.uso !== u) && (
                              <span className={cn("block truncate text-[10px]", p.uso !== u ? "text-amber-300" : "text-muted-foreground")}>
                                {p.detalhe ?? (p.uso === "empresa" ? "da empresa" : "pessoal")}
                              </span>
                            )}
                          </div>
                        ))}
                        {d.vendas.length > 0 &&
                          u === "empresa" &&
                          d.vendas.map((v) => (
                            <div key={v.item.chave} className="flex flex-wrap items-start gap-x-1 text-[11px] text-violet-200">
                              <PackageIcon className="mt-0.5 size-3 shrink-0" />
                              <span className="min-w-0 flex-1 basis-[calc(100%-1rem)] truncate">venda {v.item.nome}</span>
                              <span className="ml-auto shrink-0 tabular-nums">+{formatarMoeda(v.item.preco)}</span>
                            </div>
                          ))}
                        {d.repasses.map((r) => {
                          const sai = r.de === u
                          return (
                            <div key={r.de} className="flex flex-wrap items-start gap-x-1 text-[11px] text-sky-300" title={r.motivos.join(", ")}>
                              <ArrowLeftRightIcon className="mt-0.5 size-3 shrink-0" />
                              <span className="min-w-0 flex-1 basis-[calc(100%-1rem)] truncate">{sai ? `manda p/ ${banco[outroUso(u)]!.nome}` : `recebe do ${banco[outroUso(u)]!.nome}`}</span>
                              <span className="ml-auto shrink-0 tabular-nums">
                                {sai ? "−" : "+"}
                                {formatarMoeda(r.valor)}
                              </span>
                            </div>
                          )
                        })}
                        <p className="mt-0.5 flex justify-between border-t border-dashed pt-0.5 text-[11px] font-semibold">
                          <span className="font-normal text-muted-foreground">saldo</span>
                          <Dinheiro valor={d.saldo[u]} />
                        </p>
                      </div>
                    ))}
                  </div>
                  {d.alertas.map((a) => (
                    <div key={a.uso} className="grid gap-0.5 rounded-lg bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">
                      <p className="flex items-start gap-1.5 font-medium">
                        <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
                        {banco[a.uso]!.nome} não dá conta: faltam {formatarMoeda(a.falta)}
                      </p>
                      <p>{a.porque}</p>
                      {a.dicas.map((x) => (
                        <p key={x} className="text-rose-100/80">
                          → {x}
                        </p>
                      ))}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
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
  if (u === "empresa") for (const v of d.vendas) s -= v.item.preco
  return r2(s)
}

/** Dia a dia dos dois bancos, com repasses da parte do outro uso, vendas e alertas */
function simular(movs: Movimento[], banco: Record<Uso, Conta>, hoje: string, fim: string, comRepasse: boolean, vendas: { item: ItemVenda; data: string }[]): DiaSim[] {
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
    const doDia = vendas.filter((v) => v.data === d)
    for (const v of doDia) saldo.empresa += v.item.preco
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
    dias.push({ data: d, partes, repasses, vendas: doDia, saldo: { ...saldo }, alertas })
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
