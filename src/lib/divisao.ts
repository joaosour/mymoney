// "Dividir com outras pessoas": uma despesa paga inteira por mim, mas parte dela é de outras pessoas
// (ex.: a conta do restaurante). O saldo do banco continua com o valor inteiro; nas análises (gastos,
// categorias, orçamento, média de gastos) conta só a minha parte.
// A parte de cada pessoa vira um empréstimo no Acerto de contas (emprestimos.divisao_transacao_id);
// o Pix que ela manda é ligado a ele como devolução e sai das receitas (troca).
import { supabase } from "@/lib/supabase"
import { atualizarQuitacao, criarEmprestimo, marcarForaDosGastos, registrarDevolucao, vincularRegistros, type Emprestimo } from "@/lib/emprestimos"
import { temColunaTroca } from "@/lib/hora"
import { nomeDe, type Transacao } from "@/lib/tipos"

const r2 = (v: number) => Math.round(v * 100) / 100

type ComParte = { valor: number | string; natureza: string; parte_outros?: number | string | null }

/** Quanto da despesa é de outras pessoas (0 quando não foi dividida) */
export function parteDosOutros(t: Pick<ComParte, "parte_outros">) {
  const v = Number(t.parte_outros ?? 0)
  return Number.isFinite(v) && v > 0 ? r2(v) : 0
}

/** O que é meu do registro: na despesa dividida, o valor menos a parte dos outros (nunca negativo) */
export function minhaParte(t: ComParte) {
  const valor = Number(t.valor)
  if (t.natureza !== "despesa") return valor
  return r2(Math.max(0, valor - parteDosOutros(t)))
}

/** Gasto nas análises: despesa (só a minha parte) positiva, estorno negativo; o resto não é gasto */
export function gastoDe(t: ComParte) {
  if (t.natureza === "despesa") return minhaParte(t)
  if (t.natureza === "estorno") return -Number(t.valor)
  return 0
}

/** O que a pessoa já mandou, escolhido junto com a divisão: o Pix que já está no extrato, ou lançar agora */
export type RecebimentoDivisao =
  | { tipo: "ligar"; itens: { id: string; nome: string; valor: number; data: string }[] }
  | { tipo: "lancar"; valor: number; data: string; contaId: string }

export type ParteDivisao = {
  /** Empréstimo que já existe (editando a divisão) */
  emprestimoId?: string
  nome: string
  valor: number
  /** Já pagou: ligado/lançado ao salvar */
  recebimento?: RecebimentoDivisao | null
}

/** Quanto a pessoa já mandou, pelo que foi escolhido */
export const valorRecebido = (r: RecebimentoDivisao | null | undefined) =>
  !r ? 0 : r.tipo === "ligar" ? r2(r.itens.reduce((a, t) => a + t.valor, 0)) : r2(r.valor)

/**
 * Divide igualmente entre `pessoas` (contando comigo): devolve a parte de cada uma das outras.
 * Os centavos que sobram ficam na minha parte (ex.: R$ 100 em 3 → 33,33 e 33,33; a minha, 33,34).
 */
export function partesIguais(total: number, pessoas: number): number[] {
  if (!(pessoas >= 2) || !(total > 0)) return []
  const cada = Math.floor((total / pessoas) * 100 + 1e-6) / 100
  return Array.from({ length: pessoas - 1 }, () => cada)
}

/** Minha parte depois de tirar a das outras pessoas */
export const sobraParaMim = (total: number, partes: Pick<ParteDivisao, "valor">[]) => r2(total - partes.reduce((a, p) => a + (p.valor || 0), 0))

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const soLetras = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, " ").trim()
/** Palavras que o banco põe no Pix e não são o nome de ninguém */
const PALAVRAS_DO_PIX = new Set(
  "pix recebido recebida recebidos transferencia transf ted doc credito entrada pelo pela via conta pagamento rec ag cc cpf cnpj instantaneo instantanea".split(" "),
)
const CONECTORES = new Set(["de", "da", "do", "das", "dos", "e"])
const capitalizar = (p: string) => (CONECTORES.has(semAcento(p)) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())

/**
 * O nome da pessoa no texto de um Pix recebido. Ex.: "Food Park João Pedro" (na despesa "Food Park")
 * vira "João Pedro"; "Transferência recebida pelo Pix - JOAO PEDRO S - •••.123-•• - BANCO" vira "Joao Pedro".
 * Um nome já usado no Acerto que aparece no texto ganha (fica escrito como antes).
 */
export function nomeNoRecebimento(texto: string, descricaoDespesa = "", conhecidos: string[] = []): string {
  const t = ` ${soLetras(texto)} `
  const conhecido = conhecidos
    .filter((n) => soLetras(n).length >= 3 && t.includes(` ${soLetras(n)} `))
    .sort((a, b) => b.length - a.length)[0]
  if (conhecido) return conhecido.trim()

  const daDespesa = new Set(soLetras(descricaoDespesa).split(" ").filter(Boolean))
  for (const trecho of texto.split(/\s+[-–—|]\s+|\s*[|•·]\s*/)) {
    let palavras = trecho
      .split(/\s+/)
      .filter((p) => {
        const k = soLetras(p)
        return k && !/\d/.test(p) && !PALAVRAS_DO_PIX.has(k) && !daDespesa.has(k)
      })
    // Conectores e iniciais soltas nas pontas ("de", "S")
    while (palavras.length && (CONECTORES.has(soLetras(palavras[0])) || soLetras(palavras[0]).length < 2)) palavras = palavras.slice(1)
    while (palavras.length && (CONECTORES.has(soLetras(palavras.at(-1)!)) || soLetras(palavras.at(-1)!).length < 2)) palavras = palavras.slice(0, -1)
    if (!palavras.length) continue
    const limpas = palavras.slice(0, 4).map((p) => p.replace(/[^\p{L}'-]/gu, ""))
    const mudarCaixa = limpas.every((p) => p === p.toUpperCase()) || limpas.every((p) => p === p.toLowerCase())
    return (mudarCaixa ? limpas.map(capitalizar) : limpas).join(" ")
  }
  return ""
}

/** O que impede salvar a divisão (ou null se está tudo certo) */
export function problemaDaDivisao(total: number, partes: Pick<ParteDivisao, "nome" | "valor">[]): string | null {
  if (!partes.length) return "Adicione pelo menos uma pessoa"
  if (partes.some((p) => !p.nome.trim())) return "Diga o nome de cada pessoa"
  if (partes.some((p) => !(p.valor > 0))) return "Diga quanto é de cada pessoa"
  const nomes = partes.map((p) => p.nome.trim().toLocaleLowerCase("pt-BR"))
  if (new Set(nomes).size !== nomes.length) return "Tem uma pessoa repetida"
  if (sobraParaMim(total, partes) < 0) return "A parte das pessoas passa do valor da compra"
  return null
}

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new Error(r.error.message)
  return r
}

/** Partes de uma despesa (empréstimos ligados a ela), da lista do Acerto de contas */
export function partesDe<T extends Pick<Emprestimo, "divisao_transacao_id">>(emprestimos: T[] | undefined, transacaoId: string): T[] {
  return (emprestimos ?? []).filter((e) => e.divisao_transacao_id === transacaoId)
}

/**
 * Grava a divisão: cria, muda e tira as partes (empréstimos) e guarda na despesa quanto é dos outros.
 * `credor`: quem recebe de volta (a conta que pagou, ou a que paga a fatura do cartão).
 * Tirar uma pessoa que já mandou Pix: o Pix fica, só deixa de estar ligado e volta a ser receita.
 */
export async function salvarDivisao(
  t: Pick<Transacao, "id" | "descricao" | "apelido" | "data" | "valor">,
  partes: ParteDivisao[],
  anteriores: Pick<Emprestimo, "id">[],
  credor: { id: string | null; nome: string },
) {
  const ficam = new Set(partes.map((p) => p.emprestimoId).filter(Boolean))
  for (const e of anteriores.filter((e) => !ficam.has(e.id))) {
    // Volta prevista (ainda não confirmada) sai junto; Pix já recebido fica, desligado
    checar(await db().from("transacoes").delete().eq("emprestimo_id", e.id).eq("emprestimo_papel", "devolucao").eq("status", "pendente"))
    checar(await db().from("transacoes").update({ emprestimo_id: null, emprestimo_papel: null, ...(temColunaTroca() ? { troca: false } : {}) }).eq("emprestimo_id", e.id))
    checar(await db().from("emprestimos").delete().eq("id", e.id))
  }
  const nome = nomeDe(t)
  for (const p of partes) {
    const campos = { descricao: `${p.nome.trim()}: parte de ${nome}`, devedor: p.nome.trim(), valor: r2(p.valor) }
    let emp: Emprestimo
    if (p.emprestimoId) {
      checar(await db().from("emprestimos").update(campos).eq("id", p.emprestimoId))
      await atualizarQuitacao(p.emprestimoId)
      emp = { id: p.emprestimoId, ...campos, divisao_transacao_id: t.id } as Emprestimo
    } else {
      emp = await criarEmprestimo({
        ...campos,
        credor: credor.nome,
        credor_conta_id: credor.id,
        devedor_conta_id: null,
        data: t.data,
        status: "pendente",
        divisao_transacao_id: t.id,
      })
    }
    // A pessoa já pagou: liga o Pix do extrato, ou lança a entrada agora
    const r = p.recebimento
    if (r?.tipo === "ligar") await ligarRecebimento(emp, r.itens.map((x) => x.id))
    else if (r?.tipo === "lancar") await lancarRecebimento(emp, r)
  }
  const parte = r2(partes.reduce((a, p) => a + p.valor, 0))
  checar(await db().from("transacoes").update({ parte_outros: parte }).eq("id", t.id))
  return parte
}

/** O Pix que a pessoa mandou (já lançado): liga à parte dela e tira das receitas */
export async function ligarRecebimento(emp: Pick<Emprestimo, "id">, ids: string[]) {
  if (!ids.length) return
  await vincularRegistros(emp.id, ids, "devolucao")
  await marcarForaDosGastos(ids, true)
  await atualizarQuitacao(emp.id)
}

/** O Pix ainda não está no app: lança a entrada na conta, ligada à parte da pessoa (fora das receitas) */
export async function lancarRecebimento(emp: Emprestimo, { valor, data, contaId }: { valor: number; data: string; contaId: string }) {
  return registrarDevolucao({ ...emp, divisao_transacao_id: emp.divisao_transacao_id ?? "divisao" }, { valor, data, deContaId: null, paraContaId: contaId, forma: "Pix" })
}
