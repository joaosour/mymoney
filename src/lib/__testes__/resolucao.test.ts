import { describe, expect, it } from "vitest"

import { camposNaoResolvido, camposResolvido, ordenarCandidatos, resolucaoDe } from "@/lib/resolucao"

const base = { id: "a", entidade: "empresa" as const, troca: false, emprestimo_id: null, uso_pessoal: null, uso_pessoal_correcao_id: null }

describe("resolução de empréstimo / troca", () => {
  it("registro comum não está resolvido", () => {
    expect(resolucaoDe(base)).toBeNull()
  })

  it("uso pessoal permitido marcado como já resolvido sai do lucro real e dos gastos", () => {
    const campos = camposResolvido({ ...base, uso_pessoal: "permitido" }, null)
    expect(campos).toEqual({ troca: true, uso_pessoal_correcao_id: null, uso_pessoal: "corrigido" })
    expect(resolucaoDe({ ...base, ...campos })).toEqual({ tipo: "sem-lancamento" })
  })

  it("registro pessoal fora do Brick não ganha uso pessoal", () => {
    expect(camposResolvido({ entidade: "pessoal", uso_pessoal: null }, "v")).toEqual({ troca: true, uso_pessoal_correcao_id: "v" })
    expect(resolucaoDe({ ...base, entidade: "pessoal", troca: true, uso_pessoal_correcao_id: "v" })).toEqual({ tipo: "com-lancamento", volta_id: "v" })
  })

  it("correção antiga (transferência do Brick) conta como resolvida com lançamento", () => {
    expect(resolucaoDe({ ...base, uso_pessoal: "corrigido", uso_pessoal_correcao_id: "t" })).toEqual({ tipo: "com-lancamento", volta_id: "t" })
  })

  it("registro no Acerto de contas não é tratado como resolvido", () => {
    expect(resolucaoDe({ ...base, troca: true, emprestimo_id: "e" })).toBeNull()
  })

  it("desfazer volta o uso pessoal para a repor e conta nos gastos", () => {
    expect(camposNaoResolvido({ entidade: "empresa", uso_pessoal: "corrigido" })).toEqual({ troca: false, uso_pessoal_correcao_id: null, uso_pessoal: "pendente" })
    expect(camposNaoResolvido({ entidade: "pessoal", uso_pessoal: null })).toEqual({ troca: false, uso_pessoal_correcao_id: null })
  })

  it("candidatos à volta: mesmo valor primeiro, depois a data mais perto", () => {
    const lista = [
      { id: "1", valor: 900, data: "2026-11-03" },
      { id: "2", valor: 1500, data: "2026-11-20" },
      { id: "3", valor: 1500, data: "2026-11-04" },
      { id: "4", valor: 1490, data: "2026-11-02" },
    ]
    expect(ordenarCandidatos(lista, 1500, "2026-11-02").map((c) => c.id)).toEqual(["3", "2", "4", "1"])
  })
})
