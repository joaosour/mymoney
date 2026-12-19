// Da frase (lib/frase) para a adição rápida. Só fica "escolhido" o que a frase disse; o resto
// continua se preenchendo pelo histórico, como quando você digita campo por campo.
import { chaveNome } from "@/lib/categorias"
import type { ItemDaFrase } from "@/lib/frase"
import type { CampoAutomatico, LancamentoFeito, UltimasOpcoes } from "@/lib/preenchimentoRapido"
import type { Entidade } from "@/lib/tipos"

type Modo = "conta" | "cartao"

export type CamposDaFrase = {
  descricao: string
  tipo: "despesa" | "receita"
  valor: number | null
  data: string
  hora: string
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade | null
  parcelas: number
  escolhidos: CampoAutomatico[]
}

export function paraFormulario(
  item: ItemDaFrase,
  { modoAtual, data, historico, ultimas, hoje }: { modoAtual: Modo; /** A do formulário, para quando a frase não diz */ data: string; historico: LancamentoFeito[]; ultimas: UltimasOpcoes; hoje: string },
): { modo: Modo; campos: CamposDaFrase } {
  const q = chaveNome(item.descricao)
  const disseBanco = item.contas.length + item.cartoes.length > 0
  const serve = (t: LancamentoFeito) =>
    !t.troca && t.data <= hoje && (!disseBanco || (!!t.conta_id && item.contas.includes(t.conta_id)) || (!!t.cartao_id && item.cartoes.includes(t.cartao_id)))
  const ultimoIgual = q.length >= 2 ? historico.find((t) => serve(t) && chaveNome(t.texto) === q) : undefined

  // Conta ou cartão: o que a frase disse; sem isso, onde foi o último com este nome
  const doUltimo: Modo | null = ultimoIgual ? (ultimoIgual.cartao_id ? "cartao" : "conta") : null
  const modo = item.modo ?? (item.tipo === "receita" ? "conta" : (doUltimo ?? modoAtual))

  /** "PicPay" com duas contas: a do último igual, a usada por último ou a primeira */
  const qual = (ids: string[], campo: "conta_id" | "cartao_id") => {
    if (ids.length < 2) return ids[0] ?? null
    const usada = [ultimoIgual?.[campo], ultimas[campo], historico.find((t) => !t.troca && t.data <= hoje && !!t[campo] && ids.includes(t[campo]!))?.[campo]]
    return usada.find((id): id is string => !!id && ids.includes(id)) ?? ids[0]
  }
  const conta_id = qual(item.contas, "conta_id")
  const cartao_id = qual(item.cartoes, "cartao_id")
  const escolhidos: CampoAutomatico[] = []
  if (item.tipo) escolhidos.push("tipo")
  if (conta_id) escolhidos.push("conta_id")
  if (cartao_id) escolhidos.push("cartao_id")
  if (item.entidade) escolhidos.push("entidade")
  return {
    modo,
    campos: {
      descricao: item.descricao,
      tipo: item.tipo ?? "despesa",
      valor: item.valor,
      data: item.data ?? data,
      hora: item.hora,
      conta_id,
      cartao_id,
      entidade: item.entidade,
      parcelas: modo === "cartao" ? item.parcelas : 1,
      escolhidos,
    },
  }
}
