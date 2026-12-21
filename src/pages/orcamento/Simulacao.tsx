// "E se eu cortasse...": tira níveis, os eventuais ou gastos escolhidos da conta e mostra como ficaria
// o mês. Não grava nada: é só para ver; ao sair, volta tudo.
import { FlaskConicalIcon, XIcon } from "lucide-react"

import { BotaoOpcao, COR_NIVEL, COR_TIPO } from "@/components/OrcamentoDoGasto"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatarMoeda } from "@/lib/format"
import { NIVEIS, NIVEIS_GASTO, type NivelGasto, type Simulacao } from "@/lib/orcamento"
import { cn } from "@/lib/utils"

type Resumo = { total: number; sobra: number; renda: number }

export function CardSimulacao({
  sim,
  onMudar,
  antes,
  depois,
  retirados,
}: {
  sim: Simulacao | null
  onMudar: (s: Simulacao | null) => void
  antes: Resumo
  depois: Resumo
  retirados: { valor: number; n: number }
}) {
  if (!sim)
    return (
      <Button variant="outline" className="h-auto w-full min-w-0 justify-start gap-2 py-2 text-left text-sm whitespace-normal" onClick={() => onMudar({})}>
        <FlaskConicalIcon className="shrink-0 text-violet-300" />
        <span className="min-w-0">
          Simular cortes
          <span className="block text-[11px] font-normal text-muted-foreground">E se eu tirasse os desejáveis, ou uma compra?</span>
        </span>
      </Button>
    )

  const niveis = sim.niveis ?? []
  const tipos = sim.tipos ?? []
  const alternarNivel = (n: NivelGasto) => onMudar({ ...sim, niveis: niveis.includes(n) ? niveis.filter((x) => x !== n) : [...niveis, n] })
  const semEventuais = tipos.includes("eventual")
  const economia = Math.round((antes.total - depois.total) * 100) / 100
  const pct = (r: Resumo) => (r.renda > 0 ? `${Math.round((r.total / r.renda) * 100)}%` : null)

  return (
    <Card className="gap-2.5 border-violet-500/40 px-4 py-3">
      <div className="flex items-center gap-2">
        <FlaskConicalIcon className="size-4 shrink-0 text-violet-300" />
        <p className="min-w-0 flex-1 text-sm font-medium">Simulação (não grava nada)</p>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onMudar(null)}>
          <XIcon /> Sair
        </Button>
      </div>
      <div className="grid gap-1">
        <p className="text-[11px] text-muted-foreground">Tirar da conta:</p>
        <div className="flex flex-wrap gap-1">
          {NIVEIS_GASTO.map((n) => (
            <BotaoOpcao key={n} pequeno ativo={niveis.includes(n)} onClick={() => alternarNivel(n)} cor={COR_NIVEL[n].chip}>
              Sem {n} · {NIVEIS[n].nome}
            </BotaoOpcao>
          ))}
          <BotaoOpcao pequeno ativo={semEventuais} onClick={() => onMudar({ ...sim, tipos: semEventuais ? [] : ["eventual"] })} cor={COR_TIPO.eventual}>
            Sem os eventuais
          </BotaoOpcao>
        </div>
        <p className="text-[11px] text-muted-foreground">Ou abra uma categoria e toque num gasto para tirá-lo (fica riscado; toque de novo para voltar).</p>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/30 px-3 py-2 text-sm tabular-nums">
        <div>
          <p className="text-[10px] text-muted-foreground uppercase">Gasto</p>
          <p className="text-muted-foreground line-through decoration-1">{formatarMoeda(antes.total)}</p>
          <p className="font-semibold">
            {formatarMoeda(depois.total)} {pct(depois) && <span className="text-[11px] font-normal text-muted-foreground">({pct(depois)} da renda)</span>}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-muted-foreground uppercase">{depois.sobra >= 0 ? "Sobra" : "Falta"}</p>
          <p className="text-muted-foreground line-through decoration-1">{formatarMoeda(antes.sobra)}</p>
          <p className={cn("font-semibold", depois.sobra >= 0 ? "text-emerald-300" : "text-rose-300")}>{formatarMoeda(Math.abs(depois.sobra))}</p>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {retirados.n > 0
          ? `${retirados.n} gasto${retirados.n === 1 ? "" : "s"} fora da conta: economia de ${formatarMoeda(economia)} no mês.`
          : "Nada tirado ainda: escolha um nível acima ou toque nos gastos da lista."}
      </p>
      {(niveis.length > 0 || semEventuais || (sim.ids?.length ?? 0) > 0) && (
        <button type="button" className="w-fit text-[11px] text-sky-300" onClick={() => onMudar({})}>
          Limpar a simulação
        </button>
      )}
    </Card>
  )
}
