import { describe, expect, it } from "vitest"

import { contaLancamento, entenderFrase, type ContextoFrase, type ItemDaFrase } from "@/lib/frase"

// Sábado. Bancos, cartões e nomes inventados.
const ctx: ContextoFrase = {
  hoje: "2026-12-19",
  contas: [
    { id: "nu", nome: "Nubank", banco: "nubank" },
    { id: "mp", nome: "Mercado Pago", banco: "mercadopago" },
    { id: "pic1", nome: "PicPay Casa", banco: "picpay" },
    { id: "pic2", nome: "PicPay Viagem", banco: "picpay" },
    { id: "cofre", nome: "Cofre", banco: null },
  ],
  cartoes: [
    { id: "c-nu", nome: "Nubank Ultra", banco: "nubank", final_cartao: "1234" },
    { id: "c-san", nome: "Santander", banco: "santander", final_cartao: "9876" },
  ],
  nomes: ["99 Pop", "Posto 7", "Mercado", "Netflix"],
}
const ler = (t: string, c = ctx) => entenderFrase(t, c)
type Espera = Partial<ItemDaFrase>
const D = (descricao: string, valor: number | null, x: Espera = {}): Espera => ({ descricao, valor, ...x })

const casos: [string, ...Espera[]][] = [
  // ---------- O básico ----------
  ["mercado 45", D("Mercado", 45, { tipo: null, data: null, modo: null, contas: [], hora: "", parcelas: 1, entidade: null, falta: [] })],
  ["45 no mercado", D("Mercado", 45)],
  ["Mercado R$ 45,90", D("Mercado", 45.9)],
  ["R$ 45,90 farmácia", D("Farmácia", 45.9)],
  ["R$45,90 farmácia", D("Farmácia", 45.9)],
  ["gastei 45 no mercado", D("Mercado", 45, { tipo: "despesa" })],
  ["gastei 45 reais no mercado", D("Mercado", 45, { tipo: "despesa" })],
  ["paguei 89,90 de internet", D("Internet", 89.9, { tipo: "despesa" })],
  ["corte de cabelo 50", D("Corte de cabelo", 50)],
  ["compra do mês 850", D("Compra do mês", 850)],
  ["passagem para São Paulo 320", D("Passagem para São Paulo", 320)],
  ["remédio 35 na farmácia", D("Remédio na farmácia", 35)],
  ["almoço 38 com a Ana", D("Almoço com a Ana", 38)],
  ["almoço com a Ana 52", D("Almoço com a Ana", 52)],
  ["Lanche. R$ 18", D("Lanche", 18)],
  ["gastei 10 conto no lanche", D("Lanche", 10)],
  ["lança 45 de mercado", D("Mercado", 45)],
  ["lança pra mim 45 no mercado", D("Mercado", 45)],
  ["opa, gastei 45 de gasolina", D("Gasolina", 45)],
  ["vou lançar 45 de mercado", D("Mercado", 45, { data: null, falta: [] })],
  ["gastei 45 no mercado mas esqueci de lançar", D("Mercado", 45)],
  ["lança um gasto de 45 no mercado", D("Mercado", 45, { tipo: "despesa" })],
  ["anota aí: uber 23,50", D("Uber", 23.5)],
  ["adiciona uma receita de 300 do conserto", D("Conserto", 300, { tipo: "receita" })],
  ["almocei 38", D("Almoço", 38, { tipo: "despesa" })],
  ["gasto de 60 com remédio", D("Remédio", 60, { tipo: "despesa" })],
  ["mercado 45 pago no nubank", D("Mercado", 45, { contas: ["nu"] })],
  ["o mercado deu 132,40", D("Mercado", 132.4)],
  ["a conta de água ficou em 78,30", D("Conta de água", 78.3)],
  ["presente da mãe 150", D("Presente da mãe", 150)],
  ["comprei pão 12", D("Pão", 12, { tipo: "despesa" })],
  ["comprei um tênis por 360", D("Tênis", 360)],

  // ---------- Valor falado ----------
  ["mercado quarenta e cinco reais", D("Mercado", 45)],
  ["mercado quarenta e cinco e noventa", D("Mercado", 45.9)],
  ["mercado quarenta e cinco reais e noventa centavos", D("Mercado", 45.9)],
  ["mercado 45 e 90", D("Mercado", 45.9)],
  ["mercado 45 reais e 90 centavos", D("Mercado", 45.9)],
  ["mercado 45 com 90", D("Mercado", 45.9)],
  ["bala 50 centavos", D("Bala", 0.5)],
  ["aluguel mil e duzentos", D("Aluguel", 1200)],
  ["mil e duzentos de aluguel", D("Aluguel", 1200)],
  ["aluguel 2 mil", D("Aluguel", 2000)],
  ["aluguel 2mil", D("Aluguel", 2000)],
  ["aluguel 2k", D("Aluguel", 2000)],
  ["aluguel 2 mil e 350", D("Aluguel", 2350)],
  ["aluguel dois mil trezentos e cinquenta", D("Aluguel", 2350)],
  ["notebook três mil quatrocentos e noventa e nove", D("Notebook", 3499)],
  ["mercado 1.234,56", D("Mercado", 1234.56)],
  ["mercado 1234.56", D("Mercado", 1234.56)],
  ["gasolina cento e cinquenta reais", D("Gasolina", 150)],
  ["cem reais de gasolina", D("Gasolina", 100)],
  // O teclado do iPhone às vezes escreve o valor ditado como hora
  ["uber 23:50", D("Uber", 23.5, { hora: "" })],
  ["uber 23:50 e almoço 38", D("Uber", 23.5), D("Almoço", 38)],

  // ---------- Número que é do nome ----------
  ["iPhone 13 2500", D("IPhone 13", 2500)],
  ["comprei um iPhone 13 por 2.500", D("IPhone 13", 2500, { tipo: "despesa" })],
  ["capinha do iPhone 13 45,00", D("Capinha do iPhone 13", 45)],
  ["iPhone 13 128gb 2500", D("IPhone 13 128gb", 2500)],
  ["2 pizzas 90", D("2 pizzas", 90)],
  ["comprei 2 pizzas por 90", D("2 pizzas", 90)],
  ["cinema 2 ingressos 60", D("Cinema 2 ingressos", 60)],
  ["parcela 3 do curso 200", D("Parcela 3 do curso", 200)],
  ["99 pop 18,50", D("99 Pop", 18.5)],
  ["gastei 18 no 99 pop", D("99 Pop", 18)],
  ["posto 7 150", D("Posto 7", 150)],
  ["Sala 8, 150 reais", D("Sala 8", 150)],
  ["Doca 8, 150 reais", D("Doca 8", 150)],
  ["capinha iPhone 60", D("Capinha iPhone", 60)],
  ["compra iPhone 13 e 14 5.200", D("Compra iPhone 13 e 14", 5200)],
  ["tv 4k 2000", D("Tv 4k", 2000)],
  ["academia 24 horas 99", D("Academia 24 horas", 99)],
  ["farmácia 24h 30", D("Farmácia 24h", 30)],
  ["comprei 3 camisas por 50 cada", D("3 camisas", 150)],
  ["LOJA.COM/BILL 5,90", D("LOJA.COM/BILL", 5.9)],
  ["Curso 1/2 404,19", D("Curso 1/2", 404.19, { data: null })],
  ["mercado 80 dia 1/2", D("Mercado", 80, { data: "2027-02-01" })],
  ["2x carregador 30", D("2x carregador", 30, { parcelas: 1, modo: null })],
  ["tv 12x nubank 1999,90", D("Tv", 1999.9, { parcelas: 12, cartoes: ["c-nu"] })],
  ["compra de capinhas 160", D("Compra de capinhas", 160)],
  ["iPhone 13 85% 1600", D("IPhone 13 85%", 1600)],
  ["Parte do carregador (10/45) 10", D("Parte do carregador (10/45)", 10)],
  ["estacionamento 3h 15 reais", D("Estacionamento 3h", 15, { hora: "" })],
  ["hotel 3 dias 900", D("Hotel 3 dias", 900)],
  ["coca 2 litros 12", D("Coca 2 litros", 12)],

  // ---------- Banco, cartão e forma ----------
  ["mercado 45 no nubank", D("Mercado", 45, { modo: null, contas: ["nu"], cartoes: ["c-nu"] })],
  ["mercado 45 no débito do nubank", D("Mercado", 45, { modo: "conta", contas: ["nu"], cartoes: [] })],
  ["mercado 45 nubank débito", D("Mercado", 45, { modo: "conta", contas: ["nu"] })],
  ["mercado 45 no cartão do nubank", D("Mercado", 45, { modo: "cartao", contas: [], cartoes: ["c-nu"] })],
  ["mercado 45 no crédito nubank", D("Mercado", 45, { modo: "cartao", cartoes: ["c-nu"] })],
  ["mercado 45 no cartão de crédito", D("Mercado", 45, { modo: "cartao", cartoes: [] })],
  ["mercado 45 no cartão de débito", D("Mercado", 45, { modo: "conta", contas: [] })],
  ["mercado 45 no cartão", D("Mercado", 45, { modo: "cartao", cartoes: [] })],
  ["mercado 45 no santander", D("Mercado", 45, { modo: "cartao", cartoes: ["c-san"], contas: [] })],
  ["mercado 45 no cartão final 9876", D("Mercado", 45, { modo: "cartao", cartoes: ["c-san"] })],
  ["mercado 45 no mercado pago", D("Mercado", 45, { modo: "conta", contas: ["mp"] })],
  ["45 no mercado com o nubank", D("Mercado", 45, { contas: ["nu"] })],
  ["gasolina 150 no pix", D("Gasolina", 150, { modo: "conta" })],
  ["mandei um pix de 50 pra Maria", D("Maria", 50, { tipo: "despesa", modo: "conta" })],
  ["pix de 50 para Maria", D("Maria", 50, { modo: "conta" })],
  ["pix 50", D("Pix", 50, { modo: "conta", falta: [] })],
  ["cartão de memória 60", D("Cartão de memória", 60, { modo: null })],
  ["crédito do celular 30", D("Crédito do celular", 30, { modo: null })],
  ["jantar 80 no picpay viagem", D("Jantar", 80, { contas: ["pic2"] })],
  ["gastei 200 de material no cofre", D("Material", 200, { contas: ["cofre"] })],
  ["jantar 80 no picpay", D("Jantar", 80, { modo: "conta", contas: ["pic1", "pic2"] })],
  ["cofre de moedas 80", D("Cofre de moedas", 80, { contas: [] })],
  ["comprei um cofre por 80", D("Cofre", 80, { contas: [] })],

  // ---------- Parcelas ----------
  ["tênis 360 em 3x no santander", D("Tênis", 360, { parcelas: 3, modo: "cartao", cartoes: ["c-san"] })],
  ["comprei um tênis de 360 em 3 vezes no cartão do santander", D("Tênis", 360, { parcelas: 3, cartoes: ["c-san"] })],
  ["comprei um tênis em 3x de 120 no santander", D("Tênis", 360, { parcelas: 3 })],
  ["tênis 3 vezes de 120", D("Tênis", 360, { parcelas: 3, modo: "cartao" })],
  ["parcelei o celular em 10 vezes de 150", D("Celular", 1500, { parcelas: 10, tipo: "despesa" })],
  ["sofá 2400 em doze vezes", D("Sofá", 2400, { parcelas: 12 })],
  ["tv 1999,90 12x", D("Tv", 1999.9, { parcelas: 12 })],
  ["notebook 3 mil e 500 em 10x no nubank", D("Notebook", 3500, { parcelas: 10, modo: "cartao", cartoes: ["c-nu"] })],
  ["geladeira 3000 à vista no cartão", D("Geladeira", 3000, { parcelas: 1, modo: "cartao" })],
  ["curso 600 parcelado em 6x sem juros", D("Curso", 600, { parcelas: 6 })],

  // ---------- Datas e horas ----------
  ["mercado 45 hoje", D("Mercado", 45, { data: "2026-12-19" })],
  ["mercado 45 ontem", D("Mercado", 45, { data: "2026-12-18" })],
  ["ontem gastei 45 no mercado", D("Mercado", 45, { data: "2026-12-18" })],
  ["mercado 45 anteontem", D("Mercado", 45, { data: "2026-12-17" })],
  ["dentista 350 amanhã", D("Dentista", 350, { data: "2026-12-20" })],
  ["mercado 80 dia 10", D("Mercado", 80, { data: "2026-12-10" })],
  ["dia 10 mercado 80", D("Mercado", 80, { data: "2026-12-10" })],
  ["mercado 80 10/12", D("Mercado", 80, { data: "2026-12-10" })],
  ["mercado 80 no dia 10/12/2026", D("Mercado", 80, { data: "2026-12-10" })],
  ["mercado 80 dia dez de dezembro", D("Mercado", 80, { data: "2026-12-10" })],
  ["mercado 80 na segunda", D("Mercado", 80, { data: "2026-12-14" })],
  ["mercado 80 segunda-feira", D("Mercado", 80, { data: "2026-12-14" })],
  ["gastei 80 no mercado sexta passada", D("Mercado", 80, { data: "2026-12-18" })],
  ["mercado 80 há 3 dias", D("Mercado", 80, { data: "2026-12-16" })],
  ["mercado 80 semana passada", D("Mercado", 80, { data: null, falta: ["data"] })],
  ["paguei 300 de condomínio dia 5", D("Condomínio", 300, { data: "2026-12-05" })],
  ["vou pagar 300 de condomínio dia 5", D("Condomínio", 300, { data: "2027-01-05", tipo: "despesa" })],
  ["a luz vem 187,40 e vence dia 22", D("Luz", 187.4, { data: "2026-12-22" })],
  ["luz 187,40 vence dia 22", D("Luz", 187.4, { data: "2026-12-22" })],
  ["consulta dia 15 de janeiro 400", D("Consulta", 400, { data: "2027-01-15" })],
  ["gastei 45 no mercado dia 30", D("Mercado", 45, { data: "2026-11-30" })],
  ["seguro 120 dia 5 do mês que vem", D("Seguro", 120, { data: "2027-01-05" })],
  ["uber 23 às 18:30", D("Uber", 23, { hora: "18:30" })],
  ["uber 23 às 18h30", D("Uber", 23, { hora: "18:30" })],
  ["uber 23 às 18h", D("Uber", 23, { hora: "18:00" })],
  ["uber 23 às 7 da noite", D("Uber", 23, { hora: "19:00" })],
  ["uber 23 ontem às 8 da manhã", D("Uber", 23, { hora: "08:00", data: "2026-12-18" })],
  ["almoço 38 ao meio-dia", D("Almoço", 38, { hora: "12:00" })],
  ["uber 23 ontem à noite", D("Uber", 23, { hora: "", data: "2026-12-18" })],
  ["caiu 4 mil de salário hoje às 9 da manhã", D("Salário", 4000, { tipo: "receita", hora: "09:00", data: "2026-12-19" })],

  // ---------- Receitas ----------
  ["recebi 1500 do João", D("João", 1500, { tipo: "receita" })],
  ["João me pagou 200", D("João", 200, { tipo: "receita" })],
  ["paguei o João 200", D("João", 200, { tipo: "despesa" })],
  ["me pagaram 300 do conserto", D("Conserto", 300, { tipo: "receita" })],
  ["vou receber 900 de freela dia 28", D("Freela", 900, { tipo: "receita", data: "2026-12-28" })],

  // ---------- Pessoal × empresa ----------
  ["frete 35 da empresa", D("Frete", 35, { entidade: "empresa" })],
  ["material 80 pela empresa no mercado pago", D("Material", 80, { entidade: "empresa", contas: ["mp"] })],
  ["celular 80 pessoal", D("Celular", 80, { entidade: "pessoal" })],

  // ---------- Vários de uma vez ----------
  ["uber 23,50 e almoço 38", D("Uber", 23.5), D("Almoço", 38)],
  ["uber 23,50, almoço 38, farmácia 19,90", D("Uber", 23.5), D("Almoço", 38), D("Farmácia", 19.9)],
  ["uber 23 almoço 38", D("Uber", 23), D("Almoço", 38)],
  ["café 8 e pão 5", D("Café", 8), D("Pão", 5)],
  ["uber 23 e 50 de gasolina", D("Uber", 23), D("Gasolina", 50)],
  ["farmácia 19 e 90 e padaria 12", D("Farmácia", 19.9), D("Padaria", 12)],
  ["uber vinte e três e cinquenta e almoço trinta e oito, tudo hoje no nubank", D("Uber", 23.5, { data: "2026-12-19", contas: ["nu"] }), D("Almoço", 38, { data: "2026-12-19", contas: ["nu"] })],
  ["ontem gastei 30 no ifood e 50 de gasolina", D("Ifood", 30, { data: "2026-12-18", tipo: "despesa" }), D("Gasolina", 50, { data: "2026-12-18", tipo: "despesa" })],
  ["gastei 30 no ifood e 50 de gasolina ontem no nubank", D("Ifood", 30, { data: "2026-12-18", contas: ["nu"] }), D("Gasolina", 50, { data: "2026-12-18", contas: ["nu"] })],
  ["uber 23 no nubank e almoço 38 no santander", D("Uber", 23, { contas: ["nu"] }), D("Almoço", 38, { cartoes: ["c-san"], modo: "cartao" })],
  ["recebi 200 do João e gastei 50 no mercado", D("João", 200, { tipo: "receita" }), D("Mercado", 50, { tipo: "despesa" })],
  ["uber 23\nalmoço 38\nfarmácia 12", D("Uber", 23), D("Almoço", 38), D("Farmácia", 12)],

  // ---------- "e" que não separa ----------
  ["café e pão 13", D("Café e pão", 13)],
  ["50 em pão e leite", D("Pão e leite", 50)],
  ["arroz, feijão e carne 120", D("Arroz, feijão e carne", 120)],

  // ---------- Falta algo ----------
  ["gastei 45 no nubank", D("", 45, { contas: ["nu"], falta: ["descricao"] })],
  ["R$ 45", D("", 45, { falta: ["descricao"] })],
]

describe("entenderFrase", () => {
  it.each(casos.map(([t, ...e]) => ({ t, e })))("$t", ({ t, e }) => {
    const r = ler(t)
    expect(r, "não entendeu").not.toBeNull()
    expect(r!.itens.map((x, k) => Object.fromEntries(Object.keys(e[k] ?? x).map((c) => [c, x[c as keyof ItemDaFrase]])))).toEqual(e)
  })

  it.each(["mercado", "45", "", "posto 7", "99 pop", "iphone 13", "apto 12", "quanto gastei ontem?", "netflix e spotify"])("não é lançamento: %s", (t) => {
    const r = ler(t)
    expect(r && r.forte && r.itens[0].descricao ? r : null).toBeNull()
  })

  it("nome com número pequeno é palpite fraco", () => {
    expect(ler("sala 7")?.forte ?? false).toBe(false)
    expect(ler("pão 5")?.forte).toBe(false)
    expect(ler("pão 5 reais")?.forte).toBe(true)
    expect(ler("gastei 5 no pão")?.forte).toBe(true)
    expect(ler("mercado 45")?.forte).toBe(true)
  })

  it.each([
    ["passei 500 do mercado pago pro nubank", "transferencia"],
    ["transferi 300 do nubank para o mercado pago", "transferencia"],
    ["paguei a fatura do nubank 1200", "fatura"],
    ["estorno de 50 no cartão", "estorno"],
    ["guardei 200 no cofre", "transferencia"],
    ["investi 500", "transferencia"],
    ["mercado 45 no nubank", null],
  ])("o que a adição rápida não grava: %s", (t, fora) => expect(ler(t)?.foraDaqui).toBe(fora))

  it.each([
    ["netflix 55,90 todo mês no cartão", "repetir", "Netflix"],
    ["academia 99,90 mensal", "repetir", "Academia"],
    ["emprestei 200 pro Pedro", "emprestimo", "Pedro"],
    ["vendi o iPhone 12 pro Bruno por mil e novecentos", "venda", "IPhone 12 pro Bruno"],
    ["mercado 45", null, "Mercado"],
  ])("avisa quando há um lugar melhor: %s", (t, aviso, nome) => {
    expect(ler(t)?.aviso).toBe(aviso)
    expect(ler(t)?.itens[0].descricao).toBe(nome)
  })

  // Trocar o lado do dinheiro é o pior erro possível aqui
  it.each([
    ["emprestei 150 pra Ana ontem", "Ana", "despesa", "emprestimo"],
    ["peguei 300 emprestado com o Carlos", "Carlos", "receita", "emprestimo"],
    ["peguei emprestado 300 do meu pai", "Pai", "receita", "emprestimo"],
    ["meu irmão me emprestou 500", "Irmão", "receita", "emprestimo"],
    ["pedi 200 emprestado pra minha mãe", "Mãe", "receita", "emprestimo"],
    ["peguei 300 emprestado", "Empréstimo", "receita", "emprestimo"],
    ["emprestei 80", "Empréstimo", "despesa", "emprestimo"],
    ["paguei 100 do empréstimo do João", "Empréstimo do João", "despesa", null],
    ["João me devolveu 100", "João", "receita", null],
    ["devolvi 100 pro João", "João", "despesa", null],
  ])("empréstimo, de que lado o dinheiro foi: %s", (t, nome, tipo, aviso) => {
    const r = ler(t)
    expect([r?.itens.length, r?.itens[0].descricao, r?.itens[0].tipo, r?.aviso]).toEqual([1, nome, tipo, aviso])
  })

  it("no chat, transferência entre contas suas não vai para a IA: o aviso já responde", () => {
    const f = "transferi 200 do mercado pago pro nubank"
    expect(ler(f)?.foraDaqui).toBe("transferencia")
    expect(contaLancamento(f, ler(f))).toBe(true)
  })

  it("o cartão das parcelas é só delas", () => {
    const r = ler("uber 23,50 e almoço 38 e tênis 360 em 3x no santander")
    expect(r?.itens.map((x) => [x.descricao, x.valor, x.cartoes.length, x.parcelas])).toEqual([
      ["Uber", 23.5, 0, 1],
      ["Almoço", 38, 0, 1],
      ["Tênis", 360, 1, 3],
    ])
    // Sem parcelas, o banco do fim vale para todos
    expect(ler("uber 23 e almoço 38 no santander")?.itens.map((x) => x.cartoes.length)).toEqual([1, 1])
  })

  it("o emprestado de um não muda o tipo do outro", () => {
    expect(ler("peguei 300 emprestado com o Carlos e gastei 50 no mercado")?.itens.map((x) => [x.descricao, x.valor, x.tipo])).toEqual([
      ["Carlos", 300, "receita"],
      ["Mercado", 50, "despesa"],
    ])
  })
})

describe("contaLancamento (chat)", () => {
  const eh = (t: string) => contaLancamento(t, ler(t))
  it.each([
    "gastei 45 no mercado", "mercado 45 no nubank", "uber 23,50 e almoço 38", "recebi 1500 do João", "lança 45 de mercado", "paguei 89,90 de internet ontem no cartão",
    "comprei um tênis de 360 em 3 vezes", "E gastei 12 na padaria", "oi, gastei 45 no mercado", "pode lançar 45 no mercado?", "consegue lançar 45 de mercado no nubank?", "quero lançar 45 no mercado",
    "gastei 45 no mercado, pode lançar?", "esqueci de lançar 45 do mercado ontem", "lança pra mim 45 no mercado", "tenho que pagar 300 de condomínio dia 5",
  ])("lançamento: %s", (t) => expect(eh(t)).toBe(true))
  it.each([
    "quanto gastei ontem?", "Quanto gastei nos últimos 7 dias?", "o que vence nos próximos 7 dias", "qual foi meu maior gasto de 2026", "gastei mais de 500 no mercado?",
    "como está o lucro do Brick em dezembro de 2026", "se eu gastar 200 por dia quanto sobra", "tenho 500 reais sobrando?", "quanto falta para a meta de 5 mil", "mostra os gastos acima de 100",
    "posso gastar 300 no fim de semana?", "e em 2025?", "vou ter dinheiro dia 5?", "quantos iPhone 13 eu vendi", "liste as 10 maiores despesas", "compare novembro com dezembro de 2026",
    "gastos acima de 100 reais em dezembro", "saldo do dia 10", "parcelas que acabam em 2027", "faturas de janeiro de 2027", "quero saber se gastei 50 no mercado", "últimos 5 lançamentos",
    "apaga o mercado de 45", "corrige o mercado de 45 para 54", "muda o valor do almoço para 38", "exclui o uber de 23", "o mercado foi 45 ou 54?", "o iPhone 13 de 2500 já vendeu?",
    "top 10 gastos do mês", "já paguei 120 de luz esse mês?", "gastei 500 no mercado esse mês ou foi mais",
  ])("pergunta: %s", (t) => expect(eh(t)).toBe(false))
})
