// Campos de formulário reaproveitados nas telas de detalhe.

import { useState } from "react"
import { ArrowDownIcon, ArrowUpIcon, TagIcon } from "lucide-react"

import { BANCOS, BancoLogo, useBancos } from "@/components/BancoLogo"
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
          <SelectItem key={c.id} value={c.id} className={c.nivel ? "pl-7 text-violet-200" : "font-medium"}>
            {c.nivel ? `↳ ${c.rotulo}` : c.rotulo}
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

/** Seletor de banco (bancos cadastrados, com logo). */
export function CampoBanco({ valor, onChange }: { valor: string; onChange: (id: string) => void }) {
  const bancos = useBancos()
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(bancos.data ?? BANCOS).map((b) => (
          <SelectItem key={b.id} value={b.id}>
            <BancoLogo banco={b.id} tamanho="sm" /> {b.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Etiquetas da transação: "iPhone" sempre à mão, mais as já usadas e novas. */
export function CampoEtiquetas({
  valor,
  onChange,
  sugestoes = [],
}: {
  valor: string[]
  onChange: (etiquetas: string[]) => void
  sugestoes?: string[]
}) {
  const [nova, setNova] = useState("")
  const opcoes = [...new Set(["iPhone", ...sugestoes, ...valor])]
  const alternar = (e: string) => onChange(valor.includes(e) ? valor.filter((x) => x !== e) : [...valor, e])
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {opcoes.map((e) => {
        const ativa = valor.includes(e)
        return (
          <button
            key={e}
            type="button"
            onClick={() => alternar(e)}
            aria-pressed={ativa}
            className={
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 " +
              (ativa ? "border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-300" : "text-muted-foreground hover:bg-muted/50")
            }
          >
            <TagIcon className="size-3" /> {e}
          </button>
        )
      })}
      <input
        value={nova}
        onChange={(e) => setNova(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && nova.trim()) {
            e.preventDefault()
            if (!valor.includes(nova.trim())) onChange([...valor, nova.trim()])
            setNova("")
          }
        }}
        placeholder="+ etiqueta"
        aria-label="Nova etiqueta"
        className="h-7 w-24 rounded-full border border-dashed bg-transparent px-2.5 text-xs outline-none placeholder:text-muted-foreground focus:border-foreground/40 disabled:opacity-60"
      />
    </div>
  )
}
