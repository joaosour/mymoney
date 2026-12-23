// Importação (extrato, print e fatura): a categoria já vem preenchida com a mesma sugestão que o
// seletor de categoria mostra em primeiro lugar.
import { useCallback, useMemo } from "react"

import { useHistoricoCategorias } from "@/components/PerguntaCategoria"
import { useCategoriasTodas } from "@/lib/api-config"
import { sugerirCategorias, type CategoriaBase, type RegistroHistorico } from "@/lib/sugestaoCategoria"

type Tipo = "receita" | "despesa"
type Linha = { categoriaNome: string | null; categoriaId?: string | null; categoriaSugerida?: boolean }

/**
 * Preenche as linhas que ainda não têm categoria definida. O que você já usou para a mesma descrição
 * vale mais que a regra pelo nome; um palpite só entra onde a regra não achou nada (ou achou uma
 * categoria que não existe no app). Escolhida ou tirada na revisão (id ou null) não muda.
 */
export function criarPreenchedor(historico: RegistroHistorico[], categorias: CategoriaBase[]) {
  const lembradas = new Map<string, ReturnType<typeof sugerirCategorias>[number] | null>()
  const doTipo = { receita: categorias.filter((c) => c.tipo === "receita"), despesa: categorias.filter((c) => c.tipo === "despesa") }
  function sugestao(descricao: string, tipo: Tipo) {
    const k = `${tipo}|${descricao}`
    if (!lembradas.has(k)) lembradas.set(k, sugerirCategorias(descricao, historico, doTipo[tipo], { limite: 1, tipo })[0] ?? null)
    return lembradas.get(k)!
  }
  return <T extends Linha>(linhas: T[], alvo: (l: T) => { tipo: Tipo; descricao: string } | null): T[] =>
    linhas.map((l) => {
      const a = l.categoriaId === undefined ? alvo(l) : null
      if (!a) return l
      const regraServe = !!l.categoriaNome && doTipo[a.tipo].some((c) => c.ativa && c.nome === l.categoriaNome)
      const s = sugestao(a.descricao, a.tipo)
      if (s && (s.vezes > 0 || !regraServe))
        return { ...l, categoriaId: s.id, categoriaNome: doTipo[a.tipo].find((c) => c.id === s.id)!.nome, categoriaSugerida: s.vezes === 0 }
      // Regra com um nome que não existe no app: sem categoria de verdade, a revisão precisa avisar
      return regraServe || !l.categoriaNome ? l : { ...l, categoriaNome: null }
    })
}

/** Enquanto o histórico e as categorias carregam, as linhas passam como vieram */
export function useCategoriasDaImportacao() {
  const historico = useHistoricoCategorias().data
  const categorias = useCategoriasTodas().data
  const preencher = useMemo(() => (historico && categorias ? criarPreenchedor(historico, categorias) : null), [historico, categorias])
  return useCallback(
    <T extends Linha>(linhas: T[], alvo: (l: T) => { tipo: Tipo; descricao: string } | null): T[] => (preencher ? preencher(linhas, alvo) : linhas),
    [preencher],
  )
}
