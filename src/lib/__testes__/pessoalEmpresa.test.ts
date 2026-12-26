import { describe, expect, it } from "vitest"

import { movimentosDe } from "@/lib/projecao"
import { faltasDoBanco, partesDe, simular } from "@/lib/pessoalEmpresa"
import type { FaturaAPagar } from "@/lib/api-lancamentos"
import type { Conta, Transacao } from "@/lib/tipos"

const conta = (id: string, saldo: number, entidade: "pessoal" | "empresa") =>
  ({ id, nome: id, saldo_inicial: saldo, data_saldo_inicial: "2026-12-01", banco: null, entidade_padrao: entidade }) as unknown as Conta
let n = 0
const lanc = (contaId: string, data: string, valor: number, natureza: string, entidade = "pessoal") =>
  ({ id: `t${n++}`, conta_id: contaId, data, valor, natureza, status: "pendente", descricao: `l${n}`, entidade, etiquetas: [] }) as unknown as Transacao
const fatura = (vencimento: string, restante: number, empresa: number) =>
  ({ id: `f${n++}`, cartao_id: "c1", cartao_nome: "Nubank", data_vencimento: vencimento, restante, composicao: { pessoal: restante - empresa, empresa, iphone: empresa } }) as unknown as FaturaAPagar

const nu = conta("nu", 1000, "pessoal")
const mp = conta("mp", 3000, "empresa")
const bancos = { pessoal: nu, empresa: mp }

describe("Pessoal × Empresa", () => {
  it("fatura vira parte pessoal e parte da empresa", () => {
    const [m] = movimentosDe([], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const partes = partesDe(m, "pessoal")
    expect(partes.map((p) => [p.uso, p.valor])).toEqual([
      ["pessoal", 300],
      ["empresa", 1200],
    ])
  })

  it("a empresa repassa a sua parte no dia do vencimento", () => {
    const movs = movimentosDe([], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const dias = simular(movs, bancos, "2026-12-17", "2026-12-18", true, [])
    const d18 = dias[1]
    expect(d18.repasses).toEqual([expect.objectContaining({ de: "empresa", valor: 1200 })])
    expect(d18.saldo).toEqual({ pessoal: 700, empresa: 1800 })
    expect(d18.alertas).toEqual([])
  })

  it("sem repasse, cada banco fica como está na projeção", () => {
    const movs = movimentosDe([], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const d18 = simular(movs, bancos, "2026-12-18", "2026-12-18", false, [])[0]
    expect(d18.saldo).toEqual({ pessoal: -500, empresa: 3000 })
  })

  it("alerta quando a empresa não dá conta da sua parte", () => {
    const pobre = { pessoal: nu, empresa: conta("mp", 1000, "empresa") }
    const movs = movimentosDe([], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const d18 = simular(movs, pobre, "2026-12-18", "2026-12-18", true, [])[0]
    expect(d18.alertas).toHaveLength(1)
    expect(d18.alertas[0]).toEqual(expect.objectContaining({ uso: "empresa", falta: 200 }))
  })

  it("venda simulada entra no banco da conta escolhida e cobre a falta", () => {
    const pobre = { pessoal: nu, empresa: conta("mp", 1000, "empresa") }
    const movs = movimentosDe([], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const venda = { chave: "v", nome: "iPhone", valor: 500, data: "2026-12-18", contaId: "mp", aparelho: true }
    const d18 = simular(movs, pobre, "2026-12-18", "2026-12-18", true, [venda])[0]
    expect(d18.saldo.empresa).toBe(300)
    expect(d18.alertas).toEqual([])
  })

  it("gasto da empresa pago pelo banco pessoal vira repasse para o pessoal", () => {
    const movs = movimentosDe([lanc("nu", "2026-12-18", 100, "despesa", "empresa")], [])
    const d = simular(movs, bancos, "2026-12-18", "2026-12-18", true, [])[0]
    expect(d.repasses).toEqual([expect.objectContaining({ de: "empresa", valor: 100 })])
    expect(d.saldo).toEqual({ pessoal: 1000, empresa: 2900 })
  })

  it("repasse já registrado (transferência com etiqueta) não conta duas vezes", () => {
    const transf = (contaId: string, natureza: string, valor: number) =>
      ({ ...lanc(contaId, "2026-12-18", valor, natureza), etiquetas: ["repasse"], vinculo_id: "v1" }) as unknown as Transacao
    const movs = movimentosDe([transf("mp", "transferencia_saida", 1200), transf("nu", "transferencia_entrada", 1200)], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const d18 = simular(movs, bancos, "2026-12-18", "2026-12-18", true, [])[0]
    expect(d18.repasses).toEqual([])
    expect(d18.repasseRegistrado).toBe(1200)
    expect(d18.saldo).toEqual({ pessoal: 700, empresa: 1800 })
  })

  it("repasse registrado a menor: o resto continua sugerido", () => {
    const transf = (contaId: string, natureza: string, valor: number) =>
      ({ ...lanc(contaId, "2026-12-18", valor, natureza), etiquetas: ["repasse"], vinculo_id: "v2" }) as unknown as Transacao
    const movs = movimentosDe([transf("mp", "transferencia_saida", 1000), transf("nu", "transferencia_entrada", 1000)], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const d18 = simular(movs, bancos, "2026-12-18", "2026-12-18", true, [])[0]
    expect(d18.repasses).toEqual([expect.objectContaining({ de: "empresa", valor: 200 })])
    expect(d18.saldo).toEqual({ pessoal: 700, empresa: 1800 })
  })

  it("repasse feito antes do vencimento não é sugerido de novo no dia da fatura", () => {
    const rep = (contaId: string, natureza: string) =>
      ({ ...lanc(contaId, "2026-12-16", 1200, natureza), etiquetas: ["repasse", "repasse:2026-12-18"], vinculo_id: "v3", status: "pago" }) as unknown as Transacao
    const movs = movimentosDe([rep("mp", "transferencia_saida"), rep("nu", "transferencia_entrada")], [fatura("2026-12-18", 1500, 1200)], () => "nu")
    const dias = simular(movs, bancos, "2026-12-16", "2026-12-18", true, [])
    expect(dias.flatMap((d) => d.repasses)).toEqual([])
    expect(dias.at(-1)!.saldo).toEqual({ pessoal: 700, empresa: 1800 })
  })

  it("fatura paga com o repasse: o banco pessoal não fica devendo o repasse de volta", () => {
    const pago = (contaId: string, valor: number, natureza: string, etiquetas: string[] = []) =>
      ({ ...lanc(contaId, "2026-12-18", valor, natureza), etiquetas, status: "pago" }) as unknown as Transacao
    const movs = movimentosDe(
      [pago("mp", 1200, "transferencia_saida", ["repasse"]), pago("nu", 1200, "transferencia_entrada", ["repasse"]), pago("nu", 1500, "pagamento_fatura")],
      [],
    )
    const [d] = simular(movs, bancos, "2026-12-18", "2026-12-18", true, [])
    expect(d.repasses).toEqual([])
    expect(d.alertas).toEqual([])
    expect(d.saldo).toEqual({ pessoal: 700, empresa: 1800 })
  })
})

describe("Primeiro dia que falta × pior dia", () => {
  // Banco com 1.000; um previsto atrasado de 100; uma fatura que falta por pouco e outras maiores depois
  const atrasado = { ...lanc("nu", "2026-12-20", 100, "despesa"), id: "atrasado" } as Transacao
  const depois = [lanc("nu", "2027-01-05", 800, "receita"), lanc("nu", "2027-01-10", 1000, "despesa"), lanc("nu", "2027-01-20", 700, "despesa")]
  const dias = (lista: Transacao[], fim: string) => simular(movimentosDe(lista, [fatura("2026-12-28", 920, 0)], () => "nu"), bancos, "2026-12-26", fim, true, [])

  it("cada valor vem com a data do seu próprio dia", () => {
    expect(faltasDoBanco(dias([atrasado, ...depois], "2027-01-31"), "pessoal")).toEqual({
      primeira: { data: "2026-12-28", falta: 20 },
      pior: { data: "2027-01-20", falta: 920 },
    })
  })

  it("excluir o previsto atrasado melhora todos os dias no valor dele: some a primeira falta e aparece a seguinte, menor que antes", () => {
    const antes = dias([atrasado, ...depois], "2027-01-31")
    const sem = dias(depois, "2027-01-31")
    sem.forEach((d, i) => expect(d.saldo.pessoal - antes[i].saldo.pessoal).toBeCloseTo(100, 2))
    expect(faltasDoBanco(sem, "pessoal")).toEqual({
      primeira: { data: "2027-01-10", falta: 120 },
      pior: { data: "2027-01-20", falta: 820 },
    })
  })

  it("sem falta no período não há nada a mostrar; com um só dia ruim, não repete como pior", () => {
    expect(faltasDoBanco(dias(depois, "2026-12-31"), "pessoal")).toBeNull()
    expect(faltasDoBanco(dias([atrasado], "2026-12-31"), "pessoal")).toEqual({ primeira: { data: "2026-12-28", falta: 20 }, pior: null })
  })
})
