// Depois de um lançamento, se a conta/fatura estava batendo com o banco, soma o valor no saldo
// informado do banco (assim não precisa editar à mão toda vez). Configurações → "Somar
// lançamentos no saldo do banco": Automático (padrão: soma e mostra Desfazer), Perguntar ou Nunca.
// Só chegam aqui lançamentos concluídos com data até hoje (quem avisa já filtra).
import { useEffect, useRef } from "react"
import { toast } from "sonner"

import { useConfiguracoes } from "@/lib/api-extrato"
import { iguais, ouvirLancados, useConferencia, useSalvarSaldoReal } from "@/lib/conferencia"
import { guardarSomado, lerSomados, ouvirDesconfirmados } from "@/lib/lancados"
import { formatarMoeda } from "@/lib/format"

/** Só liga quando já existe algum valor do banco informado. */
export function OfertaSaldoReal() {
  const config = useConfiguracoes()
  const r = config.data?.saldosReais
  if (config.data?.somarBanco === "nunca") return null
  if (!r || (Object.keys(r.contas).length === 0 && Object.keys(r.faturas).length === 0)) return null
  return <Oferta />
}

function Oferta() {
  const conferencia = useConferencia()
  const { gravar } = useSalvarSaldoReal()
  // Tempo do aviso (Configurações → Preferências)
  const cfg = useConfiguracoes().data
  const segundos = cfg?.tempoSomar ?? 12
  const auto = (cfg?.somarBanco ?? "automatico") === "automatico"
  const atual = useRef({ conferencia, gravar, segundos, auto })
  useEffect(() => {
    atual.current = { conferencia, gravar, segundos, auto }
  })

  // Voltou de confirmado para previsto e tinha sido somado no banco: oferece subtrair
  useEffect(
    () =>
      ouvirDesconfirmados((d) => {
        const memo = lerSomados()[d.transacaoId]
        if (!memo) return
        setTimeout(() => {
          const { conferencia: c, gravar: g, segundos: seg, auto: a } = atual.current
          const item = memo.grupo === "contas" ? c.contas?.find((i) => i.conta.id === memo.id) : c.faturas?.find((i) => i.fatura.id === memo.id)
          if (!item?.real) return
          const novo = Math.round((item.real.valor - memo.delta) * 100) / 100
          const nome = item.tipo === "conta" ? item.conta.nome : `fatura ${item.cartao?.nome ?? item.fatura.cartao_nome}`
          if (a) {
            const antes = item.real.valor
            void g(memo.grupo, memo.id, novo)
              .then(() => {
                guardarSomado(d.transacaoId, null)
                toast(`Tirado do saldo do banco (${nome})`, {
                  description: `${d.descricao} voltou para previsto: ${memo.delta > 0 ? "−" : "+"}${formatarMoeda(Math.abs(memo.delta))}. Fica ${formatarMoeda(novo)}.`,
                  duration: seg * 1000,
                  action: {
                    label: "Desfazer",
                    onClick: () => void atual.current.gravar(memo.grupo, memo.id, antes).then(() => guardarSomado(d.transacaoId, memo)),
                  },
                })
              })
              .catch((e: Error) => toast.error("Não foi possível atualizar o saldo do banco", { description: e.message }))
            return
          }
          toast(`Subtrair do saldo do banco (${nome})?`, {
            description: `${d.descricao} voltou para previsto. Tirar ${memo.delta > 0 ? "+" : "−"}${formatarMoeda(Math.abs(memo.delta))} que tinha sido somado. Fica ${formatarMoeda(novo)}.`,
            duration: seg * 1000,
            action: {
              label: "Subtrair",
              onClick: () =>
                void g(memo.grupo, memo.id, novo)
                  .then(() => {
                    guardarSomado(d.transacaoId, null)
                    toast.success("Saldo do banco atualizado")
                  })
                  .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message })),
            },
          })
        }, 1500)
      }),
    [],
  )

  useEffect(
    () =>
      ouvirLancados((l) => {
        // Espera os números do app se atualizarem com o novo lançamento
        setTimeout(() => {
          const { conferencia: c, gravar: g, segundos: seg, auto: a } = atual.current
          const item =
            l.tipo === "conta"
              ? c.contas?.find((i) => i.conta.id === l.contaId)
              : c.faturas?.find((i) => i.fatura.cartao_id === l.cartaoId && i.fatura.competencia === l.competencia)
          if (!item?.real) return
          // Só pergunta se antes deste lançamento estava tudo certo (app = banco)
          if (!iguais(item.real.valor, item.app - l.delta)) return
          const nome = item.tipo === "conta" ? item.conta.nome : `fatura ${item.cartao?.nome ?? item.fatura.cartao_nome}`
          const novo = Math.round((item.real.valor + l.delta) * 100) / 100
          const grupo = item.tipo === "conta" ? ("contas" as const) : ("faturas" as const)
          const id = item.tipo === "conta" ? item.conta.id : item.fatura.id
          if (a) {
            const antes = item.real.valor
            void g(grupo, id, novo)
              .then(() => {
                if (l.transacaoId) guardarSomado(l.transacaoId, { grupo, id, delta: l.delta })
                toast(`${l.delta > 0 ? "Somado no" : "Tirado do"} saldo do banco (${nome})`, {
                  description: `${l.descricao}: ${l.delta > 0 ? "+" : "−"}${formatarMoeda(Math.abs(l.delta))}. Fica ${formatarMoeda(novo)}, igual ao app.`,
                  duration: seg * 1000,
                  action: {
                    label: "Desfazer",
                    onClick: () =>
                      void atual.current.gravar(grupo, id, antes).then(() => {
                        if (l.transacaoId) guardarSomado(l.transacaoId, null)
                      }),
                  },
                })
              })
              .catch((e: Error) => toast.error("Não foi possível atualizar o saldo do banco", { description: e.message }))
            return
          }
          toast(`${l.delta > 0 ? "Somar no" : "Tirar do"} saldo do banco (${nome})?`, {
            description: `${l.descricao}: ${l.delta > 0 ? "+" : "−"}${formatarMoeda(Math.abs(l.delta))}. Fica ${formatarMoeda(novo)}, igual ao app.`,
            duration: seg * 1000,
            action: {
              label: l.delta > 0 ? "Somar" : "Tirar",
              onClick: () =>
                void g(item.tipo === "conta" ? "contas" : "faturas", item.tipo === "conta" ? item.conta.id : item.fatura.id, novo)
                  .then(() => {
                    // Lembra o que foi somado por este registro: se ele voltar para previsto, dá para subtrair
                    if (l.transacaoId)
                      guardarSomado(l.transacaoId, {
                        grupo: item.tipo === "conta" ? "contas" : "faturas",
                        id: item.tipo === "conta" ? item.conta.id : item.fatura.id,
                        delta: l.delta,
                      })
                    toast.success("Saldo do banco atualizado")
                  })
                  .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message })),
            },
          })
        }, 2500)
      }),
    [],
  )
  return null
}
