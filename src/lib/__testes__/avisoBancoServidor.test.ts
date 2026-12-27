import { afterEach, describe, expect, it, vi } from "vitest"

import { ehCarteira, lerAvisoDoBanco, lerCarteira, POST, valorDe } from "../../../api/aviso-banco"

const ler = (titulo: string, texto: string) => {
  const r = lerAvisoDoBanco(titulo, texto)
  return "aviso" in r ? r.aviso : r.motivo
}

describe("Leitura do aviso do banco (textos inventados)", () => {
  it.each([
    ["Pix enviado", "Você enviou um Pix de R$ 40,00 para Fulano de Teste.", { valor: 40, nome: "Fulano de Teste", entrada: false, meio: "pix", final: null }],
    ["Pix enviado", "Pix enviado de R$40 para Fulano", { valor: 40, nome: "Fulano", entrada: false, meio: "pix", final: null }],
    ["Transferência realizada", "Você fez uma transferência de R$ 1.250,50 para FULANA DA SILVA TESTE", { valor: 1250.5, nome: "Fulana da Silva Teste", entrada: false, meio: "pix", final: null }],
    ["Transferência recebida", "Você recebeu uma transferência de R$ 40,00 de Beltrano Teste.", { valor: 40, nome: "Beltrano Teste", entrada: true, meio: "pix", final: null }],
    ["Transferência recebida", "Você recebeu uma transferência de Loja Teste, CNPJ: 12.3**.***/****-** no valor: R$ 1.045,90", { valor: 1045.9, nome: "Loja Teste", entrada: true, meio: "pix", final: null }],
    ["Você recebeu um Pix!", "Beltrano Teste te enviou R$ 25,00", { valor: 25, nome: "Beltrano Teste", entrada: true, meio: "pix", final: null }],
    ["Pix recebido", "Você recebeu um Pix de R$ 1,00", { valor: 1, nome: null, entrada: true, meio: "pix", final: null }],
    ["Compra no débito aprovada", "Compra de R$ 12,30 APROVADA em MERCADO TESTE para o cartão com final 1234.", { valor: 12.3, nome: "Mercado Teste", entrada: false, meio: "debito", final: "1234" }],
    ["Compra no crédito aprovada", "Compra de R$ 99,90 APROVADA em Loja*Teste para o cartão com final 1234", { valor: 99.9, nome: "Loja*Teste", entrada: false, meio: "credito", final: "1234" }],
    ["Banco Teste", "COMPRA APROVADA NO CARTAO FINAL 9876 EM 26/12/2026 10:22. VALOR DE R$ 50,00 POSTO TESTE", { valor: 50, nome: "Posto Teste", entrada: false, meio: "compra", final: "9876" }],
    ["Compra aprovada", "R$ 50,00 em PADARIA TESTE no cartão final 9876 às 10:22", { valor: 50, nome: "Padaria Teste", entrada: false, meio: "compra", final: "9876" }],
    ["Compra aprovada", "Compra aprovada de R$ 15,00 em Loja Teste, cartão final 9876. Limite disponível R$ 900,00", { valor: 15, nome: "Loja Teste", entrada: false, meio: "compra", final: "9876" }],
    ["Pagamento com NuPay aprovado", "R$ 22,50 no débito com NuPay APROVADO em 77Loja.", { valor: 22.5, nome: "77Loja", entrada: false, meio: "debito", final: null }],
    ["Pagamento realizado", "Você pagou R$ 80,00 para Companhia Teste.", { valor: 80, nome: "Companhia Teste", entrada: false, meio: "outro", final: null }],
  ])("%s: %s", (titulo, texto, esperado) => expect(ler(titulo, texto)).toEqual(esperado))

  it.each([
    ["Compra negada", "Compra de R$ 10,00 em Loja Teste não autorizada"],
    ["Pix agendado", "Seu Pix de R$ 10,00 para Fulano foi agendado"],
    ["Empréstimo", "Você tem até R$ 5.000,00 disponível para você"],
    ["Sua fatura fechou", "O valor é R$ 300,00. Pagamento até dia 10"],
    ["Pagamento recebido", "Recebemos o pagamento da sua fatura de R$ 300,00"],
    ["Compra estornada", "A compra de R$ 30,00 em Loja Teste foi estornada no crédito"],
    ["Oi", "Novidades no app"],
    ["Cobrança", "Fulano pediu R$ 20,00 por Pix"],
  ])("não vira lançamento: %s", (titulo, texto) => expect(typeof ler(titulo, texto)).toBe("string"))

  it("lê o valor com e sem centavos", () => {
    expect(["R$ 40", "R$1.250", "R$ 1.250,5", "R$ 12.50", "R$ 3,00."].map(valorDe)).toEqual([40, 1250, 1250.5, 12.5, 3])
  })
})

describe("Notificação do app Carteira (textos inventados)", () => {
  const ler = (...t: [string, string, string]) => {
    const { leitura } = lerCarteira(...t)
    return "aviso" in leitura ? leitura.aviso : leitura.motivo
  }
  it.each([
    [["Banco Teste Visa", "PADARIA TESTE", "R$\u00a023,50"], { valor: 23.5, nome: "Padaria Teste", entrada: false, meio: "compra", final: null }],
    [["Banco Teste", "Loja Teste", "R$ 1.250,00 no débito"], { valor: 1250, nome: "Loja Teste", entrada: false, meio: "debito", final: null }],
    [["Cartão Teste •••• 1234", "", "R$ 10,00 em Loja Teste"], { valor: 10, nome: "Loja Teste", entrada: false, meio: "compra", final: "1234" }],
    [["Banco Teste", "", "Loja Teste\nR$ 10,00"], { valor: 10, nome: "Loja Teste", entrada: false, meio: "compra", final: null }],
    [["Banco Teste", "", "R$ 10,00"], { valor: 10, nome: null, entrada: false, meio: "compra", final: null }],
  ] as [[string, string, string], unknown][])("%j", (t, esperado) => expect(ler(...t)).toEqual(esperado))
  it("recusada, estorno e aviso sem valor não viram lançamento", () => {
    expect(ler("Banco Teste", "Loja Teste", "R$ 10,00 Recusado")).toMatch(/não foi aprovado/)
    expect(ler("Banco Teste", "Loja Teste", "Reembolso de R$ 10,00")).toMatch(/estorno/)
    expect(ler("Banco Teste", "Cartão adicionado", "Pronto para usar")).toBe("não tem valor")
  })
  it("só o app Carteira usa esta leitura", () => {
    expect(["Carteira", "carteira ", "Wallet", "Apple Pay", "Apple Wallet"].every(ehCarteira)).toBe(true)
    expect(["Nubank", "Mercado Pago", "PicPay", "Carteira Digital X", ""].some(ehCarteira)).toBe(false)
  })
})

describe("Recebimento", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })
  const mandar = async (corpo: unknown, resposta = 200) => {
    vi.stubEnv("VITE_SUPABASE_URL", "http://banco.test")
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publica")
    const f = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(new Response("{}", { status: resposta })))
    vi.stubGlobal("fetch", f)
    const r = await POST(new Request("http://x.test/api/aviso-banco", { method: "POST", body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) }))
    const enviado = f.mock.calls[0]?.[1]?.body
    return { status: r.status, corpo: (await r.json()) as Record<string, unknown>, enviado: enviado ? (JSON.parse(enviado as string) as { p_chave: string; p_aviso: Record<string, unknown> }) : null }
  }

  it("guarda o aviso lido, com o texto da notificação", async () => {
    const r = await mandar({ chave: "abc", banco: "Nubank", titulo: "Pix enviado", texto: "Você enviou um Pix de R$ 40,00 para Fulano." })
    expect(r.status).toBe(200)
    expect(r.enviado?.p_chave).toBe("abc")
    expect(r.enviado?.p_aviso).toMatchObject({ banco: "Nubank", valor: 40, nome: "Fulano", entrada: false, notificacao: { titulo: "Lançar no MyMoney? Pix de R$ 40,00", corpo: "Para Fulano · Nubank. Toque para conferir e salvar." } })
  })
  it("Carteira: o cartão vira o banco e a origem vai junto", async () => {
    const r = await mandar({ chave: "abc", banco: "Carteira", titulo: "Banco Teste Visa", subtitulo: "Loja Teste", texto: "R$ 23,50" })
    expect(r.enviado?.p_aviso).toMatchObject({ banco: "Banco Teste Visa", origem: "carteira", titulo: "Banco Teste Visa", texto: "Loja Teste · R$ 23,50", valor: 23.5, nome: "Loja Teste", notificacao: { titulo: "Lançar no MyMoney? Compra de R$ 23,50", corpo: "Em Loja Teste · Banco Teste Visa. Toque para conferir e salvar." } })
  })
  it("código e senha nunca são guardados", async () => {
    const r = await mandar({ chave: "abc", banco: "Nubank", titulo: "Seu código", texto: "Código 998877 para a compra de R$ 10,00" })
    expect(JSON.stringify(r.enviado)).not.toContain("998877")
  })
  it("sem chave, chave errada, corpo ruim e aviso vazio são recusados", async () => {
    expect(await mandar({ titulo: "a", texto: "b" })).toMatchObject({ status: 401, enviado: null })
    expect((await mandar({ chave: "x", texto: "Pix de R$ 1,00" }, 401)).status).toBe(401)
    expect((await mandar("isto não é json")).status).toBe(400)
    expect((await mandar({ chave: "x", titulo: "", texto: "" })).status).toBe(400)
  })
})
