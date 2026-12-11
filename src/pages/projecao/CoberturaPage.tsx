// Cobertura do saldo: separa a projeção em Pessoal e Empresa (sem filtrar), mostra de que conta e
// de que movimentos vem o negativo e responde quanto vender do estoque (ou quanto arrumar) até o
// dia em que o saldo fica negativo.
import { useMemo, useState } from "react"
import { Link } from "react-router"
import { AlertTriangleIcon, BriefcaseIcon, CheckCircle2Icon, CreditCardIcon, LayersIcon, PackageIcon, TrendingDownIcon, UserIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { MesNavegador } from "@/components/MesNavegador"
import { PageHeader } from "@/components/layout/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useCartoes } from "@/lib/api"
import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { useContas, useFaturasAPagar, useLancamentos, type FaturaAPagar } from "@/lib/api-lancamentos"
import { nomeDoItem, usePedidos } from "@/lib/api-pedidos"
import { restanteNoModo } from "@/lib/composicao"
import { dataCurta, hojeISO, nomeMes, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { contasNoModo, ehEmpresa, noModo } from "@/lib/modo"
import { contaPagadora, movimentosDe, periodoNecessario, projetar, projetarContas, type DiaProjecao, type Movimento } from "@/lib/projecao"
import { nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Bolso = "tudo" | "pessoal" | "empresa"
const BOLSOS: { id: Bolso; nome: string; icone: typeof UserIcon }[] = [
  { id: "pessoal", nome: "Pessoal", icone: UserIcon },
  { id: "empresa", nome: "Empresa", icone: BriefcaseIcon },
  { id: "tudo", nome: "Tudo junto", icone: LayersIcon },
]
const r2 = (v: number) => Math.round(v * 100) / 100

type Resumo = { dias: DiaProjecao[]; hoje: number; minimo: DiaProjecao; primeiroNegativo: DiaProjecao | null; fim: number }

function resumir(dias: DiaProjecao[]): Resumo | null {
  const validos = dias.filter((d) => !Number.isNaN(d.saldo))
  if (!validos.length) return null
  const minimo = validos.reduce((m, d) => (d.saldo < m.saldo ? d : m), validos[0])
  return { dias: validos, hoje: validos[0].saldo, minimo, primeiroNegativo: validos.find((d) => d.saldo < -0.005) ?? null, fim: validos[validos.length - 1].saldo }
}

/** Movimentos de um bolso: lançamentos do modo e só a parte do modo de cada fatura */
function movimentosDoBolso(b: Bolso, lancamentos: Transacao[], faturas: FaturaAPagar[], contaDaFatura: (f: FaturaAPagar) => string | null): Movimento[] {
  const lanc = lancamentos.filter((t) => noModo(b, t))
  const fats = b === "tudo" ? faturas : faturas.map((f) => ({ ...f, restante: restanteNoModo(f, b) })).filter((f) => f.restante > 0.005)
  return movimentosDe(lanc, fats, contaDaFatura)
}

type Fonte = "estoque" | "troca" | "caminho"
type ItemVenda = { chave: string; nome: string; preco: number; fonte: Fonte; nota: string; disponivel: string | null }

export function CoberturaPage() {
  const hoje = hojeISO()
  const contas = useContas()
  const cartoes = useCartoes()
  const [mes, setMes] = useState(primeiroDiaDoMes(hoje))
  const fim = somarDias(somarMeses(mes, 1), -1)
  const lista = useMemo(() => contas.data ?? [], [contas.data])
  const { desde, ate } = periodoNecessario(lista, hoje, fim < hoje ? hoje : fim)
  const lancamentos = useLancamentos(desde, ate, null, { semModo: true })
  const faturas = useFaturasAPagar(desde, ate, { semModo: true })

  const calculo = useMemo(() => {
    if (!lista.length || !lancamentos.data || !faturas.data || fim < hoje) return null
    const pagadora = contaPagadora(cartoes.data ?? [], lista)
    const movs = Object.fromEntries(BOLSOS.map((b) => [b.id, movimentosDoBolso(b.id, lancamentos.data!, faturas.data!, pagadora)])) as Record<Bolso, Movimento[]>
    const resumos = Object.fromEntries(BOLSOS.map((b) => [b.id, resumir(projetarContas(contasNoModo(lista, b.id), movs[b.id], hoje, fim))])) as Record<Bolso, Resumo | null>
    // Cada conta em cada bolso, dia a dia (para a tabela por conta)
    const porConta = lista.map((c) => ({
      conta: c,
      pessoal: projetar(contasNoModo([c], "pessoal")[0], movs.pessoal.filter((m) => m.contaId === c.id), hoje, fim),
      empresa: projetar(contasNoModo([c], "empresa")[0], movs.empresa.filter((m) => m.contaId === c.id), hoje, fim),
    }))
    return { movs, resumos, porConta }
  }, [lista, cartoes.data, lancamentos.data, faturas.data, hoje, fim])

  // Bolso analisado: o primeiro que fica negativo (Tudo, depois Pessoal, depois Empresa)
  const [escolhido, setEscolhido] = useState<Bolso | null>(null)
  const alvo: Bolso =
    escolhido ?? (["tudo", "pessoal", "empresa"] as Bolso[]).find((b) => (calculo?.resumos[b]?.minimo.saldo ?? 0) < 0) ?? "tudo"
  const resumoAlvo = calculo?.resumos[alvo] ?? null
  const carregando = contas.isLoading || lancamentos.isLoading || faturas.isLoading

  return (
    <>
      <PageHeader
        titulo="Cobertura do saldo"
        descricao="A projeção separada em Pessoal e Empresa, sem precisar filtrar: de onde vem o negativo e quanto vender (ou arrumar) para cobrir até o dia certo."
      >
        <MesNavegador mes={mes} onChange={(m) => setMes(m < primeiroDiaDoMes(hoje) ? primeiroDiaDoMes(hoje) : m)} solto />
      </PageHeader>

      {carregando ? (
        <div className="grid gap-3">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
        </div>
      ) : lancamentos.error || faturas.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{(lancamentos.error ?? faturas.error)!.message}</CardContent>
        </Card>
      ) : !calculo ? (
        <Card className="border-dashed">
          <CardContent className="py-6 text-sm text-muted-foreground">Nada para projetar neste período.</CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          <p className="px-1 text-xs text-muted-foreground">
            De hoje ({dataCurta(hoje)}) até {dataCurta(fim)} ({nomeMes(mes)}), todas as contas. Pessoal + Empresa = Tudo junto. Toque num bolso para analisar.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {BOLSOS.map((b) => (
              <CartaoBolso key={b.id} bolso={b} resumo={calculo.resumos[b.id]} ativo={alvo === b.id} onClick={() => setEscolhido(b.id)} />
            ))}
          </div>

          {resumoAlvo && (
            <>
              <Diagnostico bolso={alvo} resumos={calculo.resumos} />
              <PorConta porConta={calculo.porConta} dia={resumoAlvo.minimo.data} bolso={alvo} />
              <OQueDerruba resumo={resumoAlvo} bolso={alvo} />
              <ComoCobrir resumo={resumoAlvo} bolso={alvo} resumos={calculo.resumos} />
            </>
          )}
          <p className="px-1 text-center text-xs text-muted-foreground">
            Para ver dia a dia com filtros e simular vendas, use a{" "}
            <Link to="/projecao" className="text-primary underline-offset-2 hover:underline">
              Projeção
            </Link>
            .
          </p>
        </div>
      )}
    </>
  )
}

function Dinheiro({ valor, className }: { valor: number; className?: string }) {
  return <span className={cn("tabular-nums whitespace-nowrap", valor < -0.005 && "text-rose-400", className)}>{formatarMoeda(valor)}</span>
}

function CartaoBolso({ bolso, resumo, ativo, onClick }: { bolso: (typeof BOLSOS)[number]; resumo: Resumo | null; ativo: boolean; onClick: () => void }) {
  const Icone = bolso.icone
  const negativo = !!resumo && resumo.minimo.saldo < -0.005
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "grid min-w-0 gap-1 rounded-xl border bg-card p-2.5 text-left text-xs shadow-sm transition-colors",
        ativo && "border-primary ring-1 ring-primary",
        negativo ? "bg-rose-500/5" : "",
      )}
    >
      <span className="flex items-center gap-1 font-medium">
        <Icone className="size-3.5 shrink-0" /> <span className="truncate">{bolso.nome}</span>
      </span>
      {resumo ? (
        <>
          <span className="text-[10px] text-muted-foreground">menor saldo</span>
          <Dinheiro valor={resumo.minimo.saldo} className={cn("text-sm font-semibold", !negativo && "text-emerald-400")} />
          <span className="text-[10px] text-muted-foreground">em {dataCurta(resumo.minimo.data)}</span>
          <span className="mt-1 border-t pt-1 text-[10px] text-muted-foreground">
            fim do mês <Dinheiro valor={resumo.fim} className="text-foreground" />
          </span>
        </>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
    </button>
  )
}

/** Frase que explica o resultado: qual bolso puxa para baixo e se o outro cobre */
function Diagnostico({ bolso, resumos }: { bolso: Bolso; resumos: Record<Bolso, Resumo | null> }) {
  const r = resumos[bolso]!
  const p = resumos.pessoal
  const e = resumos.empresa
  const dia = r.minimo.data
  const saldoEm = (x: Resumo | null) => x?.dias.find((d) => d.data === dia)?.saldo ?? 0
  const sp = saldoEm(p)
  const se = saldoEm(e)
  const ok = r.minimo.saldo >= -0.005
  return (
    <Card className={cn("py-0", ok ? "border-emerald-500/30" : "border-rose-500/40")}>
      <CardContent className="grid gap-2 p-4 text-sm">
        <p className="flex items-start gap-2 font-medium">
          {ok ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-rose-400" />}
          {ok
            ? `${BOLSOS.find((b) => b.id === bolso)!.nome}: não fica negativo até o fim do período.`
            : `${BOLSOS.find((b) => b.id === bolso)!.nome}: fica negativo a partir de ${dataCurta(r.primeiroNegativo!.data)}; o pior é ${dataCurta(dia)}.`}
        </p>
        {bolso === "tudo" ? (
          <p className="text-xs text-muted-foreground">
            Em {dataCurta(dia)}: Pessoal <Dinheiro valor={sp} className="font-medium text-foreground" /> + Empresa{" "}
            <Dinheiro valor={se} className="font-medium text-foreground" /> = <Dinheiro valor={r.minimo.saldo} className="font-medium text-foreground" />.{" "}
            {sp < 0 && se < 0
              ? "Os dois bolsos estão negativos nesse dia."
              : sp < 0
                ? se > 0
                  ? `O negativo vem do Pessoal; a Empresa tem ${formatarMoeda(se)} nesse dia${se + sp >= 0 ? " e cobriria." : ", mas não cobre tudo."}`
                  : "O negativo vem do Pessoal."
                : se < 0
                  ? sp > 0
                    ? `O negativo vem da Empresa; o Pessoal tem ${formatarMoeda(sp)} nesse dia${se + sp >= 0 ? " e cobriria." : ", mas não cobre tudo."}`
                    : "O negativo vem da Empresa."
                  : ""}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            O outro bolso ({bolso === "pessoal" ? "Empresa" : "Pessoal"}) tem <Dinheiro valor={bolso === "pessoal" ? se : sp} className="font-medium text-foreground" /> em {dataCurta(dia)}.
            {" "}Conta que é de um uso e paga coisa do outro (ex.: Nubank pagando fatura com iPhone) aparece abaixo, por conta.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/** Saldo de cada conta no dia, separado em Pessoal e Empresa */
function PorConta({ porConta, dia, bolso }: { porConta: { conta: Conta; pessoal: DiaProjecao[]; empresa: DiaProjecao[] }[]; dia: string; bolso: Bolso }) {
  const linhas = porConta
    .map(({ conta, pessoal, empresa }) => {
      const p = pessoal.find((d) => d.data === dia)?.saldo ?? Number.NaN
      const e = empresa.find((d) => d.data === dia)?.saldo ?? Number.NaN
      return { conta, p: Number.isNaN(p) ? 0 : p, e: Number.isNaN(e) ? 0 : e }
    })
    .filter((l) => Math.abs(l.p) > 0.005 || Math.abs(l.e) > 0.005)
  const tot = linhas.reduce((a, l) => ({ p: a.p + l.p, e: a.e + l.e }), { p: 0, e: 0 })
  return (
    <Card className="gap-0 py-0">
      <div className="border-b px-4 py-2.5">
        <p className="text-sm font-medium">Por conta em {dataCurta(dia)}</p>
        <p className="text-[11px] text-muted-foreground">
          Quanto de cada conta é pessoal e quanto é da empresa nesse dia. Negativo numa coluna = aquela conta pagou mais desse uso do que tinha dele.
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-3 px-4 py-2 text-[11px] font-medium text-muted-foreground uppercase">
        <span>Conta</span>
        <span className={cn("text-right", bolso === "pessoal" && "text-foreground")}>Pessoal</span>
        <span className={cn("text-right", bolso === "empresa" && "text-foreground")}>Empresa</span>
        <span className={cn("text-right", bolso === "tudo" && "text-foreground")}>Total</span>
      </div>
      <ul className="divide-y">
        {linhas.map(({ conta, p, e }) => (
          <li key={conta.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-3 px-4 py-2 text-xs">
            <span className="flex min-w-0 items-center gap-2">
              <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="size-5 shrink-0 rounded" />
              <span className="truncate">{conta.nome}</span>
            </span>
            <Dinheiro valor={r2(p)} className="text-right" />
            <Dinheiro valor={r2(e)} className="text-right" />
            <Dinheiro valor={r2(p + e)} className="text-right font-semibold" />
          </li>
        ))}
        <li className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-3 bg-muted/30 px-4 py-2 text-xs font-semibold">
          <span>Total</span>
          <Dinheiro valor={r2(tot.p)} className="text-right" />
          <Dinheiro valor={r2(tot.e)} className="text-right" />
          <Dinheiro valor={r2(tot.p + tot.e)} className="text-right" />
        </li>
      </ul>
    </Card>
  )
}

/** As maiores saídas de hoje até o pior dia do bolso */
function OQueDerruba({ resumo, bolso }: { resumo: Resumo; bolso: Bolso }) {
  const saidas = resumo.dias
    .filter((d) => d.data <= resumo.minimo.data)
    .flatMap((d) => d.movimentos)
    .filter((m) => !m.entrada)
    .sort((a, b) => b.valor - a.valor)
  const entradas = resumo.dias.filter((d) => d.data <= resumo.minimo.data).reduce((a, d) => a + d.entradas, 0)
  const totalSaidas = saidas.reduce((a, m) => a + m.valor, 0)
  const [todas, setTodas] = useState(false)
  const visiveis = todas ? saidas : saidas.slice(0, 8)
  return (
    <Card className="gap-0 py-0">
      <div className="border-b px-4 py-2.5">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <TrendingDownIcon className="size-4 text-rose-400" /> O que puxa para baixo até {dataCurta(resumo.minimo.data)}
        </p>
        <p className="text-[11px] text-muted-foreground">
          Saídas {formatarMoeda(totalSaidas)} · entradas {formatarMoeda(entradas)} · saldo hoje {formatarMoeda(resumo.hoje)}
          {bolso !== "tudo" && " (só a parte deste bolso de cada fatura)"}
        </p>
      </div>
      {saidas.length === 0 ? (
        <p className="px-4 py-3 text-xs text-muted-foreground">Nenhuma saída no período.</p>
      ) : (
        <ul className="divide-y">
          {visiveis.map((m) => (
            <li key={m.tipo === "fatura" ? m.fatura.id : m.item.id} className="flex items-center gap-2 px-4 py-2 text-xs">
              <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{dataCurta(m.data).slice(0, 5)}</span>
              {m.tipo === "fatura" && <CreditCardIcon className="size-3.5 shrink-0 text-orange-400" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{m.tipo === "fatura" ? `Fatura ${m.fatura.cartao_nome}` : nomeDe(m.item)}</span>
                {m.tipo === "fatura" && bolso === "tudo" && m.fatura.composicao && (
                  <span className="block text-[10px] text-muted-foreground">
                    pessoal {formatarMoeda(m.fatura.composicao.pessoal)} · empresa {formatarMoeda(m.fatura.composicao.empresa)}
                  </span>
                )}
              </span>
              {m.tipo === "lancamento" && bolso === "tudo" && (
                <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                  {ehEmpresa(m.item) ? "empresa" : "pessoal"}
                </Badge>
              )}
              {!m.previsto && <span className="shrink-0 text-[10px] text-muted-foreground">confirmado</span>}
              <span className="shrink-0 text-rose-400 tabular-nums">− {formatarMoeda(m.valor)}</span>
            </li>
          ))}
        </ul>
      )}
      {saidas.length > 8 && (
        <button type="button" onClick={() => setTodas(!todas)} className="border-t px-4 py-2 text-xs text-primary">
          {todas ? "Mostrar só as maiores" : `Ver todas as ${saidas.length} saídas`}
        </button>
      )}
    </Card>
  )
}

const ROTULO_FONTE: Record<Fonte, string> = { estoque: "Em estoque", troca: "Voltando do fornecedor (troca)", caminho: "A caminho (pedidos)" }

/** Quanto vender (ou arrumar) para o bolso não ficar negativo */
function ComoCobrir({ resumo, bolso, resumos }: { resumo: Resumo; bolso: Bolso; resumos: Record<Bolso, Resumo | null> }) {
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  const [fontes, setFontes] = useState<Record<Fonte, boolean>>({ estoque: true, troca: false, caminho: false })
  const [manual, setManual] = useState<Set<string> | null>(null)
  const falta = r2(Math.max(0, -resumo.minimo.saldo))
  // Precisa entrar antes do primeiro dia negativo
  const prazo = resumo.primeiroNegativo?.data ?? resumo.minimo.data

  const itens = useMemo((): ItemVenda[] => {
    const lista: ItemVenda[] = []
    for (const p of produtos.data ?? []) {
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
    for (const ped of pedidos.data ?? []) {
      if (ped.status !== "pendente" && ped.status !== "em_transito") continue
      const chegada = (ped.data_entrega_prevista ?? "").slice(0, 10) || null
      for (const i of ped.itens) {
        if (i.produto_id || i.devolvido_em) continue
        lista.push({
          chave: `i-${i.id}`,
          nome: nomeDoItem(i),
          preco: i.preco_venda_previsto ?? 0,
          fonte: "caminho",
          nota: `pedido #${ped.id}${chegada ? `, chega ${dataCurta(chegada)}` : ""}`,
          disponivel: chegada,
        })
      }
    }
    return lista.filter((i) => i.preco > 0).sort((a, b) => b.preco - a.preco)
  }, [produtos.data, pedidos.data])

  const elegiveis = itens.filter((i) => fontes[i.fonte])
  const chegaDepois = (i: ItemVenda) => !!i.disponivel && i.disponivel >= prazo
  // Sugestão: os de maior valor que chegam a tempo, até cobrir (menos aparelhos possível)
  const sugeridos = useMemo(() => {
    const s = new Set<string>()
    let soma = 0
    for (const i of elegiveis.filter((x) => !chegaDepois(x))) {
      if (soma >= falta) break
      s.add(i.chave)
      soma += i.preco
    }
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elegiveis.map((i) => i.chave).join(), falta, prazo])
  const marcados = manual ?? sugeridos
  const escolhidos = elegiveis.filter((i) => marcados.has(i.chave))
  const soma = r2(escolhidos.reduce((a, i) => a + i.preco, 0))
  const depois = r2(resumo.minimo.saldo + soma)
  const aindaFalta = r2(Math.max(0, falta - soma))
  const outro: Bolso | null = bolso === "pessoal" ? "empresa" : bolso === "empresa" ? "pessoal" : null
  const sobraOutro = outro ? (resumos[outro]?.dias.find((d) => d.data === resumo.minimo.data)?.saldo ?? 0) : 0

  if (falta <= 0)
    return (
      <Card className="border-emerald-500/30 py-0">
        <CardContent className="p-4 text-sm text-emerald-300">Não precisa cobrir nada: o menor saldo é {formatarMoeda(resumo.minimo.saldo)}.</CardContent>
      </Card>
    )

  const alternar = (chave: string) =>
    setManual(() => {
      const n = new Set(marcados)
      if (n.has(chave)) n.delete(chave)
      else n.add(chave)
      return n
    })

  return (
    <Card className="gap-0 border-violet-500/40 py-0">
      <div className="grid gap-1 border-b px-4 py-3">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <PackageIcon className="size-4 text-violet-300" /> Como cobrir {formatarMoeda(falta)}
        </p>
        <p className="text-xs text-muted-foreground">
          Precisa entrar até <strong className="text-foreground">{dataCurta(somarDias(prazo, -1) < hojeISO() ? hojeISO() : somarDias(prazo, -1))}</strong> (o saldo fica negativo em{" "}
          {dataCurta(prazo)}). Cobrindo o pior dia ({dataCurta(resumo.minimo.data)}), o mês inteiro fica positivo.
        </p>
      </div>

      <div className="grid gap-2 border-b px-4 py-3">
        <p className="text-[11px] font-medium text-muted-foreground uppercase">Considerar</p>
        {(Object.keys(ROTULO_FONTE) as Fonte[]).map((f) => {
          const n = itens.filter((i) => i.fonte === f)
          return (
            <label key={f} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {ROTULO_FONTE[f]}{" "}
                <span className="text-xs text-muted-foreground">
                  ({n.length} · {formatarMoeda(n.reduce((a, i) => a + i.preco, 0))})
                </span>
              </span>
              <Switch
                checked={fontes[f]}
                onCheckedChange={(v) => {
                  setFontes((x) => ({ ...x, [f]: v }))
                  setManual(null)
                }}
              />
            </label>
          )
        })}
      </div>

      {elegiveis.length > 0 && (
        <div className="grid gap-1 border-b px-4 py-3">
          <p className="flex items-center justify-between text-[11px] font-medium text-muted-foreground uppercase">
            <span>{manual ? "Sua escolha" : "Sugestão: menos aparelhos possível"}</span>
            {manual && (
              <button type="button" className="text-primary normal-case" onClick={() => setManual(null)}>
                Voltar à sugestão
              </button>
            )}
          </p>
          <ul className="grid gap-1">
            {elegiveis.map((i) => {
              const on = marcados.has(i.chave)
              return (
                <li key={i.chave}>
                  <button
                    type="button"
                    onClick={() => alternar(i.chave)}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs", on ? "bg-violet-500/15" : "bg-muted/30 text-muted-foreground")}
                  >
                    <span className={cn("size-3.5 shrink-0 rounded border", on && "border-violet-400 bg-violet-400")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{i.nome}</span>
                      <span className={cn("block text-[10px]", chegaDepois(i) ? "text-amber-300" : "text-muted-foreground")}>
                        {i.nota}
                        {chegaDepois(i) && " · chega tarde para este prazo"}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">{formatarMoeda(i.preco)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {/* O cálculo */}
      <div className="grid gap-1 px-4 py-3 text-xs">
        <p className="flex justify-between">
          <span>Menor saldo ({dataCurta(resumo.minimo.data)})</span>
          <Dinheiro valor={resumo.minimo.saldo} />
        </p>
        {escolhidos.map((i) => (
          <p key={i.chave} className="flex justify-between text-muted-foreground">
            <span className="truncate">+ venda {i.nome}</span>
            <span className="text-emerald-400 tabular-nums">+ {formatarMoeda(i.preco)}</span>
          </p>
        ))}
        <p className="flex justify-between border-t pt-1 font-semibold">
          <span>Fica em</span>
          <Dinheiro valor={depois} className={depois >= 0 ? "text-emerald-400" : ""} />
        </p>
        {bolso === "pessoal" && escolhidos.length > 0 && (
          <p className="mt-1 text-[11px] text-amber-300">A venda dos aparelhos entra na Empresa: para cobrir o Pessoal, transfira (retirada) para a conta pessoal.</p>
        )}
        {aindaFalta > 0 ? (
          <p className="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-rose-200">
            {escolhidos.length ? "Mesmo com essas vendas, ainda" : elegiveis.length ? "Sem vendas marcadas," : "Sem itens para vender,"} faltam{" "}
            <strong>{formatarMoeda(aindaFalta)}</strong>: é o que você precisa arrumar de outra fonte até {dataCurta(somarDias(prazo, -1) < hojeISO() ? hojeISO() : somarDias(prazo, -1))}.
            {outro && sobraOutro > 0.005 && (
              <span className="mt-1 block text-rose-100/80">
                {outro === "empresa" ? "A Empresa" : "O Pessoal"} tem {formatarMoeda(sobraOutro)} nesse dia
                {sobraOutro >= aindaFalta ? ": uma transferência entre os bolsos cobre o que falta." : ": ajuda, mas não cobre tudo."}
              </span>
            )}
          </p>
        ) : (
          <p className="mt-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-200">
            Vendendo {escolhidos.length === 1 ? "este aparelho" : `estes ${escolhidos.length} aparelhos`} pelo preço previsto até a data, o saldo não fica negativo (sobra{" "}
            {formatarMoeda(depois)} no pior dia).
          </p>
        )}
      </div>
    </Card>
  )
}
