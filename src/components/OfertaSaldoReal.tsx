// Depois de um lançamento, se a conta/fatura estava batendo com o banco, pergunta se quer
// somar o valor no saldo informado do banco (assim não precisa editar à mão toda vez).
import { useEffect, useRef } from "react"
import { toast } from "sonner"

import { useConfiguracoes } from "@/lib/api-extrato"
import { iguais, ouvirLancados, useConferencia, useSalvarSaldoReal } from "@/lib/conferencia"
import { formatarMoeda } from "@/lib/format"

/** Só liga quando já existe algum valor do banco informado. */
export function OfertaSaldoReal() {
  const config = useConfiguracoes()
  const r = config.data?.saldosReais
  if (!r || (Object.keys(r.contas).length === 0 && Object.keys(r.faturas).length === 0)) return null
  return <Oferta />
}

function Oferta() {
  const conferencia = useConferencia()
  const { gravar } = useSalvarSaldoReal()
  const atual = useRef({ conferencia, gravar })
  useEffect(() => {
    atual.current = { conferencia, gravar }
  })

  useEffect(
    () =>
      ouvirLancados((l) => {
        // Espera os números do app se atualizarem com o novo lançamento
        setTimeout(() => {
          const { conferencia: c, gravar: g } = atual.current
          const item =
            l.tipo === "conta"
              ? c.contas?.find((i) => i.conta.id === l.contaId)
              : c.faturas?.find((i) => i.fatura.cartao_id === l.cartaoId && i.fatura.competencia === l.competencia)
          if (!item?.real) return
          // Só pergunta se antes deste lançamento estava tudo certo (app = banco)
          if (!iguais(item.real.valor, item.app - l.delta)) return
          const nome = item.tipo === "conta" ? item.conta.nome : `fatura ${item.cartao?.nome ?? item.fatura.cartao_nome}`
          const novo = Math.round((item.real.valor + l.delta) * 100) / 100
          toast(`Somar no saldo do banco (${nome})?`, {
            description: `${l.descricao}: ${l.delta > 0 ? "+" : "−"}${formatarMoeda(Math.abs(l.delta))}. Fica ${formatarMoeda(novo)}, igual ao app.`,
            duration: 12000,
            action: {
              label: "Somar",
              onClick: () =>
                void g(item.tipo === "conta" ? "contas" : "faturas", item.tipo === "conta" ? item.conta.id : item.fatura.id, novo)
                  .then(() => toast.success("Saldo do banco atualizado"))
                  .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message })),
            },
          })
        }, 2500)
      }),
    [],
  )
  return null
}
