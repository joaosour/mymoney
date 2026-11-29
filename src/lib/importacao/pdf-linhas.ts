// Remonta as linhas de texto de um PDF a partir das posições dos pedaços de texto (pdf.js).
// Pedaços na mesma altura viram uma linha; espaços grandes entre eles separam "segmentos"
// (na prática, as colunas da tabela da fatura).

export type ItemTexto = { str: string; x: number; y: number; w: number; pagina: number }

export type LinhaPdf = {
  pagina: number
  y: number
  /** Colunas detectadas na linha */
  segmentos: string[]
  /** Linha inteira, com os segmentos separados por espaço */
  texto: string
}

export function montarLinhas(itens: ItemTexto[], { tolY = 2.5, espacoColuna = 6 } = {}): LinhaPdf[] {
  const linhas: LinhaPdf[] = []
  const porPagina = new Map<number, ItemTexto[]>()
  for (const it of itens) {
    if (!it.str.trim()) continue
    porPagina.set(it.pagina, [...(porPagina.get(it.pagina) ?? []), it])
  }

  for (const [pagina, lista] of [...porPagina.entries()].sort((a, b) => a[0] - b[0])) {
    // Agrupa por altura (y cresce de baixo para cima no PDF)
    const grupos: { y: number; itens: ItemTexto[] }[] = []
    for (const it of [...lista].sort((a, b) => b.y - a.y)) {
      const g = grupos.find((g) => Math.abs(g.y - it.y) <= tolY)
      if (g) g.itens.push(it)
      else grupos.push({ y: it.y, itens: [it] })
    }

    for (const g of grupos) {
      const ordenados = g.itens.sort((a, b) => a.x - b.x)
      const segmentos: string[] = []
      let atual = ""
      let fimAnterior = -Infinity
      for (const it of ordenados) {
        const distancia = it.x - fimAnterior
        if (atual && distancia > espacoColuna) {
          segmentos.push(atual.trim())
          atual = it.str
        } else {
          atual += (atual && distancia > 1 && !atual.endsWith(" ") ? " " : "") + it.str
        }
        fimAnterior = it.x + it.w
      }
      if (atual.trim()) segmentos.push(atual.trim())
      const limpos = segmentos.map((s) => s.replace(/\s+/g, " ")).filter(Boolean)
      if (limpos.length) linhas.push({ pagina, y: g.y, segmentos: limpos, texto: limpos.join(" ") })
    }
  }
  return linhas
}
