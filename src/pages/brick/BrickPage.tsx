import { BoxIcon, CircleDollarSignIcon, PackageCheckIcon, TargetIcon, TrendingUpIcon, type LucideIcon } from "lucide-react"

import { PageHeader } from "@/components/layout/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatarMoeda } from "@/lib/format"
import { DESCRICOES } from "@/navigation"

const indicadores = [
  { titulo: "Investido", valor: 18200, detalhe: "Em produtos não devolvidos", icon: BoxIcon },
  { titulo: "Em estoque", valor: 9200, detalhe: "4 aparelhos disponíveis ou em consignação", icon: PackageCheckIcon },
  { titulo: "Lucro acumulado", valor: 2800, detalhe: "Produtos e adicionais vendidos", icon: TrendingUpIcon },
  { titulo: "Vendas no mês", valor: 14000, detalhe: "Valor realizado no mês", icon: CircleDollarSignIcon },
]

function Indicador({ titulo, valor, detalhe, icon: Icon }: {
  titulo: string
  valor: number
  detalhe: string
  icon: LucideIcon
}) {
  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
        <Icon className="size-4 shrink-0 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <p className="text-xl font-semibold tracking-tight">{formatarMoeda(valor)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{detalhe}</p>
      </CardContent>
    </Card>
  )
}

export function BrickPage() {
  const realizado = 14000
  const meta = 20000
  const percentual = Math.round((realizado / meta) * 100)

  return (
    <>
      <PageHeader titulo="Brick" descricao={DESCRICOES.brick} />
      <Card className="mb-4 border-amber-500/40">
        <CardContent className="py-4 text-sm">
          Prévia visual com valores fictícios. Os dados do Brick e as transações ainda não estão conectados.
        </CardContent>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {indicadores.map((indicador) => <Indicador key={indicador.titulo} {...indicador} />)}
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <TargetIcon className="size-4 text-muted-foreground" /> Meta do mês
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-lg font-semibold">{formatarMoeda(realizado)} <span className="text-sm font-normal text-muted-foreground">de {formatarMoeda(meta)}</span></p>
            <span className="text-sm text-muted-foreground">{percentual}%</span>
          </div>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Meta de vendas do mês"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentual}
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${percentual}%` }} />
          </div>
        </CardContent>
      </Card>
    </>
  )
}
