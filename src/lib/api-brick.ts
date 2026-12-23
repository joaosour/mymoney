// Brick (compra e venda de iPhones): aparelhos (public.produtos), fotos e documentos
// (public.iphone_fotos + bucket público "fotos"), adicionais (estoque_adicionais / venda_adicionais)
// e metas (public.metas). Mesmo formato do app Brick original:
// - valores em reais, com centavos. No banco original, custo, custo_adicional e custo_total eram
//   inteiros (bigint): enquanto a migração 20261206000100 não for rodada, os centavos se perdem;
// - IMEI e observações em obsprod; serial em obsprod2;
// - lucro do aparelho = valor final − custo total (os adicionais têm o lucro deles à parte).
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { tokenValido } from "@/lib/login"
import { supabase } from "@/lib/supabase"

export type StatusBrick = "disponivel" | "reservado" | "em_consignacao" | "vendido" | "devolvido" | "em_troca" | "em_manutencao"

export type ProdutoBrick = {
  id: number
  produto: string | null
  categoria: string | null
  status: string | null
  dtcompra: string | null
  dtatualiz: string | null
  custo: number | null
  custo_adicional: number | null
  desc_adicional: string | null
  custo_total: number | null
  preco_venda: number | null
  preco_venda_final: number | null
  lucro: number | null
  forma_pagamento: string | null
  obsprod: string | null
  obsprod2: string | null
  dados_exdono: string | null
  vendedor_endereco: string | null
  negociante: string | null
  negociante_contato: string | null
  comprador: string | null
  comprador_contato: string | null
  comprador_endereco: string | null
  obsvenda: string | null
  data_venda: string | null
  devolvido_em?: string | null
  devolucao_motivo?: string | null
  /** Em troca: quando o fornecedor deve mandar o aparelho de volta */
  troca_prevista?: string | null
  /** Transação (extrato ou cartão) em que o aparelho foi comprado; várias compras podem apontar para a mesma */
  compra_transacao_id?: string | null
}

export type ArquivoBrick = { id: string; iphone_id: number; url: string; path: string | null; ehImagem: boolean }
export type ItemEstoque = { id: number; nome: string; custo: number; preco_venda: number; quantidade_estoque: number }
export type VendaAdicional = {
  id: number
  produto_id: number | null
  item_id: number
  quantidade: number
  custo_unitario: number
  preco_venda_unitario: number
  lucro_unitario: number
}
export type ProdutoCompleto = ProdutoBrick & { arquivos: ArquivoBrick[]; adicionais: VendaAdicional[] }
export type Meta = { id: number; data: string; meta: number }

export const STATUS_BRICK: Record<StatusBrick, { rotulo: string; classe: string }> = {
  disponivel: { rotulo: "Disponível", classe: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  reservado: { rotulo: "Reservado", classe: "border-violet-500/40 bg-violet-500/10 text-violet-300" },
  em_consignacao: { rotulo: "Em consignação", classe: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  vendido: { rotulo: "Vendido", classe: "border-border bg-muted text-muted-foreground" },
  devolvido: { rotulo: "Devolvido", classe: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
  em_troca: { rotulo: "Em troca", classe: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  em_manutencao: { rotulo: "Em manutenção", classe: "border-orange-500/40 bg-orange-500/10 text-orange-300" },
}
export const CATEGORIAS_BRICK = ["Celular", "Notebook", "Tablet", "Acessorio", "Outros"]

/** Em estoque: disponível, reservado ou em consignação (vendido e devolvido ficam fora) */
export const emEstoque = (s: string | null) => s === "disponivel" || s === "reservado" || s === "em_consignacao"
/** Pode vender: o que está em estoque */
export const podeVender = emEstoque

export const ehImagem = (url: string) => /\.(jpe?g|png|webp|gif|heic|heif)(\?|$)/i.test(url)
const n = (v: unknown) => (v == null ? 0 : Number(v))

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
function checar<T>(r: { data: T; error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

// ---------------------------------------------------------------------------
// Leitura

export function useProdutosBrick() {
  return useQuery({
    queryKey: ["brick", "produtos"],
    enabled: !!supabase,
    queryFn: async () => {
      const [prod, fotos, adic] = await Promise.all([
        db().from("produtos").select("*").order("id", { ascending: false }).limit(10000),
        // Ordem escolhida (a primeira foto é a capa); sem ordem, a de envio, depois das ordenadas
        db().from("iphone_fotos").select("id, iphone_id, url, path, criado_em, ordem").order("ordem", { ascending: true, nullsFirst: false }).order("criado_em").limit(10000),
        db().from("venda_adicionais").select("*").limit(10000),
      ])
      if (prod.error) throw new Error(prod.error.message)
      if (fotos.error) throw new Error(fotos.error.message)
      const arquivos = new Map<number, ArquivoBrick[]>()
      for (const f of (fotos.data ?? []) as { id: string; iphone_id: number | null; url: string | null; path: string | null }[]) {
        if (!f.iphone_id || !f.url) continue
        arquivos.set(f.iphone_id, [...(arquivos.get(f.iphone_id) ?? []), { id: f.id, iphone_id: f.iphone_id, url: f.url, path: f.path, ehImagem: ehImagem(f.url) }])
      }
      const adicionais = new Map<number, VendaAdicional[]>()
      for (const a of (adic.data ?? []) as VendaAdicional[]) {
        if (!a.produto_id) continue
        const v = { ...a, quantidade: n(a.quantidade) || 1, custo_unitario: n(a.custo_unitario), preco_venda_unitario: n(a.preco_venda_unitario), lucro_unitario: n(a.lucro_unitario) }
        adicionais.set(a.produto_id, [...(adicionais.get(a.produto_id) ?? []), v])
      }
      return ((prod.data ?? []) as ProdutoBrick[]).map(
        (p): ProdutoCompleto => ({ ...p, arquivos: arquivos.get(p.id) ?? [], adicionais: adicionais.get(p.id) ?? [] }),
      )
    },
  })
}

export function useEstoqueAdicionais() {
  return useQuery({
    queryKey: ["brick", "estoque-adicionais"],
    enabled: !!supabase,
    queryFn: async () =>
      (checar(await db().from("estoque_adicionais").select("id, nome, custo, preco_venda, quantidade_estoque").order("nome")) as ItemEstoque[]).map((i) => ({
        ...i,
        custo: n(i.custo),
        preco_venda: n(i.preco_venda),
        quantidade_estoque: n(i.quantidade_estoque),
      })),
  })
}

export function useMetas() {
  return useQuery({
    queryKey: ["brick", "metas"],
    enabled: !!supabase,
    queryFn: async () => (checar(await db().from("metas").select("*").order("data", { ascending: false })) as Meta[]).map((m) => ({ ...m, meta: n(m.meta) })),
  })
}

export function useInvalidarBrick() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ["brick"] })
}

/** Brick + o que depende das transações (saldos, extrato, lançamentos): use quando mexer em transações */
export function useInvalidarTudo() {
  const qc = useQueryClient()
  return () => Promise.all(["brick", "lancamentos", "extrato", "contas", "historico", "faturas", "fatura", "itens"].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

/** Ignora o erro de tabela que ainda não existe (migração não rodada) */
export const tabelaAusente = (msg: string) => /does not exist|schema cache|could not find|not find the table/i.test(msg)
export async function tentar<T extends { error: { message: string } | null }>(p: PromiseLike<T>) {
  const r = await p
  if (r.error && !tabelaAusente(r.error.message)) throw new Error(r.error.message)
  return r
}

// ---------------------------------------------------------------------------
// Vendas avulsas e itens do estoque de adicionais

export type VendaAvulsa = {
  id: number
  item_id: number
  quantidade: number
  custo_unitario: number
  preco_venda_unitario: number
  lucro_unitario: number
  data: string
  /** "HH:MM" (vendas antigas ficam ao meio-dia) */
  hora: string
  comprador: string | null
  comprador_contato: string | null
  forma_pagamento: string | null
  obs: string | null
  /** Venda de iPhone do mesmo cliente (só referência) */
  venda_ref_produto_id: number | null
}

export function useVendasAvulsas() {
  return useQuery({
    queryKey: ["brick", "vendas-avulsas"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("venda_adicionais").select("*").is("produto_id", null).order("criado_em", { ascending: false }).limit(5000)
      if (r.error) throw new Error(r.error.message)
      const txt = (v: unknown) => (v == null || v === "" ? null : String(v))
      return ((r.data ?? []) as Record<string, unknown>[]).map(
        (a): VendaAvulsa => ({
          id: a.id as number,
          item_id: a.item_id as number,
          quantidade: n(a.quantidade) || 1,
          custo_unitario: n(a.custo_unitario),
          preco_venda_unitario: n(a.preco_venda_unitario),
          lucro_unitario: n(a.lucro_unitario),
          // A data e a hora ficam como foram digitadas (sem converter fuso)
          data: String(a.criado_em ?? "").slice(0, 10),
          hora: String(a.criado_em ?? "").slice(11, 16) || "12:00",
          comprador: txt(a.comprador),
          comprador_contato: txt(a.comprador_contato),
          forma_pagamento: txt(a.forma_pagamento),
          obs: txt(a.obs),
          venda_ref_produto_id: a.venda_ref_produto_id == null ? null : Number(a.venda_ref_produto_id),
        }),
      )
    },
  })
}

/** Dados do cliente e do pagamento de uma venda avulsa (precisam da migração 20261214000200) */
export type DadosAvulsa = {
  comprador: string | null
  comprador_contato: string | null
  forma_pagamento: string | null
  obs: string | null
  venda_ref_produto_id: number | null
}
export const SQL_VENDA_AVULSA = "20261214000200_brick_venda_avulsa_dados.sql"
const faltaColuna = (msg: string) => /column|schema cache/i.test(msg) && /comprador|forma_pagamento|obs|venda_ref/i.test(msg)
/** Grava com os dados novos; sem a migração, grava sem eles e avisa */
async function comDadosAvulsa<T>(gravar: (extras: Partial<DadosAvulsa>) => PromiseLike<{ data: T; error: { message: string } | null }>, dados: DadosAvulsa) {
  const r = await gravar(dados)
  if (r.error && faltaColuna(r.error.message)) {
    toast.warning("Cliente e forma de pagamento não foram gravados", {
      id: "venda-avulsa-migracao",
      duration: 12000,
      description: `Rode a migração ${SQL_VENDA_AVULSA} no SQL Editor do Supabase.`,
    })
    return checar(await gravar({}))
  }
  return checar(r)
}

/** Cria ou edita o item; devolve o id */
export async function salvarItemEstoque(item: { id?: number; nome: string; custo: number; preco_venda: number; quantidade_estoque: number }): Promise<number> {
  const { id, ...dados } = item
  if (id) {
    checar(await db().from("estoque_adicionais").update(dados).eq("id", id))
    return id
  }
  return (checar(await db().from("estoque_adicionais").insert(dados).select("id").single()) as { id: number }).id
}
export async function excluirItemEstoque(id: number) {
  checar(await db().from("estoque_adicionais").delete().eq("id", id))
}

/** Venda de um item avulso (sem aparelho): baixa o estoque e guarda a venda */
export async function venderAvulso(item: ItemEstoque, quantidade: number, valorUnitario: number, data: string, hora: string, dados: DadosAvulsa) {
  const atual = checar(await db().from("estoque_adicionais").select("quantidade_estoque").eq("id", item.id).single()) as { quantidade_estoque: number }
  const antes = n(atual.quantidade_estoque)
  if (quantidade > antes) throw new Error(`Só há ${antes} em estoque`)
  const base = { produto_id: null, item_id: item.id, quantidade, custo_unitario: item.custo, preco_venda_unitario: valorUnitario, lucro_unitario: valorUnitario - item.custo, criado_em: `${data}T${hora || "12:00"}:00` }
  const linha = (await comDadosAvulsa((extras) => db().from("venda_adicionais").insert({ ...base, ...extras }).select("id").single(), dados)) as { id: number }
  checar(await db().from("estoque_adicionais").update({ quantidade_estoque: antes - quantidade }).eq("id", item.id))
  return linha.id
}

/** Edita a venda avulsa: a diferença de quantidade sai (ou volta) do estoque do item */
export async function editarVendaAvulsa(v: VendaAvulsa, item: ItemEstoque, quantidade: number, valorUnitario: number, data: string, hora: string, dados: DadosAvulsa) {
  const delta = quantidade - v.quantidade
  if (delta !== 0) {
    const atual = checar(await db().from("estoque_adicionais").select("quantidade_estoque").eq("id", item.id).single()) as { quantidade_estoque: number }
    const antes = n(atual.quantidade_estoque)
    if (delta > antes) throw new Error(`Só há ${antes} a mais em estoque`)
    checar(await db().from("estoque_adicionais").update({ quantidade_estoque: antes - delta }).eq("id", item.id))
  }
  const base = { quantidade, preco_venda_unitario: valorUnitario, lucro_unitario: valorUnitario - v.custo_unitario, criado_em: `${data}T${hora || "12:00"}:00` }
  await comDadosAvulsa((extras) => db().from("venda_adicionais").update({ ...base, ...extras }).eq("id", v.id).select("id"), dados)
}

export async function excluirVendaAvulsa(v: VendaAvulsa) {
  await tentar(db().from("brick_carteira").delete().eq("venda_adicional_id", v.id))
  await tentar(db().from("brick_pagamentos").delete().eq("venda_adicional_id", v.id))
  const atual = checar(await db().from("estoque_adicionais").select("quantidade_estoque").eq("id", v.item_id).single()) as { quantidade_estoque: number }
  checar(await db().from("estoque_adicionais").update({ quantidade_estoque: n(atual.quantidade_estoque) + v.quantidade }).eq("id", v.item_id))
  checar(await db().from("venda_adicionais").delete().eq("id", v.id))
}

// ---------------------------------------------------------------------------
// Totais de uma venda (aparelho + adicionais)

export function totaisDaVenda(p: Pick<ProdutoCompleto, "custo_total" | "preco_venda_final" | "lucro" | "adicionais">) {
  const custoAparelho = n(p.custo_total)
  const valorAparelho = n(p.preco_venda_final)
  // O lucro gravado vale: numa venda com troca ele não é venda − custo (o aparelho recebido entra na conta)
  const lucroAparelho = p.lucro != null ? n(p.lucro) : valorAparelho - custoAparelho
  const custoAdic = p.adicionais.reduce((a, x) => a + x.custo_unitario * x.quantidade, 0)
  const valorAdic = p.adicionais.reduce((a, x) => a + x.preco_venda_unitario * x.quantidade, 0)
  const lucroAdic = p.adicionais.reduce((a, x) => a + x.lucro_unitario * x.quantidade, 0)
  const valorTotal = valorAparelho + valorAdic
  const lucroTotal = lucroAparelho + lucroAdic
  return {
    custoAparelho,
    valorAparelho,
    lucroAparelho,
    custoAdic,
    valorAdic,
    lucroAdic,
    qtdAdic: p.adicionais.reduce((a, x) => a + x.quantidade, 0),
    custoTotal: custoAparelho + custoAdic,
    valorTotal,
    lucroTotal,
    margem: valorTotal > 0 ? (lucroTotal / valorTotal) * 100 : 0,
  }
}

// ---------------------------------------------------------------------------
// Produtos

/** Campos editáveis do cadastro */
export type CamposProduto = Partial<Omit<ProdutoBrick, "id">>

const r2 = (v: number) => Math.round(v * 100) / 100
const SQL_CENTAVOS = "supabase/migrations/20261206000100_brick_custos_centavos.sql"

let custosInteirosP: Promise<boolean> | null = null
/**
 * O banco ainda guarda custo, custo adicional e custo total em reais inteiros (bigint, como no app
 * Brick original)? Pergunta só de leitura: filtrar por um valor com centavos dá erro de tipo.
 * Depois de rodar a migração dos centavos, passa a responder "não" (ao recarregar o app).
 */
export function custosInteiros(): Promise<boolean> {
  custosInteirosP ??= (async () => {
    const r = await db().from("produtos").select("id").eq("custo", 0.5).limit(1)
    return !!r.error && /bigint|integer/i.test(r.error.message)
  })().catch(() => {
    custosInteirosP = null
    return true
  })
  return custosInteirosP
}
export function useCustosInteiros() {
  return useQuery({ queryKey: ["brick", "custos-inteiros"], enabled: !!supabase, staleTime: Infinity, queryFn: custosInteiros }).data ?? false
}
/** Custo como o banco aceita: com centavos, ou em reais inteiros enquanto a coluna for bigint */
export async function custoGravavel() {
  const inteiro = await custosInteiros()
  return (v: number) => (inteiro ? Math.round(v) : r2(v))
}

/** Custos com centavos; se o banco ainda só aceita inteiros, arredonda e avisa */
async function normalizar(c: CamposProduto): Promise<CamposProduto> {
  const out: CamposProduto = { ...c, dtatualiz: new Date().toISOString() }
  const inteiro = await custosInteiros()
  let perdeu = false
  for (const k of ["custo", "custo_adicional", "custo_total"] as const) {
    if (out[k] == null) continue
    const v = r2(Number(out[k]))
    out[k] = inteiro ? Math.round(v) : v
    if (out[k] !== v) perdeu = true
  }
  if (inteiro && out.custo != null && out.custo_adicional != null) out.custo_total = out.custo + out.custo_adicional
  if (perdeu)
    toast.warning("Os centavos do custo não foram gravados", {
      id: "custos-inteiros",
      duration: 12000,
      description: `O banco ainda guarda o custo do produto em reais inteiros. Rode uma vez o arquivo ${SQL_CENTAVOS} no SQL Editor do Supabase.`,
    })
  return out
}

export async function criarProduto(c: CamposProduto) {
  return checar(await db().from("produtos").insert(await normalizar(c)).select("*").single()) as ProdutoBrick
}
export async function atualizarProduto(id: number, c: CamposProduto) {
  checar(await db().from("produtos").update(await normalizar(c)).eq("id", id))
}
export async function excluirProduto(id: number) {
  checar(await db().from("produtos").delete().eq("id", id))
}

/**
 * Exclui o aparelho com tudo o que é dele: devolve ao estoque os adicionais vendidos junto, tira os
 * pagamentos e o dinheiro da carteira ligados, e apaga fotos e documentos. As transações do extrato
 * não são tocadas. Se tirar o dinheiro da venda deixar a carteira negativa, nada é apagado.
 */
export async function excluirProdutoCompleto(p: ProdutoCompleto) {
  await tentar(db().from("brick_carteira").delete().eq("produto_id", p.id))
  for (const a of p.adicionais) {
    const atual = checar(await db().from("estoque_adicionais").select("quantidade_estoque").eq("id", a.item_id).single()) as { quantidade_estoque: number }
    checar(await db().from("estoque_adicionais").update({ quantidade_estoque: n(atual.quantidade_estoque) + a.quantidade }).eq("id", a.item_id))
  }
  if (p.adicionais.length) checar(await db().from("venda_adicionais").delete().eq("produto_id", p.id))
  await tentar(db().from("brick_pagamentos").delete().eq("produto_id", p.id))
  for (const f of p.arquivos) await removerArquivo(f).catch(() => undefined)
  checar(await db().from("produtos").delete().eq("id", p.id))
}

// ---------------------------------------------------------------------------
// Fotos e documentos (bucket "fotos", pasta = id do produto)

export async function storage() {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "")
  const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
  if (!url || !chave) throw new Error("Supabase não configurado (.env.local)")
  return { url, headers: { apikey: chave, Authorization: `Bearer ${await tokenValido()}` } }
}

export async function enviarArquivo(produtoId: number, arquivo: File, ordem?: number): Promise<ArquivoBrick> {
  const { url, headers } = await storage()
  const ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "")
  const path = `${produtoId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const r = await fetch(`${url}/storage/v1/object/fotos/${path}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": arquivo.type || "application/octet-stream", "x-upsert": "false" },
    body: arquivo,
  })
  if (!r.ok) {
    const corpo = (await r.json().catch(() => null)) as { message?: string } | null
    const msg = corpo?.message ?? ""
    throw new Error(
      /row-level security|Unauthorized/i.test(msg)
        ? `${arquivo.name}: o bucket "fotos" não permite envio (falta a política de upload no Supabase)`
        : `Falha ao enviar ${arquivo.name} (${r.status}${msg ? `: ${msg}` : ""})`,
    )
  }
  const publica = `${url}/storage/v1/object/public/fotos/${path}`
  const linha = checar(await db().from("iphone_fotos").insert({ iphone_id: produtoId, url: publica, path, ...(ordem != null ? { ordem } : {}) }).select("id").single()) as { id: string }
  return { id: linha.id, iphone_id: produtoId, url: publica, path, ehImagem: ehImagem(publica) }
}

/** Grava a ordem das fotos e documentos do aparelho (a primeira foto é a capa) */
export async function ordenarArquivos(lista: ArquivoBrick[]) {
  await Promise.all(lista.map(async (a, i) => checar(await db().from("iphone_fotos").update({ ordem: i }).eq("id", a.id))))
}

/** Move o item para `para` (os outros andam uma casa) */
export function moverNaLista<T>(lista: T[], de: number, para: number): T[] {
  if (de === para || para < 0 || para >= lista.length) return lista
  const nova = [...lista]
  const [x] = nova.splice(de, 1)
  nova.splice(para, 0, x)
  return nova
}

export async function removerArquivo(a: ArquivoBrick) {
  checar(await db().from("iphone_fotos").delete().eq("id", a.id))
  if (a.path) {
    const { url, headers } = await storage()
    // Se o arquivo já não existir no bucket, a linha some do mesmo jeito
    await fetch(`${url}/storage/v1/object/fotos/${a.path}`, { method: "DELETE", headers }).catch(() => undefined)
  }
}

// ---------------------------------------------------------------------------
// Venda

/** Só as colunas da tabela (tira id e o que a tela junta: arquivos, adicionais) para gravar de volta */
function soColunas(p: ProdutoBrick) {
  const { id: _id, arquivos: _a, adicionais: _ad, ...campos } = p as ProdutoBrick & { arquivos?: unknown; adicionais?: unknown }
  void _id
  void _a
  void _ad
  return campos
}

export type AdicionalNaVenda = { item: ItemEstoque; quantidade: number; custo_unitario: number; preco_venda_unitario: number }
export type CamposVenda = Pick<
  ProdutoBrick,
  "preco_venda_final" | "data_venda" | "obsvenda" | "comprador" | "comprador_contato" | "comprador_endereco" | "negociante" | "negociante_contato" | "forma_pagamento"
>

/**
 * Registra a venda: produto vira "vendido" com os dados da venda e o lucro; os adicionais entram em
 * venda_adicionais e saem do estoque. Devolve como desfazer (volta o produto, apaga os adicionais
 * lançados e devolve o estoque).
 */
export async function registrarVenda(produto: ProdutoBrick, venda: CamposVenda, adicionais: AdicionalNaVenda[]) {
  const antes = { ...produto }
  const lucro = n(venda.preco_venda_final) - n(produto.custo_total)
  await atualizarProduto(produto.id, { ...venda, status: "vendido", lucro })
  const inseridos: number[] = []
  const baixas: { id: number; antes: number }[] = []
  try {
    for (const a of adicionais) {
      if (a.quantidade <= 0) continue
      const linha = checar(
        await db()
          .from("venda_adicionais")
          .insert({
            produto_id: produto.id,
            item_id: a.item.id,
            quantidade: a.quantidade,
            custo_unitario: a.custo_unitario,
            preco_venda_unitario: a.preco_venda_unitario,
            lucro_unitario: a.preco_venda_unitario - a.custo_unitario,
          })
          .select("id")
          .single(),
      ) as { id: number }
      inseridos.push(linha.id)
      // Lê o estoque atual (não o da tela) antes de baixar
      const atual = checar(await db().from("estoque_adicionais").select("quantidade_estoque").eq("id", a.item.id).single()) as { quantidade_estoque: number }
      const qtdAntes = n(atual.quantidade_estoque)
      checar(await db().from("estoque_adicionais").update({ quantidade_estoque: Math.max(0, qtdAntes - a.quantidade) }).eq("id", a.item.id))
      baixas.push({ id: a.item.id, antes: qtdAntes })
    }
  } catch (e) {
    await desfazer()
    throw e
  }
  async function desfazer() {
    if (inseridos.length) await db().from("venda_adicionais").delete().in("id", inseridos)
    for (const b of baixas) await db().from("estoque_adicionais").update({ quantidade_estoque: b.antes }).eq("id", b.id)
    await db().from("produtos").update(soColunas(antes)).eq("id", produto.id)
  }
  return desfazer
}

/** Editar uma venda já registrada (dados da venda; os adicionais lançados ficam como estão) */
export async function editarVenda(produto: ProdutoBrick, venda: CamposVenda) {
  const antes = { ...produto }
  await atualizarProduto(produto.id, { ...venda, lucro: n(venda.preco_venda_final) - n(produto.custo_total) })
  return async () => {
    await db().from("produtos").update(soColunas(antes)).eq("id", produto.id)
  }
}

/**
 * Venda registrada com o aparelho errado: passa a venda (valor, data, comprador, pagamento,
 * adicionais, pagamentos ligados e dinheiro da carteira) para o aparelho certo, sem refazer o
 * cadastro. O lucro é recalculado com o custo do aparelho novo; o antigo volta ao estoque como
 * disponível. Devolve como desfazer.
 */
export async function trocarAparelhoDaVenda(antigo: ProdutoBrick, novo: ProdutoBrick) {
  if (antigo.id === novo.id) throw new Error("Escolha um aparelho diferente")
  const camposVenda = {
    preco_venda_final: antigo.preco_venda_final,
    data_venda: antigo.data_venda,
    obsvenda: antigo.obsvenda,
    comprador: antigo.comprador,
    comprador_contato: antigo.comprador_contato,
    comprador_endereco: antigo.comprador_endereco,
    forma_pagamento: antigo.forma_pagamento,
  }
  const antesAntigo = { ...antigo }
  const antesNovo = { ...novo }
  // 1) O aparelho certo vira o vendido
  await atualizarProduto(novo.id, { ...camposVenda, status: "vendido", lucro: n(antigo.preco_venda_final) - n(novo.custo_total) })
  try {
    // 2) Adicionais, pagamentos e carteira da venda passam para ele
    checar(await db().from("venda_adicionais").update({ produto_id: novo.id }).eq("produto_id", antigo.id))
    await tentar(db().from("brick_pagamentos").update({ produto_id: novo.id }).eq("produto_id", antigo.id).eq("tipo", "venda"))
    await tentar(db().from("brick_carteira").update({ produto_id: novo.id }).eq("produto_id", antigo.id).eq("tipo", "venda"))
    // 3) O aparelho errado volta ao estoque, sem os dados da venda
    await atualizarProduto(antigo.id, {
      status: "disponivel",
      preco_venda_final: null,
      lucro: null,
      data_venda: null,
      obsvenda: null,
      comprador: null,
      comprador_contato: null,
      comprador_endereco: null,
      forma_pagamento: null,
    })
  } catch (e) {
    await desfazer().catch(() => undefined)
    throw e
  }
  async function desfazer() {
    await db().from("venda_adicionais").update({ produto_id: antigo.id }).eq("produto_id", novo.id)
    await db().from("brick_pagamentos").update({ produto_id: antigo.id }).eq("produto_id", novo.id).eq("tipo", "venda")
    await db().from("brick_carteira").update({ produto_id: antigo.id }).eq("produto_id", novo.id).eq("tipo", "venda")
    await db().from("produtos").update(soColunas(antesAntigo)).eq("id", antigo.id)
    await db().from("produtos").update(soColunas(antesNovo)).eq("id", novo.id)
  }
  return desfazer
}

/** Desfaz a venda: produto volta para disponível; adicionais voltam ao estoque */
export async function cancelarVenda(p: ProdutoCompleto) {
  await tentar(db().from("brick_carteira").delete().eq("produto_id", p.id).eq("tipo", "venda"))
  await tentar(db().from("brick_pagamentos").delete().eq("produto_id", p.id).eq("tipo", "venda"))
  for (const a of p.adicionais) {
    const atual = checar(await db().from("estoque_adicionais").select("quantidade_estoque").eq("id", a.item_id).single()) as { quantidade_estoque: number }
    checar(await db().from("estoque_adicionais").update({ quantidade_estoque: n(atual.quantidade_estoque) + a.quantidade }).eq("id", a.item_id))
  }
  if (p.adicionais.length) checar(await db().from("venda_adicionais").delete().eq("produto_id", p.id))
  await atualizarProduto(p.id, { status: "disponivel", preco_venda_final: null, lucro: null, data_venda: null })
}

// ---------------------------------------------------------------------------
// Metas (uma por mês; data = 1º dia do mês)

export async function salvarMeta(mes: string, valor: number) {
  const data = `${mes.slice(0, 7)}-01`
  const existente = checar(await db().from("metas").select("id").eq("data", data).limit(1)) as { id: number }[]
  if (existente.length) checar(await db().from("metas").update({ meta: Math.round(valor) }).eq("id", existente[0].id))
  else checar(await db().from("metas").insert({ data, meta: Math.round(valor) }))
}
export async function excluirMeta(id: number) {
  checar(await db().from("metas").delete().eq("id", id))
}
