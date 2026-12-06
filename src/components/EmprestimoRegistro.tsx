// "Empréstimo / troca", na tela de detalhes do registro (junta a antiga "troca" e o "valor
// emprestado"): o registro vai para o Acerto de contas com quem deve a quem, pode lançar a volta
// prevista e diz se conta nos gastos (empréstimo a alguém não conta; compra da empresa paga com
// conta pessoal conta).
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { ArrowRightIcon, CalendarClockIcon, HandCoinsIcon, UnlinkIcon } from "lucide-react"
import { toast } from "sonner"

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
  const entra = ehEntrada(item.natureza) || item.natureza === "estorno"
  const ligado = !!empId
  // Troca antiga (marcada antes do Acerto de contas), ainda sem empréstimo
  const trocaSolta = !ligado && foraDosGastos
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
            Alguém vai devolver (ou você vai devolver a alguém). Vai para o Acerto de contas, com quem deve, quanto falta e quando volta.
          </span>
        </span>
        <Switch
          className="shrink-0"
          checked={ligado || trocaSolta}
          disabled={!temColunaTroca()}
          onCheckedChange={(v) => (v ? setCriando(true) : void desligar())}
        />
      </label>

      {trocaSolta && (
        <div className="grid gap-1.5 border-t pt-2 text-xs">
          <p className="text-amber-300">Marcado como troca, mas ainda não está no Acerto de contas.</p>
          <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setCriando(true)}>
            <HandCoinsIcon /> Levar para o Acerto de contas
          </Button>
        </div>
      )}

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
