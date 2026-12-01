// "Valor emprestado", na tela de detalhes do registro: liga o registro a um empréstimo do
// Acerto de contas (ou mostra a qual está ligado, quanto falta e o atalho para o acerto).
import { useState } from "react"
import { useNavigate } from "react-router"
import { ArrowRightIcon, HandCoinsIcon, UnlinkIcon } from "lucide-react"
import { toast } from "sonner"

import { NovoEmprestimoDialog, SituacaoBadge } from "@/components/acerto"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useContas } from "@/lib/api-lancamentos"
import { atualizarQuitacao, desvincularRegistro, useEmprestimos, useInvalidarAcerto } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { temEmprestimos } from "@/lib/hora"
import { ehEntrada, nomeDe, type Transacao } from "@/lib/tipos"

export function EmprestimoRegistro({ item }: { item: Transacao }) {
  const navigate = useNavigate()
  const contas = useContas()
  const emprestimos = useEmprestimos()
  const invalidar = useInvalidarAcerto()
  const [criando, setCriando] = useState(false)
  // O vínculo muda nesta tela: guarda aqui em vez de usar o do registro aberto
  const [empId, setEmpId] = useState<string | null>(item.emprestimo_id ?? null)
  if (!temEmprestimos()) return null

  const emp = emprestimos.data?.find((e) => e.id === empId)
  const conta = contas.data?.find((c) => c.id === item.conta_id)
  const entra = ehEntrada(item.natureza) || item.natureza === "estorno"
  // Sugestão: despesa de uma entidade paga com conta da outra → a outra entidade deve
  const outra = conta && item.entidade !== conta.entidade_padrao ? contas.data?.find((c) => c.entidade_padrao === item.entidade) : undefined

  return (
    <section className="grid min-w-0 gap-2 overflow-hidden rounded-xl border p-3">
      <label className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span className="min-w-0 flex-1">
          <HandCoinsIcon className="mr-1.5 inline size-4 text-sky-300" />
          Valor emprestado
          <span className="block text-xs break-words text-muted-foreground">Vai para o Acerto de contas, com quem deve a quem e quanto falta voltar.</span>
        </span>
        <Switch
          className="shrink-0"
          checked={!!empId}
          onCheckedChange={(v) => {
            if (v) setCriando(true)
            else if (empId)
              void desvincularRegistro(item.id)
                .then(() => atualizarQuitacao(empId))
                .then(() => {
                  setEmpId(null)
                  void invalidar()
                  toast.success("Saiu do Acerto de contas", { description: "O empréstimo continua lá; só este registro deixou de estar ligado." })
                })
                .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
          }}
        />
      </label>

      {emp && (
        <div className="grid gap-1.5 border-t pt-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 break-words">
              {emp.devedor} deve a {emp.credor}: <strong className="tabular-nums">{formatarMoeda(emp.valor)}</strong>
              {emp.status === "pendente" && <span className="text-amber-300"> · falta {formatarMoeda(emp.falta)}</span>}
            </span>
            <SituacaoBadge status={emp.status} />
          </div>
          {emp.observacao && <p className="break-words text-muted-foreground">{emp.observacao}</p>}
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => navigate("/acerto")}>
              Abrir no Acerto de contas <ArrowRightIcon />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void desvincularRegistro(item.id)
                  .then(() => atualizarQuitacao(emp.id))
                  .then(() => {
                    setEmpId(null)
                    void invalidar()
                  })
              }
            >
              <UnlinkIcon /> Desvincular
            </Button>
          </div>
        </div>
      )}

      <NovoEmprestimoDialog
        aberto={criando}
        onFechar={() => setCriando(false)}
        titulo="Valor emprestado"
        explicacao={`${nomeDe(item)} · ${formatarMoeda(item.valor)}. ${entra ? "Entrou dinheiro: quem emprestou e quem vai devolver?" : "Saiu dinheiro: quem vai devolver?"}`}
        ligar={[item.id]}
        onCriado={(e) => setEmpId(e.id)}
        inicial={{
          descricao: nomeDe(item),
          valor: item.valor,
          data: item.data,
          ...(entra
            ? { devedor: conta?.nome, devedor_conta_id: conta?.id ?? null }
            : {
                credor: conta?.nome,
                credor_conta_id: conta?.id ?? null,
                ...(outra ? { devedor: outra.nome, devedor_conta_id: outra.id } : {}),
              }),
        }}
      />
    </section>
  )
}
