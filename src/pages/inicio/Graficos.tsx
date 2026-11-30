// Gráficos do Início. Ficam num módulo separado (carregado sob demanda) para o app abrir leve.
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, XAxis, YAxis } from "recharts"

import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Paleta categórica (validada para o fundo escuro do app): ordem fixa, nunca reciclada. */
export const PALETA = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c"]
/** Para a rosca com muitas categorias: as 6 da paleta + 8 tons distintos */
const PALETA_ROSCA = [...PALETA, "#8b5cf6", "#0891b2", "#e11d48", "#65a30d", "#ea580c", "#4f46e5", "#a16207", "#db2777"]
const CINZA_OUTRAS = "#71717a"

const moedaCurta = (v: number) =>
  Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")}k` : String(Math.round(v))

/** Rótulo de dado em cima da barra (some quando é zero). */
const rotulo = (v: unknown) => (typeof v === "number" && Math.abs(v) >= 0.5 ? moedaCurta(v) : "")
const estiloRotulo = { fill: "var(--muted-foreground)", fontSize: 10 }

// ---------------------------------------------------------------------------

export type FatiaCategoria = { nome: string; valor: number }

/** Rosca das categorias + legenda clicável (cada linha abre as transações da categoria). */
export function DonutCategorias({
  dados,
  total,
  onSelecionar,
}: {
  dados: FatiaCategoria[]
  total: number
  onSelecionar: (nome: string) => void
}) {
  const cor = (i: number, nome: string) =>
    nome === "Outras" || nome === "Sem subcategoria" ? CINZA_OUTRAS : PALETA_ROSCA[i % PALETA_ROSCA.length]
  const config = Object.fromEntries(dados.map((d, i) => [d.nome, { label: d.nome, color: cor(i, d.nome) }])) satisfies ChartConfig

  return (
    <div className="grid items-center gap-4 sm:grid-cols-[200px_1fr]">
      <div className="relative mx-auto size-48">
        <ChartContainer config={config} className="aspect-square size-48">
          <PieChart>
            <ChartTooltip
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as FatiaCategoria | undefined) : undefined
                if (!p) return null
                return (
                  <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">{p.nome}</p>
                    <p className="tabular-nums">
                      {formatarMoeda(p.valor)} · {total > 0 ? Math.round((p.valor / total) * 100) : 0}%
                    </p>
                  </div>
                )
              }}
            />
            <Pie
              data={dados}
              dataKey="valor"
              nameKey="nome"
              innerRadius={58}
              outerRadius={88}
              paddingAngle={1.5}
              cornerRadius={4}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
              onClick={(_, i: number) => onSelecionar(dados[i].nome)}
              className="cursor-pointer"
            >
              {dados.map((d, i) => (
                <Cell key={d.nome} fill={cor(i, d.nome)} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-muted-foreground">Total</span>
          <span className="text-base font-semibold tabular-nums">{formatarMoeda(total)}</span>
        </div>
      </div>

      <ul className="grid gap-0.5">
        {dados.map((d, i) => {
          const pct = total > 0 ? (d.valor / total) * 100 : 0
          return (
            <li key={d.nome}>
              <button
                type="button"
                onClick={() => onSelecionar(d.nome)}
                className="grid w-full grid-cols-[10px_1fr_auto] items-center gap-x-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/50 active:bg-muted"
              >
                <span className="size-2.5 rounded-[3px]" style={{ background: cor(i, d.nome) }} />
                <span className="min-w-0 break-words">{d.nome}</span>
                <span className="text-right tabular-nums">
                  {formatarMoeda(d.valor)}{" "}
                  <span className="text-xs text-muted-foreground">
                    {pct > 0 && pct < 1 ? pct.toFixed(1).replace(".", ",") : Math.round(pct)}%
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------

export type BarraMes = { mes: string; rotulo: string; entradas: number; saidas: number }

const configMeses = {
  entradas: { label: "Entradas", color: PALETA[0] },
  saidas: { label: "Saídas", color: PALETA[1] },
} satisfies ChartConfig

/** Entradas x saídas dos últimos meses (barras agrupadas). Tocar num mês abre as transações dele. */
export function BarrasMeses({ dados, onSelecionar }: { dados: BarraMes[]; onSelecionar: (mes: string) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: PALETA[0] }} /> Entradas
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: PALETA[1] }} /> Saídas
        </span>
      </div>
      <ChartContainer config={configMeses} className="aspect-auto h-48 w-full">
        <BarChart
          data={dados}
          margin={{ left: 0, right: 4, top: 18, bottom: 0 }}
          barGap={2}
          onClick={(e) => {
            const i = (e as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex
            const d = i == null ? undefined : dados[Number(i)]
            if (d) onSelecionar(d.mes)
          }}
          className="cursor-pointer"
        >
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="rotulo" tickLine={false} axisLine={false} tickMargin={6} />
          <YAxis width={40} tickLine={false} axisLine={false} tickFormatter={moedaCurta} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload }) => {
              const d = active ? (payload?.[0]?.payload as BarraMes | undefined) : undefined
              if (!d) return null
              const saldo = d.entradas - d.saidas
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="mb-1 font-medium">{d.rotulo}</p>
                  <p className="flex items-center gap-1.5 tabular-nums">
                    <span className="size-2 rounded-[2px]" style={{ background: PALETA[0] }} /> Entradas {formatarMoeda(d.entradas)}
                  </p>
                  <p className="flex items-center gap-1.5 tabular-nums">
                    <span className="size-2 rounded-[2px]" style={{ background: PALETA[1] }} /> Saídas {formatarMoeda(d.saidas)}
                  </p>
                  <p className={cn("mt-1 border-t pt-1 tabular-nums")}>
                    Saldo {saldo >= 0 ? "+" : "−"} {formatarMoeda(Math.abs(saldo))}
                  </p>
                  <p className="mt-1 text-muted-foreground">Toque para ver as transações</p>
                </div>
              )
            }}
          />
          <Bar dataKey="entradas" fill="var(--color-entradas)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false}>
            <LabelList dataKey="entradas" position="top" offset={4} formatter={rotulo} style={estiloRotulo} />
          </Bar>
          <Bar dataKey="saidas" fill="var(--color-saidas)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false}>
            <LabelList dataKey="saidas" position="top" offset={4} formatter={rotulo} style={estiloRotulo} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  )
}

// ---------------------------------------------------------------------------

export type BarraIphone = { mes: string; rotulo: string; cartao: number; pix: number }

const configIphone = {
  cartao: { label: "No cartão", color: PALETA[4] },
  pix: { label: "Pix / conta", color: PALETA[0] },
} satisfies ChartConfig

/** Compras de iPhone por mês, empilhadas por forma de pagamento. */
export function BarrasIphone({ dados, onSelecionar }: { dados: BarraIphone[]; onSelecionar: (mes: string) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: PALETA[4] }} /> No cartão
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: PALETA[0] }} /> Pix / conta
        </span>
      </div>
      <ChartContainer config={configIphone} className="aspect-auto h-40 w-full">
        <BarChart
          data={dados.map((d) => ({ ...d, total: d.cartao + d.pix }))}
          margin={{ left: 0, right: 4, top: 18, bottom: 0 }}
          onClick={(e) => {
            const i = (e as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex
            const d = i == null ? undefined : dados[Number(i)]
            if (d) onSelecionar(d.mes)
          }}
          className="cursor-pointer"
        >
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="rotulo" tickLine={false} axisLine={false} tickMargin={6} />
          <YAxis width={40} tickLine={false} axisLine={false} tickFormatter={moedaCurta} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload }) => {
              const d = active ? (payload?.[0]?.payload as BarraIphone | undefined) : undefined
              if (!d) return null
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="mb-1 font-medium">{d.rotulo}</p>
                  <p className="tabular-nums">No cartão {formatarMoeda(d.cartao)}</p>
                  <p className="tabular-nums">Pix / conta {formatarMoeda(d.pix)}</p>
                </div>
              )
            }}
          />
          {/* 2px de respiro entre os segmentos empilhados */}
          <Bar dataKey="pix" stackId="a" fill="var(--color-pix)" stroke="var(--card)" strokeWidth={2} isAnimationActive={false} maxBarSize={26} />
          <Bar
            dataKey="cartao"
            stackId="a"
            fill="var(--color-cartao)"
            stroke="var(--card)"
            strokeWidth={2}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
            maxBarSize={26}
          >
            <LabelList dataKey="total" position="top" offset={4} formatter={rotulo} style={estiloRotulo} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  )
}
