// Configurações: ordem dos botões (barra de baixo e "Mais") e agrupamento padrão do Brick.
import { ArrowDownIcon, ArrowLeftRightIcon, ArrowUpIcon, RotateCcwIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import { MAX_BARRA, aplicarOrdemNavegacao } from "@/lib/useNavegacao"
import { cn } from "@/lib/utils"
import type { ItemNavegacao } from "@/navigation"

export function OrdemNavegacaoConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const { principal, mais } = aplicarOrdemNavegacao(config.data?.navegacaoOrdem)

  const gravar = (p: ItemNavegacao[], m: ItemNavegacao[]) => salvar.mutate({ chave: "navegacao_ordem", valor: { principal: p.map((i) => i.to), mais: m.map((i) => i.to) } })
  const subir = (lista: ItemNavegacao[], i: number, delta: -1 | 1) => {
    const nova = [...lista]
    const j = i + delta
    if (j < 0 || j >= nova.length) return nova
    ;[nova[i], nova[j]] = [nova[j], nova[i]]
    return nova
  }

  function Linha({ item, i, lista, destino }: { item: ItemNavegacao; i: number; lista: "principal" | "mais"; destino: boolean }) {
    const Icon = item.icon
    const arr = lista === "principal" ? principal : mais
    return (
      <li className="flex items-center gap-2 rounded-lg border bg-background/50 px-2.5 py-1.5 text-sm">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        <Button variant="ghost" size="icon-sm" aria-label="Subir" disabled={i === 0} onClick={() => (lista === "principal" ? gravar(subir(principal, i, -1), mais) : gravar(principal, subir(mais, i, -1)))}>
          <ArrowUpIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Descer" disabled={i === arr.length - 1} onClick={() => (lista === "principal" ? gravar(subir(principal, i, 1), mais) : gravar(principal, subir(mais, i, 1)))}>
          <ArrowDownIcon />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          disabled={!destino}
          title={destino ? undefined : `A barra de baixo comporta ${MAX_BARRA} botões`}
          onClick={() => (lista === "principal" ? gravar(principal.filter((x) => x.to !== item.to), [item, ...mais]) : gravar([...principal, item], mais.filter((x) => x.to !== item.to)))}
        >
          <ArrowLeftRightIcon /> {lista === "principal" ? "Para o Mais" : "Para a barra"}
        </Button>
      </li>
    )
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Barra de baixo ({principal.length}/{MAX_BARRA}) · no desktop, topo da barra lateral</p>
        <ul className="grid gap-1.5">
          {principal.map((item, i) => (
            <Linha key={item.to} item={item} i={i} lista="principal" destino />
          ))}
        </ul>
      </div>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Botão “Mais”</p>
        <ul className="grid gap-1.5">
          {mais.map((item, i) => (
            <Linha key={item.to} item={item} i={i} lista="mais" destino={principal.length < MAX_BARRA} />
          ))}
        </ul>
      </div>
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => salvar.mutate({ chave: "navegacao_ordem", valor: { principal: [], mais: [] } })}>
        <RotateCcwIcon /> Voltar ao padrão
      </Button>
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
