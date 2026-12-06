// Configurações: ordem dos botões (barra de baixo e "Mais") e agrupamento padrão do Brick.
import { useState } from "react"
import { ArrowDownIcon, ArrowLeftRightIcon, ArrowUpIcon, CheckIcon, EllipsisIcon, PencilIcon, RotateCcwIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import { ConteudoBotaoBarra, classeBotaoBarra } from "@/components/layout/BotaoBarra"
import { MODOS_LEGENDA, gravarModoLegenda, useModoLegenda } from "@/lib/legendaBarra"
import { MAX_BARRA, aplicarOrdemNavegacao } from "@/lib/useNavegacao"
import { cn } from "@/lib/utils"
import { navegacao, navegacaoMais, type ItemNavegacao } from "@/navigation"

export function OrdemNavegacaoConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const nomes = config.data?.navegacaoNomes ?? {}
  const { principal, mais } = aplicarOrdemNavegacao(config.data?.navegacaoOrdem, nomes)
  const modoLegenda = useModoLegenda()
  const [renomeando, setRenomeando] = useState<string | null>(null)
  const [texto, setTexto] = useState("")
  const nomeOriginal = (to: string) => [...navegacao, ...navegacaoMais].find((i) => i.to === to)?.label ?? to
  const gravarNome = (to: string, nome: string) => {
    const novo = { ...nomes }
    if (!nome.trim() || nome.trim() === nomeOriginal(to)) delete novo[to]
    else novo[to] = nome.trim()
    salvar.mutate({ chave: "navegacao_nomes", valor: novo })
    setRenomeando(null)
  }

  const gravar = (p: ItemNavegacao[], m: ItemNavegacao[]) => salvar.mutate({ chave: "navegacao_ordem", valor: { principal: p.map((i) => i.to), mais: m.map((i) => i.to) } })
  const subir = (lista: ItemNavegacao[], i: number, delta: -1 | 1) => {
    const nova = [...lista]
    const j = i + delta
    if (j < 0 || j >= nova.length) return nova
    ;[nova[i], nova[j]] = [nova[j], nova[i]]
    return nova
  }

  // Chamada como função (não <Linha/>): assim o campo de renomear não perde o foco a cada letra
  function Linha({ item, i, lista, destino }: { item: ItemNavegacao; i: number; lista: "principal" | "mais"; destino: boolean }) {
    const Icon = item.icon
    const arr = lista === "principal" ? principal : mais
    return (
      <li key={item.to} className="flex min-w-0 items-center gap-1 rounded-lg border bg-background/50 py-1 pr-1 pl-2.5 text-sm">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        {renomeando === item.to ? (
          <form
            className="flex min-w-0 flex-1 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              gravarNome(item.to, texto)
            }}
          >
            <Input value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus placeholder={nomeOriginal(item.to)} className="h-7 min-w-0 flex-1 px-2 text-sm" enterKeyHint="done" />
            <Button type="submit" variant="ghost" size="icon-sm" aria-label="Salvar nome">
              <CheckIcon />
            </Button>
          </form>
        ) : (
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            title="Renomear"
            onClick={() => {
              setTexto(item.label)
              setRenomeando(item.to)
            }}
          >
            <span className="min-w-0 truncate">{item.label}</span>
            <PencilIcon className="size-3 shrink-0 text-muted-foreground/70" />
          </button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Subir" disabled={i === 0} onClick={() => (lista === "principal" ? gravar(subir(principal, i, -1), mais) : gravar(principal, subir(mais, i, -1)))}>
          <ArrowUpIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Descer" disabled={i === arr.length - 1} onClick={() => (lista === "principal" ? gravar(subir(principal, i, 1), mais) : gravar(principal, subir(mais, i, 1)))}>
          <ArrowDownIcon />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 shrink-0 px-1.5 text-[11px]"
          aria-label={lista === "principal" ? "Mandar para o Mais" : "Mandar para a barra"}
          disabled={!destino}
          title={destino ? undefined : `A barra de baixo comporta ${MAX_BARRA} botões`}
          onClick={() => (lista === "principal" ? gravar(principal.filter((x) => x.to !== item.to), [item, ...mais]) : gravar([...principal, item], mais.filter((x) => x.to !== item.to)))}
        >
          <ArrowLeftRightIcon /> {lista === "principal" ? "Mais" : "Barra"}
        </Button>
      </li>
    )
  }

  const total = principal.length + 1
  return (
    <div className="grid min-w-0 gap-3">
      {/* Como a barra vai ficar (com o modo de legenda escolhido) */}
      <div className="grid min-w-0 gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Prévia da barra</p>
        <div className={cn("flex min-w-0 justify-around rounded-xl border bg-card py-1.5", principal.length > 4 ? "gap-0.5 px-1" : "gap-1 px-2")}>
          {principal.map((item, i) => (
            <span key={item.to} className={classeBotaoBarra(total, i === 0, modoLegenda)}>
              <ConteudoBotaoBarra icon={item.icon} label={item.label} modo={modoLegenda} total={total} />
            </span>
          ))}
          <span className={classeBotaoBarra(total, false, modoLegenda)}>
            <ConteudoBotaoBarra icon={EllipsisIcon} label="Mais" modo={modoLegenda} total={total} />
          </span>
        </div>
      </div>
      <div className="grid min-w-0 gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Legenda dos botões (quando falta espaço)</p>
        <div className="flex flex-wrap gap-1">
          {MODOS_LEGENDA.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => gravarModoLegenda(m.id)}
              className={cn("rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground", modoLegenda === m.id && "border-solid border-primary bg-primary text-primary-foreground")}
            >
              {m.rotulo}
            </button>
          ))}
        </div>
      </div>
      <div className="grid min-w-0 gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Barra de baixo ({principal.length}/{MAX_BARRA}) · no desktop, topo da barra lateral</p>
        <ul className="grid min-w-0 gap-1.5">
          {principal.map((item, i) => Linha({ item, i, lista: "principal", destino: true }))}
        </ul>
      </div>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Botão “Mais”</p>
        <ul className="grid min-w-0 gap-1.5">
          {mais.map((item, i) => Linha({ item, i, lista: "mais", destino: principal.length < MAX_BARRA }))}
        </ul>
      </div>
      <p className="text-[11px] text-muted-foreground">Toque no nome para renomear (vale na barra, no “Mais” e no título da tela). Vazio volta ao nome original.</p>
      <div className="flex flex-wrap gap-1">
        <Button variant="ghost" size="sm" onClick={() => salvar.mutate({ chave: "navegacao_ordem", valor: { principal: [], mais: [] } })}>
          <RotateCcwIcon /> Ordem padrão
        </Button>
        {Object.keys(nomes).length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => salvar.mutate({ chave: "navegacao_nomes", valor: {} })}>
            <RotateCcwIcon /> Nomes originais
          </Button>
        )}
      </div>
    </div>
  )
}

const OPCOES_VENDAS: [string, string][] = [
  ["nenhum", "Sem agrupar"],
  ["data", "Por data"],
  ["pagamento", "Por pagamento"],
]
const OPCOES_INVEST: [string, string][] = [
  ["nenhum", "Sem agrupar"],
  ["data", "Por data"],
  ["via", "Cartão / Pix"],
  ["fornecedor", "Por fornecedor"],
]

export function AgrupamentoBrickConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const atual = config.data?.agrupamentoBrick ?? { vendas: "data", investimentos: "data" }
  const grava = (c: Partial<typeof atual>) => salvar.mutate({ chave: "agrupamento_brick", valor: { ...atual, ...c } })
  const Grupo = ({ titulo, opcoes, valor, onChange }: { titulo: string; opcoes: [string, string][]; valor: string; onChange: (v: string) => void }) => (
    <div className="grid gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">{titulo}</p>
      <div className="flex flex-wrap gap-1">
        {opcoes.map(([v, r]) => (
          <button key={v} type="button" onClick={() => onChange(v)} className={cn("rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground", valor === v && "border-solid border-primary bg-primary text-primary-foreground")}>
            {r}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div className="grid gap-3">
      <Grupo titulo="Vendas" opcoes={OPCOES_VENDAS} valor={atual.vendas} onChange={(v) => grava({ vendas: v })} />
      <Grupo titulo="Investimentos" opcoes={OPCOES_INVEST} valor={atual.investimentos} onChange={(v) => grava({ investimentos: v })} />
    </div>
  )
}
