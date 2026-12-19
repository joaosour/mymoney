// O preenchimento da adição rápida com o que já está carregado: lê a frase ("mercado 45 ontem") e
// completa o resto pelo histórico. O Assistente usa o mesmo, para mostrar o que o formulário vai abrir.
import { useCallback, useMemo } from "react"

import { useLancamentosFeitos } from "@/components/PerguntaCategoria"
import { contaSalva } from "@/components/SeletorConta"
import { useCartoes } from "@/lib/api"
import { useCategoriasTodas } from "@/lib/api-config"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO } from "@/lib/datas"
import type { ModoRapido } from "@/lib/filaRapida"
import { entenderFrase, type ItemDaFrase } from "@/lib/frase"
import { paraFormulario, type CamposDaFrase } from "@/lib/fraseNoFormulario"
import { CAMPOS_AUTOMATICOS, preencher, type CampoAutomatico, type UltimasOpcoes } from "@/lib/preenchimentoRapido"

type Campos = Pick<CamposDaFrase, "descricao" | "tipo" | "conta_id" | "cartao_id" | "entidade"> & { categoria_id?: string | null; escolhidos?: CampoAutomatico[] }

export function useFrase(ativo: boolean, ultimas: UltimasOpcoes) {
  const contas = useContas()
  const cartoes = useCartoes()
  const categorias = useCategoriasTodas()
  const feitos = useLancamentosFeitos(ativo)

  const contaInicial = useMemo(() => {
    const salva = contaSalva()
    const lista = contas.data ?? []
    return (lista.find((c) => c.id === salva) ?? lista.find((c) => c.entidade_padrao === "pessoal") ?? lista[0])?.id ?? null
  }, [contas.data])
  const nomes = useMemo(() => (feitos.data ?? []).map((t) => t.texto), [feitos.data])

  /** `hoje`: o dia em que a frase foi dita */
  const ler = useCallback(
    (texto: string, hoje = hojeISO()) => entenderFrase(texto, { hoje, nomes, contas: contas.data ?? [], cartoes: cartoes.data ?? [] }),
    [nomes, contas.data, cartoes.data],
  )
  /** Conta ou cartão, e o que a frase disse em cada campo. `modoAtual` e `data`: para quando ela não diz */
  const daFrase = useCallback(
    (item: ItemDaFrase, modoAtual: ModoRapido, data: string) => paraFormulario(item, { modoAtual, data, historico: feitos.data ?? [], ultimas, hoje: hojeISO() }),
    [feitos.data, ultimas],
  )
  /** Sem a lista de escolhidos (rascunho antigo), tudo foi escolhido */
  const completar = useCallback(
    (modo: ModoRapido, form: Campos) =>
      preencher({
        form: { ...form, categoria_id: form.categoria_id ?? null },
        escolhidos: form.escolhidos ?? CAMPOS_AUTOMATICOS,
        modo,
        historico: feitos.data ?? [],
        categorias: categorias.data ?? [],
        contas: contas.data ?? [],
        cartoes: cartoes.data ?? [],
        contaInicial,
        ultimas,
        hoje: hojeISO(),
      }),
    [feitos.data, categorias.data, contas.data, cartoes.data, contaInicial, ultimas],
  )
  const carregando = contas.isPending || cartoes.isPending || categorias.isPending || feitos.isPending
  return { contas, cartoes, categorias, carregando, ler, daFrase, completar }
}
