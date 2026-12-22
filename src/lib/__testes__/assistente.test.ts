import { beforeEach, describe, expect, it, vi } from "vitest"

import { POST } from "../../../api/assistente"
import { calcular, consultar, instrucoes, type Base } from "@/lib/assistente/consultas"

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
  custos: null, metas: [{ id: 1, data: "2026-12-01", meta: 2000 }], pedidos: [], pagamentos: [], interessados: [],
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
      { nome: "Empresa (sem categoria)", total: "R$ 300,00", qtd: 1 },
      { nome: "Alimentação", total: "R$ 130,00", qtd: 3 },
      { nome: "Sem categoria", total: "R$ 40,00", qtd: 1 },
    ])
    // Sem filtrar, o previsto (aluguel, conta velha) não entra como se já tivesse sido gasto
    expect(c("lancamentos", { ...mes, agrupar_por: "categoria" }).grupos).toContainEqual({ nome: "Sem categoria", ja_aconteceu: "R$ 40,00", previsto: "R$ 870,00", qtd: 3 })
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
    expect(c("brick_resultado").total).toMatchObject({ aparelhos_vendidos: 1, lucro: "R$ 850,00", meta_ja_batida: "não", lucro_que_falta_para_a_meta: "R$ 1.150,00", aparelhos_que_faltam_vender_para_a_meta: "cerca de 2, pelo lucro médio atual", falta_em_porcentagem_da_meta: "57,5%", lucro_em_porcentagem_da_meta: "42,5%" })
    expect(c("brick_aparelhos")).toMatchObject({ quantidade: 1, soma_lucro_previsto: "R$ 500,00", aparelhos: [{ dias_em_estoque: 47 }] })
  })
  it("fatura diz de qual banco sai e se vai ter dinheiro", () => {
    const f = { id: "f", cartao_id: "c", cartao_nome: "Nubank Visa", data_fechamento: "2026-12-16", data_vencimento: "2026-12-23", status: "fechada", total_fatura: 500, total_pago: 0 }
    const ver = (x: object) => JSON.parse(consultar({ ...base, faturas: [f], ...x } as unknown as Base, "faturas", "{}")).faturas[0]
    // −399 − 70 − 800 + 3000 − 500
    expect(ver({})).toMatchObject({ sai_do_banco: "Nubank", saldo_desse_banco_depois_de_pagar: "R$ 1.231,00", tem_dinheiro_nesse_banco: "sim" })
    expect(ver({ transacoes: base.transacoes.filter((x) => x.id !== "Salário") })).toMatchObject({ saldo_desse_banco_depois_de_pagar: "-R$ 1.769,00", tem_dinheiro_nesse_banco: "não" })
  })
  it("fornecedor: o que falta chegar e o que volta de devolução são contados separados", () => {
    const item = (id: number, x = {}) => ({ id, modelo: "iPhone 14", giga: "128GB", cor: "Preto", custo_bruto: 2000, custo_final: 2000, produto_id: null, devolvido_em: null, devolucao_tipo: null, troca_prevista: null, ...x })
    const ped = (id: number, status: string, entrega: string, itens: object[]) => ({ id, status, fornecedor_nome: "Loja", data_pedido: "2026-12-01", data_entrega_prevista: entrega, data_entrega_real: null, itens })
    const b = {
      ...base,
      pedidos: [
        ped(1, "em_transito", "2026-12-22", [item(1), item(2)]),
        ped(2, "pendente", "2026-12-15", [item(3)]),
        ped(3, "recebido", "2026-12-02", [item(4, { devolvido_em: "2026-12-10", devolucao_tipo: "troca", troca_prevista: "2026-12-21" }), item(5, { devolvido_em: "2026-12-10", devolucao_tipo: "reembolso" })]),
      ],
      pagamentos: [{ pedido_id: 3, tipo: "devolucao", valor: 500 }],
      interessados: [{ nome: "Duda", modelo: "iPhone 14", giga: "128GB", cor: null, bateria: null, valor: null, data: "2026-12-16", status: "ativo" }],
    } as unknown as Base
    const ver = (a: object) => JSON.parse(consultar(b, "brick_pedidos_e_interessados", JSON.stringify(a)))
    expect(ver({ assunto: "pedidos" })).toMatchObject({ pedidos_encontrados: 2, aparelhos_a_receber: 3, pedidos: [{ numero: 2, atrasado: true }, { numero: 1, aparelhos_a_receber: 2 }] })
    expect(ver({ assunto: "pedidos", de: "2026-12-21", ate: "2026-12-27" }).aparelhos_a_receber).toBe(2)
    expect(ver({ assunto: "devolvidos_ao_fornecedor" })).toMatchObject({ aparelhos_de_troca_que_vao_chegar: { quantidade: 1, itens: [{ previsao: "2026-12-21" }] }, reembolsos_em_dinheiro_que_vao_voltar: { quantidade: 1, total: "R$ 1.500,00" } })
    const quem = (busca: string) => ver({ assunto: "interessados", busca }).quantidade
    expect([quem("iPhone 14 128 GB Roxo"), quem("iPhone 14 Pro 128GB"), quem("iPhone 15 128GB"), quem("duda")]).toEqual([1, 0, 0, 1])
  })
  it("'mercado' não traz o que saiu do banco Mercado Pago; o banco tem filtro próprio", () => {
    const b = { ...base, contas: [...base.contas, { id: "mp", nome: "Mercado Pago", entidade_padrao: "empresa" }], transacoes: [...base.transacoes, t("Peças", "2026-12-03", 5000, { conta_id: "mp" })] } as unknown as Base
    const ver = (a: object) => JSON.parse(consultar(b, "lancamentos", JSON.stringify({ ...mes, ...a })))
    expect(ver({ busca: "mercado" }).total).toBe("R$ 50,00")
    expect(ver({ banco: "mercado pago" }).total).toBe("R$ 5.000,00")
    // Sem nada com esse nome, vale o banco
    expect(ver({ busca: "mercado pago" }).total).toBe("R$ 5.000,00")
  })
  it("por mês: média só dos meses completos e diferença pronta", () => {
    const b = { ...base, transacoes: [t("a", "2026-10-05", 100), t("a", "2026-11-05", 300), t("a", "2026-12-05", 50), t("a", "2026-12-28", 900, { status: "pendente" })] } as unknown as Base
    const r = JSON.parse(consultar(b, "lancamentos", JSON.stringify({ busca: "a", agrupar_por: "mes" })))
    expect(r.media_por_mes).toEqual({ valor: "R$ 200,00", meses_completos: "2026-10 a 2026-11 (2)" })
    expect(r.grupos[1]).toMatchObject({ ja_aconteceu: "R$ 300,00", diferenca_do_mes_anterior: "R$ 200,00 (200%)" })
    expect(r.grupos[2]).toMatchObject({ ja_aconteceu: "R$ 50,00", previsto: "R$ 900,00", mes_ainda_nao_acabou: true })
  })
  it("fatura: lista as compras dela e, no ano errado, diz quais existem", () => {
    const b = { ...base, faturas: [{ id: "f2", cartao_id: "c", cartao_nome: "Visa", data_fechamento: "2027-01-16", data_vencimento: "2027-01-23", status: "aberta", total_fatura: 70, total_pago: 0 }], transacoes: [t("Uber", "2026-12-20", 30, { fatura_id: "f2" }), t("iFood", "2026-12-21", 40, { fatura_id: "f2" }), t("Outra", "2026-12-21", 99)] } as unknown as Base
    const ver = (a: object) => JSON.parse(consultar(b, "faturas", JSON.stringify(a)))
    expect(ver({ mes: "2027-01", mostrar_compras: true }).faturas[0].compras).toMatchObject([{ nome: "iFood" }, { nome: "Uber" }])
    expect(ver({ mes: "2026-01" }).aviso).toMatch(/2027-01/)
  })
  it("a IA recebe ontem, esta semana (segunda a domingo) e mês passado prontos", () => {
    const i = instrucoes(base, "2026-12-18")
    for (const x of ["ontem 2026-12-17", "esta semana 2026-12-14 a 2026-12-20", "mês passado 2026-11-01 a 2026-11-30"]) expect(i).toContain(x)
    expect(instrucoes(base, "2026-12-20")).toContain("esta semana 2026-12-14 a 2026-12-20")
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
    it("print do extrato: volta os itens; resposta quebrada vai para o outro modelo; sem login não lê", async () => {
      const item = { dia: "Hoje", hora: "10:00", nome: "Loja", meio: "Pix", valor: "R$ 5,00", entrada: false }
      const conteudo = (t: string) => json({ choices: [{ message: { content: t } }] })
      servidor.mockImplementation(async (u, i) => (u.includes("banco") ? json([]) : conteudo(String(i.body).includes("gemma") ? '{"itens":[{"dia' : JSON.stringify({ itens: [item] }))))
      expect(await (await pedir(new Blob(["foto"]), "image/jpeg")).json()).toEqual({ itens: [item] })
      expect(modelos()).toHaveLength(2)
      expect(String(servidor.mock.calls.at(-1)![1].body)).toContain(`data:image/jpeg;base64,${Buffer.from("foto").toString("base64")}`)
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({}, 429)))
      expect((await pedir(new Blob(["foto"]), "image/jpeg")).status).toBe(429)
      expect((await pedir(new Blob(["foto"]), "image/jpeg", null)).status).toBe(401)
    })
    it("áudio vai em base64 e volta o texto", async () => {
      servidor.mockImplementation(async (u) => (u.includes("banco") ? json([]) : json({ result: { text: "quanto gastei?" }, success: true })))
      expect(await (await pedir(new Blob(["som"]), "audio/mp4")).json()).toEqual({ texto: "quanto gastei?" })
      expect(JSON.parse(String(servidor.mock.calls.at(-1)![1].body))).toMatchObject({ audio: Buffer.from("som").toString("base64"), language: "pt" })
    })
  })
})
