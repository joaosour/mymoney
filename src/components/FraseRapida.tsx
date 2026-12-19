// O que a adição rápida e o Assistente mostram de uma frase entendida ("mercado 45 ontem"):
// os lançamentos já completos pelo histórico, o que falta e o que não dá para lançar por aqui.
import { ChevronRightIcon, SparklesIcon, Trash2Icon, XIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { useCartoes } from "@/lib/api"
import { useCategoriasTodas } from "@/lib/api-config"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { ItemDaFrase, LeituraDaFrase } from "@/lib/frase"
import { cn } from "@/lib/utils"

export type ItemMostrado = {
  id: string
  modo: "conta" | "cartao"
  descricao: string
  valor: number | null
  tipo: "despesa" | "receita"
  data: string
  hora?: string
  conta_id: string | null
  cartao_id: string | null
  categoria_id: string | null
  entidade: "pessoal" | "empresa" | null
  parcelas: number
  faltam: ItemDaFrase["falta"]
  /** Confirma um previsto que já existe, em vez de criar outro */
  previsto?: boolean
}

const FALTA: Record<ItemDaFrase["falta"][number], string> = { descricao: "o nome", valor: "o valor", data: "o dia" }
const quando = (iso: string) => {
  const hoje = hojeISO()
  return iso === hoje ? "hoje" : iso === somarDias(hoje, -1) ? "ontem" : iso === somarDias(hoje, 1) ? "amanhã" : dataCurta(iso)
}

/** Nome e valor em cima; banco, dia, categoria e o que falta embaixo */
export function LinhaDaFrase({ item: x, semCategoria = true }: { item: ItemMostrado; /** Avisa quando está sem categoria */ semCategoria?: boolean }) {
  const contas = useContas()
  const cartoes = useCartoes()
  const categorias = useCategoriasTodas()
  const onde = x.modo === "conta" ? contas.data?.find((c) => c.id === x.conta_id) : cartoes.data?.find((c) => c.id === x.cartao_id)
  const categoria = categorias.data?.find((c) => c.id === x.categoria_id)?.nome
  const entrada = x.modo === "conta" && x.tipo === "receita"
  const detalhes = [
    onde?.nome,
    x.faltam.includes("data") ? null : `${quando(x.data)}${x.hora && /\d/.test(x.hora) ? ` ${x.hora}` : ""}`,
    x.parcelas > 1 && `${x.parcelas}x`,
    x.entidade === "empresa" && "Empresa",
    categoria ?? (semCategoria && "sem categoria"),
    x.previsto ? "confirma o previsto" : x.data > hojeISO() && !x.faltam.includes("data") && x.modo === "conta" && "previsto",
  ].filter(Boolean)
  return (
    <span className="flex w-full min-w-0 items-center gap-2">
      {onde && <BancoLogo banco={onde.banco} de={onde.id} tamanho="sm" />}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          <span className={cn("truncate text-sm font-medium", !x.descricao && "text-amber-300")}>{x.descricao || "Sem nome"}</span>
          <span className={cn("shrink-0 text-sm font-semibold tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")}>{x.valor ? formatarMoeda(x.valor) : "—"}</span>
        </span>
        <span className="block truncate text-[11px] text-muted-foreground">
          {detalhes.join(" · ")}
          {x.faltam.length > 0 && <span className="text-amber-300"> · falta {x.faltam.map((f) => FALTA[f]).join(" e ")}</span>}
        </span>
      </span>
    </span>
  )
}

const FORA: Record<NonNullable<LeituraDaFrase["foraDaqui"]>, string> = {
  transferencia: "Parece dinheiro passando de uma conta sua para outra. Por aqui entra só gasto ou recebimento.",
  fatura: "Parece pagamento de fatura. Use “Pagar fatura” na tela Faturas, para ela ficar como paga.",
  estorno: "Parece estorno no cartão. Lance pela tela Faturas, para diminuir a fatura.",
}

export function ForaDaqui({ qual, className }: { qual: NonNullable<LeituraDaFrase["foraDaqui"]>; className?: string }) {
  return <p className={cn("rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100", className)}>{FORA[qual]}</p>
}

const AVISOS: Record<NonNullable<LeituraDaFrase["aviso"]>, { texto: string; botao: string }> = {
  repetir: { texto: "Repete todo mês? Dá para deixar os próximos já lançados.", botao: "Repetir" },
  emprestimo: { texto: "Foi empréstimo? Marcando, o app acompanha a devolução.", botao: "É empréstimo" },
  venda: { texto: "Venda de aparelho? Pelo Brick ela dá baixa no estoque e entra no lucro.", botao: "Ir ao Brick" },
}

/** A frase diz algo que tem um lugar melhor: repetir, empréstimo, venda do Brick */
export function AvisoDaFrase({ aviso, onAbrir }: { aviso: NonNullable<LeituraDaFrase["aviso"]>; onAbrir: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs text-violet-100">
      <span className="min-w-0 flex-1">{AVISOS[aviso].texto}</span>
      <button type="button" data-sem-teclado onClick={onAbrir} className="shrink-0 rounded-md border border-violet-400/50 px-2 py-1 font-medium">
        {AVISOS[aviso].botao}
      </button>
    </div>
  )
}

/** Na revisão, o que a frase não disse: tocar abre o campo */
export function FaltaDizer({ faltam, onDizer }: { faltam: ItemMostrado["faltam"]; onDizer: () => void }) {
  return (
    <button type="button" onClick={onDizer} className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-100">
      Falta {faltam.map((x) => FALTA[x]).join(" e ")}
      <ChevronRightIcon className="size-3.5 shrink-0" />
    </button>
  )
}

/** Embaixo da descrição, enquanto você escreve ou dita. `certo`: o Enter já usa; sem isso é só um palpite */
export function EntendiFrase({ itens, certo, onUsar, onIgnorar }: { itens: ItemMostrado[]; certo: boolean; onUsar: () => void; onIgnorar: () => void }) {
  return (
    <div className={cn("flex items-stretch rounded-xl border animate-in fade-in-0 duration-200", certo ? "border-sky-500/40 bg-sky-500/10" : "border-dashed")}>
      <button type="button" data-sem-teclado onMouseDown={(e) => e.preventDefault()} onClick={onUsar} className="grid min-w-0 flex-1 gap-1.5 py-2 pl-3 text-left">
        <span className="flex items-center gap-1.5 text-[11px] text-sky-200">
          <SparklesIcon className="size-3 shrink-0" />
          {itens.length > 1 ? `Entendi ${itens.length} lançamentos` : certo ? "Entendi" : "É o valor?"} · toque para conferir
          <ChevronRightIcon className="size-3 shrink-0" />
        </span>
        <span className={cn("grid gap-1.5", itens.length > 3 && "max-h-36 overflow-y-auto overscroll-contain")}>
          {itens.map((x) => (
            <LinhaDaFrase key={x.id} item={x} />
          ))}
        </span>
      </button>
      <button
        type="button"
        data-sem-teclado
        aria-label="Não separar: usar o texto todo como nome"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onIgnorar}
        className="flex w-10 shrink-0 items-center justify-center text-muted-foreground"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  )
}

/** Revisão de vários lançamentos da mesma frase: tocar abre um deles nos campos de cima */
export function ListaDaFrase({ itens, posicao, onAbrir, onTirar }: { itens: ItemMostrado[]; posicao: number; onAbrir: (k: number) => void; onTirar: (k: number) => void }) {
  const soma = itens.reduce((a, x) => a + (x.valor ?? 0) * (x.modo === "conta" && x.tipo === "receita" ? 1 : -1), 0)
  return (
    <div className="grid gap-1.5">
      <ul className="grid max-h-56 gap-1.5 overflow-y-auto overscroll-contain">
        {itens.map((x, k) => (
          <li key={x.id} className={cn("flex items-stretch rounded-xl border bg-card", k === posicao && "border-primary")}>
            <button type="button" aria-pressed={k === posicao} onClick={() => onAbrir(k)} className="min-w-0 flex-1 py-2 pl-2.5 text-left">
              <LinhaDaFrase item={x} />
            </button>
            <button type="button" aria-label={`Tirar ${x.descricao || "este"} da lista`} onClick={() => onTirar(k)} className="flex w-10 shrink-0 items-center justify-center text-muted-foreground">
              <Trash2Icon className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0">Toque em um e mude pelos campos acima</span>
        <span className="shrink-0 tabular-nums">Total {formatarMoeda(Math.abs(soma))}{soma > 0 ? " a mais" : ""}</span>
      </p>
    </div>
  )
}
