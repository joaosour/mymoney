// Confirmação de excluir um registro, igual em todas as telas. Se ele é de uma recorrência,
// pergunta: só este, este e os próximos ou toda a recorrência.
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { ehCancelamento } from "@/components/ExclusaoBrick"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useExcluirTransacao } from "@/lib/api"
import { useExcluirLancamento } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"
import { opcoesDeExclusao, type DaSerie, type EscopoExclusao, type OpcaoExclusao } from "@/lib/exclusaoSerie"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Props = {
  /** null: fechado */
  item: Transacao | null
  onFechar: () => void
  /** Assim que a pessoa confirma (ex.: fechar o detalhe) */
  onConfirmar?: (item: Transacao) => void
  /** Depois de excluído */
  onExcluido?: () => void
}

export function ExcluirRegistro({ item, onFechar, ...resto }: Props) {
  return (
    <AlertDialog open={!!item} onOpenChange={(o) => !o && onFechar()}>
      <AlertDialogContent>{item && <Conteudo key={item.id} item={item} onFechar={onFechar} {...resto} />}</AlertDialogContent>
    </AlertDialog>
  )
}

function textoDaOpcao(o: OpcaoExclusao, item: Transacao): { titulo: string; detalhe: string } {
  if (o.escopo === "este") return { titulo: "Só este", detalhe: `${dataCurta(item.data)} · ${formatarMoeda(item.valor)}. Os outros meses continuam.` }
  return {
    titulo: o.escopo === "seguintes" ? "Este e os próximos" : "Toda a recorrência",
    detalhe: `${o.n} lançamentos, até ${dataCurta(o.ate)}/${o.ate.slice(0, 4)}.`,
  }
}

function Conteudo({ item, onFechar, onConfirmar, onExcluido }: Omit<Props, "item"> & { item: Transacao }) {
  const excluirCompra = useExcluirTransacao()
  const excluirLancamento = useExcluirLancamento()
  const [escopo, setEscopo] = useState<EscopoExclusao>("este")
  const serie = useQuery({
    queryKey: ["lancamentos", "serie", item.recorrencia_id],
    enabled: !!supabase && !!item.recorrencia_id,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase!.from("transacoes").select("id, data, status, cartao_id").eq("recorrencia_id", item.recorrencia_id!)
      if (error) throw new Error(error.message)
      return (data ?? []) as DaSerie[]
    },
  })
  const opcoes = item.recorrencia_id ? opcoesDeExclusao(item, serie.data ?? [], hojeISO()) : []
  const escolhida = opcoes.find((o) => o.escopo === escopo)

  async function excluir() {
    onFechar()
    onConfirmar?.(item)
    try {
      const marco = await marcoSeguro()
      let n = 1
      if (item.cartao_id && escopo === "este") await excluirCompra.mutateAsync(item.id)
      else n = await excluirLancamento.mutateAsync({ item, escopo })
      avisarComDesfazer(n > 1 ? `${n} lançamentos excluídos` : `Excluído: ${nomeDe(item)}`, marco)
      onExcluido?.()
    } catch (e) {
      if (!ehCancelamento(e)) toast.error("Não foi possível excluir", { description: (e as Error).message })
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Excluir “{nomeDe(item)}”?</AlertDialogTitle>
        <AlertDialogDescription>
          {item.recorrencia_id
            ? opcoes.length
              ? "Faz parte de uma recorrência. O que você quer excluir?"
              : serie.isPending
                ? "Faz parte de uma recorrência. Vendo os outros meses..."
                : "Só este será excluído. Ele deixa de contar no saldo e nas previsões."
            : item.parcela_numero
              ? "Só esta parcela será excluída; as outras continuam nas suas faturas."
              : "O registro sai da lista e deixa de contar. Ele fica guardado no histórico de alterações."}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {opcoes.length > 0 && (
        <div role="radiogroup" aria-label="O que excluir" className="grid gap-2">
          {opcoes.map((o) => {
            const t = textoDaOpcao(o, item)
            const ativa = o.escopo === escopo
            return (
              <button
                key={o.escopo}
                type="button"
                role="radio"
                aria-checked={ativa}
                onClick={() => setEscopo(o.escopo)}
                className={cn("flex items-center gap-3 rounded-lg border p-3 text-left transition-colors", ativa && "border-primary bg-primary/10")}
              >
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", ativa && "border-primary")}>
                  {ativa && <span className="size-2 rounded-full bg-primary" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{t.titulo}</span>
                  <span className="block text-xs text-muted-foreground">{t.detalhe}</span>
                </span>
              </button>
            )
          })}
          {escopo !== "este" && !!escolhida?.jaAconteceram && (
            <p className="text-left text-xs text-amber-400">
              Inclui {escolhida.jaAconteceram} que já {escolhida.jaAconteceram === 1 ? "aconteceu" : "aconteceram"}:{" "}
              {item.cartao_id ? "o total das faturas desses meses muda." : "o saldo da conta muda."}
            </p>
          )}
        </div>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancelar</AlertDialogCancel>
        <AlertDialogAction variant="destructive" disabled={!!item.recorrencia_id && serie.isLoading} onClick={() => void excluir()}>
          {escolhida && escopo !== "este" ? `Excluir ${escolhida.n}` : "Excluir"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
