// Pix entre as suas contas que chegou por aviso do banco: vira uma transferência (sai de uma conta e
// entra na outra), que aparece no extrato das duas e não conta como gasto nem receita.
import { quandoFoi, type AvisoBanco } from "@/lib/avisosBanco"
import { comHora } from "@/lib/hora"
import type { Conta, Transacao } from "@/lib/tipos"

type Linha = Pick<Transacao, "id" | "natureza" | "status" | "conta_id" | "valor" | "data"> & { vinculo_id?: string | null }
export type Dados = { de: string; para: string; valor: number; data: string }

export type JaExiste =
  /** Nada parecido: grava os dois lados */
  | { tipo: "nova" }
  /** Os dois lados já estão no extrato */
  | { tipo: "feita"; ids: string[] }
  /** Só um lado está (ex.: importado do extrato de um banco): falta o outro */
  | { tipo: "metade"; falta: "saida" | "entrada"; id: string }
  /** Há uma prevista igual em Pendências: ela é confirmada, em vez de criar outra */
  | { tipo: "prevista"; ids: string[]; data: string }

const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5

/** O que já há no app desta mesma transferência */
export function transferenciaQueJaExiste(linhas: Linha[], d: Dados): JaExiste {
  const lado = (natureza: string, conta: string, status: string, folga: number) =>
    linhas
      .filter((t) => t.natureza === natureza && t.conta_id === conta && t.status === status && Math.abs(t.valor - d.valor) < 0.005 && dias(t.data, d.data) <= folga)
      .sort((a, b) => dias(a.data, d.data) - dias(b.data, d.data))
  const par = (status: string, folga: number, soltas: boolean) => {
    const entradas = lado("transferencia_entrada", d.para, status, folga)
    for (const s of lado("transferencia_saida", d.de, status, folga)) {
      const e = entradas.find((x) => (s.vinculo_id ? x.vinculo_id === s.vinculo_id : soltas && !x.vinculo_id))
      if (e) return [s, e]
    }
    return null
  }
  const feita = par("pago", 1, true)
  if (feita) return { tipo: "feita", ids: feita.map((t) => t.id) }
  const saida = lado("transferencia_saida", d.de, "pago", 1).find((t) => !t.vinculo_id)
  if (saida) return { tipo: "metade", falta: "entrada", id: saida.id }
  const entrada = lado("transferencia_entrada", d.para, "pago", 1).find((t) => !t.vinculo_id)
  if (entrada) return { tipo: "metade", falta: "saida", id: entrada.id }
  const prevista = par("pendente", 7, false)
  if (prevista) return { tipo: "prevista", ids: prevista.map((t) => t.id), data: prevista[0].data }
  return { tipo: "nova" }
}

/** As linhas a gravar. A descrição de cada lado é a do extrato do banco, para a importação reconhecer depois */
export function linhasDaTransferencia(d: Dados & { hora: string | null; nome: string | null; vinculo: string }, contas: Pick<Conta, "id" | "entidade_padrao">[], so?: "saida" | "entrada") {
  const linha = (lado: "saida" | "entrada") => {
    const conta = lado === "saida" ? d.de : d.para
    return comHora(
      {
        natureza: `transferencia_${lado}`,
        descricao: `Pix ${lado === "saida" ? "enviado" : "recebido"}${d.nome ? ` ${d.nome}` : ""}`,
        valor: d.valor,
        data: d.data,
        status: "pago",
        conta_id: conta,
        entidade: contas.find((c) => c.id === conta)?.entidade_padrao ?? "pessoal",
        etiquetas: [],
        vinculo_id: d.vinculo,
      },
      d.hora,
    )
  }
  return so ? [linha(so)] : [linha("saida"), linha("entrada")]
}

/** O aviso do outro banco sobre o mesmo Pix: sentido contrário, mesmo valor, quase na mesma hora */
export function avisoDoOutroLado(a: AvisoBanco, novos: AvisoBanco[]) {
  const t = Date.parse(a.recebido_em)
  return novos
    .filter((x) => x.id !== a.id && x.situacao === "novo" && x.meio === "pix" && !!x.entrada !== !!a.entrada && x.valor === a.valor && x.banco !== a.banco && Math.abs(Date.parse(x.recebido_em) - t) <= 3_600_000)
    .sort((x, y) => Math.abs(Date.parse(x.recebido_em) - t) - Math.abs(Date.parse(y.recebido_em) - t))[0]
}

export const dadosDoAviso = (a: AvisoBanco) => ({ valor: a.valor ?? 0, ...quandoFoi(a.recebido_em) })

// ---------- Abrir a tela de qualquer lugar ----------
let aberto: AvisoBanco | null = null
const ouvintes = new Set<() => void>()
export function abrirTransferencia(a: AvisoBanco | null) {
  aberto = a
  ouvintes.forEach((f) => f())
}
export const lerTransferencia = () => aberto
export function ouvirTransferencia(f: () => void) {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}
