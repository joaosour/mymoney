// Pagamento dividido (Pix + cartão + dinheiro...) de uma compra ou venda. O que for em dinheiro usa a
// carteira: na compra, não pode passar do saldo; na venda, entra na carteira.
import { PlusIcon, Trash2Icon } from "lucide-react"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { NOMES_METODO, type LinhaPagamento, type MetodoPagamento } from "@/lib/api-carteira"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const METODOS = Object.keys(NOMES_METODO) as MetodoPagamento[]
const r2 = (v: number) => Math.round(v * 100) / 100

/** O que impede de salvar (vazio = pode). `limiteDinheiro`: saldo da carteira disponível (só na compra) */
export function motivosDoPagamento(linhas: LinhaPagamento[], total: number, limiteDinheiro?: number) {
  const usadas = linhas.filter((l) => l.valor > 0)
  if (!usadas.length) return [] as string[]
  const soma = r2(usadas.reduce((a, l) => a + l.valor, 0))
  const dinheiro = r2(usadas.filter((l) => l.metodo === "dinheiro").reduce((a, l) => a + l.valor, 0))
  const motivos: string[] = []
  if (Math.abs(soma - total) > 0.01) motivos.push(soma < total ? `os pagamentos somam ${formatarMoeda(soma)}: faltam ${formatarMoeda(total - soma)}` : `os pagamentos passam ${formatarMoeda(soma - total)} do valor`)
  if (limiteDinheiro != null && dinheiro > limiteDinheiro + 0.001) motivos.push(`dinheiro de ${formatarMoeda(dinheiro)} é mais que o saldo da carteira (${formatarMoeda(limiteDinheiro)})`)
  return motivos
}

export function PagamentoDividido({
  total,
  linhas,
  onChange,
  limiteDinheiro,
  rotulo,
}: {
  total: number
  linhas: LinhaPagamento[]
  onChange: (l: LinhaPagamento[]) => void
  /** Saldo da carteira disponível para pagar em dinheiro (compra) */
  limiteDinheiro?: number
  rotulo: string
}) {
  const soma = r2(linhas.reduce((a, l) => a + (l.valor || 0), 0))
  const falta = r2(total - soma)
  const set = (i: number, c: Partial<LinhaPagamento>) => onChange(linhas.map((l, k) => (k === i ? { ...l, ...c } : l)))
  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      {linhas.map((l, i) => (
        <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <div className="flex gap-1">
            {METODOS.map((m) => (
              <button key={m} type="button" onClick={() => set(i, { metodo: m })} className={cn("rounded-md border border-dashed px-2 py-1 text-[11px] font-medium text-muted-foreground", l.metodo === m && "border-solid border-primary bg-primary text-primary-foreground")}>
                {NOMES_METODO[m]}
              </button>
            ))}
          </div>
          <MoneyInput aria-label={`Valor em ${NOMES_METODO[l.metodo]}`} value={l.valor || null} onValueChange={(v) => set(i, { valor: v ?? 0 })} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Tirar forma de pagamento" onClick={() => onChange(linhas.filter((_, k) => k !== i))}>
            <Trash2Icon />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...linhas, { metodo: linhas.some((l) => l.metodo === "pix") ? "dinheiro" : "pix", valor: Math.max(0, falta) }])}>
          <PlusIcon /> {linhas.length ? "Outra forma" : "Detalhar pagamento"}
        </Button>
        {linhas.length > 0 && Math.abs(falta) > 0.01 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(linhas.map((l, k) => (k === linhas.length - 1 ? { ...l, valor: Math.max(0, r2(l.valor + falta)) } : l)))}>
            Ajustar a última ({falta > 0 ? "+" : ""}
            {formatarMoeda(falta)})
          </Button>
        )}
        {limiteDinheiro != null && <span className="text-[11px] text-muted-foreground">Carteira: {formatarMoeda(limiteDinheiro)}</span>}
      </div>
    </div>
  )
}
