import { describe, expect, it } from "vitest"

import type { AvisoBanco } from "@/lib/avisosBanco"
import { avisoDoOutroLado, linhasDaTransferencia, transferenciaQueJaExiste } from "@/lib/transferenciaAviso"

const d = { de: "nu", para: "mp", valor: 100, data: "2026-12-26" }
type L = Parameters<typeof transferenciaQueJaExiste>[0][number]
const linha = (id: string, lado: "saida" | "entrada", x: Partial<L> = {}): L => ({ id, natureza: `transferencia_${lado}`, status: "pago", conta_id: lado === "saida" ? "nu" : "mp", valor: 100, data: "2026-12-26", vinculo_id: null, ...x }) as L

describe("Pix entre as suas contas pelo aviso", () => {
  it("grava os dois lados ligados: a soma dos saldos não muda e nada vira gasto", () => {
    const l = linhasDaTransferencia({ ...d, hora: "10:22", nome: "Fulano", vinculo: "v" }, [{ id: "nu", entidade_padrao: "pessoal" }, { id: "mp", entidade_padrao: "empresa" }])
    expect(l).toMatchObject([
      { natureza: "transferencia_saida", conta_id: "nu", descricao: "Pix enviado Fulano", entidade: "pessoal", vinculo_id: "v", valor: 100 },
      { natureza: "transferencia_entrada", conta_id: "mp", descricao: "Pix recebido Fulano", entidade: "empresa", vinculo_id: "v", valor: 100 },
    ])
  })
  it("reconhece a que já está nas duas contas (ligada ou importada dos dois extratos)", () => {
    expect(transferenciaQueJaExiste([linha("s", "saida", { vinculo_id: "v" }), linha("e", "entrada", { vinculo_id: "v" })], d)).toEqual({ tipo: "feita", ids: ["s", "e"] })
    expect(transferenciaQueJaExiste([linha("s", "saida"), linha("e", "entrada")], d).tipo).toBe("feita")
  })
  it("só um lado importado: completa o outro", () => {
    expect(transferenciaQueJaExiste([linha("s", "saida")], d)).toEqual({ tipo: "metade", falta: "entrada", id: "s" })
    expect(transferenciaQueJaExiste([linha("e", "entrada")], d)).toEqual({ tipo: "metade", falta: "saida", id: "e" })
  })
  it("a prevista é confirmada, e não duplicada", () => {
    const p = { status: "pendente", vinculo_id: "v", data: "2026-12-28" } as Partial<L>
    expect(transferenciaQueJaExiste([linha("s", "saida", p), linha("e", "entrada", p)], d)).toEqual({ tipo: "prevista", ids: ["s", "e"], data: "2026-12-28" })
  })
  it("outra conta, outro valor, outro dia ou o outro sentido não confundem", () => {
    expect(transferenciaQueJaExiste([linha("s", "saida", { vinculo_id: "v" }), linha("x", "entrada", { vinculo_id: "v", conta_id: "inter" })], d).tipo).toBe("nova")
    expect(transferenciaQueJaExiste([linha("s", "saida", { valor: 101 }), linha("e", "entrada", { data: "2026-12-20" })], d).tipo).toBe("nova")
    expect(transferenciaQueJaExiste([linha("s", "saida"), linha("e", "entrada")], { ...d, de: "mp", para: "nu" }).tipo).toBe("nova")
  })
  it("junta o aviso do outro banco", () => {
    const a = (x: Partial<AvisoBanco>) => ({ id: "1", banco: "Nubank", recebido_em: "2026-12-26T13:00:00Z", situacao: "novo", valor: 100, entrada: false, meio: "pix", ...x }) as AvisoBanco
    const par = a({ id: "2", banco: "Mercado Pago", entrada: true, recebido_em: "2026-12-26T13:00:09Z" })
    expect(avisoDoOutroLado(a({}), [a({}), par])?.id).toBe("2")
    expect(avisoDoOutroLado(a({}), [{ ...par, valor: 90 }, { ...par, entrada: false }, { ...par, recebido_em: "2026-12-26T18:00:00Z" }])).toBeUndefined()
  })
})
