import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  BriefcaseIcon,
  CreditCardIcon,
  LayoutDashboardIcon,
  type LucideIcon,
} from "lucide-react"

import { EmBreve } from "@/components/layout/EmBreve"
import { PageHeader } from "@/components/layout/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatarMoeda, nomeDoMes } from "@/lib/format"

type Indicador = { titulo: string; valor: number | null; icon: LucideIcon; detalhe: string }

const indicadores: Indicador[] = [
  { titulo: "Saldo em conta", valor: null, icon: ArrowUpRightIcon, detalhe: "pago até hoje" },
  { titulo: "Despesas do mês", valor: null, icon: ArrowDownRightIcon, detalhe: "pessoal" },
  { titulo: "Fatura aberta", valor: null, icon: CreditCardIcon, detalhe: "fecha dia 18" },
  { titulo: "Empresa", valor: null, icon: BriefcaseIcon, detalhe: "a reembolsar" },
]

export function InicioPage() {
  return (
    <>
      <PageHeader
        titulo="Início"
        descricao={nomeDoMes()}
        acoes={<Badge variant="secondary">sem dados ainda</Badge>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {indicadores.map(({ titulo, valor, icon: Icon, detalhe }) => (
          <Card key={titulo} className="gap-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">{titulo}</CardTitle>
              <Icon className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">{formatarMoeda(valor)}</p>
              <p className="text-xs text-muted-foreground">{detalhe}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-6">
        <EmBreve
          icon={LayoutDashboardIcon}
          titulo="Dashboards personalizados"
          itens={[
            "Gastos por categoria e por mês",
            "Pessoal x empresa no mesmo cartão",
            "Saldo previsto e saldo mínimo do mês",
          ]}
        />
      </div>
    </>
  )
}
