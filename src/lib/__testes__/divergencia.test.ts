import { describe, expect, it } from "vitest"

import { analisarDivergencia, DESCRICAO_AJUSTE } from "@/lib/extrato/divergencia"
import { juntarLeituras } from "@/lib/extrato/juntar"
import type { LeituraExtrato, MovimentoBruto, MovimentoImportado } from "@/lib/extrato/tipos"

const bruto = (data: string, descricao: string, valor: number, idExterno: string | null = null): MovimentoBruto => ({ origem: "l", data, descricao, valor, idExterno, saldoApos: null })
const mov = (chave: string, data: string, valor: number, extra: Partial<MovimentoImportado> = {}) =>
  ({ ...bruto(data, chave, valor), chave, titulo: chave, incluir: false, tipo: valor > 0 ? "receita" : "despesa", zeroAZero: null, ...extra }) as MovimentoImportado

const leitura = (arquivo: string, inicio: string, fim: string, movimentos: MovimentoBruto[], saldoInicial: number | null = null): LeituraExtrato => ({
  meta: { banco: "mercadopago", formato: "pdf", arquivo, titular: null, periodo: { inicio, fim }, saldoInicial, saldoFinal: null, totalEntradas: null, totalSaidas: null },
  movimentos,
  erros: [],
  totalCandidatas: movimentos.length,
})

describe("juntar extratos", () => {
  it("novembro + dezembro, sem repetir o dia que aparece nos dois", () => {
    const nov = leitura("nov.pdf", "2026-11-01", "2026-12-01", [bruto("2026-11-10", "A", 10), bruto("2026-12-01", "Rend", 0.45)], 100)
    const dez = leitura("dez.pdf", "2026-12-01", "2026-12-17", [bruto("2026-12-01", "Rend", 0.45), bruto("2026-12-05", "B", -5)], 110.45)
    const j = juntarLeituras([dez, nov])
    expect(j.movimentos.map((m) => m.descricao)).toEqual(["A", "Rend", "B"])
    expect(j.meta.periodo).toEqual({ inicio: "2026-11-01", fim: "2026-12-17" })
    expect(j.meta.saldoInicial).toBe(100)
    expect(j.meta.arquivo).toBe("nov.pdf + dez.pdf")
  })
  it("bancos diferentes: erro", () => {
    const a = leitura("a", "2026-11-01", "2026-11-30", [bruto("2026-11-02", "x", 1)])
    expect(() => juntarLeituras([a, { ...a, meta: { ...a.meta, banco: "nubank" } }])).toThrow()
  })
})

describe("onde está a diferença", () => {
  it("acha o dia e o valor que falta no app, ignorando o 0 a 0", () => {
    const movimentos = [
      mov("Venda", "2026-12-10", 850, { incluir: false }),
      mov("Pix entra", "2026-12-12", 300, { zeroAZero: { chave: "Pix sai", titulo: "Pix sai", data: "2026-12-14", valor: -300, dias: 2 } }),
      mov("Rendimento", "2026-12-13", 0.45),
      mov("Pix sai", "2026-12-14", -300, { zeroAZero: { chave: "Pix entra", titulo: "Pix entra", data: "2026-12-12", valor: 300, dias: 2 } }),
    ]
    const d = analisarDivergencia({
      movimentos,
      saldoInicioBanco: 1000,
      base: { valor: 1000, data: "2026-12-01" },
      app: [{ id: "v", data: "2026-12-10", valor: 850, descricao: "Venda iPhone" }],
    })!
    expect(d.final).toBe(0.45)
    expect(d.comecou).toBe("2026-12-13")
    const dia = d.dias.find((x) => x.data === "2026-12-13")!
    expect(dia.suspeitos).toEqual([expect.objectContaining({ lado: "extrato", valor: 0.45, titulo: "Rendimento" })])
    // O 0 a 0 não mexe na diferença
    expect(d.dias.find((x) => x.data === "2026-12-12")?.variacao ?? 0).toBe(0)
  })
  it("lançado com a data errada: aponta o outro dia", () => {
    const d = analisarDivergencia({
      movimentos: [mov("Rend", "2026-12-14", 1.87), mov("Rend 2", "2026-12-16", 1.9)],
      saldoInicioBanco: 50,
      base: { valor: 50, data: "2026-12-01" },
      app: [
        { id: "r", data: "2026-12-15", valor: 1.87, descricao: "Rendimentos" },
        { id: "r2", data: "2026-12-16", valor: 1.9, descricao: "Rendimentos" },
      ],
    })!
    expect(d.final).toBe(0)
    expect(d.dias[0].suspeitos[0]).toMatchObject({ lado: "extrato", outroDia: "2026-12-15" })
  })
  it("ajuste lançado no primeiro dia: a diferença inicial some", () => {
    const sem = analisarDivergencia({
      movimentos: [mov("Rend", "2026-12-01", 1)],
      saldoInicioBanco: 100.45,
      base: { valor: 100, data: "2026-12-01" },
      app: [{ id: "r", data: "2026-12-01", valor: 1, descricao: "Rendimentos" }],
    })!
    expect(sem.diferencaInicial).toBe(0.45)
    const com = analisarDivergencia({
      movimentos: [mov("Rend", "2026-12-01", 1)],
      saldoInicioBanco: 100.45,
      base: { valor: 100, data: "2026-12-01" },
      app: [
        { id: "r", data: "2026-12-01", valor: 1, descricao: "Rendimentos" },
        { id: "aj", data: "2026-12-01", valor: 0.45, descricao: DESCRICAO_AJUSTE },
      ],
    })!
    expect(com.diferencaInicial).toBe(0)
    expect(com.final).toBe(0)
    expect(com.dias[0].suspeitos).toEqual([])
  })
})
