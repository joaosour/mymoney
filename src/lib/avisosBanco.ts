// Avisos do banco que chegaram pelo Atalhos do iPhone (api/aviso-banco.ts) e esperam ser lançados.
// Tocar na notificação (/?aviso=<id>) ou na lista abre a adição rápida já preenchida, na revisão.
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { ADICAO_RAPIDA_PADRAO, type ConfigAdicaoRapida } from "@/lib/api-extrato"
import { hojeISO, somarDias } from "@/lib/datas"
import type { FormRapido, ModoRapido } from "@/lib/filaRapida"
import { ehContaFlash } from "@/lib/projecao"
import type { CampoAutomatico } from "@/lib/preenchimentoRapido"
import { abrirRapida, guardarRascunhoRapida } from "@/lib/rascunhoRapida"
import { supabase } from "@/lib/supabase"
import type { Cartao, Conta } from "@/lib/tipos"

export type AvisoBanco = {
  id: string
  banco: string
  titulo: string
  texto: string
  recebido_em: string
  situacao: "novo" | "lancado" | "descartado" | "ignorado"
  motivo: string | null
  valor: number | null
  nome: string | null
  entrada: boolean | null
  meio: "pix" | "debito" | "credito" | "compra" | "outro" | null
  final_cartao: string | null
}

const chave = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
/** "Mercado Pago" ↔ "mercadopago"; "Nubank" ↔ "Nubank Gold" */
const mesmoBanco = (dito: string, x: { nome: string; banco: string | null }) => {
  const d = chave(dito)
  return d.length >= 3 && [chave(x.nome), chave(x.banco)].some((c) => c.length >= 3 && (c.includes(d) || d.includes(c)))
}

const dois = (n: number) => String(n).padStart(2, "0")
/** Dia e hora no relógio do aparelho */
export function quandoFoi(iso: string) {
  const d = new Date(iso)
  return { data: `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`, hora: `${dois(d.getHours())}:${dois(d.getMinutes())}` }
}

/** No mesmo jeito da importação do extrato, para o app reconhecer o repetido depois */
export function descricaoDoAviso(a: Pick<AvisoBanco, "nome" | "entrada" | "meio">) {
  if (a.meio === "pix") return `Pix ${a.entrada ? "recebido" : "enviado"}${a.nome ? ` ${a.nome}` : ""}`
  if (a.meio === "debito") return a.nome ? `Compra no débito - ${a.nome}` : "Compra no débito"
  return a.nome ?? ""
}

/** O aviso nos campos da adição rápida. O que ele não diz (categoria, pessoal/empresa) vem do histórico */
export function formularioDoAviso(a: AvisoBanco, contas: Conta[], cartoes: Cartao[]): { modo: ModoRapido; form: FormRapido } {
  const compra = a.meio === "credito" || a.meio === "compra"
  const doFinal = a.final_cartao ? cartoes.find((c) => (c.final_cartao ?? "").includes(a.final_cartao!)) : undefined
  const doBanco = cartoes.filter((c) => mesmoBanco(a.banco, c))
  const oCartao = doFinal ?? (doBanco.length === 1 ? doBanco[0] : undefined)
  const cartao = compra ? oCartao : undefined
  // "Compra aprovada", sem dizer se é crédito ou débito, é do cartão quando ele está cadastrado
  const modo: ModoRapido = a.meio === "credito" || cartao ? "cartao" : "conta"
  const doNome = contas.filter((c) => mesmoBanco(a.banco, c))
  const conta = doNome.find((c) => chave(c.nome) === chave(a.banco)) ?? doNome.find((c) => !ehContaFlash(c)) ?? (doNome.length === 1 ? doNome[0] : undefined)
  // Os dois vão preenchidos: se foi débito e abriu no cartão (ou o contrário), trocar já traz o mesmo banco
  const escolhidos: CampoAutomatico[] = ["tipo"]
  if (conta) escolhidos.push("conta_id")
  if (oCartao) escolhidos.push("cartao_id")
  return {
    modo,
    form: {
      descricao: descricaoDoAviso(a),
      tipo: a.entrada && modo === "conta" ? "receita" : "despesa",
      valor: a.valor,
      ...quandoFoi(a.recebido_em),
      categoria_id: null,
      conta_id: conta?.id ?? null,
      cartao_id: oCartao?.id ?? null,
      entidade: null,
      observacao: "",
      parcelas: 1,
      escolhidos,
    },
  }
}

/** O nome do aviso é o seu: deve ser dinheiro indo de uma conta sua para outra */
export function pareceMinhaConta(a: Pick<AvisoBanco, "nome" | "meio">, titular: string | null | undefined) {
  if (a.meio !== "pix" || !a.nome || !titular) return false
  const partes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z]+/).filter((p) => p.length > 2)
  const meu = new Set(partes(titular))
  const dele = partes(a.nome)
  return dele.length >= 2 && dele.every((p) => meu.has(p))
}

type Feito = { valor: number; data: string; natureza: string }
/** Já há um lançamento com este valor, no mesmo sentido, na véspera, no dia ou no dia seguinte */
export function pareceJaLancado(a: AvisoBanco, feitos: Feito[]) {
  const { data } = quandoFoi(a.recebido_em)
  return feitos.some(
    (t) => Math.abs(t.valor - (a.valor ?? 0)) < 0.005 && ["receita", "transferencia_entrada", "estorno"].includes(t.natureza) === !!a.entrada && t.data >= somarDias(data, -1) && t.data <= somarDias(data, 1),
  )
}

const DIAS = 15
const normal = (a: AvisoBanco): AvisoBanco => ({ ...a, valor: a.valor === null ? null : Number(a.valor) })

/** Os que esperam ser lançados (dos últimos dias), do mais novo para o mais antigo */
export function useAvisosBanco() {
  return useQuery({
    queryKey: ["avisos-banco", "novos"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await supabase!.from("avisos_banco").select("*").eq("situacao", "novo").gte("recebido_em", new Date(Date.now() - DIAS * 86_400_000).toISOString()).order("recebido_em", { ascending: false }).limit(50)
      if (r.error) throw new Error(r.error.message)
      const lista = (r.data as AvisoBanco[]).map(normal)
      if (!lista.length) return []
      const t = await supabase!.from("transacoes").select("valor, data, natureza").eq("status", "pago").gte("data", somarDias(hojeISO(), -DIAS - 1)).limit(1000)
      const feitos = ((t.data ?? []) as Feito[]).map((x) => ({ ...x, valor: Number(x.valor) }))
      return lista.map((a) => ({ ...a, jaLancado: pareceJaLancado(a, feitos) }))
    },
  })
}

/** Os últimos que chegaram, de qualquer situação: para conferir se o atalho está funcionando */
export function useUltimosAvisos() {
  return useQuery({
    queryKey: ["avisos-banco", "ultimos"],
    enabled: !!supabase,
    queryFn: async () => {
      const [a, c] = await Promise.all([supabase!.from("avisos_banco").select("*").order("recebido_em", { ascending: false }).limit(5), supabase!.rpc("chave_avisos_banco_de")])
      if (a.error) throw new Error(a.error.message)
      return { avisos: (a.data as AvisoBanco[]).map(normal), chaveDe: (c.data as string | null) ?? null }
    },
  })
}

export function useMudarAviso() {
  const qc = useQueryClient()
  return async (id: string, situacao: "novo" | "descartado") => {
    const r = await supabase!.from("avisos_banco").update({ situacao }).eq("id", id)
    if (r.error) throw new Error(r.error.message)
    await qc.invalidateQueries({ queryKey: ["avisos-banco"] })
  }
}

export async function buscarAviso(id: string): Promise<AvisoBanco | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const r = await supabase!.from("avisos_banco").select("*").eq("id", id).maybeSingle()
  if (r.error) throw new Error(r.error.message)
  return r.data ? normal(r.data as AvisoBanco) : null
}

/** Salvou o lançamento: o aviso sai da lista */
export async function marcarLancado(id: string, transacaoId: string) {
  const r = await supabase!.from("avisos_banco").update({ situacao: "lancado", transacao_id: transacaoId }).eq("id", id)
  if (r.error) throw new Error(r.error.message)
}

/** Desfez o lançamento: os avisos voltam para a lista */
export async function voltarAvisos(ids: string[]) {
  const r = await supabase!.from("avisos_banco").update({ situacao: "novo", transacao_id: null }).in("id", ids)
  if (r.error) throw new Error(r.error.message)
}

/** Abre a adição rápida na revisão, com o que o aviso diz */
export function abrirAviso(a: AvisoBanco, contas: Conta[], cartoes: Cartao[], cfg: ConfigAdicaoRapida = ADICAO_RAPIDA_PADRAO) {
  const { modo, form } = formularioDoAviso(a, contas, cartoes)
  const etapas: readonly string[] = modo === "conta" ? cfg.conta : cfg.cartao
  guardarRascunhoRapida({ modo, form, i: form.descricao ? Math.max(0, etapas.indexOf("revisao")) : 0, confirmando: null, aviso: a.id })
  abrirRapida()
}
