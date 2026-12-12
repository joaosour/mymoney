// "Empréstimo / troca", na tela de detalhes do registro (junta a antiga "troca" e o "valor
// emprestado"): o registro vai para o Acerto de contas com quem deve a quem, pode lançar a volta
// prevista e diz se conta nos gastos (empréstimo a alguém não conta; compra da empresa paga com
// conta pessoal conta).
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { ArrowRightIcon, CalendarClockIcon, CheckCircle2Icon, HandCoinsIcon, LinkIcon, UnlinkIcon } from "lucide-react"
import { toast } from "sonner"

import { CadastrarVolta, EscolherResolucao, VincularVolta, type DadosVolta } from "@/components/ResolverRegistro"
import { FORA, NivelBadge, NovoEmprestimoDialog, PrevisaoDialog, SituacaoBadge } from "@/components/acerto"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useCartoes } from "@/lib/api"
import { useContas } from "@/lib/api-lancamentos"
import { supabase } from "@/lib/supabase"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta } from "@/lib/datas"
import { desfazerDesde, marcoSeguro } from "@/lib/desfazer"
import { atualizarQuitacao, desvincularRegistro, marcarForaDosGastos, useEmprestimos, useInvalidarAcerto } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { temColunaTroca, temEmprestimos } from "@/lib/hora"
import { cadastrarVolta, desfazerResolucao, resolucaoDe, resolverComLancamento, resolverSemLancamento, type Candidato, type Resolucao } from "@/lib/resolucao"
import { ehEntrada, nomeDe, type Transacao } from "@/lib/tipos"

export function EmprestimoRegistro({ item }: { item: Transacao }) {
  const navigate = useNavigate()
  const contas = useContas()
  const emprestimos = useEmprestimos()
  const invalidar = useInvalidarAcerto()
  const [criando, setCriando] = useState(false)
  const [prevendo, setPrevendo] = useState(false)
  // Mudam nesta tela: guarda aqui em vez de usar os do registro aberto
  const [empId, setEmpId] = useState<string | null>(item.emprestimo_id ?? null)
  const [foraDosGastos, setForaDosGastos] = useState(!!item.troca)
  // Já resolvido por fora (sem ir para o Acerto): sem lançamento ou ligado à volta
  const [resolucao, setResolucao] = useState<Resolucao | null>(() => resolucaoDe(item))
  const [usoPessoal, setUsoPessoal] = useState(item.uso_pessoal ?? null)
  const [escolhendo, setEscolhendo] = useState(false)
  const [vinculando, setVinculando] = useState(false)
  const [cadastrando, setCadastrando] = useState(false)
  if (!temEmprestimos()) return null

  const emp = emprestimos.data?.find((e) => e.id === empId)
  const cartoes = useCartoes()
  // Compra no cartão: quem recebe de volta é a conta que paga a fatura
  const cartao = cartoes.data?.find((c) => c.id === item.cartao_id)
  const conta = contas.data?.find((c) => c.id === (item.conta_id ?? cartao?.conta_pagamento_id))
  // Compra parcelada: todas as parcelas (para a pessoa dever a compra inteira)
  const parcelas = useQuery({
    queryKey: ["lancamentos", "parcelas-do-grupo", item.parcelamento_id],
    enabled: !!supabase && !!item.parcelamento_id,
    queryFn: async () => {
      const r = await supabase!.from("transacoes").select("id, valor, emprestimo_id").eq("parcelamento_id", item.parcelamento_id!)
      if (r.error) throw new Error(r.error.message)
      const livres = (r.data as { id: string; valor: number; emprestimo_id: string | null }[]).filter((t) => !t.emprestimo_id || t.id === item.id)
      return { ids: livres.map((t) => t.id), total: Math.round(livres.reduce((a, t) => a + Number(t.valor), 0) * 100) / 100 }
    },
  })
  const voltaId = resolucao?.tipo === "com-lancamento" ? resolucao.volta_id : null
  // O registro da volta (quando ligado) e, se este registro é a volta de outro, qual
  const ligacoes = useQuery({
    queryKey: ["lancamentos", "volta-ligada", item.id, voltaId],
    enabled: !!supabase,
    queryFn: async () => {
      const campos = "id, descricao, apelido, valor, data"
      const [volta, origem] = await Promise.all([
        voltaId ? supabase!.from("transacoes").select(campos).eq("id", voltaId).maybeSingle() : Promise.resolve({ data: null, error: null }),
        supabase!.from("transacoes").select(campos).eq("uso_pessoal_correcao_id", item.id).limit(1).maybeSingle(),
      ])
      type T = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data">
      return { volta: (volta.data as T | null) ?? null, voltaDe: (origem.data as T | null) ?? null }
    },
  })
  const entra = ehEntrada(item.natureza) || item.natureza === "estorno"
  const ligado = !!empId
  // Atual (o registro aberto pode estar desatualizado depois de mudar aqui)
  const atual = { ...item, emprestimo_id: empId, troca: foraDosGastos, uso_pessoal: usoPessoal, uso_pessoal_correcao_id: voltaId }

  async function resolver(fazer: () => Promise<unknown>, mensagem: string, linhas: string[]) {
    const marco = await marcoSeguro()
    try {
      await fazer()
      await invalidar()
      avisarFeito({ mensagem, linhas, descricaoSaldo: nomeDe(item), desfazer: marco === null ? null : () => desfazerDesde(marco) })
      return true
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
      return false
    }
  }
  const resolvidoLocal = (r: Resolucao) => {
    setResolucao(r)
    setForaDosGastos(true)
    if (item.entidade === "empresa" || usoPessoal) setUsoPessoal("corrigido")
  }
  const textoLucro = item.entidade === "empresa" || item.uso_pessoal ? ["Não abate do lucro real do Brick"] : []

  async function semLancamento() {
    setEscolhendo(false)
    if (await resolver(() => resolverSemLancamento(atual), "Marcado como já resolvido", ["Sem lançamento, fora do Acerto de contas", "Não conta nos gastos", ...textoLucro]))
      resolvidoLocal({ tipo: "sem-lancamento" })
  }
  async function vincular(c: Candidato) {
    if (await resolver(() => resolverComLancamento(atual, c.id), "Ligado à volta", [`${nomeDe(c)} · ${formatarMoeda(c.valor)} em ${dataCurta(c.data)}`, "Os dois saem dos gastos e receitas", ...textoLucro])) {
      setVinculando(false)
      resolvidoLocal({ tipo: "com-lancamento", volta_id: c.id })
    }
  }
  async function cadastrar(d: DadosVolta) {
    let id = ""
    if (await resolver(async () => (id = await cadastrarVolta(atual, d)), "Volta lançada e ligada", [`${d.descricao} · ${formatarMoeda(d.valor)} em ${dataCurta(d.data)}`, ...textoLucro])) {
      setCadastrando(false)
      resolvidoLocal({ tipo: "com-lancamento", volta_id: id })
    }
  }
  async function desfazerResolvido() {
    if (await resolver(() => desfazerResolucao(atual), "Deixou de estar resolvido", ["O registro volta a contar nos gastos", ...(usoPessoal === "corrigido" ? ["Uso pessoal volta para “a repor”"] : [])])) {
      setResolucao(null)
      setForaDosGastos(false)
      if (usoPessoal === "corrigido") setUsoPessoal("pendente")
    }
  }
  const previstas = (emp?.movimentos ?? []).filter((m) => m.emprestimo_papel === "devolucao" && m.status === "pendente")

  async function desligar() {
    const marco = await marcoSeguro()
    try {
      const id = empId
      if (id) {
        await desvincularRegistro(item.id)
        await atualizarQuitacao(id)
      }
      if (foraDosGastos) await marcarForaDosGastos([item.id], false)
      setEmpId(null)
      setForaDosGastos(false)
      await invalidar()
      avisarFeito({
        mensagem: "Saiu do Acerto de contas",
        linhas: [id ? "O empréstimo continua lá; só este registro deixou de estar ligado" : "Deixou de ser troca", "O registro volta a contar nos gastos"],
        descricaoSaldo: nomeDe(item),
        desfazer:
          marco === null
            ? null
            : async () => {
                await desfazerDesde(marco)
                if (id) await atualizarQuitacao(id)
              },
      })
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  async function mudarGastos(conta_: boolean) {
    setForaDosGastos(!conta_)
    try {
      await marcarForaDosGastos([item.id], !conta_)
      await invalidar()
      avisarFeito({
        mensagem: conta_ ? "Volta a contar nos gastos" : "Fora dos gastos",
        linhas: [nomeDe(item)],
        descricaoSaldo: nomeDe(item),
        desfazer: () => marcarForaDosGastos([item.id], conta_),
      })
    } catch (e) {
      setForaDosGastos(conta_)
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <section className="grid min-w-0 gap-2 overflow-hidden rounded-xl border p-3">
      <label className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span className="min-w-0 flex-1">
          <HandCoinsIcon className="mr-1.5 inline size-4 text-sky-300" />
          Empréstimo / troca
          <span className="block text-xs break-words text-muted-foreground">
            Alguém vai devolver (ou você vai devolver a alguém): vai para o Acerto de contas. Se já resolveu, marque como resolvido (com ou sem lançamento).
          </span>
        </span>
        <Switch
          className="shrink-0"
          checked={ligado || !!resolucao}
          disabled={!temColunaTroca()}
          onCheckedChange={(v) => (v ? setEscolhendo(true) : ligado ? void desligar() : void desfazerResolvido())}
        />
      </label>

      {!ligado && resolucao && !ligacoes.data?.voltaDe && (
        <div className="grid gap-2 border-t pt-2 text-xs">
          <p className="flex items-start gap-1.5 text-emerald-300">
            <CheckCircle2Icon className="mt-px size-3.5 shrink-0" />
            <span className="min-w-0 break-words">
              {resolucao.tipo === "sem-lancamento" ? "Já resolvido, sem lançamento." : "Já voltou, ligado à volta."} Fora do Acerto de contas e dos gastos
              {item.entidade === "empresa" ? "; não abate do lucro real." : "."}
            </span>
          </p>
          {ligacoes.data?.volta && (
            <p className="flex min-w-0 items-center gap-1.5 rounded-lg bg-violet-500/[0.07] px-2.5 py-1.5 ring-1 ring-violet-400/15">
              <LinkIcon className="size-3.5 shrink-0 text-violet-300" />
              <span className="min-w-0 flex-1 truncate">Volta: {nomeDe(ligacoes.data.volta)}</span>
              <span className="shrink-0 tabular-nums">
                {formatarMoeda(ligacoes.data.volta.valor)} · {dataCurta(ligacoes.data.volta.data)}
              </span>
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {resolucao.tipo === "sem-lancamento" && (
              <Button size="sm" variant="outline" onClick={() => setVinculando(true)}>
                <LinkIcon /> Ligar à volta
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => void desfazerResolvido()}>
              <UnlinkIcon /> Desfazer
            </Button>
          </div>
        </div>
      )}

      {!ligado && ligacoes.data?.voltaDe && (
        <p className="flex min-w-0 items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground">
          <LinkIcon className="size-3.5 shrink-0 text-violet-300" />
          <span className="min-w-0 flex-1 truncate">
            É a volta de {nomeDe(ligacoes.data.voltaDe)} ({formatarMoeda(ligacoes.data.voltaDe.valor)} em {dataCurta(ligacoes.data.voltaDe.data)})
          </span>
        </p>
      )}

      <EscolherResolucao
        aberto={escolhendo}
        item={item}
        onFechar={() => setEscolhendo(false)}
        onEscolher={(e) => {
          setEscolhendo(false)
          if (e === "acerto") setCriando(true)
          else if (e === "sem-lancamento") void semLancamento()
          else if (e === "vincular") setVinculando(true)
          else setCadastrando(true)
        }}
      />
      {vinculando && <VincularVolta item={item} aberto onFechar={() => setVinculando(false)} onEscolher={vincular} />}
      <CadastrarVolta item={item} aberto={cadastrando} onFechar={() => setCadastrando(false)} onSalvar={cadastrar} />

      {emp && (
        <div className="grid gap-2 border-t pt-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 break-words">
              {emp.devedor} deve ao {emp.credor}: <strong className="tabular-nums">{formatarMoeda(emp.valor)}</strong>
              {emp.status === "pendente" && <span className="text-amber-300"> · falta {formatarMoeda(emp.falta)}</span>}
            </span>
            {emp.status === "pendente" && <NivelBadge nivel={emp.nivel} />}
            <SituacaoBadge status={emp.status} />
          </div>
          {emp.previsao && emp.status === "pendente" && <p className="text-muted-foreground">Previsão de pagamento: {dataCurta(emp.previsao)}</p>}
          {previstas.map((m) => (
            <p key={m.id} className="flex items-center gap-1.5 text-muted-foreground">
              <CalendarClockIcon className="size-3.5 text-sky-300" />
              Previsto: {formatarMoeda(m.valor)} em {dataCurta(m.data)}
            </p>
          ))}
          {emp.observacao && <p className="break-words whitespace-pre-line text-muted-foreground">{emp.observacao}</p>}
          <label className="flex items-center justify-between gap-3">
            <span className="min-w-0">
              Conta nos gastos
              <span className="block text-[11px] text-muted-foreground">Ligado só se for gasto de verdade (ex.: compra da empresa paga com conta pessoal).</span>
            </span>
            <Switch checked={!foraDosGastos} onCheckedChange={(v) => void mudarGastos(v)} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {emp.status === "pendente" && previstas.length === 0 && (
              <Button size="sm" variant="outline" onClick={() => setPrevendo(true)}>
                <CalendarClockIcon /> Lançar quando vai {emp.credor_conta_id ? "voltar" : "pagar"}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => navigate("/acerto")}>
              Acerto de contas <ArrowRightIcon />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void desligar()}>
              <UnlinkIcon /> Desvincular
            </Button>
          </div>
        </div>
      )}

      <NovoEmprestimoDialog
        aberto={criando}
        onFechar={() => setCriando(false)}
        titulo="Empréstimo / troca"
        explicacao={`${nomeDe(item)} · ${formatarMoeda(item.valor)}. ${entra ? "Entrou dinheiro: quem emprestou?" : "Saiu dinheiro: quem vai devolver?"}`}
        ligar={[item.id]}
        parcelas={parcelas.data}
        registro={{ entidade: item.entidade, contaNosGastos: false }}
        onCriado={(e) => setEmpId(e.id)}
        inicial={{
          descricao: nomeDe(item),
          valor: item.valor,
          data: item.data,
          ...(entra
            ? { devedor: conta?.nome, devedor_conta_id: conta?.id ?? null, credor_conta_id: FORA }
            : {
                credor: conta?.nome,
                credor_conta_id: conta?.id ?? null,
                // Padrão: uma pessoa (ex.: fornecedor). Se for outra conta sua (empresa/pessoal), escolha na lista
                devedor_conta_id: FORA,
              }),
        }}
      />
      {emp && <PrevisaoDialog emp={prevendo ? emp : null} entidade={item.entidade} onFechar={() => setPrevendo(false)} />}
    </section>
  )
}
