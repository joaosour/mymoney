import { HistoryIcon } from "lucide-react"

import { useHistorico } from "@/lib/api"
import { formatarMoeda } from "@/lib/format"

const ROTULOS: Record<string, string> = {
  apelido: "nome personalizado",
  descricao: "descrição",
  valor: "valor",
  data: "data",
  data_processamento: "processamento",
  status: "situação",
  categoria_id: "categoria",
  entidade: "pessoal/empresa",
  observacao: "observação",
  etiquetas: "etiquetas",
  natureza: "tipo",
  fatura_id: "fatura",
  fatura_manual: "fatura manual",
}

function valorAntigo(campo: string, v: unknown) {
  if (v == null || v === "") return "vazio"
  if (campo === "valor") return formatarMoeda(Number(v))
  if (campo === "status") return v === "pago" ? "confirmado" : "previsto"
  if (campo === "data" || campo === "data_processamento") return String(v).split("-").reverse().join("/")
  if (campo.endsWith("_id")) return null
  return String(v)
}

/** Lista das últimas alterações do registro, com o valor anterior de cada campo. */
export function HistoricoAlteracoes({ registroId }: { registroId: string }) {
  const historico = useHistorico(registroId)
  const itens = (historico.data ?? []).filter((h) => h.operacao === "UPDATE")
  if (itens.length === 0) return null

  return (
    <section className="grid gap-2">
      <h3 className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <HistoryIcon className="size-3.5" /> Alterações
      </h3>
      <ul className="grid gap-1.5">
        {itens.map((h) => {
          const campos = (h.campos_alterados ?? []).filter((c) => ROTULOS[c])
          const quando = new Date(h.criado_em).toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })
          return (
            <li key={h.id} className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">{quando}</span>
              <span> · </span>
              {campos.length === 0
                ? "alteração interna"
                : campos.map((c, i) => {
                    const antigo = valorAntigo(c, h.antes?.[c])
                    return (
                      <span key={c}>
                        {i > 0 && ", "}
                        <strong className="font-medium">{ROTULOS[c]}</strong>
                        {antigo && <span className="text-muted-foreground"> (antes: {antigo})</span>}
                      </span>
                    )
                  })}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
