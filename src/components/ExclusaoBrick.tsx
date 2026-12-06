// Excluir uma transação que está ligada ao Brick (ex.: o recebimento de uma venda).
// O banco não deixa apagar a transação enquanto um pagamento do Brick aponta para ela, então antes
// de excluir o app mostra o que está ligado (a venda, com os dados organizados) e pergunta o que
// fazer com o Brick:
// - só apagar a transação: a venda continua registrada, só sem a transação;
// - apagar e desfazer a venda mantendo os dados: o aparelho volta a "Disponível", mas guarda valor,
//   data, comprador e pagamento da venda antiga;
// - apagar e desfazer a venda limpando os dados: o aparelho volta a "Disponível" sem nada da venda.
// Desfazer a venda também tira o dinheiro da carteira e devolve os adicionais ao estoque.
// O "Desfazer" da exclusão (e restaurar em Excluídos) refaz tudo assim que a transação volta.
//
// Uso: `await excluirComBrick(ids, () => apagarAsTransacoes())`. Se a pessoa cancelar, lança
// ExclusaoCancelada (use ehCancelamento(e) para não mostrar como erro).
import { useSyncExternalStore, type ReactNode } from "react"
import { LinkIcon, PackageIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { dataCurta } from "@/lib/datas"
import { aoRecriarTransacoes } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { queryClient } from "@/lib/queryClient"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

export class ExclusaoCancelada extends Error {
  constructor() {
    super("Exclusão cancelada")
    this.name = "ExclusaoCancelada"
  }
}
export const ehCancelamento = (e: unknown): boolean => e instanceof ExclusaoCancelada

type Linha = Record<string, unknown> & { id: number }
type Pagamento = Linha & { produto_id: number | null; pedido_id: number | null; venda_adicional_id?: number | null; tipo: string; metodo: string | null; valor: number; data: string; transacao_id: string | null }
type Produto = Linha & {
  produto: string | null
  status: string | null
  obsprod2: string | null
  custo_total: number | null
  preco_venda_final: number | null
  lucro: number | null
  data_venda: string | null
  comprador: string | null
  comprador_contato: string | null
  forma_pagamento: string | null
}
type TransacaoInfo = { id: string; descricao: string; apelido: string | null; valor: number; data: string }

type Venda = { produto: Produto; pagamentos: Pagamento[]; carteira: Linha[]; adicionais: (Linha & { item_id: number; quantidade: number; nome?: string })[]; transacoes: TransacaoInfo[] }
type Outro = { pagamento: Pagamento; transacao: TransacaoInfo | null; descricao: string }
export type Escolha = "so-transacao" | "manter" | "limpar"

const TIPOS: Record<string, string> = { compra: "Compra", venda: "Venda", frete: "Frete", adicional: "Venda de adicional", devolucao: "Devolução" }
const METODOS: Record<string, string> = { pix: "Pix", cartao: "Cartão", avista: "À vista", dinheiro: "Dinheiro" }

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
async function lista<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const r = await p
  return r.error ? [] : ((r.data ?? []) as T[]) // tabela que ainda não existe: nada
}
function ok(r: { error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message)
}
const semId = ({ id: _id, nome: _nome, ...resto }: Record<string, unknown>) => (void _id, void _nome, resto)

// ---------------------------------------------------------------------------
// Pergunta (um componente <DecisoesBrick /> fica montado no AppLayout)

type Pedido = { vendas: Venda[]; outros: Outro[]; responder: (e: Escolha | null) => void }
let atual: Pedido | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

function perguntarBrick(vendas: Venda[], outros: Outro[]) {
  return new Promise<Escolha | null>((resolver) => {
    atual?.responder(null)
    atual = {
      vendas,
      outros,
      responder: (e) => {
        atual = null
        avisar()
        resolver(e)
      },
    }
    avisar()
  })
}

function Item({ rotulo, children, destaque }: { rotulo: string; children: ReactNode; destaque?: boolean }) {
  return (
    <p className="flex justify-between gap-3 text-xs">
      <span className="shrink-0 text-muted-foreground">{rotulo}</span>
      <span className={cn("min-w-0 text-right break-words tabular-nums", destaque && "font-semibold")}>{children}</span>
    </p>
  )
}

function CartaoVenda({ v }: { v: Venda }) {
  const p = v.produto
  const dinheiro = v.carteira.reduce((a, c) => a + Number(c.valor ?? 0), 0)
  const outrosPag = v.pagamentos.filter((x) => !v.transacoes.some((t) => t.id === x.transacao_id))
  return (
    <section className="grid gap-1.5 rounded-xl border bg-muted/30 p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <PackageIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 break-words">{p.produto ?? "Aparelho"}</span>
      </p>
      {p.obsprod2 && <Item rotulo="Serial">{p.obsprod2}</Item>}
      <Item rotulo="Situação">{p.status === "vendido" ? "Vendido" : (p.status ?? "—")}</Item>
      {p.data_venda && <Item rotulo="Data da venda">{dataCurta(p.data_venda.slice(0, 10))}</Item>}
      <Item rotulo="Valor da venda" destaque>
        {formatarMoeda(Number(p.preco_venda_final ?? 0))}
      </Item>
      <Item rotulo="Custo">{formatarMoeda(Number(p.custo_total ?? 0))}</Item>
      {p.lucro != null && <Item rotulo="Lucro">{formatarMoeda(Number(p.lucro))}</Item>}
      {(p.comprador || p.comprador_contato) && <Item rotulo="Comprador">{[p.comprador, p.comprador_contato].filter(Boolean).join(" · ")}</Item>}
      {p.forma_pagamento && <Item rotulo="Pagamento">{p.forma_pagamento}</Item>}
      {!p.forma_pagamento && outrosPag.length > 0 && <Item rotulo="Pagamentos">{outrosPag.map((x) => `${METODOS[x.metodo ?? ""] ?? x.metodo ?? "—"} ${formatarMoeda(Number(x.valor))}`).join(" · ")}</Item>}
      {dinheiro > 0 && <Item rotulo="Na carteira (dinheiro)">{formatarMoeda(dinheiro)}</Item>}
      {v.adicionais.length > 0 && <Item rotulo="Adicionais">{v.adicionais.map((a) => `${a.quantidade}× ${a.nome ?? "item"}`).join(", ")}</Item>}
      {v.transacoes.map((t) => (
        <p key={t.id} className="mt-1 flex items-center gap-1.5 rounded-lg bg-background/60 px-2 py-1.5 text-xs">
          <LinkIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{t.apelido?.trim() || t.descricao}</span>
          <span className="shrink-0 tabular-nums">{formatarMoeda(Number(t.valor))}</span>
        </p>
      ))}
    </section>
  )
}

function Opcao({ titulo, texto, onClick, perigo }: { titulo: string; texto: string; onClick: () => void; perigo?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("grid gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors hover:bg-muted/50 active:bg-muted", perigo && "border-destructive/40")}>
      <span className={cn("text-sm font-medium", perigo && "text-destructive")}>{titulo}</span>
      <span className="text-[11px] text-muted-foreground">{texto}</span>
    </button>
  )
}

export function DecisoesBrick() {
  const p = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => atual,
    () => null,
  )
  const temVenda = !!p?.vendas.length
  const umaVenda = p?.vendas.length === 1
  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && p?.responder(null)}>
      <DialogContent className="overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{temVenda ? (umaVenda ? "Esta transação é de uma venda do Brick" : "Estas transações são de vendas do Brick") : "Esta transação está ligada ao Brick"}</DialogTitle>
          <DialogDescription>
            {temVenda ? "Confira a venda ligada e escolha o que fazer com ela ao apagar a transação." : "Ao apagar, o registro do Brick continua, só sem esta transação."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3">
          {p?.vendas.map((v) => <CartaoVenda key={v.produto.id} v={v} />)}
          {p?.outros.map((o) => (
            <section key={o.pagamento.id} className="grid gap-1.5 rounded-xl border bg-muted/30 p-3">
              <p className="text-sm font-medium break-words">{o.descricao}</p>
              <Item rotulo="Tipo">{TIPOS[o.pagamento.tipo] ?? o.pagamento.tipo}</Item>
              <Item rotulo="Valor">{formatarMoeda(Number(o.pagamento.valor))}</Item>
              <Item rotulo="Data">{dataCurta(o.pagamento.data)}</Item>
              {o.transacao && <Item rotulo="Transação">{o.transacao.apelido?.trim() || o.transacao.descricao}</Item>}
            </section>
          ))}
          {temVenda ? (
            <div className="grid gap-2">
              <Opcao
                titulo="Apagar só a transação"
                texto={`A venda continua registrada no Brick (aparelho vendido), só sem esta transação. Dá para ligar outra depois.`}
                onClick={() => p?.responder("so-transacao")}
              />
              <Opcao
                titulo="Apagar e desfazer a venda, guardando os dados"
                texto="O aparelho volta a Disponível, mas guarda valor, data, comprador e pagamento da venda antiga (aparecem ao vender de novo). Dinheiro sai da carteira e adicionais voltam ao estoque."
                onClick={() => p?.responder("manter")}
                perigo
              />
              <Opcao
                titulo="Apagar e desfazer a venda, limpando os dados"
                texto="O aparelho volta a Disponível sem nada da venda (valor, data, comprador e pagamento apagados). Dinheiro sai da carteira e adicionais voltam ao estoque."
                onClick={() => p?.responder("limpar")}
                perigo
              />
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => p?.responder(null)}>
            Cancelar
          </Button>
          {!temVenda && (
            <Button variant="destructive" onClick={() => p?.responder("so-transacao")}>
              Apagar a transação
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Ações

/** Desfaz a venda de um aparelho; devolve como refazer (rodado quando a transação voltar) */
async function desfazerVenda(v: Venda, limpar: boolean) {
  const p = v.produto
  // Dinheiro da carteira e pagamentos da venda (inclusive o ligado à transação)
  if (v.carteira.length) ok(await db().from("brick_carteira").delete().in("id", v.carteira.map((c) => c.id)))
  if (v.pagamentos.length) ok(await db().from("brick_pagamentos").delete().in("id", v.pagamentos.map((x) => x.id)))
  // Adicionais voltam ao estoque
  const estoqueAntes: { id: number; quantidade_estoque: number }[] = []
  for (const a of v.adicionais) {
    const r = await db().from("estoque_adicionais").select("id, quantidade_estoque").eq("id", a.item_id).single()
    if (r.error) continue
    const atualQtd = Number((r.data as { quantidade_estoque: number }).quantidade_estoque)
    estoqueAntes.push({ id: a.item_id, quantidade_estoque: atualQtd })
    ok(await db().from("estoque_adicionais").update({ quantidade_estoque: atualQtd + Number(a.quantidade) }).eq("id", a.item_id))
  }
  if (v.adicionais.length) ok(await db().from("venda_adicionais").delete().in("id", v.adicionais.map((a) => a.id)))
  const campos: Record<string, unknown> = { status: "disponivel" }
  if (limpar)
    Object.assign(campos, {
      preco_venda_final: null,
      lucro: null,
      data_venda: null,
      obsvenda: null,
      comprador: null,
      comprador_contato: null,
      comprador_endereco: null,
      forma_pagamento: null,
    })
  ok(await db().from("produtos").update(campos).eq("id", p.id))

  return async () => {
    await db().from("produtos").update(semId(p)).eq("id", p.id)
    for (const e of estoqueAntes) await db().from("estoque_adicionais").update({ quantidade_estoque: e.quantidade_estoque }).eq("id", e.id)
    if (v.adicionais.length) await db().from("venda_adicionais").insert(v.adicionais.map((a) => ({ id: a.id, ...semId(a) })))
    if (v.carteira.length) await db().from("brick_carteira").insert(v.carteira)
    if (v.pagamentos.length) await db().from("brick_pagamentos").insert(v.pagamentos)
  }
}

/**
 * Exclui transações cuidando do que está ligado ao Brick: se houver, pergunta o que fazer, ajusta
 * o Brick, roda `excluir` e deixa o Desfazer pronto para refazer o Brick. Devolve um resumo do que
 * aconteceu no Brick (para o aviso) ou null se nada estava ligado.
 */
export async function excluirComBrick(ids: string[], excluir: () => Promise<void>, opcoes: { avisar?: boolean } = {}): Promise<string | null> {
  if (!ids.length || !supabase) {
    await excluir()
    return null
  }
  const pagamentos = await lista<Pagamento>(db().from("brick_pagamentos").select("*").in("transacao_id", ids))
  if (!pagamentos.length) {
    await excluir()
    return null
  }

  // Dados para mostrar: vendas de aparelhos (com tudo da venda) e os demais vínculos
  const transacoes = await lista<TransacaoInfo>(db().from("transacoes").select("id, descricao, apelido, valor, data").in("id", [...new Set(pagamentos.map((x) => x.transacao_id!))]))
  const tx = (id: string | null) => transacoes.find((t) => t.id === id) ?? null
  const idsProdutos = [...new Set(pagamentos.filter((x) => x.tipo === "venda" && x.produto_id).map((x) => x.produto_id!))]
  const produtos = idsProdutos.length ? await lista<Produto>(db().from("produtos").select("*").in("id", idsProdutos)) : []
  const vendas: Venda[] = []
  for (const produto of produtos) {
    const [pags, carteira, adicionais] = await Promise.all([
      lista<Pagamento>(db().from("brick_pagamentos").select("*").eq("produto_id", produto.id).eq("tipo", "venda")),
      lista<Linha>(db().from("brick_carteira").select("*").eq("produto_id", produto.id).eq("tipo", "venda")),
      lista<Linha & { item_id: number; quantidade: number }>(db().from("venda_adicionais").select("*").eq("produto_id", produto.id)),
    ])
    const itens = adicionais.length ? await lista<{ id: number; nome: string }>(db().from("estoque_adicionais").select("id, nome").in("id", adicionais.map((a) => a.item_id))) : []
    vendas.push({
      produto,
      pagamentos: pags,
      carteira,
      adicionais: adicionais.map((a) => ({ ...a, nome: itens.find((i) => i.id === a.item_id)?.nome })),
      transacoes: pags.map((x) => tx(x.transacao_id)).filter((t): t is TransacaoInfo => !!t && ids.includes(t.id)),
    })
  }
  const daVenda = new Set(vendas.flatMap((v) => v.pagamentos.map((x) => x.id)))
  const restantes = pagamentos.filter((x) => !daVenda.has(x.id))
  const nomesProd = restantes.some((x) => x.produto_id)
    ? await lista<{ id: number; produto: string | null }>(db().from("produtos").select("id, produto").in("id", restantes.filter((x) => x.produto_id).map((x) => x.produto_id!)))
    : []
  const outros: Outro[] = restantes.map((x) => ({
    pagamento: x,
    transacao: tx(x.transacao_id),
    descricao: x.produto_id ? (nomesProd.find((n) => n.id === x.produto_id)?.produto ?? "Aparelho") : x.pedido_id ? `Pedido #${x.pedido_id}` : "Venda avulsa de adicional",
  }))

  const escolha = await perguntarBrick(vendas, outros)
  if (!escolha) throw new ExclusaoCancelada()

  // 1) Ajusta o Brick (solta a ligação ou desfaz as vendas)
  const refazer: (() => Promise<void>)[] = []
  const desfazendo = escolha !== "so-transacao" ? vendas : []
  const soltar = pagamentos.filter((x) => !desfazendo.some((v) => v.pagamentos.some((y) => y.id === x.id)))
  try {
    if (soltar.length) {
      ok(await db().from("brick_pagamentos").update({ transacao_id: null }).in("id", soltar.map((x) => x.id)))
      refazer.push(async () => {
        for (const x of soltar) await db().from("brick_pagamentos").update({ transacao_id: x.transacao_id }).eq("id", x.id)
      })
    }
    for (const v of desfazendo) refazer.push(await desfazerVenda(v, escolha === "limpar"))
  } catch (e) {
    for (const f of refazer.reverse()) await f().catch(() => undefined)
    throw e
  }

  // 2) Exclui; se falhar, o Brick volta como estava
  try {
    await excluir()
  } catch (e) {
    for (const f of [...refazer].reverse()) await f().catch(() => undefined)
    throw e
  }

  // 3) Desfazer a exclusão: quando as transações voltarem, refaz o Brick
  const ligadas = [...new Set(pagamentos.map((x) => x.transacao_id!))]
  aoRecriarTransacoes(ligadas, async () => {
    for (const f of [...refazer].reverse()) await f()
  })

  const resumo = !desfazendo.length
    ? "Estava ligada ao Brick: o registro continua lá, sem a transação."
    : desfazendo.length === 1
      ? `Venda desfeita: ${desfazendo[0].produto.produto ?? "aparelho"} voltou a Disponível${escolha === "manter" ? " (com os dados da venda guardados)" : ""}.`
      : `${desfazendo.length} vendas desfeitas: os aparelhos voltaram a Disponível.`
  if (opcoes.avisar !== false) toast.info("Brick", { description: resumo })
  void queryClient.invalidateQueries({ queryKey: ["brick"] })
  return resumo
}
