// Brick → Calculadora: lucro de uma venda (com adicionais e taxa), simulação de troca (vale pegar o
// aparelho do cliente?), comparação de compras (um caro × dois mais baratos, pelo giro) e o cadastro
// dos modelos com preço de venda, faixa de compra e o que o histórico diz de cada um.
import { useMemo, useState, type ReactNode } from "react"
import { ArrowLeftRightIcon, CalculatorIcon, CheckCircle2Icon, PlusIcon, ScaleIcon, SmartphoneIcon, Trash2Icon, TriangleAlertIcon, XCircleIcon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput, useModoValor } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useEstoqueAdicionais, type ProdutoCompleto } from "@/lib/api-brick"
import {
  calcularTroca,
  calcularVenda,
  chaveDe,
  compararCompras,
  giroDe,
  historicoDoModelo,
  identificarModelo,
  mesmoModelo,
  nomeCompleto,
  nomeModelo,
  useExcluirModelo,
  useModelos,
  useSalvarModelo,
  valoresDoProduto,
  type Historico,
  type ItemAdicional,
  type Modelo,
  type OpcaoCompra,
  type Variante,
} from "@/lib/calculadoraBrick"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

type Sub = "venda" | "troca" | "comparar" | "modelos"
const SUBS: [Sub, string, ReactNode][] = [
  ["venda", "Venda", <CalculatorIcon key="v" className="size-3.5" />],
  ["troca", "Troca", <ArrowLeftRightIcon key="t" className="size-3.5" />],
  ["comparar", "Comparar", <ScaleIcon key="c" className="size-3.5" />],
  ["modelos", "Modelos", <SmartphoneIcon key="m" className="size-3.5" />],
]

// Os valores ficam enquanto o app está aberto (trocar de aba e voltar não perde a conta)
const memoria: {
  sub: Sub
  venda: { custo: number | null; gastos: number | null; preco: number | null; taxa: string; adicionais: ItemAdicional[] }
  troca: { meuCusto: number | null; meuPreco: number | null; semTroca: number | null; entradaValor: number | null; entradaGastos: number | null; entradaRevenda: number | null; entradaModelo: string }
  comparar: { a: OpcaoForm; b: OpcaoForm }
} = {
  sub: "venda",
  venda: { custo: null, gastos: null, preco: null, taxa: "", adicionais: [] },
  troca: { meuCusto: null, meuPreco: null, semTroca: null, entradaValor: null, entradaGastos: null, entradaRevenda: null, entradaModelo: "" },
  comparar: { a: { modelo: "", qtd: "2", custo: null, venda: null, giro: "" }, b: { modelo: "", qtd: "1", custo: null, venda: null, giro: "" } },
}
type OpcaoForm = { modelo: string; qtd: string; custo: number | null; venda: number | null; giro: string }

const v0 = (n: number | null | undefined) => n ?? 0
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
const sinal = (n: number) => (n > 0.005 ? `+${formatarMoeda(n)}` : formatarMoeda(n))

export function CalculadoraBrick({ produtos }: { produtos: ProdutoCompleto[] }) {
  const [sub, setSubEstado] = useState<Sub>(memoria.sub)
  const setSub = (s: Sub) => {
    memoria.sub = s
    setSubEstado(s)
  }
  const modelos = useModelos()
  const lista = modelos.data ?? []
  const historicos = useMemo(() => new Map(lista.map((m) => [chaveDe(m), historicoDoModelo(produtos, m)])), [lista, produtos])

  return (
    <div className="grid min-w-0 gap-3">
      <div role="radiogroup" className="grid grid-cols-4 rounded-xl bg-black/20 p-1 ring-1 ring-white/5">
        {SUBS.map(([v, r, icone]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={sub === v}
            onClick={() => setSub(v)}
            className={cn(
              "flex items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-medium text-muted-foreground transition-colors",
              sub === v && "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30",
            )}
          >
            {icone}
            {r}
          </button>
        ))}
      </div>

      {modelos.data === null && sub !== "venda" && (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200 ring-1 ring-amber-400/20">
          Os modelos ainda não existem no banco: rode a migração <code>20261213000100_brick_modelos.sql</code> no Supabase. As contas funcionam mesmo assim, digitando os valores.
        </p>
      )}

      {sub === "venda" && <Venda produtos={produtos} modelos={lista} historicos={historicos} />}
      {sub === "troca" && <Troca produtos={produtos} modelos={lista} historicos={historicos} />}
      {sub === "comparar" && <Comparar modelos={lista} historicos={historicos} />}
      {sub === "modelos" && <Modelos modelos={lista} historicos={historicos} carregando={modelos.isLoading} semTabela={modelos.data === null} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Peças

function Bloco({ titulo, descricao, tom = "emerald", children }: { titulo: string; descricao?: string; tom?: "emerald" | "violet" | "sky" | "amber"; children: ReactNode }) {
  const tons = {
    emerald: "from-emerald-500/[0.07] ring-emerald-400/10",
    violet: "from-violet-500/[0.07] ring-violet-400/10",
    sky: "from-sky-500/[0.07] ring-sky-400/10",
    amber: "from-amber-500/[0.07] ring-amber-400/10",
  }
  return (
    <Card className={cn("min-w-0 gap-3 bg-linear-to-b via-card to-card px-3 py-3 sm:px-4", tons[tom])}>
      <div>
        <p className="text-sm font-medium">{titulo}</p>
        {descricao && <p className="text-[11px] text-muted-foreground">{descricao}</p>}
      </div>
      {children}
    </Card>
  )
}

function Campo({ rotulo, valor, onChange, ajuda, id }: { rotulo: string; valor: number | null; onChange: (v: number | null) => void; ajuda?: ReactNode; id: string }) {
  const modo = useModoValor()
  return (
    <div className="grid min-w-0 content-start gap-1">
      <Label htmlFor={id} className="text-xs">
        {rotulo}
      </Label>
      <MoneyInput id={id} modo={modo} value={valor} onValueChange={onChange} />
      {ajuda && <span className="text-[11px] text-muted-foreground">{ajuda}</span>}
    </div>
  )
}

function CampoNumero({ rotulo, valor, onChange, sufixo, ajuda, id, placeholder }: { rotulo: string; valor: string; onChange: (v: string) => void; sufixo?: string; ajuda?: ReactNode; id: string; placeholder?: string }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <Label htmlFor={id} className="text-xs">
        {rotulo}
      </Label>
      <div className="relative">
        <Input id={id} inputMode="decimal" value={valor} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} className={cn("tabular-nums", sufixo && "pr-12")} />
        {sufixo && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">{sufixo}</span>}
      </div>
      {ajuda && <span className="text-[11px] text-muted-foreground">{ajuda}</span>}
    </div>
  )
}
const lerNumero = (s: string) => Number(s.replace(",", ".")) || 0

function Linhas({ itens }: { itens: { rotulo: ReactNode; valor: ReactNode; classe?: string; destaque?: boolean }[] }) {
  return (
    <dl className="grid gap-1.5 rounded-xl bg-black/20 px-3 py-2.5 text-sm ring-1 ring-white/5">
      {itens.map((l, i) => (
        <div key={i} className={cn("flex items-baseline justify-between gap-3", l.destaque && "mt-1 border-t border-white/10 pt-2 font-semibold")}>
          <dt className={cn("min-w-0", !l.destaque && "text-muted-foreground")}>{l.rotulo}</dt>
          <dd className={cn("shrink-0 tabular-nums", l.classe)}>{l.valor}</dd>
        </div>
      ))}
    </dl>
  )
}

const corLucro = (n: number) => (n < -0.005 ? "text-rose-300" : n > 0.005 ? "text-emerald-300" : "")

/** Preenche custo e preço com um aparelho do estoque ou um modelo cadastrado */
function Preencher({
  produtos,
  modelos,
  historicos,
  onEscolher,
  rotulo = "Preencher com",
  soModelos,
}: {
  produtos?: ProdutoCompleto[]
  modelos: Modelo[]
  historicos: Map<string, Historico>
  onEscolher: (v: { nome: string; custo: number | null; preco: number | null; modelo: Modelo | null }) => void
  rotulo?: string
  soModelos?: boolean
}) {
  const estoque = (produtos ?? []).filter((p) => p.status === "disponivel" || p.status === "reservado" || p.status === "em_consignacao")
  const comPreco = modelos.filter((m) => m.ativo)
  return (
    <Select
      value=""
      onValueChange={(v) => {
        const [tipo, id] = v.split(":")
        if (tipo === "p") {
          const p = estoque.find((x) => String(x.id) === id)
          if (!p) return
          const k = identificarModelo(p.produto)
          const modelo = k ? (modelos.find((m) => mesmoModelo(m, k)) ?? null) : null
          const { custo, preco } = valoresDoProduto(p)
          onEscolher({ nome: p.produto ?? `#${p.id}`, custo: custo || null, preco: preco || modelo?.preco_venda || null, modelo })
        } else {
          const m = modelos.find((x) => String(x.id) === id)
          if (!m) return
          const h = historicos.get(chaveDe(m))
          onEscolher({ nome: nomeCompleto(m), custo: m.custo_max ?? h?.custoMedio ?? null, preco: m.preco_venda ?? h?.vendaMedia ?? null, modelo: m })
        }
      }}
    >
      <SelectTrigger className="h-8 w-full text-xs">
        <SelectValue placeholder={rotulo} />
      </SelectTrigger>
      <SelectContent>
        {!soModelos && estoque.length > 0 && (
          <SelectGroup>
            <SelectLabel>No estoque</SelectLabel>
            {estoque.map((p) => (
              <SelectItem key={`p${p.id}`} value={`p:${p.id}`}>
                #{p.id} {p.produto}
              </SelectItem>
            ))}
          </SelectGroup>
        )}
        {comPreco.length > 0 && (
          <SelectGroup>
            <SelectLabel>Modelos</SelectLabel>
            {comPreco.map((m) => (
              <SelectItem key={`m${m.id}`} value={`m:${m.id}`}>
                {nomeCompleto(m)}
                {m.preco_venda ? ` · ${formatarMoeda(m.preco_venda)}` : ""}
              </SelectItem>
            ))}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  )
}

function Veredito({ tom, titulo, children }: { tom: "bom" | "neutro" | "ruim" | "atencao"; titulo: string; children?: ReactNode }) {
  const estilo = {
    bom: ["bg-emerald-500/10 ring-emerald-400/25 text-emerald-200", <CheckCircle2Icon key="i" className="size-4 shrink-0" />],
    neutro: ["bg-sky-500/10 ring-sky-400/25 text-sky-200", <ScaleIcon key="i" className="size-4 shrink-0" />],
    atencao: ["bg-amber-500/10 ring-amber-400/25 text-amber-200", <TriangleAlertIcon key="i" className="size-4 shrink-0" />],
    ruim: ["bg-rose-500/10 ring-rose-400/25 text-rose-200", <XCircleIcon key="i" className="size-4 shrink-0" />],
  }[tom]
  return (
    <div className={cn("grid gap-1 rounded-xl px-3 py-2.5 ring-1", estilo[0] as string)}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {estilo[1]}
        {titulo}
      </p>
      {children && <div className="text-xs text-foreground/80">{children}</div>}
    </div>
  )
}

/** Faixa de compra do modelo, para comparar com o custo digitado */
function FaixaDoModelo({ modelo, custo }: { modelo: Modelo | null; custo: number | null }) {
  if (!modelo || (modelo.custo_min == null && modelo.custo_max == null)) return null
  const acima = custo != null && modelo.custo_max != null && custo > modelo.custo_max + 0.005
  return (
    <p className={cn("text-[11px]", acima ? "text-amber-300" : "text-muted-foreground")}>
      {nomeCompleto(modelo)}: comprar entre {modelo.custo_min != null ? formatarMoeda(modelo.custo_min) : "—"} e {modelo.custo_max != null ? formatarMoeda(modelo.custo_max) : "—"}
      {acima && " · este custo está acima do máximo"}
    </p>
  )
}

// ---------------------------------------------------------------------------
// Venda

function Venda({ produtos, modelos, historicos }: { produtos: ProdutoCompleto[]; modelos: Modelo[]; historicos: Map<string, Historico> }) {
  const [f, setF] = useState(memoria.venda)
  const [modelo, setModelo] = useState<Modelo | null>(null)
  const set = (p: Partial<typeof f>) =>
    setF((x) => {
      const n = { ...x, ...p }
      memoria.venda = n
      return n
    })
  const estoqueAdic = useEstoqueAdicionais()
  const r = calcularVenda({ custo: v0(f.custo), gastos: v0(f.gastos), preco: v0(f.preco), taxaPct: lerNumero(f.taxa), adicionais: f.adicionais })
  const mudarAdic = (i: number, p: Partial<ItemAdicional>) => set({ adicionais: f.adicionais.map((a, j) => (j === i ? { ...a, ...p } : a)) })

  return (
    <>
      <Bloco titulo="Venda" descricao="Quanto sobra vendendo o aparelho, com ou sem adicionais e taxa da maquininha.">
        <Preencher
          produtos={produtos}
          modelos={modelos}
          historicos={historicos}
          onEscolher={(v) => {
            set({ custo: v.custo, preco: v.preco })
            setModelo(v.modelo)
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <Campo id="cv-custo" rotulo="Custo do aparelho" valor={f.custo} onChange={(v) => set({ custo: v })} />
          <Campo id="cv-preco" rotulo="Preço de venda" valor={f.preco} onChange={(v) => set({ preco: v })} />
          <Campo id="cv-gastos" rotulo="Gastos extras" valor={f.gastos} onChange={(v) => set({ gastos: v })} ajuda="Frete, peça, película…" />
          <CampoNumero id="cv-taxa" rotulo="Taxa da maquininha" valor={f.taxa} onChange={(v) => set({ taxa: v })} sufixo="%" placeholder="0" ajuda="Sobre o total vendido" />
        </div>
        <FaixaDoModelo modelo={modelo} custo={f.custo} />

        <div className="grid gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">Adicionais na venda</p>
          {f.adicionais.map((a, i) => (
            <div key={i} className="grid grid-cols-[1fr_6.5rem_6.5rem_auto] items-center gap-1.5">
              <Input value={a.nome} onChange={(e) => mudarAdic(i, { nome: e.target.value })} placeholder="Item" className="h-8 text-xs" aria-label="Item" />
              <MoneyInput value={a.preco} onValueChange={(v) => mudarAdic(i, { preco: v0(v) })} className="h-8 text-xs" aria-label="Preço" modo="reais" />
              <MoneyInput value={a.custo} onValueChange={(v) => mudarAdic(i, { custo: v0(v) })} className="h-8 text-xs" aria-label="Custo" modo="reais" />
              <Button size="icon" variant="ghost" className="size-8" onClick={() => set({ adicionais: f.adicionais.filter((_, j) => j !== i) })} aria-label="Tirar">
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {f.adicionais.length > 0 && <p className="text-[10px] text-muted-foreground">Item · preço · custo</p>}
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => set({ adicionais: [...f.adicionais, { nome: "", preco: 0, custo: 0 }] })}>
              <PlusIcon /> Adicional
            </Button>
            {(estoqueAdic.data ?? [])
              .filter((x) => x.quantidade_estoque > 0)
              .slice(0, 8)
              .map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => set({ adicionais: [...f.adicionais, { nome: x.nome, preco: x.preco_venda, custo: x.custo }] })}
                  className="rounded-full bg-white/5 px-2 py-1 text-[11px] text-muted-foreground ring-1 ring-white/10 hover:text-foreground"
                >
                  + {x.nome}
                </button>
              ))}
          </div>
        </div>
      </Bloco>

      <Bloco titulo="Resultado" tom="sky">
        <Linhas
          itens={[
            { rotulo: "Recebe", valor: formatarMoeda(r.receita) },
            ...(r.taxa ? [{ rotulo: "Taxa", valor: `−${formatarMoeda(r.taxa)}`, classe: "text-rose-300" }] : []),
            { rotulo: "Custo total", valor: `−${formatarMoeda(r.custoTotal - r.taxa)}`, classe: "text-rose-300" },
            { rotulo: "Lucro do aparelho", valor: formatarMoeda(r.lucroAparelho), classe: corLucro(r.lucroAparelho) },
            ...(f.adicionais.length ? [{ rotulo: "Lucro dos adicionais", valor: formatarMoeda(r.lucroAdicionais), classe: corLucro(r.lucroAdicionais) }] : []),
            { rotulo: "Lucro", valor: formatarMoeda(r.lucro), classe: corLucro(r.lucro), destaque: true },
            { rotulo: "Margem (sobre o vendido)", valor: pct(r.margem) },
            { rotulo: "Retorno (sobre o gasto)", valor: pct(r.retorno) },
          ]}
        />
      </Bloco>
    </>
  )
}

// ---------------------------------------------------------------------------
// Troca

function Troca({ produtos, modelos, historicos }: { produtos: ProdutoCompleto[]; modelos: Modelo[]; historicos: Map<string, Historico> }) {
  const [f, setF] = useState(memoria.troca)
  const [meuModelo, setMeuModelo] = useState<Modelo | null>(null)
  const set = (p: Partial<typeof f>) =>
    setF((x) => {
      const n = { ...x, ...p }
      memoria.troca = n
      return n
    })
  const entradaModelo = modelos.find((m) => String(m.id) === f.entradaModelo) ?? null
  const semTroca = f.semTroca ?? f.meuPreco
  const r = calcularTroca({
    meuCusto: v0(f.meuCusto),
    meuPreco: v0(f.meuPreco),
    precoSemTroca: v0(semTroca),
    entradaValor: v0(f.entradaValor),
    entradaGastos: v0(f.entradaGastos),
    entradaRevenda: v0(f.entradaRevenda),
  })
  const pronto = f.meuCusto != null && f.meuPreco != null && f.entradaValor != null
  const hEntrada = entradaModelo ? historicos.get(chaveDe(entradaModelo)) : null
  const giroEntrada = entradaModelo ? giroDe(entradaModelo, hEntrada ?? null) : null

  return (
    <>
      <Bloco titulo="Meu aparelho" descricao="O que estou vendendo.">
        <Preencher
          produtos={produtos}
          modelos={modelos}
          historicos={historicos}
          onEscolher={(v) => {
            set({ meuCusto: v.custo, meuPreco: v.preco, semTroca: null })
            setMeuModelo(v.modelo)
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <Campo id="ct-custo" rotulo="Custo" valor={f.meuCusto} onChange={(v) => set({ meuCusto: v })} />
          <Campo id="ct-preco" rotulo="Preço na troca" valor={f.meuPreco} onChange={(v) => set({ meuPreco: v })} />
        </div>
        <Campo
          id="ct-semtroca"
          rotulo="Sem troca, vendo por"
          valor={semTroca}
          onChange={(v) => set({ semTroca: v })}
          ajuda={f.semTroca == null ? "Igual ao preço na troca (mude se sem troca venderia por outro valor)" : "Por quanto venderia o meu se não aceitar a troca"}
        />
        <FaixaDoModelo modelo={meuModelo} custo={f.meuCusto} />
      </Bloco>

      <Bloco titulo="Aparelho que entra" descricao="O do cliente: por quanto pego e por quanto penso em vender." tom="violet">
        <Select
          value={f.entradaModelo}
          onValueChange={(id) => {
            const m = modelos.find((x) => String(x.id) === id)
            const h = m ? historicos.get(chaveDe(m)) : null
            set({ entradaModelo: id, entradaRevenda: m?.preco_venda ?? h?.vendaMedia ?? f.entradaRevenda, entradaValor: f.entradaValor ?? m?.custo_max ?? null })
          }}
        >
          <SelectTrigger className="h-8 w-full text-xs">
            <SelectValue placeholder="Modelo (opcional)" />
          </SelectTrigger>
          <SelectContent>
            {modelos
              .filter((m) => m.ativo)
              .map((m) => (
                <SelectItem key={m.id} value={String(m.id)}>
                  {nomeCompleto(m)}
                  {m.preco_venda ? ` · ${formatarMoeda(m.preco_venda)}` : ""}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <div className="grid grid-cols-2 gap-2">
          <Campo id="ct-entrada" rotulo="Pego por (custo)" valor={f.entradaValor} onChange={(v) => set({ entradaValor: v })} ajuda="O valor que dou nele" />
          <Campo id="ct-revenda" rotulo="Vou vender por" valor={f.entradaRevenda} onChange={(v) => set({ entradaRevenda: v })} />
          <Campo id="ct-gastos" rotulo="Gastos com ele" valor={f.entradaGastos} onChange={(v) => set({ entradaGastos: v })} ajuda="Peça, bateria, película…" />
        </div>
        <FaixaDoModelo modelo={entradaModelo} custo={f.entradaValor} />
        {giroEntrada != null && (
          <p className="text-[11px] text-muted-foreground">
            Costuma levar ~{giroEntrada} dia{giroEntrada === 1 ? "" : "s"} para vender
            {hEntrada?.vendidos ? ` (${hEntrada.vendidos} vendido${hEntrada.vendidos > 1 ? "s" : ""} no histórico)` : ""}.
          </p>
        )}
      </Bloco>

      <Bloco titulo="Resultado" tom="sky" descricao={pronto ? `O cliente paga ${formatarMoeda(r.volta)} + o aparelho dele.` : "Preencha custo, preço e o valor do aparelho que entra."}>
        {pronto && (
          <>
            <div className="grid gap-1.5">
              <Cenario rotulo="Sem troca" detalhe={`Vende o seu por ${formatarMoeda(v0(semTroca))}`} lucro={r.semTroca} />
              <Cenario
                rotulo="Troca · vendendo pelo preço"
                detalhe={`O que entra sai por ${formatarMoeda(v0(f.entradaRevenda))}`}
                lucro={r.otimista.lucro}
                diferenca={r.otimista.diferenca}
                tom="violet"
              />
              <Cenario
                rotulo="Troca · conservador"
                detalhe={`O que entra só sai pelo custo (${formatarMoeda(v0(f.entradaValor))})${v0(f.entradaGastos) ? ", perdendo os gastos" : ""}`}
                lucro={r.conservador.lucro}
                diferenca={r.conservador.diferenca}
                tom="amber"
              />
            </div>
            <Linhas
              itens={[
                { rotulo: "Dinheiro na mão na hora", valor: formatarMoeda(r.volta) },
                {
                  rotulo: r.caixaNaHora < 0 ? "Fica preso no aparelho até vender" : "Já sobra na hora (antes de vender o outro)",
                  valor: formatarMoeda(Math.abs(r.caixaNaHora)),
                  classe: r.caixaNaHora < 0 ? "text-amber-300" : "text-emerald-300",
                },
                { rotulo: "Lucro só no aparelho que entra", valor: formatarMoeda(r.lucroEntrada), classe: corLucro(r.lucroEntrada) },
                { rotulo: "Para empatar, o que entra precisa sair por", valor: formatarMoeda(r.empate), destaque: true },
              ]}
            />
            <VereditoTroca r={r} />
          </>
        )}
      </Bloco>
    </>
  )
}

function Cenario({ rotulo, detalhe, lucro, diferenca, tom = "emerald" }: { rotulo: string; detalhe: string; lucro: number; diferenca?: number; tom?: "emerald" | "violet" | "amber" }) {
  const cores = { emerald: "bg-emerald-500/[0.06] ring-emerald-400/15", violet: "bg-violet-500/[0.06] ring-violet-400/15", amber: "bg-amber-500/[0.06] ring-amber-400/15" }
  return (
    <div className={cn("flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 ring-1", cores[tom])}>
      <div className="min-w-0 flex-1">
        <p className="text-sm">{rotulo}</p>
        <p className="text-[11px] break-words text-muted-foreground">{detalhe}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("text-sm font-semibold tabular-nums", corLucro(lucro))}>{formatarMoeda(lucro)}</p>
        {diferenca !== undefined && (
          <p className={cn("text-[11px] tabular-nums", Math.abs(diferenca) < 0.005 ? "text-muted-foreground" : corLucro(diferenca))}>
            {Math.abs(diferenca) < 0.005 ? "igual" : sinal(diferenca)} vs sem troca
          </p>
        )}
      </div>
    </div>
  )
}

function VereditoTroca({ r }: { r: ReturnType<typeof calcularTroca> }) {
  if (r.veredito === "vale")
    return (
      <Veredito tom="bom" titulo="Vale a pena a troca">
        Mesmo se o aparelho que entra sair só pelo custo, você {r.conservador.diferenca > 0.005 ? `ainda ganha ${formatarMoeda(r.conservador.diferenca)} a mais` : "não perde"} em relação a vender sem troca; vendendo pelo preço, ganha{" "}
        {formatarMoeda(r.otimista.diferenca)} a mais.
        {r.caixaNaHora < 0 && ` Lembre: ${formatarMoeda(-r.caixaNaHora)} ficam parados no aparelho até ele vender.`}
      </Veredito>
    )
  if (r.veredito === "empata")
    return (
      <Veredito tom="neutro" titulo="Dá no mesmo">
        A troca não muda o lucro; só faz sentido se for para fechar a venda (sem troca o cliente não compraria).
      </Veredito>
    )
  if (r.veredito === "so-otimista")
    return (
      <Veredito tom="atencao" titulo="Só vale se vender o que entra bem">
        No cenário conservador você perde {formatarMoeda(-r.conservador.diferenca)}; o aparelho que entra precisa sair por pelo menos {formatarMoeda(r.empate)} para empatar.
      </Veredito>
    )
  return (
    <Veredito tom="ruim" titulo="Não vale a pena">
      Nem vendendo o que entra pelo preço a troca compensa ({sinal(r.otimista.diferenca)}). Peça mais na volta ou dê menos pelo aparelho do cliente.
    </Veredito>
  )
}

// ---------------------------------------------------------------------------
// Comparar compras

function Comparar({ modelos, historicos }: { modelos: Modelo[]; historicos: Map<string, Historico> }) {
  const [f, setF] = useState(memoria.comparar)
  const set = (lado: "a" | "b", p: Partial<OpcaoForm>) =>
    setF((x) => {
      const n = { ...x, [lado]: { ...x[lado], ...p } }
      memoria.comparar = n
      return n
    })
  const opcao = (o: OpcaoForm, padrao: string): OpcaoCompra & { giroAuto: number } => {
    const m = modelos.find((x) => String(x.id) === o.modelo) ?? null
    const h = m ? (historicos.get(chaveDe(m)) ?? null) : null
    const giroAuto = giroDe(m, h)
    return { nome: m ? nomeCompleto(m) : padrao, qtd: Math.max(1, Math.round(lerNumero(o.qtd)) || 1), custo: v0(o.custo), venda: v0(o.venda), giro: o.giro ? lerNumero(o.giro) : giroAuto, giroAuto }
  }
  const a = opcao(f.a, "Opção A")
  const b = opcao(f.b, "Opção B")
  const r = compararCompras(a, b)
  const pronto = a.custo > 0 && a.venda > 0 && b.custo > 0 && b.venda > 0
  const titulo = (o: OpcaoCompra) => `${o.qtd}× ${o.nome}`

  return (
    <>
      <p className="px-1 text-[11px] text-muted-foreground">
        Ex.: comprar um 14 Pro ou dois 12? A conta leva em conta o capital, o lucro e quanto tempo cada um leva para vender (o giro): o que gira mais rápido devolve o dinheiro
        antes para comprar de novo.
      </p>
      {(["a", "b"] as const).map((lado) => {
        const o = lado === "a" ? a : b
        const fo = f[lado]
        const m = modelos.find((x) => String(x.id) === fo.modelo) ?? null
        const h = m ? historicos.get(chaveDe(m)) : null
        return (
          <Bloco key={lado} titulo={lado === "a" ? "Opção A" : "Opção B"} tom={lado === "a" ? "emerald" : "violet"}>
            <Select
              value={fo.modelo}
              onValueChange={(id) => {
                const mm = modelos.find((x) => String(x.id) === id)
                const hh = mm ? historicos.get(chaveDe(mm)) : null
                const meio = mm?.custo_min != null && mm.custo_max != null ? Math.round((mm.custo_min + mm.custo_max) / 2) : (mm?.custo_max ?? mm?.custo_min ?? hh?.custoMedio ?? null)
                set(lado, { modelo: id, custo: meio, venda: mm?.preco_venda ?? hh?.vendaMedia ?? null, giro: "" })
              }}
            >
              <SelectTrigger className="h-8 w-full text-xs">
                <SelectValue placeholder="Modelo" />
              </SelectTrigger>
              <SelectContent>
                {modelos
                  .filter((x) => x.ativo)
                  .map((x) => (
                    <SelectItem key={x.id} value={String(x.id)}>
                      {nomeCompleto(x)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <CampoNumero id={`cc-qtd-${lado}`} rotulo="Quantidade" valor={fo.qtd} onChange={(v) => set(lado, { qtd: v })} sufixo="un." />
              <CampoNumero
                id={`cc-giro-${lado}`}
                rotulo="Dias para vender"
                valor={fo.giro}
                placeholder={String(o.giroAuto)}
                onChange={(v) => set(lado, { giro: v })}
                sufixo="dias"
                ajuda={h?.diasMedios != null ? `Histórico: ${h.diasMedios} dias (${h.vendidos} vendido${h.vendidos > 1 ? "s" : ""})` : m?.giro_dias != null ? "Do modelo" : "Sem histórico: 15 dias"}
              />
              <Campo id={`cc-custo-${lado}`} rotulo="Custo (cada)" valor={fo.custo} onChange={(v) => set(lado, { custo: v })} />
              <Campo id={`cc-venda-${lado}`} rotulo="Venda (cada)" valor={fo.venda} onChange={(v) => set(lado, { venda: v })} />
            </div>
            <FaixaDoModelo modelo={m} custo={fo.custo} />
          </Bloco>
        )
      })}

      <Bloco titulo="Comparação" tom="sky">
        {!pronto ? (
          <p className="text-xs text-muted-foreground">Escolha os modelos (ou digite custo e venda) das duas opções.</p>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl ring-1 ring-white/5">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-black/30 text-[11px] text-muted-foreground">
                    <th className="px-2 py-2 text-left font-medium" />
                    <th className="px-2 py-2 text-right font-medium text-emerald-300">A · {a.qtd}×</th>
                    <th className="px-2 py-2 text-right font-medium text-violet-300">B · {b.qtd}×</th>
                  </tr>
                </thead>
                <tbody className="bg-black/15">
                  {(
                    [
                      ["Capital", formatarMoeda(r.a.capital), formatarMoeda(r.b.capital)],
                      ["Lucro por aparelho", formatarMoeda(r.a.lucroUnidade), formatarMoeda(r.b.lucroUnidade)],
                      ["Lucro total", formatarMoeda(r.a.lucro), formatarMoeda(r.b.lucro)],
                      ["Margem", pct(r.a.margem), pct(r.b.margem)],
                      ["Retorno no ciclo", pct(r.a.retorno), pct(r.b.retorno)],
                      ["Dias para vender", `${a.giro}`, `${b.giro}`],
                      ["Lucro por dia", formatarMoeda(r.a.lucroDia), formatarMoeda(r.b.lucroDia)],
                      ["Lucro em 30 dias*", formatarMoeda(r.a.lucroMes), formatarMoeda(r.b.lucroMes)],
                      ["Retorno ao mês*", pct(r.a.retornoMes), pct(r.b.retornoMes)],
                    ] as const
                  ).map(([rot, va, vb]) => {
                    const destaque = rot.startsWith("Lucro em 30")
                    return (
                      <tr key={rot} className={cn("border-t border-white/5", destaque && "font-semibold")}>
                        <td className="px-2 py-1.5 text-muted-foreground">{rot}</td>
                        <td className={cn("px-2 py-1.5 text-right", destaque && r.melhor === "a" && "text-emerald-300")}>{va}</td>
                        <td className={cn("px-2 py-1.5 text-right", destaque && r.melhor === "b" && "text-violet-300")}>{vb}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-muted-foreground">* Comprando de novo a cada venda, no ritmo de giro de cada modelo.</p>
            {r.melhor === "empate" ? (
              <Veredito tom="neutro" titulo="Praticamente igual">
                As duas rendem parecido no mês. {r.difCapital !== 0 && `A opção ${r.difCapital < 0 ? "A" : "B"} usa ${formatarMoeda(Math.abs(r.difCapital))} a menos de capital.`}
              </Veredito>
            ) : (
              <Veredito tom="bom" titulo={`Melhor: ${titulo(r.melhor === "a" ? a : b)}`}>
                Rende {formatarMoeda(Math.abs(r.difLucroMes))} a mais em 30 dias
                {(r.melhor === "a" ? r.difCapital : -r.difCapital) < 0
                  ? ` e ainda usa ${formatarMoeda(Math.abs(r.difCapital))} a menos de capital.`
                  : (r.melhor === "a" ? r.difCapital : -r.difCapital) > 0
                    ? `, mas usa ${formatarMoeda(Math.abs(r.difCapital))} a mais de capital.`
                    : "."}
                {(r.melhor === "a" ? r.difLucro : -r.difLucro) < 0 && ` Numa venda só ela lucra menos (${formatarMoeda(Math.abs(r.difLucro))}), mas gira mais rápido.`}
              </Veredito>
            )}
          </>
        )}
      </Bloco>
    </>
  )
}

// ---------------------------------------------------------------------------
// Modelos

function Modelos({ modelos, historicos, carregando, semTabela }: { modelos: Modelo[]; historicos: Map<string, Historico>; carregando: boolean; semTabela: boolean }) {
  const [editando, setEditando] = useState<Modelo | "novo" | null>(null)
  const [linha, setLinha] = useState<number | null>(null)
  const linhas = [...new Set(modelos.map((m) => m.linha))]
  const visiveis = modelos.filter((m) => linha === null || m.linha === linha)
  const grupos = new Map<string, Modelo[]>()
  for (const m of visiveis) grupos.set(nomeModelo(m), [...(grupos.get(nomeModelo(m)) ?? []), m])

  if (semTabela) return null
  return (
    <>
      <Bloco
        titulo="Modelos"
        descricao="Preço praticado na venda e quanto vale pagar na compra (mínimo ideal e máximo com lucro). O histórico do Brick aparece embaixo de cada um."
      >
        <div className="flex flex-wrap gap-1">
          {[null, ...linhas].map((l) => (
            <button
              key={String(l)}
              type="button"
              onClick={() => setLinha(l)}
              className={cn("rounded-full px-2.5 py-1 text-xs text-muted-foreground ring-1 ring-white/10", linha === l && "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30")}
            >
              {l === null ? "Todos" : l}
            </button>
          ))}
          <Button size="sm" variant="outline" className="ml-auto h-7 text-xs" onClick={() => setEditando("novo")}>
            <PlusIcon /> Modelo
          </Button>
        </div>
      </Bloco>

      {carregando && <p className="py-4 text-center text-xs text-muted-foreground">Carregando…</p>}
      {[...grupos.entries()].map(([nome, itens]) => (
        <section key={nome} className="grid gap-1.5">
          <p className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{nome}</p>
          {itens.map((m) => (
            <LinhaModelo key={m.id} m={m} h={historicos.get(chaveDe(m))} onAbrir={() => setEditando(m)} />
          ))}
        </section>
      ))}

      {editando && <EditarModelo modelo={editando === "novo" ? null : editando} historico={editando === "novo" ? null : (historicos.get(chaveDe(editando)) ?? null)} onFechar={() => setEditando(null)} />}
    </>
  )
}

function LinhaModelo({ m, h, onAbrir }: { m: Modelo; h?: Historico; onAbrir: () => void }) {
  const lucroMin = m.preco_venda != null && m.custo_max != null ? m.preco_venda - m.custo_max : null
  const lucroMax = m.preco_venda != null && m.custo_min != null ? m.preco_venda - m.custo_min : null
  return (
    <button
      type="button"
      onClick={onAbrir}
      className={cn("grid w-full min-w-0 gap-1 rounded-xl bg-card px-3 py-2.5 text-left ring-1 ring-white/5 hover:bg-white/[0.03]", !m.ativo && "opacity-50")}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] tabular-nums">{m.armazenamento}GB</span>
        <span className="min-w-0 flex-1 truncate text-sm">
          {m.preco_venda != null ? (
            <>
              Venda <strong className="tabular-nums">{formatarMoeda(m.preco_venda)}</strong>
            </>
          ) : (
            <span className="text-muted-foreground">Sem preço</span>
          )}
        </span>
        {(m.custo_min != null || m.custo_max != null) && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            compra {m.custo_min != null ? formatarMoeda(m.custo_min) : "—"} – {m.custo_max != null ? formatarMoeda(m.custo_max) : "—"}
          </span>
        )}
      </div>
      {(lucroMin != null || lucroMax != null) && (
        <p className="text-[11px] text-emerald-300 tabular-nums">
          Lucro {lucroMin != null ? formatarMoeda(lucroMin) : "—"}
          {lucroMax != null && lucroMax !== lucroMin ? ` a ${formatarMoeda(lucroMax)}` : ""}
        </p>
      )}
      {h && (h.vendidos > 0 || h.emEstoque > 0) && (
        <p className="truncate text-[11px] text-muted-foreground tabular-nums">
          {h.vendidos} vendido{h.vendidos === 1 ? "" : "s"}
          {h.vendaMedia != null && ` · venda média ${formatarMoeda(h.vendaMedia)}`}
          {h.custoMedio != null && ` · custo médio ${formatarMoeda(h.custoMedio)}`}
          {h.diasMedios != null && ` · ${h.diasMedios} dias`}
          {h.emEstoque > 0 && ` · ${h.emEstoque} no estoque`}
        </p>
      )}
    </button>
  )
}

const VARIANTES: [Variante, string][] = [
  ["normal", "Normal"],
  ["plus", "Plus"],
  ["pro", "Pro"],
  ["pro_max", "Pro Max"],
  ["mini", "mini"],
]

function EditarModelo({ modelo, historico, onFechar }: { modelo: Modelo | null; historico: Historico | null; onFechar: () => void }) {
  const salvar = useSalvarModelo()
  const excluir = useExcluirModelo()
  const [linha, setLinha] = useState(String(modelo?.linha ?? 15))
  const [variante, setVariante] = useState<Variante>(modelo?.variante ?? "normal")
  const [gb, setGb] = useState(String(modelo?.armazenamento ?? 128))
  const [preco, setPreco] = useState<number | null>(modelo?.preco_venda ?? null)
  const [min, setMin] = useState<number | null>(modelo?.custo_min ?? null)
  const [max, setMax] = useState<number | null>(modelo?.custo_max ?? null)
  const [giro, setGiro] = useState(modelo?.giro_dias != null ? String(modelo.giro_dias) : "")
  const [obs, setObs] = useState(modelo?.observacao ?? "")
  const [ativo, setAtivo] = useState(modelo?.ativo ?? true)
  const [lucroDesejado, setLucroDesejado] = useState<number | null>(null)
  const [salvando, setSalvando] = useState(false)
  const chave = { linha: Math.round(lerNumero(linha)), variante, armazenamento: Math.round(lerNumero(gb)) }

  async function gravar() {
    if (!chave.linha || !chave.armazenamento) return toast.error("Informe a linha e o armazenamento")
    if (min != null && max != null && min > max) return toast.error("O mínimo de compra está acima do máximo")
    setSalvando(true)
    try {
      await salvar({ id: modelo?.id, ...chave, preco_venda: preco, custo_min: min, custo_max: max, giro_dias: giro ? Math.round(lerNumero(giro)) : null, observacao: obs.trim() || null, ativo })
      toast.success(modelo ? "Modelo atualizado" : "Modelo cadastrado", { description: nomeCompleto(chave) })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{modelo ? nomeCompleto(modelo) : "Novo modelo"}</DialogTitle>
          <DialogDescription>Preço de venda e quanto vale pagar na compra.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {!modelo && (
            <div className="grid grid-cols-3 gap-2">
              <CampoNumero id="em-linha" rotulo="Linha" valor={linha} onChange={setLinha} />
              <div className="grid content-start gap-1">
                <Label className="text-xs">Versão</Label>
                <Select value={variante} onValueChange={(v) => setVariante(v as Variante)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VARIANTES.map(([v, r]) => (
                      <SelectItem key={v} value={v}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <CampoNumero id="em-gb" rotulo="Armazen." valor={gb} onChange={setGb} sufixo="GB" />
            </div>
          )}
          <Campo id="em-preco" rotulo="Preço de venda" valor={preco} onChange={setPreco} />
          <div className="grid grid-cols-2 gap-2">
            <Campo id="em-min" rotulo="Compra ideal (mín.)" valor={min} onChange={setMin} />
            <Campo id="em-max" rotulo="Compra máxima" valor={max} onChange={setMax} />
          </div>
          <div className="grid gap-1.5 rounded-xl bg-black/20 p-2.5 ring-1 ring-white/5">
            <p className="text-[11px] text-muted-foreground">Calcular a compra máxima pelo lucro mínimo que você quer</p>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Campo id="em-lucro" rotulo="Lucro mínimo" valor={lucroDesejado} onChange={setLucroDesejado} />
              </div>
              <Button size="sm" variant="outline" disabled={preco == null || lucroDesejado == null} onClick={() => setMax(Math.max(0, v0(preco) - v0(lucroDesejado)))}>
                Usar
              </Button>
            </div>
            {preco != null && (max != null || min != null) && (
              <p className="text-[11px] text-emerald-300 tabular-nums">
                Lucro {max != null ? formatarMoeda(preco - max) : "—"} (comprando no máximo){min != null ? ` a ${formatarMoeda(preco - min)} (no ideal)` : ""}
              </p>
            )}
          </div>
          <CampoNumero id="em-giro" rotulo="Dias para vender" valor={giro} onChange={setGiro} sufixo="dias" placeholder={historico?.diasMedios != null ? String(historico.diasMedios) : "15"} ajuda="Vazio: usa o histórico" />
          {historico && historico.vendidos > 0 && (
            <div className="grid gap-1 rounded-xl bg-violet-500/[0.07] p-2.5 text-xs ring-1 ring-violet-400/15">
              <p className="font-medium">Histórico do Brick</p>
              <p className="text-muted-foreground tabular-nums">
                {historico.vendidos} vendido{historico.vendidos === 1 ? "" : "s"}
                {historico.vendaMedia != null && ` · venda média ${formatarMoeda(historico.vendaMedia)}`}
                {historico.custoMedio != null && ` · custo médio ${formatarMoeda(historico.custoMedio)}`}
                {historico.diasMedios != null && ` · ${historico.diasMedios} dias para vender`}
                {historico.ultimaVenda && ` · última venda ${dataCurta(historico.ultimaVenda)}`}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start"
                onClick={() => {
                  if (historico.vendaMedia != null) setPreco(historico.vendaMedia)
                  if (historico.custoMedio != null && max == null) setMax(historico.custoMedio)
                }}
              >
                Usar o histórico
              </Button>
            </div>
          )}
          <div className="grid gap-1">
            <Label htmlFor="em-obs" className="text-xs">
              Observação
            </Label>
            <Input id="em-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: só com bateria acima de 85%" />
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              Ativo
              <span className="block text-[11px] text-muted-foreground">Desligado: some das listas da calculadora</span>
            </span>
            <Switch checked={ativo} onCheckedChange={setAtivo} />
          </label>
        </div>
        <DialogFooter className="gap-2">
          {modelo && (
            <Button
              variant="ghost"
              className="mr-auto text-rose-300"
              onClick={() => {
                if (!confirm(`Excluir ${nomeCompleto(modelo)}?`)) return
                void excluir(modelo.id)
                  .then(() => {
                    toast.success("Modelo excluído")
                    onFechar()
                  })
                  .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
              }}
            >
              <Trash2Icon /> Excluir
            </Button>
          )}
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={salvando} onClick={() => void gravar()}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

