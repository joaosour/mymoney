// Peças comuns das telas de "carteira especial" (Reserva financeira e Flash): saldo, histórico,
// formulário de movimento e a conversão de registros do banco em transferência espelhada.
//
// Lógica da conversão (ex.: "Pix enviado - FLASH TECNOLOGIA" no Nubank):
//  - o registro do banco vira transferencia_saida (se era despesa) ou transferencia_entrada (se era receita);
//  - cria o espelho na conta especial com a natureza oposta, mesmo valor/data/hora/status e o mesmo vinculo_id;
//  - os dois pedidos vão juntos (em paralelo); o saldo do banco não muda, o da conta especial passa a contar.
import { useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDownLeftIcon, ArrowUpRightIcon, Link2Icon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoHora, horaValida } from "@/components/CampoHora"
import { CampoCategoria } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { oferecerBaixa } from "@/components/JaLancado"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { EscolherNivel } from "@/components/acerto"
import { Switch } from "@/components/ui/switch"
import { criarEmprestimo, excluirEmprestimo, marcarForaDosGastos, salvarMeta, saldoDaConta, useInvalidarAcerto, type NivelAcerto } from "@/lib/emprestimos"
import { temEmprestimos } from "@/lib/hora"
import { formatarMoeda } from "@/lib/format"
import { comHora, compararRecentes, horaAgora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { ehEntrada, nomeDe, type Conta, type Entidade, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

const CHAVES_INVALIDAR = ["contas", "lancamentos", "extrato", "historico", "carteira-especial", "faturas-a-pagar"]

export function useInvalidarCarteira() {
  const qc = useQueryClient()
  return () => Promise.all(CHAVES_INVALIDAR.map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

/** Saldo de hoje de cada conta especial */
export function useSaldos(contas: Conta[]) {
  const hoje = hojeISO()
  return useQuery({
    queryKey: ["carteira-especial", "saldos", contas.map((c) => `${c.id}:${c.saldo_inicial}:${c.data_saldo_inicial}`).join(",")],
    enabled: contas.length > 0,
    queryFn: async () => {
      const valores = await Promise.all(contas.map((c) => saldoDaConta(c, hoje)))
      return Object.fromEntries(contas.map((c, i) => [c.id, valores[i]])) as Record<string, number>
    },
  })
}

/** Últimos movimentos das contas especiais */
export function useMovimentos(contaIds: string[]) {
  return useQuery({
    queryKey: ["carteira-especial", "movimentos", contaIds.join(",")],
    enabled: contaIds.length > 0 && !!supabase,
    queryFn: async () => {
      const r = await supabase!.from("transacoes").select("*").in("conta_id", contaIds).order("data", { ascending: false }).order("hora", { ascending: false, nullsFirst: false }).limit(200)
      if (r.error) throw new Error(r.error.message)
      return (r.data as Transacao[]).map((t) => ({ ...t, valor: Number(t.valor) })).sort(compararRecentes)
    },
  })
}

/**
 * Registros dos bancos (fora das contas especiais) que parecem movimentos da carteira e ainda não
 * foram convertidos (receita/despesa sem vínculo). `termos` são trechos da descrição (sem acento/caixa).
 */
export function useCandidatos(termos: string[], excluirContaIds: string[], dias = 120) {
  const desde = somarDias(hojeISO(), -dias)
  return useQuery({
    queryKey: ["carteira-especial", "candidatos", termos.join("|"), excluirContaIds.join(","), desde],
    enabled: termos.length > 0 && !!supabase,
    queryFn: async () => {
      const ou = termos.flatMap((t) => [`descricao.ilike.%${t.replace(/[,()]/g, " ")}%`, `apelido.ilike.%${t.replace(/[,()]/g, " ")}%`]).join(",")
      const r = await supabase!
        .from("transacoes")
        .select("*")
        .not("conta_id", "is", null)
        .in("natureza", ["receita", "despesa"])
        .is("vinculo_id", null)
        .gte("data", desde)
        .or(ou)
        .order("data", { ascending: false })
        .limit(100)
      if (r.error) throw new Error(r.error.message)
      return (r.data as Transacao[])
        .filter((t) => !excluirContaIds.includes(t.conta_id!))
        .map((t) => ({ ...t, valor: Number(t.valor) }))
        .sort(compararRecentes)
    },
  })
}

/** Converte o registro do banco em transferência com espelho na conta especial (2 pedidos em paralelo). */
export async function converterEmTransferencia(t: Transacao, destino: Conta, descricaoEspelho?: string) {
  if (!supabase) throw new Error("Sem conexão")
  const vinculo = crypto.randomUUID()
  const saiDoBanco = t.natureza === "despesa"
  const [a, b] = await Promise.all([
    supabase.from("transacoes").update({ natureza: saiDoBanco ? "transferencia_saida" : "transferencia_entrada", vinculo_id: vinculo }).eq("id", t.id),
    supabase
      .from("transacoes")
      .insert(
        comHora(
          {
            natureza: saiDoBanco ? "transferencia_entrada" : "transferencia_saida",
            descricao: descricaoEspelho ?? t.apelido ?? t.descricao,
            valor: t.valor,
            data: t.data,
            status: t.status,
            conta_id: destino.id,
            entidade: t.entidade,
            etiquetas: [],
            vinculo_id: vinculo,
          },
          t.hora ? t.hora.slice(0, 5) : null,
        ),
      )
      .select("id")
      .single(),
  ])
  if (a.error || b.error) throw new Error((a.error ?? b.error)!.message)
  const espelhoId = (b.data as { id: string }).id
  return async function desfazer() {
    await Promise.all([
      supabase!.from("transacoes").delete().eq("id", espelhoId),
      supabase!.from("transacoes").update({ natureza: t.natureza, vinculo_id: null }).eq("id", t.id),
    ])
  }
}

/** Cartão do saldo total com as contas */
export function CartaoSaldo({ titulo, contas, saldos, carregando, extra }: { titulo: string; contas: Conta[]; saldos?: Record<string, number>; carregando: boolean; extra?: React.ReactNode }) {
  const total = contas.reduce((s, c) => s + (saldos?.[c.id] ?? 0), 0)
  return (
    <Card className="gap-2 px-4 py-4">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      {carregando ? <Skeleton className="h-8 w-40" /> : <p className="text-2xl font-semibold tabular-nums">{formatarMoeda(total)}</p>}
      {contas.length > 1 && (
        <ul className="grid gap-1 text-xs">
          {contas.map((c) => (
            <li key={c.id} className="flex items-center gap-2">
              <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-4" />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.nome}</span>
              <span className="tabular-nums">{formatarMoeda(saldos?.[c.id] ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}
      {extra}
    </Card>
  )
}

/** Lista de movimentos (entrada verde, saída vermelha) */
export function ListaMovimentos({ itens, contas, carregando, vazio }: { itens: Transacao[] | undefined; contas: Conta[]; carregando: boolean; vazio: string }) {
  const nomeConta = (id: string | null) => contas.find((c) => c.id === id)?.nome ?? ""
  if (carregando) return <Skeleton className="h-40 rounded-xl" />
  if (!itens?.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{vazio}</p>
  return (
    <ul className="grid min-w-0 divide-y rounded-xl border bg-card">
      {itens.map((t) => {
        const entra = ehEntrada(t.natureza)
        return (
          <li key={t.id} className="flex min-w-0 items-center gap-3 px-3 py-2.5 text-sm">
            {entra ? <ArrowDownLeftIcon className="size-4 shrink-0 text-emerald-400" /> : <ArrowUpRightIcon className="size-4 shrink-0 text-rose-400" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{nomeDe(t)}</span>
              <span className="block text-[11px] text-muted-foreground">
                {dataCurta(t.data)}
                {t.hora ? ` ${t.hora.slice(0, 5)}` : ""}
                {contas.length > 1 ? ` · ${nomeConta(t.conta_id)}` : ""}
                {t.status === "pendente" ? " · previsto" : ""}
                {t.vinculo_id ? " · transferência" : ""}
              </span>
            </span>
            <span className={cn("shrink-0 font-medium tabular-nums", entra ? "text-emerald-400" : "text-rose-400")}>
              {entra ? "+" : "−"}
              {formatarMoeda(t.valor)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** Registros do banco a converter (ligar à carteira) */
export function ListaCandidatos({
  itens,
  contas,
  destino,
  destinoPara,
  descricaoEspelho,
  titulo,
}: {
  itens: Transacao[] | undefined
  contas: Conta[]
  destino: Conta | null
  /** Destino conforme o registro (ex.: saída do banco → Home office; entrada → Premiação) */
  destinoPara?: (t: Transacao) => Conta | null
  descricaoEspelho?: (t: Transacao) => string
  titulo: string
}) {
  const invalidar = useInvalidarCarteira()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const alvo = (t: Transacao) => destinoPara?.(t) ?? destino
  if (!itens?.length || (!destino && !destinoPara)) return null
  const banco = (id: string | null) => contas.find((c) => c.id === id)

  async function converter(t: Transacao) {
    const d = alvo(t)
    if (!d) return
    setOcupado(t.id)
    try {
      const desfazer = await converterEmTransferencia(t, d, descricaoEspelho?.(t))
      await invalidar()
      toast.success("Ligado", {
        description: `${nomeDe(t)} · ${formatarMoeda(t.valor)} agora conta em ${d.nome}`,
        action: botaoDesfazer(`Ligado: ${nomeDe(t)} · ${formatarMoeda(t.valor)}`, () => void desfazer().then(invalidar)),
      })
    } catch (e) {
      toast.error("Não foi possível ligar", { description: (e as Error).message })
    } finally {
      setOcupado(null)
    }
  }

  return (
    <section className="grid min-w-0 gap-2">
      <p className="text-sm font-medium">{titulo}</p>
      <ul className="grid min-w-0 divide-y rounded-xl border border-amber-500/30 bg-amber-500/5">
        {itens.map((t) => {
          const c = banco(t.conta_id)
          return (
            <li key={t.id} className="flex min-w-0 items-center gap-3 px-3 py-2.5 text-sm">
              <BancoLogo banco={c?.banco} de={c?.id} tamanho="sm" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{nomeDe(t)}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {dataCurta(t.data)} · {c?.nome} · {t.natureza === "despesa" ? "saiu do banco" : "entrou no banco"}
                  {alvo(t) ? ` → ${alvo(t)!.nome}` : ""}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-medium tabular-nums">{formatarMoeda(t.valor)}</span>
                <Button size="sm" variant="outline" className="mt-1 h-7 px-2 text-xs" disabled={ocupado === t.id} onClick={() => void converter(t)}>
                  <Link2Icon /> Ligar
                </Button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export type TipoMovimento = {
  id: string
  rotulo: string
  /** de onde sai / para onde vai: "banco" (escolhe a conta), "especial" ou nada (receita/despesa simples) */
  de: "banco" | "especial" | null
  para: "banco" | "especial" | null
  descricao: string
  /** Pede categoria (receita/despesa simples) */
  categoria?: "receita" | "despesa"
  /** Categoria que já vem marcada */
  categoriaPadrao?: string | null
  /** Gasto: oferece "outra pessoa usou" (vai para o Acerto de contas) */
  outraPessoa?: boolean
}

/** Formulário de movimento (guardar, resgatar, recarga, gasto...) */
export function MovimentoDialog({
  tipo,
  especial,
  contasBanco,
  entidade,
  onFechar,
}: {
  tipo: TipoMovimento | null
  especial: Conta | null
  contasBanco: Conta[]
  entidade: Entidade
  onFechar: () => void
}) {
  return (
    <Dialog open={!!tipo} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">
        {tipo && especial && <FormMovimento key={tipo.id} tipo={tipo} especial={especial} contasBanco={contasBanco} entidade={entidade} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function FormMovimento({ tipo, especial, contasBanco, entidade, onFechar }: { tipo: TipoMovimento; especial: Conta; contasBanco: Conta[]; entidade: Entidade; onFechar: () => void }) {
  const invalidar = useInvalidarCarteira()
  const precisaBanco = tipo.de === "banco" || tipo.para === "banco"
  const [bancoId, setBancoId] = useState<string | null>(contasBanco.find((c) => c.entidade_padrao === entidade)?.id ?? contasBanco[0]?.id ?? null)
  const [valor, setValor] = useState<number | null>(null)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState(horaAgora().slice(0, 5))
  const [descricao, setDescricao] = useState(tipo.descricao)
  const [categoriaId, setCategoriaId] = useState<string | null>(tipo.categoriaPadrao ?? null)
  const [salvando, setSalvando] = useState(false)
  // Outra pessoa usou o cartão: o gasto sai do saldo, mas vai para o Acerto de contas
  const invalidarAcerto = useInvalidarAcerto()
  const podeOutra = !!tipo.outraPessoa && temEmprestimos()
  const [outra, setOutra] = useState(false)
  const [pessoa, setPessoa] = useState("")
  const [nivel, setNivel] = useState<NivelAcerto>("A")
  const [previsao, setPrevisao] = useState("")
  const ok =
    !!valor && valor > 0 && !!data && !!descricao.trim() && (!precisaBanco || !!bancoId) && (!hora || !!horaValida(hora)) && (!outra || !!pessoa.trim())

  const linhas = useMemo(() => {
    if (!valor) return []
    const status = data > hojeISO() ? "pendente" : "pago"
    const vinculo = tipo.de && tipo.para ? crypto.randomUUID() : null
    const base = { descricao: descricao.trim(), valor, data, status, entidade, etiquetas: [], ...(vinculo ? { vinculo_id: vinculo } : {}) }
    const idDe = tipo.de === "banco" ? bancoId : tipo.de === "especial" ? especial.id : null
    const idPara = tipo.para === "banco" ? bancoId : tipo.para === "especial" ? especial.id : null
    const out: Record<string, unknown>[] = []
    if (idDe) out.push(comHora({ ...base, natureza: idPara ? "transferencia_saida" : "despesa", conta_id: idDe, ...(idPara ? {} : { categoria_id: categoriaId }) }, horaValida(hora)))
    if (idPara) out.push(comHora({ ...base, natureza: idDe ? "transferencia_entrada" : "receita", conta_id: idPara, ...(idDe ? {} : { categoria_id: categoriaId }) }, horaValida(hora)))
    return out
  }, [valor, data, hora, descricao, bancoId, categoriaId, tipo, especial.id, entidade])

  async function salvar() {
    if (!supabase || !ok || !linhas.length) return
    setSalvando(true)
    try {
      // Uma única chamada com as 1 ou 2 linhas
      const r = await supabase.from("transacoes").insert(linhas).select("id")
      if (r.error) throw new Error(r.error.message)
      const ids = (r.data as { id: string }[]).map((x) => x.id)
      let empId: string | null = null
      if (podeOutra && outra) {
        const emp = await criarEmprestimo(
          {
            descricao: `${pessoa.trim()}: ${descricao.trim()}`,
            valor: valor!,
            data,
            credor: especial.nome,
            credor_conta_id: especial.id,
            devedor: pessoa.trim(),
            devedor_conta_id: null,
            ...(nivel === "D" ? { status: "ignorado" as const } : {}),
          },
          { ids, papel: "origem" },
        )
        empId = emp.id
        // Não é gasto seu: fica fora dos gastos e do orçamento
        await marcarForaDosGastos(ids, true)
        if (nivel !== "A" && nivel !== "D") await salvarMeta(emp.id, { nivel, previsao: previsao || null })
        else if (previsao) await salvarMeta(emp.id, { previsao })
        await invalidarAcerto()
      }
      await invalidar()
      const aviso = toast.success(`${tipo.rotulo}: ${formatarMoeda(valor!)}`, {
        description: empId ? `${pessoa.trim()} vai devolver: está no Acerto de contas (nível ${nivel})` : undefined,
        action: botaoDesfazer(`${tipo.rotulo}: ${formatarMoeda(valor!)}`, () =>
            void (async () => {
              if (empId) await excluirEmprestimo(empId)
              await supabase!.from("transacoes").delete().in("id", ids)
              await invalidar()
              await invalidarAcerto()
            })(), `O lançamento será apagado${empId ? ", e o empréstimo sai do Acerto de contas" : ""}.`),
      })
      onFechar()
      void oferecerBaixa(ids, aviso)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const rotuloBanco = tipo.de === "banco" ? "Sai de qual banco?" : "Vai para qual banco?"
  return (
    <>
      <DialogHeader>
        <DialogTitle>{tipo.rotulo}</DialogTitle>
        <DialogDescription>
          {tipo.de === "especial" ? `Sai de ${especial.nome}` : tipo.para === "especial" ? `Entra em ${especial.nome}` : especial.nome}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        {precisaBanco && (
          <div className="grid gap-1.5">
            <Label>{rotuloBanco}</Label>
            <div className="flex flex-wrap gap-1.5">
              {contasBanco.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBancoId(c.id)}
                  className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm text-muted-foreground", bancoId === c.id && "border-primary bg-primary/10 text-foreground")}
                >
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="mov-valor">Valor</Label>
          <MoneyInput id="mov-valor" value={valor} onValueChange={setValor} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="mov-data">Data</Label>
            <Input id="mov-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="mov-hora">Hora</Label>
            <CampoHora id="mov-hora" value={hora} onChange={setHora} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="mov-desc">Descrição</Label>
          <Input id="mov-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} autoComplete="off" />
        </div>
        {tipo.categoria && (
          <div className="grid gap-1.5">
            <Label>Categoria</Label>
            <CampoCategoria tipo={tipo.categoria} valor={categoriaId} onChange={setCategoriaId} />
          </div>
        )}
        {podeOutra && (
          <div className="grid gap-3 rounded-lg border p-3">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                Outra pessoa usou
                <span className="block text-xs text-muted-foreground">Ela vai te devolver: vai para o Acerto de contas e não conta nos seus gastos.</span>
              </span>
              <Switch checked={outra} onCheckedChange={setOutra} />
            </label>
            {outra && (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor="mov-pessoa">Quem usou</Label>
                  <Input id="mov-pessoa" value={pessoa} onChange={(e) => setPessoa(e.target.value)} placeholder="Ex.: Mãe" autoComplete="off" />
                </div>
                <div className="grid gap-1.5">
                  <Label>Nível</Label>
                  <EscolherNivel valor={nivel} onMudar={setNivel} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="mov-prev">Previsão de pagamento (opcional)</Label>
                  <Input id="mov-prev" type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} className="min-w-0" />
                </div>
              </>
            )}
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!ok || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}
