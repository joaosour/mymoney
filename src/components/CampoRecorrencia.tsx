import { RepeatIcon } from "lucide-react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { datasDaRecorrencia } from "@/lib/api-lancamentos"
import { hojeISO, nomeCompetencia, partesISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"

export type ModoRecorrencia = "12" | "fim-ano-que-vem" | "mes"

export type EstadoRecorrencia = { ativo: boolean; modo: ModoRecorrencia; mesFinal: string }

export const RECORRENCIA_INICIAL: EstadoRecorrencia = {
  ativo: false,
  modo: "fim-ano-que-vem",
  mesFinal: somarMeses(primeiroDiaDoMes(hojeISO()), 5).slice(0, 7),
}

/** Último mês (1º dia) da recorrência, ou null se não for recorrente. */
export function fimDaRecorrencia(data: string, r: EstadoRecorrencia): string | null {
  if (!r.ativo) return null
  if (r.modo === "12") return somarMeses(primeiroDiaDoMes(data), 11)
  if (r.modo === "fim-ano-que-vem") return `${partesISO(hojeISO()).ano + 1}-12-01`
  return r.mesFinal ? `${r.mesFinal}-01` : primeiroDiaDoMes(data)
}

/** Chave "Repetir todo mês" com as opções de até quando repetir. */
export function CampoRecorrencia({
  data,
  valor,
  onChange,
  textoFuturos = "Os meses seguintes entram como previstos.",
}: {
  data: string
  valor: EstadoRecorrencia
  onChange: (r: EstadoRecorrencia) => void
  textoFuturos?: string
}) {
  const ocorrencias = datasDaRecorrencia(data, fimDaRecorrencia(data, valor))
  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="campo-rec" className="flex items-center gap-2 font-normal">
          <RepeatIcon className="size-4 text-violet-400" /> Repetir todo mês
        </Label>
        <Switch id="campo-rec" checked={valor.ativo} onCheckedChange={(ativo) => onChange({ ...valor, ativo })} />
      </div>
      {valor.ativo && (
        <>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={valor.modo}
            onValueChange={(v) => v && onChange({ ...valor, modo: v as ModoRecorrencia })}
            className="w-full"
          >
            <ToggleGroupItem value="12" className="flex-1">
              12 meses
            </ToggleGroupItem>
            <ToggleGroupItem value="fim-ano-que-vem" className="flex-1">
              Até dez/{partesISO(hojeISO()).ano + 1}
            </ToggleGroupItem>
            <ToggleGroupItem value="mes" className="flex-1">
              Até o mês…
            </ToggleGroupItem>
          </ToggleGroup>
          {valor.modo === "mes" && (
            <Input type="month" value={valor.mesFinal} onChange={(e) => onChange({ ...valor, mesFinal: e.target.value })} />
          )}
          <p className="text-xs text-muted-foreground">
            {ocorrencias.length > 1
              ? `Cria ${ocorrencias.length} lançamentos, de ${nomeCompetencia(ocorrencias[0])} a ${nomeCompetencia(ocorrencias[ocorrencias.length - 1])}. ${textoFuturos}`
              : "O mês final precisa ser depois do mês da data."}
          </p>
        </>
      )}
    </div>
  )
}
