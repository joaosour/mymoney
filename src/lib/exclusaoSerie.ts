// Excluir um lançamento de recorrência: o que cada escolha apaga (só este, este e os próximos, todos).
export type EscopoExclusao = "este" | "seguintes" | "todos"
export type DaSerie = { id: string; data: string; status: string; cartao_id: string | null }
export type OpcaoExclusao = {
  escopo: EscopoExclusao
  /** Quantos registros saem */
  n: number
  /** Destes, quantos já aconteceram (mexem no saldo ou em faturas que já passaram) */
  jaAconteceram: number
  /** Data do último que sai */
  ate: string
}

/** Só mostra escolhas que apagam coisas diferentes: no primeiro da série, "os próximos" é o mesmo que "todos" */
export function opcoesDeExclusao(item: { id: string; data: string }, serie: DaSerie[], hoje: string): OpcaoExclusao[] {
  const opcao = (escopo: EscopoExclusao, l: DaSerie[]): OpcaoExclusao => ({
    escopo,
    n: l.length,
    jaAconteceram: l.filter((t) => t.data <= hoje && (t.cartao_id || t.status === "pago")).length,
    ate: l.reduce((m, t) => (t.data > m ? t.data : m), item.data),
  })
  const este = serie.filter((t) => t.id === item.id)
  const seguintes = serie.filter((t) => t.id === item.id || t.data >= item.data)
  if (!este.length || serie.length < 2) return []
  return [
    opcao("este", este),
    ...(seguintes.length > 1 && seguintes.length < serie.length ? [opcao("seguintes", seguintes)] : []),
    opcao("todos", serie),
  ]
}
