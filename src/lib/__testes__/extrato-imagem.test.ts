import { describe, expect, it } from "vitest"

import { analisarExtrato } from "@/lib/extrato"
import { diaDoTexto, juntarPrints, leituraDosPrints, valorDoTexto, type ItemLido, type Print } from "@/lib/extrato/imagem"

// Nomes e valores inventados. 2026-12-22 é uma terça.
const HOJE = "2026-12-22"
const i = (dia: string, hora: string, nome: string, valor: string, entrada = false, meio = "Pix"): ItemLido => ({ dia, hora, nome, meio, valor, entrada })
const print = (id: string, itens: ItemLido[], em = HOJE): Print => ({ id, em, itens })
const p1 = print("a", [
  i("Hoje", "13:38", "Armazem Teste", "R$ 39,00"),
  i("Hoje", "12:58", "Fulano Carlos de Teste Juni...", "R$ 75,00"),
  i("Ontem", "19:28", "Beltrana Exemplo ...", "+ R$ 180,00", true),
])
const resumo = (ps: Print[]) => juntarPrints(ps).movimentos.map((m) => [m.data, m.hora, m.valor, m.descricao])

describe("dia e valor do print", () => {
  it("entende como cada banco escreve o dia", () => {
    const d = (t: string, em = HOJE) => diaDoTexto(t, em)
    expect([d("Hoje"), d("Ontem"), d("Ontem", "2027-01-01")]).toEqual([HOJE, "2026-12-21", "2026-12-31"])
    expect([d("Sábado, 19 de dezembro"), d("19 DEZ 2026"), d("19/12"), d("19/12/26"), d("1 de março de 2026")]).toEqual(["2026-12-19", "2026-12-19", "2026-12-19", "2026-12-19", "2026-03-01"])
    expect([d("Segunda-feira"), d("sáb"), d("Terça-feira")]).toEqual(["2026-12-21", "2026-12-19", "2026-12-15"])
    // Sem o ano, print de janeiro com dia de dezembro é do ano passado
    expect(d("30 de dezembro", "2027-01-02")).toBe("2026-12-30")
    expect([d(""), d("Usar"), d("31/02")]).toEqual([null, null, null])
  })
  it("valores", () => {
    expect(["R$ 1.250,00", "- R$ 45,90", "+R$0,87", "R$ 1.012.345,67", "R$ 12.50", "R$ 1.250"].map(valorDoTexto)).toEqual([1250, 45.9, 0.87, 1012345.67, 12.5, 1250])
    expect(["", "R$", "R$ 0,00"].map(valorDoTexto)).toEqual([null, null, null])
  })
})

describe("juntar prints", () => {
  it("um print: data, hora, sinal e descrição", () => {
    expect(resumo([p1])).toEqual([
      [HOJE, "13:38", -39, "Pix enviado Armazem Teste"],
      [HOJE, "12:58", -75, "Pix enviado Fulano Carlos de Teste Juni"],
      ["2026-12-21", "19:28", 180, "Pix recebido Beltrana Exemplo"],
    ])
  })
  it("o sinal escrito vale mais que o que a IA achou", () => {
    expect(resumo([print("a", [i("Hoje", "", "Loja", "- R$ 5,00", true), i("Hoje", "", "Cliente", "+ R$ 6,00", false)])]).map((x) => x[2])).toEqual([-5, 6])
  })
  it("segundo print rolado: a linha repetida entra uma vez e dá o dia de quem está sem título", () => {
    const p2 = print("b", [
      i("", "12:58", "Fulano Carlos de Teste Junio...", "R$ 75,00"),
      i("", "09:00", "Banca Teste", "R$ 4,00"),
      i("Ontem", "19:28", "Beltrana Exemplo ...", "R$ 180,00", true),
      i("Ontem", "08:12", "Padaria Teste", "R$ 1.012,50", false, "Débito"),
    ])
    const r = juntarPrints([p1, p2])
    expect(r.repetidos).toBe(2)
    expect(r.movimentos).toHaveLength(5)
    expect(r.movimentos.find((m) => m.descricao.includes("Banca"))).toMatchObject({ data: HOJE, diaDeduzido: false })
    expect(r.movimentos.at(-1)).toMatchObject({ data: "2026-12-21", valor: -1012.5, descricao: "Compra no débito - Padaria Teste" })
  })
  it("sem título e sem repetição: segue o último dia do print anterior e pede para conferir", () => {
    const r = juntarPrints([p1, print("b", [i("", "08:00", "Loja Nova", "R$ 7,00")])])
    expect(r.movimentos.find((m) => m.valor === -7)).toMatchObject({ data: "2026-12-21", diaDeduzido: true })
  })
  it("o mesmo print duas vezes não duplica; duas compras iguais no mesmo print são duas", () => {
    const dois = print("c", [i("Hoje", "10:00", "Cafe Teste", "R$ 5,00"), i("Hoje", "10:00", "Cafe Teste", "R$ 5,00")])
    expect(juntarPrints([p1, { ...p1, id: "z" }]).movimentos).toHaveLength(3)
    expect(juntarPrints([dois]).movimentos).toHaveLength(2)
    expect(juntarPrints([dois, { ...dois, id: "d" }]).movimentos).toHaveLength(2)
  })
  it("mesmo nome e valor em dias diferentes, ou em outra hora, são outros", () => {
    const r = juntarPrints([print("a", [i("Hoje", "10:00", "Cafe Teste", "R$ 5,00")]), print("b", [i("Ontem", "10:00", "Cafe Teste", "R$ 5,00"), i("Hoje", "11:00", "Cafe Teste", "R$ 5,00")])])
    expect(r.movimentos).toHaveLength(3)
  })
  it("linha ilegível vira aviso, não movimento", () => {
    const r = juntarPrints([print("a", [i("Hoje", "", "Loja", "")])])
    expect([r.movimentos.length, r.erros.length]).toEqual([0, 1])
  })
  it("Hoje é o dia do print, mesmo salvando no dia seguinte", () => {
    expect(resumo([print("a", [i("Hoje", "", "Loja", "R$ 1,00")], "2026-12-20")])[0][0]).toBe("2026-12-20")
  })
})

describe("revisão dos prints", () => {
  const analisar = (existentes: unknown[]) =>
    analisarExtrato(leituraDosPrints([p1], { "a:0": { valor: -40, data: "2026-12-20" } }, "nubank").leitura, {
      conta: { id: "nu", banco: "nubank" }, contas: [], cartoes: [], titular: null, dataInicio: "2026-10-01", existentes: existentes as never[],
    }).movimentos
  it("a correção do valor e do dia vale na análise", () => {
    const m = analisar([]).find((x) => x.origem === "a:0")
    expect(m).toMatchObject({ valor: -40, data: "2026-12-20", titulo: "Pix enviado · Armazem Teste", tipo: "despesa", incluir: true })
  })
  it("o que já está no app (do arquivo do banco ou lançado à mão) vem desmarcado", () => {
    const e = (id: string, data: string, valor: number, descricao: string) => ({ id, data, valor, descricao, id_externo: null, status: "pago", natureza: "despesa" })
    const r = analisar([e("1", HOJE, -75, "Pix enviado · Fulano Carlos de Teste Junior Silva"), e("2", "2026-12-21", 180, "Venda")])
    expect(r.find((x) => x.origem === "a:1")).toMatchObject({ duplicada: true, incluir: false })
    expect(r.find((x) => x.origem === "a:2")).toMatchObject({ incluir: false, parecido: { id: "2" } })
  })
})

describe("notificações", () => {
  const n = (hora: string, x: Partial<ItemLido> = {}): ItemLido => ({ dia: "", hora, nome: "Loja Teste", meio: "Transferência recebida", valor: "R$ 21,64", entrada: true, notificacao: true, ...x })
  const ler = (itens: ItemLido[], colado = `${HOJE}T08:16`, em = HOJE) => juntarPrints([{ id: "n", em, colado, itens }])
  const quando = (hora: string, colado?: string, em?: string) => {
    const m = ler([n(hora)], colado, em).movimentos[0]
    return [m.data, m.hora]
  }
  it("horário que já passou é hoje; o que ainda não chegou é ontem", () => {
    expect(quando("03:10")).toEqual([HOJE, "03:10"])
    expect(quando("08:16")).toEqual([HOJE, "08:16"])
    expect(quando("08:17")).toEqual(["2026-12-21", "08:17"])
    expect(quando("17:00")).toEqual(["2026-12-21", "17:00"])
    expect(quando("17:00", `${HOJE}T17:30`)).toEqual([HOJE, "17:00"])
    expect(quando("23:50", "2027-01-01T00:10", "2027-01-01")).toEqual(["2026-12-31", "23:50"])
  })
  it("agora, há minutos e há horas, inclusive passando da meia-noite", () => {
    expect(quando("agora")).toEqual([HOJE, "08:16"])
    expect(quando("há 5 min")).toEqual([HOJE, "08:11"])
    expect(quando("há 2 h")).toEqual([HOJE, null])
    expect(quando("há 20 min", `${HOJE}T00:10`)).toEqual(["2026-12-21", "23:50"])
    expect(quando("9h atrás")).toEqual(["2026-12-21", null])
  })
  it("o dia escrito na notificação manda", () => {
    expect(ler([n("07:00", { dia: "Ontem" })]).movimentos[0]).toMatchObject({ data: "2026-12-21", diaDeduzido: false })
    expect(ler([n("Ontem, 07:00")]).movimentos[0]).toMatchObject({ data: "2026-12-21", hora: "07:00", diaDeduzido: false })
  })
  it("trocar o dia do print na revisão vale para a notificação", () => {
    expect(quando("17:00", `${HOJE}T08:16`, "2026-12-20")).toEqual(["2026-12-20", "17:00"])
  })
  it("o título diz se entrou ou saiu, e o CNPJ sai do nome", () => {
    const r = ler([n("03:10", { nome: "Loja Teste, CNPJ: 12.3**.***/****-**", entrada: false }), n("03:11", { meio: "Compra no débito aprovada" }), n("03:12", { meio: "Transferência enviada" })])
    expect(r.movimentos.map((m) => [m.descricao, m.valor])).toEqual([["Pix recebido Loja Teste", 21.64], ["Compra no débito - Loja Teste", -21.64], ["Pix enviado Loja Teste", -21.64]])
  })
  it("compra no crédito não entra na conta e aparece com o motivo", () => {
    const r = ler([n("03:10", { meio: "Compra no crédito aprovada" }), n("03:12")])
    expect(r.movimentos).toHaveLength(1)
    expect(r.erros[0].motivo).toContain("fatura")
  })
  it("sem o valor separado, pega o da frase", () => {
    expect(ler([n("03:10", { valor: "", frase: "Você recebeu uma transferência de Loja Teste, CNPJ: 12.3**.***/****-** no valor: R$ 1.021,64" })]).movimentos[0].valor).toBe(1021.64)
  })
  it("conversa de outro app e o que não aconteceu ficam de fora", () => {
    const r = ler([n("03:10"), n("07:50", { nome: "Fulano", meio: "Te levo os R$ 300,00 amanhã", valor: "R$ 300,00", notificacao: false }), n("07:51", { meio: "Compra no débito recusada" }), n("07:52", { meio: "Pix agendado" }), n("07:53", { meio: "Sua fatura fechou" })])
    expect([r.movimentos.length, r.erros.length]).toEqual([1, 4])
  })
  it("a mesma transação no print do extrato entra uma vez só, com o dia do extrato", () => {
    const r = juntarPrints([{ id: "n", em: HOJE, colado: `${HOJE}T08:16`, itens: [n("03:10")] }, print("e", [i("Ontem", "03:10", "Loja Teste", "R$ 21,64", true)])])
    expect(r.movimentos).toHaveLength(1)
    expect(r.movimentos[0]).toMatchObject({ data: "2026-12-21", diaDeduzido: false })
  })
  it("avisa para conferir o dia, até ele ser corrigido", () => {
    const p = [{ id: "n", em: HOJE, colado: `${HOJE}T08:16`, itens: [n("17:00")] }]
    expect(leituraDosPrints(p, {}, "nubank").deduzidos.get("n:0")).toContain("dia anterior")
    expect(leituraDosPrints(p, { "n:0": { data: HOJE } }, "nubank").deduzidos.size).toBe(0)
  })
})
