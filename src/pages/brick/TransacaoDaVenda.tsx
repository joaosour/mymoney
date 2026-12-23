// Venda do Brick → transação do recebimento: abre um formulário já preenchido (conta do Mercado
// Pago, Empresa, hora de 30 min atrás, descrição com o aparelho...) e, ao salvar, cria a receita e
// liga à venda (brick_pagamentos). O que vem preenchido é ajustável em Configurações → Brick.
// Também serve para a compra (tipo "compra"): ao cadastrar um aparelho, lança a despesa da compra
// já preenchida e liga ao produto (transação da compra).
import { useEffect, useMemo, useState } from "react"
import { CheckCircle2Icon, ClockIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoHora, horaValida } from "@/components/CampoHora"
import { CampoCategoria, CampoEntidade, CampoEtiquetas } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useInvalidarTudo, type ProdutoBrick } from "@/lib/api-brick"
import { VENDA_TRANSACAO_PADRAO, useConfiguracoes, type ConfigVendaTransacao } from "@/lib/api-extrato"
import { useCategorias } from "@/lib/api"
import { useContas } from "@/lib/api-lancamentos"
import { ligarTransacao } from "@/lib/api-pedidos"
import { dataCurta, hojeISO, proximoDiaUtil } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { comHora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import type { Conta, Entidade, Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

export type VendaParaTransacao = {
  produto: ProdutoBrick
  valor: number
  data: string
  /** "compra": despesa da compra do aparelho; "devolucao": dinheiro devolvido ao cliente (padrão: venda) */
  tipo?: "venda" | "compra" | "devolucao" | "custo"
  /** Custo adicional do aparelho (manutenção, peça…): a despesa fica ligada a ele */
  custo?: { id: number; descricao: string; tipo: "manutencao" | "peca" | "frete" | "acessorio" | "outro" }
  /** Venda avulsa (carregador, cabo…): a receita fica ligada a ela, não a um aparelho */
  avulsa?: { id: number }
  /** Hora da venda ("HH:MM"); sem ela, usa a de agora (menos os minutos configurados) */
  hora?: string
  /** Data da venda, quando o dinheiro cai em outro dia (`data` é a do recebimento, ex.: cartão no dia seguinte) */
  dataVenda?: string
  /** "1 de 2": recebimentos em datas diferentes abrem um depois do outro */
  parte?: string
}

export { proximoDiaUtil }

/** Hora de agora menos `min` minutos (não volta para o dia anterior) */
function horaMenos(min: number) {
  const d = new Date(Date.now() - min * 60_000)
  if (d.toDateString() !== new Date().toDateString()) return "00:00"
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** Conta padrão: a escolhida em Configurações; senão a do Mercado Pago; senão a primeira da empresa */
export function contaPadraoDaVenda(contas: Conta[], cfg: ConfigVendaTransacao) {
  return (
    contas.find((c) => c.id === cfg.contaId) ??
    contas.find((c) => c.banco === "mercadopago" || /mercado\s*pago/i.test(c.nome)) ??
    contas.find((c) => c.entidade_padrao === "empresa") ??
    contas[0] ??
    null
  )
}

export function descricaoDaVenda(modelo: string, p: ProdutoBrick, valor: number) {
  return (modelo || VENDA_TRANSACAO_PADRAO.descricao)
    .replace(/\{produto\}/g, p.produto ?? "aparelho")
    .replace(/\{comprador\}/g, p.comprador ?? "")
    .replace(/\{valor\}/g, formatarMoeda(valor))
    .replace(/\s+·\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

export function TransacaoDaVendaDialog({ venda, onFechar }: { venda: VendaParaTransacao | null; onFechar: () => void }) {
  return (
    <Dialog open={!!venda} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        {venda && <Form key={venda.produto.id} venda={venda} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function Form({ venda, onFechar }: { venda: VendaParaTransacao; onFechar: () => void }) {
  const config = useConfiguracoes()
  const cfg = useMemo(() => ({ ...VENDA_TRANSACAO_PADRAO, ...(config.data?.vendaTransacao ?? {}) }), [config.data])
  const contas = useContas()
  const invalidar = useInvalidarTudo()
  const lista = contas.data ?? []
  const padrao = contaPadraoDaVenda(lista, cfg)
  const [contaId, setContaId] = useState<string | null>(padrao?.id ?? null)
  const contaEfetiva = contaId ?? padrao?.id ?? null
  const devolucao = venda.tipo === "devolucao"
  const custo = venda.tipo === "custo" ? venda.custo : undefined
  // Dinheiro saindo (compra do aparelho, devolução ao cliente ou custo adicional): despesa
  const compra = venda.tipo === "compra" || devolucao || !!custo
  // Recebimento em outro dia que a venda: ainda não caiu se for depois de hoje
  const recebeDepois = !!venda.dataVenda && venda.data !== venda.dataVenda
  const [situacao, setSituacao] = useState<"pago" | "pendente" | null>(compra ? "pago" : recebeDepois ? (venda.data > hojeISO() ? "pendente" : "pago") : cfg.situacao)
  const [valor, setValor] = useState<number | null>(venda.valor || null)
  const [data, setData] = useState(venda.data || hojeISO())
  const [hora, setHora] = useState(recebeDepois ? "" : (venda.hora ?? (venda.data === hojeISO() ? horaMenos(compra ? 0 : cfg.minutosAntes) : "")))
  const [descricao, setDescricao] = useState(() =>
    custo
      ? `${custo.descricao} · ${venda.produto.produto ?? "aparelho"}`
      : devolucao
      ? `Devolução ao cliente${venda.produto.comprador ? ` ${venda.produto.comprador}` : ""} · ${venda.produto.produto ?? "aparelho"}`
      : compra
        ? `Compra ${venda.produto.produto ?? "aparelho"}`
        : descricaoDaVenda(cfg.descricao, venda.produto, venda.valor),
  )
  // Categoria e etiquetas padrão são as da venda (receita): na compra começam vazias
  const [categoriaId, setCategoriaId] = useState<string | null>(compra ? null : cfg.categoriaId)
  // iPhone: categoria "Compra iPhone" / "Venda iPhone" (as do Brick) já vem marcada, se existir
  const categorias = useCategorias(compra ? "despesa" : "receita")
  const [tocouCategoria, setTocouCategoria] = useState(false)
  const ehIphone = /iphone/i.test(`${venda.produto.produto ?? ""} ${venda.produto.categoria ?? ""}`)
  useEffect(() => {
    if (tocouCategoria || (!ehIphone && !devolucao && !custo) || categoriaId || !categorias.data) return
    // Devolução: a categoria de estorno/devolução ao cliente, se existir; custo: manutenção/conserto
    if (custo) {
      // Uma de manutenção/conserto do iPhone/celular/Brick (nunca a da moto); senão, a da compra do
      // aparelho (o custo é parte dele) ou, para acessório, a de compra de acessórios
      const nomes = categorias.data.map((c) => ({ id: c.id, n: c.nome.trim() }))
      const servico = /manuten|consert|reparo|assist|pe[cç]a/i
      const doAparelho = /iphone|celular|brick|aparelho/i
      const achada =
        (custo.tipo === "acessorio" ? nomes.find((c) => /^compra\s*(de\s*)?acess/i.test(c.n)) : undefined) ??
        nomes.find((c) => servico.test(c.n) && doAparelho.test(c.n)) ??
        nomes.find((c) => /^compra\s*(de\s*)?iphone/i.test(c.n))
      if (achada) setCategoriaId(achada.id)
      return
    }
    const nome = devolucao
      ? /estorno|devolu|ressarc/i
      : compra ? /^compra\s*(de\s*)?iphone/i : /^venda\s*(de\s*)?iphone/i
    const achada = categorias.data.find((c) => nome.test(c.nome.trim()))
    if (achada) setCategoriaId(achada.id)
  }, [categorias.data, tocouCategoria, ehIphone, categoriaId, compra, devolucao, custo])
  const [entidade, setEntidade] = useState<Entidade>(compra ? "empresa" : cfg.entidade)
  const [etiquetas, setEtiquetas] = useState<string[]>(compra ? [] : cfg.etiquetas)
  const [salvando, setSalvando] = useState(false)

  function escolherSituacao(s: "pago" | "pendente") {
    setSituacao(s)
    // Cartão/pagamento que só cai no dia útil seguinte: previsto já vai para lá (se a data do
    // recebimento já veio da venda, fica como está)
    if (recebeDepois) return
    if (s === "pendente" && !compra && cfg.previstoProximoDiaUtil && data === (venda.data || hojeISO())) setData(proximoDiaUtil(data))
    if (s === "pago" && data !== (venda.data || hojeISO()) && data === proximoDiaUtil(venda.data || hojeISO())) setData(venda.data || hojeISO())
  }

  const motivos = [
    !situacao && (compra ? "escolha se o dinheiro já saiu (concluído) ou ainda vai sair (previsto)" : "escolha se o dinheiro já caiu (concluído) ou ainda vai cair (previsto)"),
    !contaEfetiva && "escolha a conta",
    !(valor && valor > 0) && "informe o valor",
    !data && "informe a data",
    !descricao.trim() && "informe a descrição",
    hora && !horaValida(hora) && "hora inválida",
  ]

  async function salvar() {
    if (!supabase || motivos.some(Boolean) || !contaEfetiva || !valor || !situacao) return
    setSalvando(true)
    try {
      const linha = comHora(
        {
          natureza: compra ? "despesa" : "receita",
          descricao: descricao.trim(),
          valor,
          data,
          status: situacao,
          conta_id: contaEfetiva,
          categoria_id: categoriaId,
          entidade,
          etiquetas,
          observacao: venda.avulsa
            ? `Venda avulsa Brick #${venda.avulsa.id}${venda.produto.comprador ? ` · ${venda.produto.comprador}` : ""}`
            : custo
            ? `Custo adicional · Brick #${venda.produto.id}`
            : devolucao
            ? `Devolução ao cliente · Brick #${venda.produto.id}`
            : compra
            ? `Compra Brick #${venda.produto.id}`
            : `Venda Brick #${venda.produto.id}${venda.produto.comprador ? ` · ${venda.produto.comprador}` : ""}`,
        },
        horaValida(hora),
      )
      const r = await supabase.from("transacoes").insert(linha).select("*").single()
      if (r.error) throw new Error(r.error.message)
      const criada = { ...(r.data as Transacao), valor: Number((r.data as Transacao).valor) }
      try {
        if (venda.avulsa) {
          const l = await supabase.from("brick_pagamentos").insert({ venda_adicional_id: venda.avulsa.id, tipo: "venda", metodo: "pix", valor, data, transacao_id: criada.id })
          if (l.error) throw new Error(l.error.message)
        } else if (custo) {
          const l = await supabase.from("brick_custos_adicionais").update({ transacao_id: criada.id }).eq("id", custo.id)
          if (l.error) throw new Error(l.error.message)
        } else if (devolucao) {
          // Devolução: fica só no extrato (a observação diz de qual aparelho)
        } else if (compra) {
          // Compra: vira a "transação da compra" do aparelho
          const l = await supabase.from("produtos").update({ compra_transacao_id: criada.id }).eq("id", venda.produto.id)
          if (l.error) throw new Error(l.error.message)
        } else await ligarTransacao({ produtoId: venda.produto.id }, "venda", criada, valor)
      } catch (e) {
        // Sem a ligação a transação fica sozinha: avisa, mas não apaga o que foi lançado
        toast.warning(`Transação lançada, mas não foi ligada ${custo ? "ao custo" : compra ? "ao aparelho" : "à venda"}`, { description: (e as Error).message })
      }
      await invalidar()
      toast.success(custo ? "Custo lançado no extrato" : devolucao ? "Devolução lançada no extrato" : compra ? "Transação da compra lançada" : "Transação da venda lançada", {
        description: `${descricao.trim()} · ${formatarMoeda(valor)} · ${situacao === "pago" ? "concluída" : "prevista"}`,
        action: botaoDesfazer(`${descricao.trim()} · ${formatarMoeda(valor)}`, () =>
            void (async () => {
              if (custo) await supabase!.from("brick_custos_adicionais").update({ transacao_id: null }).eq("id", custo.id)
              if (compra && !devolucao && !custo) await supabase!.from("produtos").update({ compra_transacao_id: null }).eq("id", venda.produto.id)
              await supabase!.from("brick_pagamentos").delete().eq("transacao_id", criada.id)
              await supabase!.from("transacoes").delete().eq("id", criada.id)
              await invalidar()
            })(), "O lançamento será apagado do extrato."),
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível lançar a transação", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {custo ? "Custo no extrato" : devolucao ? "Dinheiro devolvido ao cliente" : compra ? "Transação da compra" : "Transação da venda"}
          {venda.parte ? ` (${venda.parte})` : ""}
        </DialogTitle>
        <DialogDescription>
          {venda.produto.produto} · {formatarMoeda(venda.valor)}. Confira e salve: {custo ? "entra como despesa da empresa, ligada a este custo do aparelho." : devolucao ? "entra no extrato como despesa da empresa." : <>fica ligada {compra ? "ao aparelho (transação da compra)" : "à venda"}.</>}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        {recebeDepois && (
          <p className="rounded-lg border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-xs text-sky-200">
            Venda em {dataCurta(venda.dataVenda!)} · recebimento em {dataCurta(venda.data)}: a transação entra no extrato na data em que o dinheiro cai.
          </p>
        )}
        {/* A pergunta principal: já caiu ou ainda vai cair? */}
        <div className="grid gap-2">
          <Label>{compra ? "O dinheiro já saiu?" : "O dinheiro já caiu?"}</Label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => escolherSituacao("pago")}
              className={cn(
                "flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-medium text-muted-foreground",
                situacao === "pago" && "border-emerald-500/60 bg-emerald-500/15 text-emerald-300",
              )}
            >
              <CheckCircle2Icon className="size-5" /> Concluído
              <span className="text-[11px] font-normal">{compra ? "já saiu da conta" : "já está na conta"}</span>
            </button>
            <button
              type="button"
              onClick={() => escolherSituacao("pendente")}
              className={cn(
                "flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-medium text-muted-foreground",
                situacao === "pendente" && "border-amber-500/60 bg-amber-500/15 text-amber-300",
              )}
            >
              <ClockIcon className="size-5" /> Previsto
              <span className="text-[11px] font-normal">{compra ? "sai depois (ex.: boleto)" : "cai depois (ex.: cartão)"}</span>
            </button>
          </div>
        </div>

        <div className="grid gap-2">
          <Label>Conta</Label>
          <ToggleGroup type="single" variant="outline" value={contaEfetiva ?? ""} onValueChange={(v) => v && setContaId(v)} className="w-full flex-wrap">
            {lista.map((c) => (
              <ToggleGroupItem key={c.id} value={c.id} className="min-w-0 shrink grow basis-[calc(50%-0.25rem)] justify-start gap-1.5">
                <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5 shrink-0" />
                <span className="min-w-0 truncate">{c.nome}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="tv-valor">Valor</Label>
            <MoneyInput id="tv-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="tv-data">Data</Label>
            <Input id="tv-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
          </div>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="tv-hora">Hora</Label>
          <CampoHora id="tv-hora" value={hora} onChange={setHora} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="tv-desc">Descrição</Label>
          <Input id="tv-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} autoComplete="off" />
        </div>
        <div className="grid gap-1.5">
          <Label>De quem</Label>
          <CampoEntidade valor={entidade} onChange={setEntidade} />
        </div>
        <div className="grid gap-1.5">
          <Label>Categoria</Label>
          <CampoCategoria
            tipo={compra ? "despesa" : "receita"}
            valor={categoriaId}
            onChange={(v) => {
              setTocouCategoria(true)
              setCategoriaId(v)
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Etiquetas</Label>
          <CampoEtiquetas valor={etiquetas} onChange={setEtiquetas} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Agora não
        </Button>
        <Button disabled={salvando} onClickCapture={barrarSe(motivos)} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Salvar transação"}
        </Button>
      </DialogFooter>
    </>
  )
}
