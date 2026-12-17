import { describe, expect, it } from "vitest"

import { analisarExtrato, type Existente } from "@/lib/extrato/analise"
import type { LeituraExtrato, MovimentoBruto } from "@/lib/extrato/tipos"

const mov = (data: string, descricao: string, valor: number): MovimentoBruto => ({ origem: "teste", data, descricao, valor, idExterno: null, saldoApos: null })

function analisar(movimentos: MovimentoBruto[], existentes: Existente[] = [], diasZeroAZero?: number | null) {
  const leitura: LeituraExtrato = {
    meta: { banco: "nubank", formato: "csv", arquivo: "x.csv", titular: null, periodo: null, saldoInicial: null, saldoFinal: null, totalEntradas: null, totalSaidas: null },
    movimentos,
    erros: [],
    totalCandidatas: movimentos.length,
  }
  return analisarExtrato(leitura, {
    conta: { id: "c1", banco: "nubank" },
    contas: [{ id: "c1", banco: "nubank" }],
    cartoes: [],
    titular: null,
    dataInicio: "2026-01-01",
    existentes,
    diasZeroAZero,
  }).movimentos
}

describe("entrou e saiu (0 a 0)", () => {
  it("mesmo dia: os dois desmarcados, apontando um para o outro", () => {
    const [a, b, c] = analisar([mov("2026-12-10", "Pix recebido Fulano", 850), mov("2026-12-10", "Pix enviado Beltrano", -850), mov("2026-12-10", "Padaria", -12)])
    expect(a.incluir).toBe(false)
    expect(b.incluir).toBe(false)
    expect(a.zeroAZero?.chave).toBe(b.chave)
    expect(b.zeroAZero?.chave).toBe(a.chave)
    expect(c.incluir).toBe(true)
  })

  it("dias depois, dentro do limite", () => {
    const [a, b] = analisar([mov("2026-12-01", "Pix recebido", 1200), mov("2026-12-06", "Pix enviado", -1200)])
    expect(a.zeroAZero?.dias).toBe(5)
    expect(b.incluir).toBe(false)
  })

  it("fora do limite: continua marcado", () => {
    const [a, b] = analisar([mov("2026-12-01", "Pix recebido", 1200), mov("2026-12-06", "Pix enviado", -1200)], [], 3)
    expect(a.incluir).toBe(true)
    expect(b.zeroAZero).toBeNull()
  })

  it("cada movimento num par só, o mais próximo primeiro", () => {
    const [a, b, c] = analisar([mov("2026-12-01", "Entrada", 500), mov("2026-12-05", "Saída longe", -500), mov("2026-12-02", "Saída perto", -500)])
    expect(a.zeroAZero?.chave).toBe(c.chave)
    expect(b.incluir).toBe(true)
  })

  it("já lançado no app: não vira 0 a 0", () => {
    const existentes: Existente[] = [{ id: "e1", data: "2026-12-10", valor: 850, descricao: "Venda iPhone", id_externo: null, status: "pago", natureza: "receita" }]
    const [a, b] = analisar([mov("2026-12-10", "Pix recebido Fulano", 850), mov("2026-12-10", "Pix enviado Beltrano", -850)], existentes)
    expect(a.zeroAZero).toBeNull()
    expect(b.zeroAZero).toBeNull()
    expect(b.incluir).toBe(true)
  })

  it("desligado (null): não procura", () => {
    const [a] = analisar([mov("2026-12-10", "Pix recebido", 850), mov("2026-12-10", "Pix enviado", -850)], [], null)
    expect(a.incluir).toBe(true)
  })
})
