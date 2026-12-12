import { useNavigate } from "react-router"
import { AlertTriangleIcon, BadgeCheckIcon, LandmarkIcon } from "lucide-react"

import { diasDeAtraso, type Pendencia } from "@/lib/api-pendencias"
import { formatarMoeda } from "@/lib/format"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useState } from "react"
import { diferenca, useConferencia } from "@/lib/conferencia"
import { nomeDe } from "@/lib/tipos"

function textoAtraso(data: string) {
  const d = diasDeAtraso(data)
  return d <= 0 ? "vence hoje" : d === 1 ? "venceu ontem" : `venceu há ${d} dias`
}

/** Faixa rolando no topo do Início avisando das pendências. */
export function FaixaPendencias({ itens, carregando }: { itens: Pendencia[]; carregando?: boolean }) {
  const navigate = useNavigate()
  // Diferenças com o banco (Conferir saldos) também contam como alerta
  const { contas, faturas } = useConferencia()
  const divergentes = [...(contas ?? []), ...(faturas ?? [])].filter((i) => {
    const d = diferenca(i)
    return d !== null && Math.abs(d) >= 0.005
  })
  const textoBanco = divergentes
    .map((i) => {
      const d = diferenca(i)!
      const nome = i.tipo === "conta" ? i.conta.nome : `Fatura ${i.cartao?.nome ?? i.fatura.cartao_nome}`
      return `${nome}: banco ${d > 0 ? "+" : "−"}${formatarMoeda(Math.abs(d))}`
    })
    .join("  •  ")
  if (carregando) return <div className="-mx-4 h-[38px] border-y bg-card/40 md:-mx-8" />
  if (itens.length === 0 && divergentes.length > 0)
    return (
      <button
        type="button"
        onClick={() => navigate("/conferencia")}
        className="faixa-viva piscar-alerta -mx-4 flex w-[calc(100%+2rem)] min-w-0 items-center gap-2 bg-rose-500/[0.07] py-2 pr-0 pl-4 text-left text-sm text-rose-300 md:-mx-8 md:w-[calc(100%+4rem)] md:pl-8"
      >
        <LandmarkIcon className="size-4 shrink-0" />
        <span className="shrink-0 font-semibold">
          {divergentes.length} diferença{divergentes.length > 1 ? "s" : ""} com o banco
        </span>
        <Letreiro texto={textoBanco} />
      </button>
    )
  if (itens.length === 0)
    return (
      <button
        type="button"
        onClick={() => navigate("/pendencias")}
        className="faixa-viva -mx-4 flex w-[calc(100%+2rem)] items-center justify-center gap-2 bg-emerald-500/[0.07] py-2 text-sm font-semibold tracking-wide text-emerald-300 md:-mx-8 md:w-[calc(100%+4rem)]"
      >
        <BadgeCheckIcon className="size-4" /> Tudo certo!
      </button>
    )
  const total = itens.filter((p) => !p.entrada).reduce((a, p) => a + p.valor, 0)
  const texto = itens
    .slice(0, 8)
    .map((p) => `${p.tipo === "fatura" ? `Fatura ${p.fatura.cartao_nome}` : nomeDe(p.item)} (${textoAtraso(p.data)})`)
    .join("  •  ")
  const textoTudo = textoBanco ? `${texto}  •  ${textoBanco}` : texto
  return (
    <button
      type="button"
      onClick={() => navigate("/pendencias")}
      className="faixa-viva piscar-alerta -mx-4 flex w-[calc(100%+2rem)] min-w-0 items-center gap-2 bg-rose-500/[0.07] py-2 pr-0 pl-4 text-left text-sm text-rose-300 md:-mx-8 md:w-[calc(100%+4rem)] md:pl-8"
    >
      <AlertTriangleIcon className="size-4 shrink-0" />
      <span className="shrink-0 font-semibold">
        {itens.length} pendência{itens.length > 1 ? "s" : ""}
        {total > 0 && ` · ${formatarMoeda(total)}`}
      </span>
      <Letreiro texto={textoTudo} />
    </button>
  )
}

/** Texto passando da direita para a esquerda (velocidade em Configurações → Preferências) */
function Letreiro({ texto }: { texto: string }) {
  const pxPorSegundo = useConfiguracoes().data?.velocidadeLetreiro ?? 60
  const [duracao, setDuracao] = useState<number | null>(null)
  const medir = (el: HTMLSpanElement | null) => {
    if (!el) return
    // O texto aparece duas vezes: anda metade da largura por volta
    const d = Math.max(4, el.scrollWidth / 2 / pxPorSegundo)
    if (duracao === null || Math.abs(d - duracao) > 0.5) setDuracao(d)
  }
  return (
    <span className="relative min-w-0 flex-1 overflow-hidden text-rose-200 [mask-image:linear-gradient(to_right,transparent,#000_12px,#000_calc(100%-12px),transparent)]">
      <span ref={medir} className="letreiro inline-block whitespace-nowrap" style={duracao ? { animationDuration: `${duracao}s` } : undefined}>
        {texto}  •  {texto}
      </span>
    </span>
  )
}
