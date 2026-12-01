// Carteira (dinheiro em espécie), na tela de detalhes do registro: o Pix que virou dinheiro na mão
// entra na conta "Carteira (dinheiro)"; o depósito de volta numa conta sai da carteira. Os dois
// lados ficam vinculados. (A antiga "troca / empréstimo" agora fica em "Empréstimo / troca",
// que vai para o Acerto de contas.)
import { useState } from "react"
import { BanknoteIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { comHora, temColunaTroca } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { ehEntrada, nomeDe, type Conta, type Transacao } from "@/lib/tipos"

/** Entra dinheiro? (receita, transferência recebida, estorno do cartão) */
const entra = (t: Pick<Transacao, "natureza">) => ehEntrada(t.natureza) || t.natureza === "estorno"

/** A conta "Carteira (dinheiro)" (pelo banco "dinheiro" ou pelo nome) */
export function acharCarteira(contas: Conta[] | undefined) {
  return contas?.find((c) => c.banco === "dinheiro" || /carteira|dinheiro/i.test(c.nome))
}

export function TrocaRegistro({ item }: { item: Transacao }) {
  const contas = useContas()
  const [ocupado, setOcupado] = useState(false)
  const carteira = acharCarteira(contas.data)
  const naCarteira = !!carteira && item.conta_id === carteira.id

  // Só lançamentos de conta, fora da própria carteira (precisa da coluna de vínculo)
  if (!temColunaTroca() || !item.conta_id || naCarteira || item.cartao_id) return null

  /** Pix → dinheiro na carteira (ou depósito do dinheiro numa conta) */
  async function carteiraMovimento(sentido: "para-carteira" | "da-carteira") {
    if (!supabase || !item.conta_id) return
    setOcupado(true)
    try {
      const marco = await marcoSeguro()
      let alvo = carteira
      if (!alvo) {
        // Primeira vez: cria a conta "Carteira (dinheiro)" com saldo zero antes deste registro
        const { data, error } = await supabase
          .from("contas")
          .insert({
            nome: "Carteira (dinheiro)",
            banco: "dinheiro",
            tipo: "corrente",
            saldo_inicial: 0,
            data_saldo_inicial: somarDias(item.data, -1),
            entidade_padrao: "pessoal",
          })
          .select("*")
          .single()
        if (error) throw new Error(error.message)
        alvo = data as Conta
      }
      const vinculo = item.vinculo_id ?? crypto.randomUUID()
      const paraCarteira = sentido === "para-carteira"
      const r1 = await supabase
        .from("transacoes")
        .update({ natureza: paraCarteira ? "transferencia_saida" : "transferencia_entrada", vinculo_id: vinculo, categoria_id: null })
        .eq("id", item.id)
      if (r1.error) throw new Error(r1.error.message)
      const r2 = await supabase.from("transacoes").insert(
        comHora(
          {
            natureza: paraCarteira ? "transferencia_entrada" : "transferencia_saida",
            descricao: paraCarteira ? `Dinheiro de: ${nomeDe(item)}` : `Depositado: ${nomeDe(item)}`,
            valor: item.valor,
            data: item.data,
            status: item.data > hojeISO() ? "pendente" : "pago",
            conta_id: alvo.id,
            entidade: item.entidade,
            etiquetas: [],
            vinculo_id: vinculo,
          },
          item.hora ?? null,
        ),
      )
      if (r2.error) throw new Error(r2.error.message)
      recarregarTudo()
      avisarComDesfazer(paraCarteira ? "Dinheiro na carteira registrado" : "Depósito: saiu da carteira", marco)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setOcupado(false)
    }
  }

  const contaDoItem = contas.data?.find((c) => c.id === item.conta_id)
  return (
    <section className="grid min-w-0 gap-1.5 overflow-hidden rounded-xl border p-3">
      <p className="text-xs font-medium text-muted-foreground">
        <BanknoteIcon className="mr-1 inline size-3.5" /> Dinheiro em espécie
      </p>
      {!entra(item) ? (
        <Button size="sm" variant="outline" className="h-auto max-w-full justify-self-start py-1.5 text-left whitespace-normal" disabled={ocupado} onClick={() => void carteiraMovimento("para-carteira")}>
          Virou dinheiro na carteira
        </Button>
      ) : (
        <Button size="sm" variant="outline" className="h-auto max-w-full justify-self-start py-1.5 text-left whitespace-normal" disabled={ocupado} onClick={() => void carteiraMovimento("da-carteira")}>
          Veio da carteira (depósito em {contaDoItem?.nome ?? "conta"})
        </Button>
      )}
      <p className="text-[11px] break-words text-muted-foreground">
        Vira transferência com a conta “Carteira (dinheiro)”{carteira ? "" : ", criada na primeira vez"}. Lance nela o que gastar em dinheiro.
      </p>
    </section>
  )
}
