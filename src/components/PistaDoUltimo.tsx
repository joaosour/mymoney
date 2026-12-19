// Nos formulários completos: de onde veio o que já está preenchido e o valor da última vez.
import { HistoryIcon, SparklesIcon } from "lucide-react"

import { useCartoes } from "@/lib/api"
import { useCategoriasTodas } from "@/lib/api-config"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Preenchimento } from "@/lib/preenchimentoRapido"

export function PistaDoUltimo({ auto, descricao, modo }: { auto: Preenchimento; descricao: string; modo: "conta" | "cartao" }) {
  const contas = useContas()
  const cartoes = useCartoes()
  const categorias = useCategoriasTodas()
  const { modelo: m, valores: v } = auto
  if (!m || !descricao.trim()) return null
  // Só o que veio mesmo dele (o que você trocou não entra)
  const partes = [
    modo === "conta" ? m.conta_id === v.conta_id && contas.data?.find((c) => c.id === v.conta_id)?.nome : m.cartao_id === v.cartao_id && cartoes.data?.find((c) => c.id === v.cartao_id)?.nome,
    m.entidade === v.entidade && (v.entidade === "empresa" ? "Empresa" : "Pessoal"),
    modo === "conta" && m.receita === (v.tipo === "receita") && (m.receita ? "Receita" : "Despesa"),
    m.categoria_id === v.categoria_id && categorias.data?.find((c) => c.id === v.categoria_id)?.nome,
  ].filter(Boolean)
  if (!partes.length) return null
  return (
    <p className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
      <SparklesIcon className="mt-0.5 size-3 shrink-0 text-amber-300" />
      <span className="min-w-0">
        {auto.mesmaDescricao ? "Como no último" : `Como em “${m.texto}”`} ({dataCurta(m.data)}): <span className="text-foreground/90">{partes.join(" · ")}</span>
      </span>
    </p>
  )
}

export function ValorDoUltimo({ auto, onUsar }: { auto: Preenchimento; onUsar: (v: number) => void }) {
  if (!auto.modelo || !auto.mesmaDescricao) return null
  const { valor } = auto.modelo
  return (
    <button
      type="button"
      // não tira o foco do campo (o teclado continua aberto)
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onUsar(valor)}
      className="flex min-h-7 w-fit items-center gap-1 rounded-full border px-2.5 text-xs text-muted-foreground active:bg-muted"
    >
      <HistoryIcon className="size-3" /> {formatarMoeda(valor)}
    </button>
  )
}
