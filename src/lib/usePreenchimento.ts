// O preenchimento inteligente da adição rápida (lib/preenchimentoRapido) para os formulários completos.
import { useMemo } from "react"

import { useLancamentosFeitos } from "@/components/PerguntaCategoria"
import { useCartoes } from "@/lib/api"
import { useCategoriasTodas } from "@/lib/api-config"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO } from "@/lib/datas"
import { preencher, ultimasSalvas, type CampoAutomatico, type Preenchimento } from "@/lib/preenchimentoRapido"

type Form = Parameters<typeof preencher>[0]["form"]

export function usePreenchimento(modo: "conta" | "cartao", form: Form, escolhidos: readonly CampoAutomatico[], contaInicial: string | null = null): Preenchimento {
  const feitos = useLancamentosFeitos()
  const categorias = useCategoriasTodas()
  const contas = useContas()
  const cartoes = useCartoes()
  const { descricao, tipo, categoria_id, conta_id, cartao_id, entidade } = form
  return useMemo(
    () =>
      preencher({
        form: { descricao, tipo, categoria_id, conta_id, cartao_id, entidade },
        escolhidos,
        modo,
        historico: feitos.data ?? [],
        categorias: categorias.data ?? [],
        contas: contas.data ?? [],
        cartoes: cartoes.data ?? [],
        contaInicial,
        ultimas: ultimasSalvas(),
        hoje: hojeISO(),
      }),
    [descricao, tipo, categoria_id, conta_id, cartao_id, entidade, escolhidos, modo, feitos.data, categorias.data, contas.data, cartoes.data, contaInicial],
  )
}
