// Compara a fatura do banco (arquivo) com o que já está lançado no cartão. O arquivo é que manda:
// - o que está nos dois não entra de novo;
// - o que está no app em outra fatura, mas veio neste arquivo, pode ser trazido para esta;
// - o que está nesta fatura do app e não veio no arquivo é sinalizado, para passar para a seguinte.

import type { LinhaImportada } from "./tipos"

/** Registro do cartão que já está no app, para comparar com o arquivo */
export type ExistenteDoCartao = {
  id: string
  data: string
  valor: number
  descricao: string
  apelido: string | null
  estorno: boolean
  faturaId: string | null
  /** Mês da fatura em que ele está hoje */
  competencia: string | null
  /** Veio de um arquivo do banco (não foi lançado à mão) */
  importado: boolean
  parcela: { numero: number; total: number } | null
}

const centavos = (v: number) => Math.round(v * 100) / 100
const mesmoValor = (a: number, b: number) => Math.abs(a - b) < 0.005
const chaveDuplicata = (data: string, valor: number, descricao: string) => `${data}|${valor.toFixed(2)}|${descricao.trim().toLowerCase()}`

export const diasEntre = (a: string, b: string) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 86400000)

/**
 * - item igual (data, valor e descrição) na fatura de destino: duplicado, fica de fora;
 * - mesmo valor e mesma data com outro nome (lançado à mão): "já lançado", vem desmarcado se a
 *   configuração pedir; com 1 dia de diferença só avisa em letra pequena.
 * Cada registro do app serve a um item só (duas compras iguais no dia continuam duas).
 */
export function marcarDuplicadas(
  linhas: LinhaImportada[],
  existentes: ExistenteDoCartao[],
  faturaId: string | null,
  desmarcar: boolean,
): LinhaImportada[] {
  const usados = new Set<string>()
  const daFatura = existentes.filter((e) => faturaId && e.faturaId === faturaId)
  // De outra fatura, só o que foi lançado à mão: o que veio de um arquivo já foi cobrado pelo banco lá
  const deOutras = existentes.filter((e) => !(faturaId && e.faturaId === faturaId) && !e.importado)
  const out = linhas.map((l) => {
    if (l.tipo === "pagamento") return l
    const k = chaveDuplicata(l.data, l.valor, l.descricao)
    const e = daFatura.find((x) => !usados.has(x.id) && chaveDuplicata(x.data, x.valor, x.descricao) === k)
    if (!e) return l
    usados.add(e.id)
    return {
      ...l,
      duplicada: true,
      registroId: e.id,
      incluir: false,
      avisos: [...l.avisos, "Já existe um item igual nesta fatura (desmarcado para não duplicar)."],
    }
  })
  for (const dias of [0, 1]) {
    // Primeiro os desta fatura, depois os das outras: um item não pode "roubar" o par de outro
    for (const origem of [daFatura, deOutras]) {
      for (let i = 0; i < out.length; i++) {
        const l = out[i]
        if (l.duplicada || l.parecido || l.tipo === "pagamento") continue
        const e = origem.find(
          (x) =>
            !usados.has(x.id) &&
            x.estorno === (l.tipo !== "compra") &&
            mesmoValor(x.valor, l.valor) &&
            diasEntre(x.data, l.data) === dias &&
            // Fora desta fatura, parcela só casa com a mesma parcela (as outras têm o mesmo valor e data)
            (origem === daFatura || (x.parcela?.numero ?? null) === (l.parcela?.numero ?? null)),
        )
        if (!e) continue
        usados.add(e.id)
        const nome = e.apelido || e.descricao
        out[i] = {
          ...l,
          parecido: { id: e.id, descricao: nome, data: e.data, dias, outraFatura: origem === deOutras ? e.competencia : null },
          trazer: dias === 0 && origem === deOutras && !!e.competencia,
          ...(dias === 0
            ? {
                incluir: desmarcar ? false : l.incluir,
                avisos: [...l.avisos, `Parece já lançado: “${nome}”, mesmo valor e mesma data.${desmarcar ? " Desmarcado para não duplicar." : ""}`],
              }
            : {}),
        }
      }
    }
  }
  return out
}

export type SecaoDaRevisao = "importar" | "outra" | "lancados" | "pagamento"

/**
 * Em que parte da revisão o item aparece. Não depende de estar marcado: ligar ou desligar um item
 * não pode fazer ele pular de lugar.
 */
export function secaoDaLinha(l: LinhaImportada): SecaoDaRevisao {
  if (l.tipo === "pagamento") return "pagamento"
  if (l.parecido?.dias === 0 && l.parecido.outraFatura) return "outra"
  if (l.duplicada || l.parecido?.dias === 0 || l.mesma) return "lancados"
  return "importar"
}

/** Registro que está nesta fatura do app e não apareceu no arquivo do banco */
export type SobraDoApp = {
  registro: ExistenteDoCartao
  /** Item do arquivo com o mesmo valor em outra data: pode ser a mesma compra */
  talvez: LinhaImportada | null
  /** Feita depois da última compra do arquivo: sinal de que o banco vai cobrar na fatura seguinte */
  depoisDoArquivo: boolean
}

export function sobrasDoApp(linhas: LinhaImportada[], existentes: ExistenteDoCartao[], faturaId: string | null): SobraDoApp[] {
  if (!faturaId) return []
  // Achado no arquivo: igual, mesmo dia, ou outro dia com o item do arquivo deixado de fora ("é a mesma")
  const achados = new Set<string>()
  for (const l of linhas) {
    if (l.registroId) achados.add(l.registroId)
    if (l.parecido && (l.parecido.dias === 0 || !l.incluir)) achados.add(l.parecido.id)
  }
  const compras = linhas.filter((l) => l.tipo === "compra").map((l) => l.data).sort()
  const ultima = compras[compras.length - 1] ?? null
  const oferecidas = new Set<string>()
  return existentes
    .filter((e) => e.faturaId === faturaId && !achados.has(e.id))
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((registro) => {
      const livres = linhas.filter(
        (l) =>
          l.incluir &&
          !l.duplicada &&
          l.parecido?.dias !== 0 &&
          !oferecidas.has(l.chave) &&
          l.tipo !== "pagamento" &&
          (l.tipo !== "compra") === registro.estorno &&
          mesmoValor(l.valor, registro.valor),
      )
      const talvez =
        livres.find((l) => l.parecido?.id === registro.id) ??
        livres.sort((a, b) => diasEntre(a.data, registro.data) - diasEntre(b.data, registro.data))[0] ??
        null
      if (talvez) oferecidas.add(talvez.chave)
      return { registro, talvez, depoisDoArquivo: !!ultima && registro.data > ultima }
    })
}

/** Quanto a fatura do app vai somar depois de importar (para comparar com o total do banco) */
export function totalDepois(linhas: LinhaImportada[], existentes: ExistenteDoCartao[], faturaId: string | null, mover: string[]) {
  const saem = new Set(mover)
  const comSinal = (valor: number, credito: boolean) => (credito ? -valor : valor)
  let total = 0
  for (const e of existentes) if (faturaId && e.faturaId === faturaId && !saem.has(e.id)) total += comSinal(e.valor, e.estorno)
  for (const l of linhas) {
    if (l.tipo === "pagamento") continue
    if (l.incluir || vaiTrazer(l)) total += comSinal(l.valor, l.tipo !== "compra")
  }
  return centavos(total)
}

/** O item não entra de novo: o registro que já existe em outra fatura é que vem para esta */
export const vaiTrazer = (l: LinhaImportada) => !l.incluir && !!l.trazer && !!l.parecido?.outraFatura
