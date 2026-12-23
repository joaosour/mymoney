// Campos de formulário reaproveitados nas telas de detalhe.

import { useRef, useState } from "react"
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, TagIcon } from "lucide-react"

import { BANCOS, BancoLogo, useBancos } from "@/components/BancoLogo"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { Button } from "@/components/ui/button"
import { SugestoesCategoria } from "@/components/PerguntaCategoria"
import { avancarDe } from "@/lib/rolagem"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { useCategorias, useEtiquetasUsadas } from "@/lib/api"
import { idDaCategoria } from "@/lib/categorias"
import { registrarCategoriaRecente } from "@/lib/categoriasRecentes"
import { queryClient } from "@/lib/queryClient"
import type { Categoria, Entidade } from "@/lib/tipos"


/**
 * Campo de categoria: mostra a escolhida e abre a escolha com busca, subcategorias e
 * criação de categoria nova (sem duplicar nomes).
 */
export function CampoCategoria({
  tipo,
  valor,
  onChange,
  descricao,
}: {
  tipo: "receita" | "despesa"
  valor: string | null
  onChange: (id: string | null) => void
  /** Descrição digitada: mostra as categorias sugeridas para ela */
  descricao?: string
}) {
  const categorias = useCategorias(tipo)
  const [aberto, setAberto] = useState(false)
  // Aberta pelo "Próximo" de um formulário com fluxo: escolheu, segue para a etapa seguinte
  const gatilho = useRef<HTMLButtonElement>(null)
  const [emFluxo, setEmFluxo] = useState(false)
  function terminar() {
    setAberto(false)
    if (!emFluxo) return
    setEmFluxo(false)
    // Depois de a janela terminar de fechar (ela devolve o foco ao botão)
    setTimeout(() => gatilho.current && avancarDe(gatilho.current), 260)
  }
  const atual = categorias.data?.find((c) => c.id === valor)
  return (
    <>
      <button
        ref={gatilho}
        type="button"
        data-passo="categoria"
        data-nome="Categoria"
        onClick={(e) => {
          setEmFluxo(e.currentTarget.dataset.emFluxo === "1")
          delete e.currentTarget.dataset.emFluxo
          setAberto(true)
        }}
        className="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs transition-colors hover:bg-muted/30 disabled:cursor-default disabled:opacity-90 dark:bg-input/30"
      >
        <span className={cn("truncate", !atual && "text-muted-foreground", atual?.nivel && "text-violet-200")}>
          {atual ? atual.rotulo : "Sem categoria"}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Categoria</DialogTitle>
            <DialogDescription>Busque, abra as subcategorias na setinha ou crie uma nova.</DialogDescription>
          </DialogHeader>
          {descricao?.trim() && (
            <SugestoesCategoria
              descricao={descricao}
              valor={valor}
              soTipo={tipo}
              tipo={tipo}
              onEscolher={(c) => {
                onChange(c.id)
                terminar()
              }}
            />
          )}
          <ChipsCategoria tipo={tipo} valor={valor} onChange={onChange} onConcluir={terminar} />
          <DialogFooter className="flex-row">
            <Button
              type="button"
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onChange(null)
                terminar()
              }}
            >
              Sem categoria
            </Button>
            <Button type="button" onClick={terminar}>
              {emFluxo ? "Continuar" : "Pronto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Categoria de uma linha de importação (extrato, print ou fatura): a mesma escolha do resto do app */
export function CampoCategoriaDaLinha({ tipo, linha, descricao, onAlterar }: {
  tipo: "receita" | "despesa"
  linha: { categoriaId?: string | null; categoriaNome: string | null }
  descricao?: string
  onAlterar: (campos: { categoriaId: string | null; categoriaNome: string | null; categoriaSugerida: boolean }) => void
}) {
  const lista = useCategorias(tipo).data ?? []
  return (
    <CampoCategoria
      tipo={tipo}
      valor={idDaCategoria(linha, lista)}
      descricao={descricao}
      onChange={(id) => {
        // Direto do cache: a que acabou de ser criada aqui já está lá
        const todas = (["despesa", "receita"] as const).flatMap((t) => queryClient.getQueryData<Categoria[]>(["categorias", t]) ?? [])
        if (id) registrarCategoriaRecente(id)
        onAlterar({ categoriaId: id, categoriaNome: todas.find((c) => c.id === id)?.nome ?? null, categoriaSugerida: false })
      }}
    />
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

/** Etiquetas da transação: "iPhone" sempre à mão, mais todas as já usadas (de qualquer registro) e novas. */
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
  const usadas = useEtiquetasUsadas()
  const opcoes = [...new Set(["iPhone", ...sugestoes, ...(usadas.data ?? []), ...valor])]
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
        data-passo="etiquetas"
        placeholder="+ etiqueta"
        aria-label="Nova etiqueta"
        className="h-7 w-24 rounded-full border border-dashed bg-transparent px-2.5 text-xs outline-none placeholder:text-muted-foreground focus:border-foreground/40 disabled:opacity-60"
      />
    </div>
  )
}
