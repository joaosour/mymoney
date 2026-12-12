// Cobertura do saldo: uma mini projeção por conta (Nubank = pessoal, Mercado Pago = empresa...),
// igual à Projeção filtrada naquela conta, com cada movimento e o saldo depois dele. Mostra quando a
// conta fica negativa e como cobrir: transferindo da outra conta, vendendo aparelhos ou arrumando o
// que faltar.
import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { AlertTriangleIcon, ArrowRightIcon, CheckCircle2Icon, ChevronDownIcon, CreditCardIcon, PackageIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { MesNavegador } from "@/components/MesNavegador"
import { salvarConta } from "@/components/SeletorConta"
import { PageHeader } from "@/components/layout/PageHeader"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useCartoes } from "@/lib/api"
import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { useContas, useFaturasAPagar, useLancamentos } from "@/lib/api-lancamentos"
import { nomeDoItem, usePedidos } from "@/lib/api-pedidos"
import { dataCurta, hojeISO, nomeMes, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ehEmpresa, useModo } from "@/lib/modo"
import { contaPagadora, movimentosDe, periodoNecessario, projetar, type DiaProjecao, type Movimento } from "@/lib/projecao"
import { nomeDe, type Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const r2 = (v: number) => Math.round(v * 100) / 100
const ehFlash = (c: Conta) => /flash/i.test(`${c.banco ?? ""} ${c.nome}`)

type Analise = {
  conta: Conta
  /** Saldo no fim de ontem (antes dos movimentos de hoje) */
  inicial: number
  dias: DiaProjecao[]
  minimo: DiaProjecao
  primeiroNegativo: DiaProjecao | null
  fim: number
}

/** Dia anterior ao primeiro negativo (o dinheiro precisa estar lá), nunca antes de hoje */
const prazoDe = (a: Analise) => {
  const d = somarDias((a.primeiroNegativo ?? a.minimo).data, -1)
  return d < hojeISO() ? hojeISO() : d
}

export function CoberturaPage() {
  const hoje = hojeISO()
  const contas = useContas()
  const cartoes = useCartoes()
  const { modo } = useModo()
  const [mes, setMes] = useState(primeiroDiaDoMes(hoje))
  const [comFlash, setComFlash] = useState(false)
  const fim = somarDias(somarMeses(mes, 1), -1)
  const todas = useMemo(() => contas.data ?? [], [contas.data])
  const { desde, ate } = periodoNecessario(todas, hoje, fim)
  // Sem o filtro Pessoal/Empresa: cada conta inteira, como na Projeção no modo Tudo
  const lancamentos = useLancamentos(desde, ate, null, { semModo: true })
  const faturas = useFaturasAPagar(desde, ate, { semModo: true })

  const analises = useMemo((): Analise[] => {
    if (!lancamentos.data || !faturas.data) return []
    const movs = movimentosDe(lancamentos.data, faturas.data, contaPagadora(cartoes.data ?? [], todas))
    return todas
      .filter((c) => comFlash || !ehFlash(c))
      .map((c) => {
        const dias = projetar(c, movs.filter((m) => m.contaId === c.id), hoje, fim).filter((d) => !Number.isNaN(d.saldo))
        if (!dias.length) return null
        const minimo = dias.reduce((m, d) => (d.saldo < m.saldo ? d : m), dias[0])
        return {
          conta: c,
          inicial: r2(dias[0].saldo - dias[0].saldoDia),
          dias,
          minimo,
          primeiroNegativo: dias.find((d) => d.saldo < -0.005) ?? null,
          fim: dias[dias.length - 1].saldo,
        }
      })
      .filter((a): a is Analise => !!a)
      // Pessoal primeiro (Nubank), depois empresa (Mercado Pago)
      .sort((a, b) => (a.conta.entidade_padrao === b.conta.entidade_padrao ? 0 : a.conta.entidade_padrao === "pessoal" ? -1 : 1))
  }, [lancamentos.data, faturas.data, cartoes.data, todas, comFlash, hoje, fim])

  const negativas = analises.filter((a) => a.primeiroNegativo)
  const carregando = contas.isLoading || lancamentos.isLoading || faturas.isLoading

  return (
    <>
      <PageHeader
        titulo="Cobertura do saldo"
        descricao="Cada conta com a sua mini projeção (igual à Projeção filtrada nela): o que entra, o que sai, quando fica negativa e como cobrir."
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
      ) : (
        <div className="grid gap-4">
          <div className="flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
            <span>
              De hoje ({dataCurta(hoje)}) até {dataCurta(fim)} ({nomeMes(mes)}).
            </span>
            <label className="flex shrink-0 items-center gap-2">
              Flash <Switch checked={comFlash} onCheckedChange={setComFlash} />
            </label>
          </div>

          {/* Resumo: uma linha por conta */}
          <Card className="gap-0 py-0">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 border-b px-4 py-2 text-[11px] font-medium text-muted-foreground uppercase">
              <span>Conta</span>
              <span className="text-right">Hoje</span>
              <span className="text-right">Menor saldo</span>
            </div>
            <ul className="divide-y">
              {analises.map((a) => (
                <li key={a.conta.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 px-4 py-2.5 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <BancoLogo banco={a.conta.banco} de={a.conta.id} className="size-7 shrink-0 rounded-full" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{a.conta.nome}</span>
                      <span className="block text-[11px] text-muted-foreground">{a.conta.entidade_padrao === "empresa" ? "empresa" : "pessoal"}</span>
                    </span>
                  </span>
                  <Dinheiro valor={a.dias[0].saldo} className="text-right" />
                  <span className="text-right leading-tight">
                    <Dinheiro valor={a.minimo.saldo} className={cn("block font-semibold", a.minimo.saldo >= 0 && "text-emerald-400")} />
                    <span className="text-[11px] text-muted-foreground">{dataCurta(a.minimo.data)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          {/* Resposta direta */}
          <Card className={cn("py-0", negativas.length ? "border-rose-500/40" : "border-emerald-500/30")}>
            <CardContent className="grid gap-1.5 p-4 text-sm">
              {negativas.length === 0 ? (
                <p className="flex items-start gap-2">
                  <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-400" /> Nenhuma conta fica negativa até {dataCurta(fim)}.
                </p>
              ) : (
                negativas.map((a) => (
                  <p key={a.conta.id} className="flex items-start gap-2">
                    <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-rose-400" />
                    <span>
                      <strong>{a.conta.nome}</strong> fica negativo em {dataCurta(a.primeiroNegativo!.data)} e chega a{" "}
                      <Dinheiro valor={a.minimo.saldo} className="font-semibold" /> em {dataCurta(a.minimo.data)}. Precisa de{" "}
                      <strong className="tabular-nums">{formatarMoeda(-a.minimo.saldo)}</strong> até {dataCurta(prazoDe(a))}.
                    </span>
                  </p>
                ))
              )}
            </CardContent>
          </Card>

          {negativas.map((a) => (
            <ComoCobrir key={a.conta.id} alvo={a} outras={analises.filter((x) => x.conta.id !== a.conta.id)} />
          ))}

          {analises.map((a) => (
            <MiniProjecao key={a.conta.id} analise={a} modoTudo={modo === "tudo"} />
          ))}
        </div>
      )}
    </>
  )
}

function Dinheiro({ valor, className }: { valor: number; className?: string }) {
  return <span className={cn("tabular-nums whitespace-nowrap", valor < -0.005 && "text-rose-400", className)}>{formatarMoeda(valor)}</span>
}

/** Texto curto do que é do outro uso dentro de uma fatura (ex.: iPhone pago no cartão pessoal) */
function parteDoOutroUso(m: Movimento, conta: Conta): string | null {
  if (m.tipo !== "fatura" || !m.fatura.composicao) return null
  const c = m.fatura.composicao
  if (conta.entidade_padrao === "pessoal" && c.empresa > 0.005)
    return `inclui ${formatarMoeda(c.empresa)} da empresa${c.iphone > 0.005 ? ` (iPhone ${formatarMoeda(c.iphone)})` : ""}`
  if (conta.entidade_padrao === "empresa" && c.pessoal > 0.005) return `inclui ${formatarMoeda(c.pessoal)} pessoal`
  return null
}

/** A conta dia a dia: saldo de hoje, cada movimento e o saldo depois de cada dia */
function MiniProjecao({ analise: a, modoTudo }: { analise: Analise; modoTudo: boolean }) {
  const navigate = useNavigate()
  const [aberta, setAberta] = useState(!!a.primeiroNegativo)
  const comMovimento = a.dias.filter((d) => d.movimentos.length > 0)
  const entradas = a.dias.reduce((s, d) => s + d.entradas, 0)
  const saidas = a.dias.reduce((s, d) => s + d.saidas, 0)
  return (
    <Card className="gap-0 py-0">
      <button type="button" onClick={() => setAberta(!aberta)} className="flex items-center gap-3 px-4 py-3 text-left">
        <BancoLogo banco={a.conta.banco} de={a.conta.id} className="size-8 shrink-0 rounded-full" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Mini projeção · {a.conta.nome}</span>
          <span className="block text-[11px] text-muted-foreground">
            entra {formatarMoeda(entradas)} · sai {formatarMoeda(saidas)} · fim do mês {formatarMoeda(a.fim)}
          </span>
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberta && "rotate-180")} />
      </button>
      {aberta && (
        <>
          <ul className="divide-y border-t text-xs">
            <li className="flex justify-between bg-muted/30 px-4 py-2 font-medium">
              <span>Saldo antes de hoje</span>
              <Dinheiro valor={a.inicial} />
            </li>
            {comMovimento.length === 0 && <li className="px-4 py-3 text-muted-foreground">Nenhum movimento no período.</li>}
            {comMovimento.map((d) => (
              <li key={d.data} className={cn("px-4 py-2", d.saldo < -0.005 && "bg-rose-500/5")}>
                <p className="mb-1 text-[11px] font-medium text-muted-foreground">{dataCurta(d.data)}</p>
                {d.movimentos.map((m) => {
                  const nota = parteDoOutroUso(m, a.conta)
                  const outroUso = m.tipo === "lancamento" && (ehEmpresa(m.item) ? "empresa" : "pessoal") !== a.conta.entidade_padrao
                  return (
                    <div key={m.tipo === "fatura" ? m.fatura.id : m.item.id} className="flex items-start gap-2 py-0.5">
                      {m.tipo === "fatura" && <CreditCardIcon className="mt-0.5 size-3.5 shrink-0 text-orange-400" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {m.tipo === "fatura" ? `Fatura ${m.fatura.cartao_nome} (${nomeMes(m.fatura.competencia)})` : nomeDe(m.item)}
                          {!m.previsto && <span className="ml-1 text-[10px] text-muted-foreground">confirmado</span>}
                        </span>
                        {nota && <span className="block text-[10px] text-amber-300">{nota}</span>}
                        {outroUso && <span className="block text-[10px] text-amber-300">{a.conta.entidade_padrao === "pessoal" ? "da empresa" : "pessoal"}, nesta conta</span>}
                      </span>
                      <span className={cn("shrink-0 tabular-nums", m.entrada ? "text-emerald-400" : "text-rose-400")}>
                        {m.entrada ? "+" : "−"} {formatarMoeda(m.valor)}
                      </span>
                    </div>
                  )
                })}
                <p className="mt-1 flex justify-between border-t border-dashed pt-1 font-medium">
                  <span className="text-muted-foreground">saldo</span>
                  <Dinheiro valor={d.saldo} />
                </p>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              salvarConta(a.conta.id)
              navigate("/projecao")
            }}
            className="flex items-center justify-center gap-1 border-t px-4 py-2.5 text-xs text-primary"
          >
            Conferir na Projeção ({a.conta.nome}) <ArrowRightIcon className="size-3.5" />
          </button>
          {!modoTudo && (
            <p className="px-4 pb-2.5 text-center text-[10px] text-amber-300">
              Aqui a conta entra inteira. Para bater com a Projeção, deixe o modo em “Tudo” lá em cima.
            </p>
          )}
        </>
      )}
    </Card>
  )
}

type Fonte = "estoque" | "troca" | "caminho"
type ItemVenda = { chave: string; nome: string; preco: number; fonte: Fonte; nota: string; disponivel: string | null }
const ROTULO_FONTE: Record<Fonte, string> = { estoque: "Em estoque", troca: "Voltando do fornecedor (troca)", caminho: "A caminho (pedidos)" }

/** Quanto falta numa conta e de onde pode vir: outra conta, venda de aparelhos ou dinheiro de fora */
function ComoCobrir({ alvo, outras }: { alvo: Analise; outras: Analise[] }) {
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  const [fontes, setFontes] = useState<Record<Fonte, boolean>>({ estoque: true, troca: false, caminho: false })
  const [usarTransferencia, setUsarTransferencia] = useState(true)
  const [manual, setManual] = useState<Set<string> | null>(null)
  const falta = r2(-alvo.minimo.saldo)
  const prazo = prazoDe(alvo)

  // Quanto cada outra conta pode mandar sem ela mesma ficar negativa (do prazo em diante)
  const doadoras = outras
    .map((o) => ({ conta: o.conta, livre: r2(Math.max(0, Math.min(...o.dias.filter((d) => d.data >= prazo).map((d) => d.saldo)))) }))
    .filter((o) => o.livre > 0.005)
    .sort((x, y) => y.livre - x.livre)
  const transferencias: { conta: Conta; valor: number }[] = []
  if (usarTransferencia) {
    let resto = falta
    for (const d of doadoras) {
      if (resto <= 0.005) break
      const v = r2(Math.min(resto, d.livre))
      transferencias.push({ conta: d.conta, valor: v })
      resto = r2(resto - v)
    }
  }
  const porTransferencia = r2(transferencias.reduce((s, t) => s + t.valor, 0))
  const faltaDepoisTransf = r2(Math.max(0, falta - porTransferencia))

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
        lista.push({ chave: `i-${i.id}`, nome: nomeDoItem(i), preco: i.preco_venda_previsto ?? 0, fonte: "caminho", nota: `pedido #${ped.id}${chegada ? `, chega ${dataCurta(chegada)}` : ""}`, disponivel: chegada })
      }
    }
    return lista.filter((i) => i.preco > 0).sort((a, b) => b.preco - a.preco)
  }, [produtos.data, pedidos.data])

  const elegiveis = itens.filter((i) => fontes[i.fonte])
  const chegaTarde = (i: ItemVenda) => !!i.disponivel && i.disponivel > prazo
  // Sugestão: os de maior valor que chegam a tempo, até cobrir o que a transferência não cobriu
  const sugeridos = new Set<string>()
  {
    let soma = 0
    for (const i of elegiveis) {
      if (soma >= faltaDepoisTransf - 0.005) break
      if (chegaTarde(i)) continue
      sugeridos.add(i.chave)
      soma += i.preco
    }
  }
  const marcados = manual ?? sugeridos
  const vendas = elegiveis.filter((i) => marcados.has(i.chave))
  const porVenda = r2(vendas.reduce((s, i) => s + i.preco, 0))
  const aindaFalta = r2(Math.max(0, falta - porTransferencia - porVenda))
  const ficaEm = r2(alvo.minimo.saldo + porTransferencia + porVenda)

  const alternar = (chave: string) => {
    const n = new Set(marcados)
    if (n.has(chave)) n.delete(chave)
    else n.add(chave)
    setManual(n)
  }

  return (
    <Card className="gap-0 border-violet-500/40 py-0">
      <div className="grid gap-0.5 border-b px-4 py-3">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <PackageIcon className="size-4 text-violet-300" /> Cobrir o {alvo.conta.nome}: {formatarMoeda(falta)} até {dataCurta(prazo)}
        </p>
        <p className="text-[11px] text-muted-foreground">Cobrindo o pior dia ({dataCurta(alvo.minimo.data)}), a conta não fica negativa no período.</p>
      </div>

      {/* 1. Outra conta */}
      <div className="grid gap-1.5 border-b px-4 py-3 text-sm">
        <label className="flex items-center justify-between gap-3">
          <span className="font-medium">1. Transferir de outra conta</span>
          <Switch checked={usarTransferencia} onCheckedChange={(v) => (setUsarTransferencia(v), setManual(null))} />
        </label>
        {doadoras.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma outra conta tem sobra do dia {dataCurta(prazo)} em diante.</p>
        ) : (
          doadoras.map((d) => (
            <p key={d.conta.id} className="flex items-center gap-2 text-xs text-muted-foreground">
              <BancoLogo banco={d.conta.banco} de={d.conta.id} tamanho="sm" className="size-4 rounded" />
              <span className="flex-1">
                {d.conta.nome} pode mandar até <strong className="text-foreground">{formatarMoeda(d.livre)}</strong> sem ficar negativo
              </span>
            </p>
          ))
        )}
      </div>

      {/* 2. Vender aparelhos */}
      <div className="grid gap-1.5 border-b px-4 py-3 text-sm">
        <p className="font-medium">2. Vender aparelhos</p>
        {(Object.keys(ROTULO_FONTE) as Fonte[]).map((f) => {
          const n = itens.filter((i) => i.fonte === f)
          return (
            <label key={f} className="flex items-center justify-between gap-3 text-xs">
              <span>
                {ROTULO_FONTE[f]} <span className="text-muted-foreground">({n.length} · {formatarMoeda(n.reduce((s, i) => s + i.preco, 0))})</span>
              </span>
              <Switch checked={fontes[f]} onCheckedChange={(v) => (setFontes((x) => ({ ...x, [f]: v })), setManual(null))} />
            </label>
          )
        })}
        {elegiveis.length > 0 && (
          <ul className="mt-1 grid gap-1">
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
                      <span className={cn("block text-[10px]", chegaTarde(i) ? "text-amber-300" : "text-muted-foreground")}>
                        {i.nota}
                        {chegaTarde(i) && " · chega depois do prazo"}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">{formatarMoeda(i.preco)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {vendas.length > 0 && alvo.conta.entidade_padrao === "pessoal" && (
          <p className="text-[11px] text-amber-300">A venda entra na conta da empresa: depois é só transferir para o {alvo.conta.nome}.</p>
        )}
      </div>

      {/* A conta */}
      <div className="grid gap-1 px-4 py-3 text-xs">
        <p className="flex justify-between">
          <span>Pior saldo do {alvo.conta.nome} ({dataCurta(alvo.minimo.data)})</span>
          <Dinheiro valor={alvo.minimo.saldo} />
        </p>
        {transferencias.map((t) => (
          <p key={t.conta.id} className="flex justify-between text-muted-foreground">
            <span>+ transferência do {t.conta.nome}</span>
            <span className="text-emerald-400 tabular-nums">+ {formatarMoeda(t.valor)}</span>
          </p>
        ))}
        {vendas.map((i) => (
          <p key={i.chave} className="flex justify-between gap-2 text-muted-foreground">
            <span className="truncate">+ venda {i.nome}</span>
            <span className="shrink-0 text-emerald-400 tabular-nums">+ {formatarMoeda(i.preco)}</span>
          </p>
        ))}
        <p className="flex justify-between border-t pt-1 font-semibold">
          <span>Fica em</span>
          <Dinheiro valor={ficaEm} className={ficaEm >= 0 ? "text-emerald-400" : ""} />
        </p>
        {aindaFalta > 0.005 ? (
          <p className="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-rose-200">
            Ainda faltam <strong>{formatarMoeda(aindaFalta)}</strong>: é o que você precisa arrumar de fora até {dataCurta(prazo)}.
          </p>
        ) : (
          <p className="mt-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-200">Coberto: o {alvo.conta.nome} não fica negativo no período.</p>
        )}
      </div>
    </Card>
  )
}
