// Peças do Acerto de contas usadas em mais de uma tela (fatura, registro, página do acerto).
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PencilIcon, SearchIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useContas } from "@/lib/api-lancamentos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, ehDataValida, hojeISO, somarDias } from "@/lib/datas"
import { avisarFeito } from "@/lib/avisoAcao"
import { desfazerDesde, marcoSeguro } from "@/lib/desfazer"
import {
  atualizarEmprestimo,
  atualizarQuitacao,
  excluirEmprestimo,
  marcarForaDosGastos,
  preverDevolucao,
  criarEmprestimo,
  registrarDevolucao,
  saldoDaConta,
  useInvalidarAcerto,
  vincularRegistros,
  type Emprestimo,
  type EmprestimoCompleto,
  type NovoEmprestimo,
  type SituacaoEmprestimo,
} from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { ehEntrada, nomeDe, type Conta, type Entidade, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export const CLASSE_TEXTAREA =
  "min-h-16 w-full min-w-0 resize-y rounded-md border border-input bg-transparent px-3 py-2 text-base leading-snug shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"

/** Mesma caixa, com a letra do tamanho do texto ao redor (resumos e cartões) */
export const CLASSE_TEXTAREA_PEQUENA = CLASSE_TEXTAREA.replace("text-base", "text-xs").replace("md:text-sm", "md:text-xs").replace("min-h-16", "min-h-12")

/** "Outra pessoa / fora do app" (nome livre) */
export const FORA = "fora"

export function SituacaoBadge({ status }: { status: SituacaoEmprestimo }) {
  const v = {
    pendente: ["Pendente", "border-amber-500/40 bg-amber-500/10 text-amber-300"],
    quitado: ["Quitado", "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"],
    ignorado: ["Ignorado", "border-border bg-muted text-muted-foreground"],
  }[status]
  return <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", v[1])}>{v[0]}</span>
}

/** Observação do empréstimo (como pretendo pagar): grava ao sair do campo */
export function ObservacaoEmprestimo({ emp }: { emp: Emprestimo }) {
  const invalidar = useInvalidarAcerto()
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(emp.observacao ?? "")
  // Lendo: texto pequeno como o resto (no celular todo campo fica com 16px para o iPhone não dar zoom)
  if (!editando)
    return (
      <button
        type="button"
        onClick={() => {
          setTexto(emp.observacao ?? "")
          setEditando(true)
        }}
        className="flex min-w-0 items-start gap-1.5 rounded-md border border-dashed px-2 py-1.5 text-left text-xs leading-snug"
        title="Editar a observação"
      >
        <PencilIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
        {emp.observacao ? (
          <span className="min-w-0 flex-1 break-words whitespace-pre-line">{emp.observacao}</span>
        ) : (
          <span className="min-w-0 flex-1 text-muted-foreground">Como pretendo pagar? (toque para escrever)</span>
        )}
      </button>
    )
  return (
    <textarea
      autoFocus
      className={CLASSE_TEXTAREA_PEQUENA}
      placeholder="Como pretendo pagar? Ex.: Pix do Mercado Pago para o Nubank quando vender o próximo iPhone"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        setEditando(false)
        if (texto.trim() === (emp.observacao ?? "").trim()) return
        const antes = emp.observacao
        atualizarEmprestimo(emp.id, { observacao: texto.trim() || null })
          .then(() => {
            void invalidar()
            avisarFeito({
              mensagem: "Observação salva",
              linhas: [emp.descricao],
              descricaoSaldo: emp.descricao,
              desfazer: () => atualizarEmprestimo(emp.id, { observacao: antes }),
            })
          })
          .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
      }}
    />
  )
}

/** Escolher uma das contas ou "outra pessoa / fora do app" (com nome livre) */
function CampoParte({
  rotulo,
  contaId,
  nome,
  contas,
  onMudar,
}: {
  rotulo: string
  contaId: string
  nome: string
  contas: Conta[]
  onMudar: (contaId: string, nome: string) => void
}) {
  return (
    <div className="grid gap-1.5">
      <Label>{rotulo}</Label>
      <Select value={contaId} onValueChange={(v) => onMudar(v, v === FORA ? "" : (contas.find((c) => c.id === v)?.nome ?? ""))}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Escolha" />
        </SelectTrigger>
        <SelectContent>
          {contas.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              <BancoLogo banco={c.banco} tamanho="sm" className="size-5" /> {c.nome} ({c.entidade_padrao === "empresa" ? "empresa" : "pessoal"})
            </SelectItem>
          ))}
          <SelectItem value={FORA}>Outra pessoa / fora do app</SelectItem>
        </SelectContent>
      </Select>
      {contaId === FORA && <Input placeholder="Nome (ex.: fornecedor João)" value={nome} onChange={(e) => onMudar(FORA, e.target.value)} />}
    </div>
  )
}

/** Novo empréstimo (manual, a partir da fatura ou de um registro) */
export function NovoEmprestimoDialog({
  aberto,
  inicial,
  ligar,
  titulo = "Registrar no Acerto de contas",
  explicacao,
  onFechar,
  onCriado,
  editar,
  registro,
}: {
  aberto: boolean
  inicial: Partial<NovoEmprestimo>
  /** Registros que originaram o empréstimo */
  ligar?: string[]
  titulo?: string
  explicacao?: string
  onFechar: () => void
  onCriado?: (e: Emprestimo) => void
  /** Editar um empréstimo que já existe */
  editar?: Emprestimo
  /** Registro que originou (para "conta nos gastos?" e a entidade da volta prevista) */
  registro?: { entidade: Entidade; contaNosGastos: boolean }
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-tela overflow-y-auto sm:max-w-md">
        {aberto && (
          <FormEmprestimo
            inicial={editar ?? inicial}
            ligar={ligar}
            titulo={editar ? "Editar empréstimo" : titulo}
            explicacao={explicacao}
            onFechar={onFechar}
            onCriado={onCriado}
            editar={editar}
            registro={registro}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function FormEmprestimo({
  inicial,
  ligar,
  titulo,
  explicacao,
  onFechar,
  onCriado,
  editar,
  registro,
}: {
  inicial: Partial<NovoEmprestimo>
  ligar?: string[]
  titulo: string
  explicacao?: string
  onFechar: () => void
  onCriado?: (e: Emprestimo) => void
  editar?: Emprestimo
  registro?: { entidade: Entidade; contaNosGastos: boolean }
}) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const [descricao, setDescricao] = useState(inicial.descricao ?? "")
  const [valor, setValor] = useState<number | null>(inicial.valor ?? null)
  const [data, setData] = useState(inicial.data ?? hojeISO())
  const [credor, setCredor] = useState({ conta: inicial.credor_conta_id ?? (inicial.credor ? FORA : ""), nome: inicial.credor ?? "" })
  const [devedor, setDevedor] = useState({ conta: inicial.devedor_conta_id ?? (inicial.devedor ? FORA : ""), nome: inicial.devedor ?? "" })
  const [observacao, setObservacao] = useState(inicial.observacao ?? "")
  const [salvando, setSalvando] = useState(false)
  // Conta nos gastos? (empréstimo a alguém normalmente não é gasto; compra da empresa paga com conta pessoal é)
  const [contaNosGastos, setContaNosGastos] = useState(registro?.contaNosGastos ?? false)
  // Lançar a volta prevista (quando a pessoa vai pagar)
  const [prever, setPrever] = useState(false)
  const [dataPrevista, setDataPrevista] = useState(somarDias(hojeISO(), 30))
  const contaVoltaPadrao = credor.conta && credor.conta !== FORA ? credor.conta : devedor.conta && devedor.conta !== FORA ? devedor.conta : ""
  const [contaVolta, setContaVolta] = useState("")
  const contaPrevista = contaVolta || contaVoltaPadrao
  const euDevo = (!credor.conta || credor.conta === FORA) && !!devedor.conta && devedor.conta !== FORA
  const valido =
    descricao.trim() !== "" &&
    !!valor &&
    valor > 0 &&
    ehDataValida(data) &&
    credor.nome.trim() !== "" &&
    devedor.nome.trim() !== "" &&
    (credor.conta !== devedor.conta || credor.conta === FORA) &&
    (!prever || (ehDataValida(dataPrevista) && !!contaPrevista))

  async function salvar() {
    setSalvando(true)
    try {
      const campos = {
        descricao: descricao.trim(),
        valor: valor!,
        data,
        credor: credor.nome.trim(),
        devedor: devedor.nome.trim(),
        credor_conta_id: credor.conta && credor.conta !== FORA ? credor.conta : null,
        devedor_conta_id: devedor.conta && devedor.conta !== FORA ? devedor.conta : null,
        observacao: observacao.trim() || null,
      }
      if (editar) {
        await atualizarEmprestimo(editar.id, campos)
        await atualizarQuitacao(editar.id)
        await invalidar()
        avisarFeito({
          mensagem: "Empréstimo atualizado",
          linhas: [`${campos.devedor} deve ${formatarMoeda(campos.valor)} ao ${campos.credor}`],
          descricaoSaldo: campos.descricao,
          desfazer: () =>
            atualizarEmprestimo(editar.id, {
              descricao: editar.descricao,
              valor: editar.valor,
              data: editar.data,
              credor: editar.credor,
              devedor: editar.devedor,
              credor_conta_id: editar.credor_conta_id,
              devedor_conta_id: editar.devedor_conta_id,
              observacao: editar.observacao,
            }).then(() => atualizarQuitacao(editar.id)),
        })
        onFechar()
        return
      }
      const emp = await criarEmprestimo(
        { ...campos, fatura_id: inicial.fatura_id ?? null },
        ligar?.length ? { ids: ligar, papel: "origem" } : null,
      )
      // Fora dos gastos (troca) ou não
      if (ligar?.length) await marcarForaDosGastos(ligar, !contaNosGastos)
      const previstos = prever ? await preverDevolucao(emp, { valor: valor!, data: dataPrevista, contaId: contaPrevista, entidade: registro?.entidade }) : []
      await invalidar()
      avisarFeito({
        mensagem: "Registrado no Acerto de contas",
        linhas: [
          `${emp.devedor} deve ${formatarMoeda(emp.valor)} ao ${emp.credor}`,
          ...(ligar?.length ? [contaNosGastos ? "O registro continua nos gastos" : "O registro saiu dos gastos (é empréstimo)"] : []),
          ...(previstos.length
            ? [`${euDevo ? "Pagamento" : "Recebimento"} previsto em ${dataCurta(dataPrevista)} no ${contas.data?.find((c) => c.id === contaPrevista)?.nome ?? "conta"}`]
            : []),
        ],
        descricaoSaldo: emp.descricao,
        desfazer: async () => {
          if (previstos.length) await supabase!.from("transacoes").delete().in("id", previstos)
          if (ligar?.length) await marcarForaDosGastos(ligar, !(registro?.contaNosGastos ?? true))
          await excluirEmprestimo(emp.id)
        },
      })
      onCriado?.(emp)
      onFechar()
    } catch (e) {
      toast.error("Não foi possível registrar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{titulo}</DialogTitle>
        {explicacao && <DialogDescription>{explicacao}</DialogDescription>}
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="emp-desc">Descrição</Label>
          <Input id="emp-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="emp-valor">Valor</Label>
            <MoneyInput id="emp-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="emp-data">Data</Label>
            <Input id="emp-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <CampoParte rotulo="Quem emprestou (vai receber)" contaId={credor.conta} nome={credor.nome} contas={contas.data ?? []} onMudar={(conta, nome) => setCredor({ conta, nome })} />
        <CampoParte rotulo="Quem deve (vai devolver)" contaId={devedor.conta} nome={devedor.nome} contas={contas.data ?? []} onMudar={(conta, nome) => setDevedor({ conta, nome })} />
        <div className="grid gap-1.5">
          <Label htmlFor="emp-obs">Observação: como pretendo pagar</Label>
          <textarea id="emp-obs" className={CLASSE_TEXTAREA} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: Pix do Mercado Pago quando vender o próximo iPhone" />
        </div>
        {!editar && ligar?.length ? (
          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">
              Conta nos gastos?
              <span className="block text-xs text-muted-foreground">
                Desligado: não é gasto de verdade (ex.: paguei algo por alguém que vai me devolver). Ligado: é gasto (ex.: compra da empresa paga com conta pessoal).
              </span>
            </span>
            <Switch checked={contaNosGastos} onCheckedChange={setContaNosGastos} />
          </label>
        ) : null}
        {!editar && (
          <div className="grid gap-2 rounded-lg border p-3">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                Lançar quando vai {euDevo ? "pagar" : "voltar"}
                <span className="block text-xs text-muted-foreground">
                  Cria {euDevo ? "a despesa prevista" : "a receita prevista"} ligada a este empréstimo. Ao confirmar, o empréstimo é quitado.
                </span>
              </span>
              <Switch checked={prever} onCheckedChange={setPrever} />
            </label>
            {prever && (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="emp-prev-data">Data prevista</Label>
                  <Input id="emp-prev-data" type="date" value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>{euDevo ? "Sai da conta" : "Entra na conta"}</Label>
                  <Select value={contaPrevista} onValueChange={setContaVolta}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Conta" />
                    </SelectTrigger>
                    <SelectContent>
                      {contas.data?.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!valido || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : editar ? "Salvar" : "Registrar"}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Lançar a volta prevista de um empréstimo (receita prevista; ou despesa, se eu é que devo) */
export function PrevisaoDialog({ emp, entidade, onFechar }: { emp: EmprestimoCompleto | null; entidade?: Entidade; onFechar: () => void }) {
  return (
    <Dialog open={!!emp} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-tela overflow-y-auto sm:max-w-md">{emp && <FormPrevisao emp={emp} entidade={entidade} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormPrevisao({ emp, entidade, onFechar }: { emp: EmprestimoCompleto; entidade?: Entidade; onFechar: () => void }) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const euDevo = !emp.credor_conta_id && !!emp.devedor_conta_id
  const [valor, setValor] = useState<number | null>(emp.falta || emp.valor)
  const [data, setData] = useState(somarDias(hojeISO(), 30))
  const [contaId, setContaId] = useState(emp.credor_conta_id ?? emp.devedor_conta_id ?? contas.data?.[0]?.id ?? "")
  const [salvando, setSalvando] = useState(false)
  const valido = !!valor && valor > 0 && ehDataValida(data) && !!contaId

  async function salvar() {
    setSalvando(true)
    try {
      const ids = await preverDevolucao(emp, { valor: valor!, data, contaId, entidade })
      await invalidar()
      avisarFeito({
        mensagem: euDevo ? "Pagamento previsto lançado" : "Recebimento previsto lançado",
        linhas: [`${formatarMoeda(valor!)} em ${dataCurta(data)} no ${contas.data?.find((c) => c.id === contaId)?.nome ?? "conta"}`, "Ao confirmar, o empréstimo é quitado"],
        descricaoSaldo: emp.descricao,
        desfazer: async () => {
          await supabase!.from("transacoes").delete().in("id", ids)
        },
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível lançar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{euDevo ? "Quando vou pagar" : "Quando vai voltar"}</DialogTitle>
        <DialogDescription>
          {emp.devedor} deve ao {emp.credor} · falta {formatarMoeda(emp.falta)}. Cria {euDevo ? "uma despesa prevista" : "uma receita prevista"} ligada ao empréstimo; ao
          confirmar, ele é quitado.
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="prev-valor">Valor</Label>
            <MoneyInput id="prev-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="prev-data">Data prevista</Label>
            <Input id="prev-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        {!(emp.credor_conta_id && emp.devedor_conta_id) && (
          <div className="grid gap-1.5">
            <Label>{euDevo ? "Sai da conta" : "Entra na conta"}</Label>
            <Select value={contaId} onValueChange={setContaId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Conta" />
              </SelectTrigger>
              <SelectContent>
                {contas.data?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <BancoLogo banco={c.banco} tamanho="sm" className="size-5" /> {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!valido || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Lançar previsto"}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Registrar uma devolução: sai do devedor e entra no credor (transferência entre contas, ou só um lado) */
export function DevolucaoDialog({ emp, falta, onFechar }: { emp: Emprestimo | null; falta: number; onFechar: () => void }) {
  return (
    <Dialog open={!!emp} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-tela overflow-y-auto sm:max-w-md">{emp && <FormDevolucao emp={emp} falta={falta} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormDevolucao({ emp, falta, onFechar }: { emp: Emprestimo; falta: number; onFechar: () => void }) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const [valor, setValor] = useState<number | null>(falta || emp.valor)
  const [data, setData] = useState(hojeISO())
  const [de, setDe] = useState(emp.devedor_conta_id ?? FORA)
  const [para, setPara] = useState(emp.credor_conta_id ?? FORA)
  const [salvando, setSalvando] = useState(false)
  const contaDe = contas.data?.find((c) => c.id === de)
  const saldo = useQuery({
    queryKey: ["lancamentos", "saldo-na-data", de, data],
    enabled: !!contaDe && ehDataValida(data),
    queryFn: () => saldoDaConta(contaDe!, data),
  })
  // Quem devolve precisa ter o dinheiro
  const semSaldo = !!contaDe && saldo.data !== undefined && !!valor && valor > saldo.data + 0.005
  const valido = !!valor && valor > 0 && ehDataValida(data) && (de !== FORA || para !== FORA) && de !== para && !semSaldo

  async function salvar() {
    setSalvando(true)
    try {
      const r = await registrarDevolucao(emp, { valor: valor!, data, deContaId: de === FORA ? null : de, paraContaId: para === FORA ? null : para })
      await invalidar()
      const nome = (id: string) => contas.data?.find((c) => c.id === id)?.nome ?? "fora do app"
      const quitou = valor! >= falta - 0.005
      avisarFeito({
        mensagem: quitou ? "Devolvido: empréstimo quitado" : "Devolução registrada",
        linhas: [
          `${de !== FORA && para !== FORA ? "Transferência" : de !== FORA ? "Saída" : "Entrada"} ${nome(de)} → ${nome(para)}: ${formatarMoeda(valor!)}`,
          quitou ? "Empréstimo marcado como quitado" : `Ainda falta ${formatarMoeda(Math.max(0, falta - valor!))}`,
        ],
        deltas: r.deltas,
        descricaoSaldo: `Devolução: ${emp.descricao}`,
        desfazer: async () => {
          if (r.ids.length) await supabase!.from("transacoes").delete().in("id", r.ids)
          await atualizarQuitacao(emp.id)
        },
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível registrar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const opcoes = (
    <>
      {contas.data?.map((c) => (
        <SelectItem key={c.id} value={c.id}>
          <BancoLogo banco={c.banco} tamanho="sm" className="size-5" /> {c.nome}
        </SelectItem>
      ))}
      <SelectItem value={FORA}>Fora do app</SelectItem>
    </>
  )
  return (
    <>
      <DialogHeader>
        <DialogTitle>Registrar devolução</DialogTitle>
        <DialogDescription>
          {emp.devedor} devolve para {emp.credor} · falta {formatarMoeda(falta)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="dev-valor">Valor</Label>
            <MoneyInput id="dev-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dev-data">Data</Label>
            <Input id="dev-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label>Sai de</Label>
            <Select value={de} onValueChange={setDe}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>{opcoes}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Entra em</Label>
            <Select value={para} onValueChange={setPara}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>{opcoes}</SelectContent>
            </Select>
          </div>
        </div>
        {contaDe && (
          <p className={cn("text-xs", semSaldo ? "text-rose-400" : "text-muted-foreground")}>
            Saldo do {contaDe.nome} em {dataCurta(data)}: {saldo.isLoading ? "…" : formatarMoeda(saldo.data ?? 0)}
            {semSaldo && " — não dá para devolver mais do que tem."}
          </p>
        )}
        <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          {de !== FORA && para !== FORA
            ? "Cria a transferência entre as contas (saída e entrada), ligada a este empréstimo."
            : de !== FORA
              ? "Cria uma saída na conta, ligada a este empréstimo."
              : "Cria uma entrada na conta, ligada a este empréstimo."}{" "}
          Se a transferência já existe no app, use “Vincular registro” em vez disto.
        </p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!valido || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Registrar devolução"}
        </Button>
      </DialogFooter>
    </>
  )
}

type Candidato = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "natureza" | "conta_id" | "cartao_id"> & { emprestimo_id: string | null }

/** Ligar registros que já existem ao empréstimo (como origem ou devolução) */
export function VincularAoEmprestimoDialog({ emp, onFechar }: { emp: Emprestimo | null; onFechar: () => void }) {
  return (
    <Dialog open={!!emp} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden sm:max-w-lg">{emp && <FormVincular emp={emp} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormVincular({ emp, onFechar }: { emp: Emprestimo; onFechar: () => void }) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const [papel, setPapel] = useState<"devolucao" | "origem">("devolucao")
  const [busca, setBusca] = useState("")
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const candidatos = useQuery({
    queryKey: ["lancamentos", "candidatos-emprestimo", emp.id],
    enabled: !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, natureza, conta_id, cartao_id, emprestimo_id")
        .is("emprestimo_id", null)
        .gte("data", somarDias(emp.data, -60))
        .lte("data", somarDias(hojeISO(), 30))
        .limit(800)
      if (error) throw new Error(error.message)
      return (data ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as Candidato[]
    },
  })
  const q = chaveNome(busca)
  const alvo = emp.valor
  const lista = (candidatos.data ?? [])
    .filter((t) => !q || chaveNome(`${nomeDe(t)} ${t.descricao} ${t.valor.toFixed(2).replace(".", ",")}`).includes(q))
    .sort((a, b) => Math.abs(a.valor - alvo) - Math.abs(b.valor - alvo))
    .slice(0, 60)
  const conta = (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? "cartão"

  async function vincular() {
    try {
      const marco = await marcoSeguro()
      await vincularRegistros(emp.id, [...marcados], papel)
      await atualizarQuitacao(emp.id)
      await invalidar()
      avisarFeito({
        mensagem: marcados.size > 1 ? `${marcados.size} registros vinculados` : "Registro vinculado",
        linhas: [`Ligado(s) ao empréstimo “${emp.descricao}” como ${papel === "devolucao" ? "devolução" : "origem"}`],
        descricaoSaldo: emp.descricao,
        desfazer:
          marco === null
            ? null
            : async () => {
                await desfazerDesde(marco)
                await atualizarQuitacao(emp.id)
              },
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível vincular", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader className="min-w-0">
        <DialogTitle>Vincular registro</DialogTitle>
        <DialogDescription className="text-xs break-words">{emp.descricao}. Os de valor mais parecido aparecem primeiro.</DialogDescription>
      </DialogHeader>
      <div className="flex gap-1">
        {(
          [
            ["devolucao", "É uma devolução"],
            ["origem", "Originou o empréstimo"],
          ] as const
        ).map(([v, r]) => (
          <button
            key={v}
            type="button"
            onClick={() => setPapel(v)}
            className={cn("flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-muted-foreground", papel === v && "border-primary bg-primary/15 text-foreground")}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou valor" className="pl-9" />
      </div>
      <ul className="grid max-h-80 min-w-0 gap-1 overflow-x-hidden overflow-y-auto">
        {candidatos.isLoading && <li className="text-sm text-muted-foreground">Carregando…</li>}
        {lista.map((t) => {
          const m = marcados.has(t.id)
          const ent = ehEntrada(t.natureza) || t.natureza === "estorno"
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() =>
                  setMarcados((s) => {
                    const n = new Set(s)
                    if (n.has(t.id)) n.delete(t.id)
                    else n.add(t.id)
                    return n
                  })
                }
                className={cn("flex w-full min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs", m && "border-sky-500/60 bg-sky-500/10")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug break-words">{nomeDe(t)}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    {dataCurta(t.data)} · {conta(t.conta_id)}
                  </span>
                </span>
                <span className={cn("shrink-0 font-semibold tabular-nums", ent ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(t.valor)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={marcados.size === 0} onClick={() => void vincular()}>
          Vincular
        </Button>
      </DialogFooter>
    </>
  )
}
