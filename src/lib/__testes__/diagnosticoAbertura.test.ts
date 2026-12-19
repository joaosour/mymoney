import { describe, expect, it } from "vitest"

import { etapasDe, motivoDe, nomeDaBusca, telaDe } from "@/lib/diagnosticoAbertura"

describe("diagnóstico de abertura", () => {
  it("divide o tempo em etapas que somam o total", () => {
    const e = etapasDe({ html: 200, codigo: 900, desenho: 950, tela: 1100, dados: 1500 })
    expect(e).toEqual({ pagina: 200, arquivos: 700, preparar: 50, desenhar: 150, dados: 400 })
    expect(motivoDe(e, [], false)).toBe("arquivos do app: 700 ms")
  })
  it("quando são os dados, diz a busca mais lenta", () => {
    const e = etapasDe({ html: 50, codigo: 100, desenho: 110, tela: 200, dados: 2200 })
    const buscas = [{ nome: "contas", inicio: 0, ms: 300 }, { nome: "transacoes", inicio: 0, ms: 1900 }]
    expect(motivoDe(e, buscas, false)).toBe("dados do servidor: 2000 ms (mais lenta: transacoes, 1900 ms)")
  })
  it("não guarda filtros nem identificadores", () => {
    expect(nomeDaBusca("https://x.supabase.co/rest/v1/transacoes?descricao=ilike.*joao*")).toBe("transacoes")
    expect(nomeDaBusca("https://x.co/assets/a.js")).toBeNull()
    expect(telaDe("/faturas/abc-123?nome=x")).toBe("/faturas")
    expect(telaDe("/")).toBe("/")
  })
})
