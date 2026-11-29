import { useNavigate } from "react-router"
import { AlertTriangleIcon, BadgeCheckIcon } from "lucide-react"

import { diasDeAtraso, type Pendencia } from "@/lib/api-pendencias"
import { formatarMoeda } from "@/lib/format"
import { nomeDe } from "@/lib/tipos"

function textoAtraso(data: string) {
  const d = diasDeAtraso(data)
  return d <= 0 ? "vence hoje" : d === 1 ? "venceu ontem" : `venceu há ${d} dias`
}

/** Faixa rolando no topo do Início avisando das pendências. */
export function FaixaPendencias({ itens, carregando }: { itens: Pendencia[]; carregando?: boolean }) {
  const navigate = useNavigate()
  if (carregando) return <div className="h-[38px] rounded-xl border bg-card" />
  if (itens.length === 0)
    return (
      <button
        type="button"
        onClick={() => navigate("/pendencias")}
        className="borda-viva flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-sm font-semibold text-emerald-300"
      >
        <BadgeCheckIcon className="size-4" /> Tudo certo!
      </button>
    )
  const total = itens.filter((p) => !p.entrada).reduce((a, p) => a + p.valor, 0)
  const texto = itens
    .slice(0, 8)
    .map((p) => `${p.tipo === "fatura" ? `Fatura ${p.fatura.cartao_nome}` : nomeDe(p.item)} (${textoAtraso(p.data)})`)
    .join("  •  ")
  return (
    <button
      type="button"
      onClick={() => navigate("/pendencias")}
      className="borda-viva piscar-alerta flex w-full min-w-0 items-center gap-2 rounded-xl border border-rose-500/40 py-2 pr-0 pl-3 text-left text-sm text-rose-300"
    >
      <AlertTriangleIcon className="size-4 shrink-0" />
      <span className="shrink-0 font-semibold">
        {itens.length} pendência{itens.length > 1 ? "s" : ""}
        {total > 0 && ` · ${formatarMoeda(total)}`}
      </span>
      <span className="relative min-w-0 flex-1 overflow-hidden rounded-r-xl text-rose-200 [mask-image:linear-gradient(to_right,transparent,#000_12px,#000_calc(100%-12px),transparent)]">
        <span className="letreiro inline-block whitespace-nowrap">
          {texto}  •  {texto}
        </span>
      </span>
    </button>
  )
}
