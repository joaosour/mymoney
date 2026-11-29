// Campos de formulário reaproveitados nas telas de detalhe.

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCategorias } from "@/lib/api"
import type { Entidade } from "@/lib/tipos"

const SEM_CATEGORIA = "__nenhuma__"

export function CampoCategoria({
  tipo,
  valor,
  onChange,
}: {
  tipo: "receita" | "despesa"
  valor: string | null
  onChange: (id: string | null) => void
}) {
  const categorias = useCategorias(tipo)
  return (
    <Select value={valor ?? SEM_CATEGORIA} onValueChange={(v) => onChange(v === SEM_CATEGORIA ? null : v)}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder="Sem categoria" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
        {categorias.data?.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function CampoEntidade({ valor, onChange }: { valor: Entidade; onChange: (v: Entidade) => void }) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={valor}
      onValueChange={(v) => v && onChange(v as Entidade)}
      className="w-full"
    >
      <ToggleGroupItem value="pessoal" className="flex-1">
        Pessoal
      </ToggleGroupItem>
      <ToggleGroupItem value="empresa" className="flex-1">
        Empresa
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

export function CampoSituacao({
  valor,
  onChange,
}: {
  valor: "pendente" | "pago"
  onChange: (v: "pendente" | "pago") => void
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={valor}
      onValueChange={(v) => v && onChange(v as "pendente" | "pago")}
      className="w-full"
    >
      <ToggleGroupItem value="pendente" className="flex-1">
        Previsto
      </ToggleGroupItem>
      <ToggleGroupItem value="pago" className="flex-1">
        Confirmado
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

export function CampoNatureza({
  valor,
  onChange,
}: {
  valor: "receita" | "despesa"
  onChange: (v: "receita" | "despesa") => void
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={valor}
      onValueChange={(v) => v && onChange(v as "receita" | "despesa")}
      className="w-full"
    >
      <ToggleGroupItem
        value="despesa"
        className="flex-1 data-[state=on]:border-rose-500/50 data-[state=on]:bg-rose-500/15 data-[state=on]:text-rose-400"
      >
        <ArrowDownIcon /> Despesa
      </ToggleGroupItem>
      <ToggleGroupItem
        value="receita"
        className="flex-1 data-[state=on]:border-emerald-500/50 data-[state=on]:bg-emerald-500/15 data-[state=on]:text-emerald-400"
      >
        <ArrowUpIcon /> Receita
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
