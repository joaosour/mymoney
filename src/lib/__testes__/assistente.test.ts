import { beforeEach, describe, expect, it, vi } from "vitest"

import { POST } from "../../../api/assistente"
import { calcular, consultar, type Base } from "@/lib/assistente/consultas"

vi.stubEnv("VITE_SUPABASE_URL", "https://banco.test")
vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publica")

const t = (id: string, data: string, valor: number, x: Record<string, unknown> = {}) => ({
  id, data, valor, descricao: id, apelido: null, natureza: "despesa", status: "pago", entidade: "pessoal", etiquetas: [],
  conta_id: "nu", cartao_id: null, categoria_id: null, categoria: null, data_processamento: null, parcela_total: null, ...x,
})
const mercado = { categoria_id: "feira", categoria: { id: "feira", nome: "Feira" } }
const aparelho = (id: number, x: Record<string, unknown>) => ({ id, produto: `iPhone ${id}`, status: "vendido", dtcompra: "2026-11-01", custo: 2000, custo_adicional: 0, custo_total: 2000, preco_venda_final: 3000, lucro: 1000, data_venda: "2026-12-10T12:00:00", adicionais: [], ...x })
const base = {
  hoje: "2026-12-18",
  inicio: "2026-10-01",
  contas: [{ id: "nu", nome: "Nubank", banco: "nubank", entidade_padrao: "pessoal", saldo_inicial: 1000, data_saldo_inicial: "2026-12-01" }],
  cartoes: [{ id: "c", nome: "Nubank Visa", conta_pagamento_id: "nu" }],
  categorias: [{ id: "ali", nome: "Alimentação", categoria_pai_id: null }, { id: "feira", nome: "Feira", categoria_pai_id: "ali" }],
  transacoes: [
    t("Feira livre", "2026-12-05", 100, mercado),
    t("Mercado", "2026-12-06", 50, { ...mercado, conta_id: null, cartao_id: "c" }),
    t("Devolução", "2026-12-07", 20, { ...mercado, natureza: "estorno", conta_id: null, cartao_id: "c" }),
    t("Troca com amigo", "2026-12-08", 999, { troca: true }),
    t("Aluguel", "2026-12-22", 800, { status: "pendente" }),
    t("Salário", "2026-12-20", 3000, { status: "pendente", natureza: "receita" }),
    t("Conta velha", "2026-12-10", 70, { status: "pendente" }),
    t("Peça", "2026-12-09", 300, { entidade: "empresa" }),
    t("Compra antiga", "2026-11-28", 40, { conta_id: null, cartao_id: "c", data_processamento: "2026-12-02" }),
  ],
  faturas: [],
  aPagar: [{ id: "f", cartao_id: "c", cartao_nome: "Nubank Visa", data_vencimento: "2026-12-23", restante: 500, total_fatura: 500, total_pago: 0 }],
  produtos: [aparelho(1, {}), aparelho(2, { status: "disponivel", data_venda: null, preco_venda: 2500, lucro: null })],
  avulsas: [], prejuizos: [{ id: 1, produto_id: 1, pedido_id: null, tipo: "outro", valor: 150, data: "2026-12-11", motivo: "x" }],
  custos: null, metas: [{ id: 1, data: "2026-12-01", meta: 2000 }], pedidos: [], interessados: [],
} as unknown as Base
const c = (nome: string, a: Record<string, unknown> = {}) => JSON.parse(consultar(base, nome, JSON.stringify(a)))
const mes = { de: "2026-12-01", ate: "2026-12-31" }

describe("consultas do Assistente", () => {
  it("gastos: estorno abate, troca fica fora, previsto vem separado e o cartão vale pelo processamento", () => {
    expect(c("lancamentos", mes)).toMatchObject({ quantidade: 7, soma_com_o_previsto: "R$ 1.340,00", ja_aconteceu: "R$ 470,00", previsto: "R$ 870,00", parte_da_empresa_no_que_ja_aconteceu: "R$ 300,00" })
    expect(c("lancamentos", mes).total).toBeUndefined()
    expect(c("lancamentos", { ...mes, uso: "empresa" }).total).toBe("R$ 300,00")
  })
  it("busca pela categoria mãe, com ou sem acento, e agrupa", () => {
    expect(c("lancamentos", { ...mes, busca: "alimentacao" }).total).toBe("R$ 130,00")
    expect(c("lancamentos", { ...mes, situacao: "pago", agrupar_por: "categoria" }).grupos).toEqual([
      { nome: "Sem categoria", total: "R$ 340,00", qtd: 2 },
      { nome: "Alimentação", total: "R$ 130,00", qtd: 3 },
    ])
  })
  it("contas previstas: junta a fatura e avisa o que está atrasado", () => {
    expect(c("contas_previstas")).toMatchObject({ a_pagar: { total: "R$ 1.300,00", quantidade: 2 }, a_receber: { total: "R$ 3.000,00" }, atrasadas_de_antes: { a_pagar: "R$ 70,00" } })
  })
  it("saldo de hoje só conta o que aconteceu; o projetado inclui previstos e fatura", () => {
    // 1000 − 100 − 999 − 300; depois − 70 − 800 + 3000 − 500
    // Sem data, já traz o projetado do fim do mês
    expect(c("saldos")).toEqual(c("saldos", { data: "2026-12-31" }))
    expect(c("saldos", { data: "2026-12-18" })).not.toHaveProperty("total_projetado_2026-12-31")
    expect(c("saldos", { data: "2026-12-31" })).toMatchObject({ total: "-R$ 399,00", "total_projetado_2026-12-31": "R$ 1.231,00" })
  })
  it("Brick: lucro do mês já sem o prejuízo e quanto falta para a meta", () => {
    expect(c("brick_resultado").total).toMatchObject({ aparelhos_vendidos: 1, lucro: "R$ 850,00", falta_para_a_meta: "R$ 1.150,00", falta_em_porcentagem_da_meta: "57,5%", lucro_em_porcentagem_da_meta: "42,5%" })
    expect(c("brick_aparelhos")).toMatchObject({ quantidade: 1, soma_lucro: "R$ 500,00", aparelhos: [{ dias_em_estoque: 47 }] })
  })
  it("pedido errado da IA volta como texto, sem derrubar a conversa", () => {
    expect(c("apagar_tudo").erro).toMatch(/desconhecida/)
    expect(c("toString").erro).toMatch(/desconhecida/)
    expect(c("lancamentos", { de: "dezembro" }).erro).toMatch(/AAAA/)
    expect(JSON.parse(consultar(base, "saldos", "{quebrado")).erro).toBeTruthy()
  })
  it("calculadora: precedência e parênteses; não executa código", () => {
    expect(calcular("(1200.50-900)/900*100")).toBe(33.3889)
    expect(calcular("2+3*-4")).toBe(-10)
    for (const e of ["alert(1)", "1/0", "(1+2", "1 2 +", ""]) expect(() => calcular(e)).toThrow()
  })
})

describe("função da IA no servidor", () => {
  const servidor = vi.fn<(u: string, i: RequestInit) => Promise<Response>>()
  const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s })
  const pedir = (corpo: BodyInit, tipo = "application/json", auth: string | null = "Bearer a.b.c") =>
    POST(new Request("https://app.test/api/assistente", { method: "POST", body: corpo, headers: { "Content-Type": tipo, ...(auth ? { Authorization: auth } : {}) } }))
  const pergunta = JSON.stringify({ mensagens: [{ role: "user", content: "oi" }], ferramentas: [{}] })
  beforeEach(() => {
    vi.stubGlobal("fetch", (u: string, i: RequestInit) => servidor(String(u), i))
    vi.stubEnv("GROQ_API_KEY", "segredo")
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "")
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "")
    servidor.mockReset()
  })
  const auth = (i: RequestInit) => new Headers(i.headers).get("Authorization")
  const modelos = () => servidor.mock.calls.filter(([u]) => u.includes("chat")).map(([, i]) => JSON.parse(String(i.body)).model)

  it("sem login, ou com login recusado pelo banco, não chega na IA", async () => {
    expect((await pedir(pergunta, undefined, null)).status).toBe(401)
    expect(servidor).not.toHaveBeenCalled()
    servidor.mockResolvedValue(json({}, 401))
    expect((await pedir(pergunta)).status).toBe(401)
    expect(servidor.mock.calls.every(([u]) => u.startsWith("https://banco.test"))).toBe(true)
  })
  it("sem a chave explica o que falta", async () => {
    vi.stubEnv("GROQ_API_KEY", "")
    servidor.mockResolvedValue(json([]))
    const r = await pedir(pergunta)
    expect(r.status).toBe(503)
    expect((await r.json()).erro).toMatch(/CLOUDFLARE_API_TOKEN/)
  })
  it("acabou a cota de um modelo: usa o seguinte; de todos: avisa", async () => {
    servidor.mockImplementation(async (u, i) => (u.includes("banco") ? json([]) : String(i.body).includes("120b") ? json({}, 429) : json({ choices: [{ message: { content: "olá" } }] })))
    expect(await (await pedir(pergunta)).json()).toEqual({ mensagem: { content: "olá" } })
    expect(modelos()).toEqual(["openai/gpt-oss-120b", "qwen/qwen3.8-27b"])
    servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({}, 429)))
    const r = await pedir(pergunta)
    expect([r.status, (await r.json()).erro]).toEqual([429, expect.stringMatching(/limite gratuito/)])
  })
  it("áudio do iPhone (mp4) vai com o nome que a IA aceita e volta o texto", async () => {
    servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({ text: " quanto gastei? " })))
    expect(await (await pedir(new Blob(["som"]), "audio/mp4")).json()).toEqual({ texto: " quanto gastei? " })
    const form = servidor.mock.calls.at(-1)![1].body as FormData
    expect((form.get("file") as File).name).toBe("audio.m4a")
    expect(form.get("language")).toBe("pt")
  })

  describe("Cloudflare", () => {
    beforeEach(() => {
      vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "conta")
      vi.stubEnv("CLOUDFLARE_API_TOKEN", " ficha ")
    })
    it("responde por ela primeiro; chave recusada não é tentada de novo e cai na Groq", async () => {
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({ choices: [{ message: { content: "olá" } }] })))
      expect((await pedir(pergunta)).status).toBe(200)
      expect(modelos()).toEqual(["@cf/openai/gpt-oss-120b"])
      expect(auth(servidor.mock.calls.at(-1)![1])).toBe("Bearer ficha")
      servidor.mockClear()
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : u.includes("cloudflare") ? json({}, 403) : json({ choices: [{ message: { content: "oi" } }] })))
      expect(await (await pedir(pergunta)).json()).toEqual({ mensagem: { content: "oi" } })
      expect(modelos()).toEqual(["@cf/openai/gpt-oss-120b", "openai/gpt-oss-120b"])
    })
    it("só ela, com a chave errada: diz qual conferir", async () => {
      vi.stubEnv("GROQ_API_KEY", "")
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({}, 401)))
      const r = await pedir(pergunta)
      expect([r.status, (await r.json()).erro]).toEqual([500, expect.stringMatching(/Cloudflare/)])
    })
    it("Account ID errado ou trocado: diz o que corrigir, sem mostrar o valor; aspas e nome colados são tolerados", async () => {
      vi.stubEnv("GROQ_API_KEY", "")
      const id = "0123456789abcdef".repeat(2)
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({ errors: [{ code: 7003, message: "Could not route" }] }, 404)))
      const erro = async (conta: string, token = "ficha") => {
        vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", conta)
        vi.stubEnv("CLOUDFLARE_API_TOKEN", token)
        servidor.mockClear()
        return (await (await pedir(pergunta)).json()).erro as string
      }
      expect(await erro("abc123")).toMatch(/ACCOUNT_ID.*tem 6 caracteres/)
      expect(servidor.mock.calls.filter(([u]) => u.includes("cloudflare"))).toHaveLength(1)
      expect(await erro("ficha", id)).toMatch(/trocado/)
      const r = await erro(` "CLOUDFLARE_ACCOUNT_ID=${id}"\n`)
      expect(r).toMatch(/não reconhece/)
      expect(r).not.toContain(id)
      expect(servidor.mock.calls.at(-1)![0]).toContain(`/accounts/${id}/ai`)
    })
    it("outra falha mostra o código", async () => {
      vi.stubEnv("GROQ_API_KEY", "")
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({ errors: [{ code: 5004 }] }, 400)))
      expect((await (await pedir(pergunta)).json()).erro).toMatch(/Cloudflare: erro 400, código 5004/)
    })
    it("áudio vai em base64 e volta o texto", async () => {
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({ result: { text: "quanto gastei?" }, success: true })))
      expect(await (await pedir(new Blob(["som"]), "audio/mp4")).json()).toEqual({ texto: "quanto gastei?" })
      expect(JSON.parse(String(servidor.mock.calls.at(-1)![1].body))).toMatchObject({ audio: Buffer.from("som").toString("base64"), language: "pt" })
    })
  })
})
