import { useEffect, useRef, useState } from "react"
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon, RepeatIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCategorias } from "@/lib/api"
import {
  datasDaRecorrencia,
  useAtualizarLancamento,
  useCriarLancamentos,
  type Escopo,
  type Rascunho,
} from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, nomeCompetencia, partesISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Conta, Entidade, Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const SEM_CATEGORIA = "__nenhuma__"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  conta: Conta
  /** Quando informado, edita este lançamento (sem lista e sem recorrência nova). */
  editando?: Transacao | null
}

type NaoSalvos = { lista: number; formulario: boolean }

export function LancamentoDialog(props: Props) {
  // O que ainda não foi salvo, informado pelo formulário
  const naoSalvos = useRef<NaoSalvos>({ lista: 0, formulario: false })
  const [confirmando, setConfirmando] = useState<NaoSalvos | null>(null)

  function pedirParaFechar() {
    const pendente = naoSalvos.current
    if (pendente.lista > 0 || pendente.formulario) setConfirmando({ ...pendente })
    else props.onOpenChange(false)
  }

  return (
    <>
      <Dialog open={props.open} onOpenChange={(o) => (o ? props.onOpenChange(true) : pedirParaFechar())}>
        <DialogContent className="max-h-[94svh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          {props.open && (
            <LancamentoForm
              key={props.editando?.id ?? "novo"}
              {...props}
              onPedirParaFechar={pedirParaFechar}
              onNaoSalvos={(n) => (naoSalvos.current = n)}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmando} onOpenChange={(o) => !o && setConfirmando(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar o que não foi salvo?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmando && confirmando.lista > 0
                ? `${confirmando.lista} lançamento${confirmando.lista > 1 ? "s" : ""} na lista ainda não ${confirmando.lista > 1 ? "foram salvos" : "foi salvo"}`
                : "O formulário está preenchido e ainda não foi salvo"}
              {confirmando && confirmando.lista > 0 && confirmando.formulario && ", além do que está no formulário"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                naoSalvos.current = { lista: 0, formulario: false }
                setConfirmando(null)
                props.onOpenChange(false)
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

type ModoRecorrencia = "12" | "fim-ano-que-vem" | "mes"

function fimDaRecorrencia(data: string, modo: ModoRecorrencia, mesEscolhido: string) {
  if (modo === "12") return somarMeses(primeiroDiaDoMes(data), 11)
  if (modo === "fim-ano-que-vem") return `${partesISO(hojeISO()).ano + 1}-12-01`
  return mesEscolhido ? `${mesEscolhido}-01` : primeiroDiaDoMes(data)
}

function LancamentoForm({
  onOpenChange,
  onPedirParaFechar,
  onNaoSalvos,
  conta,
  editando,
}: Props & { onPedirParaFechar: () => void; onNaoSalvos: (n: NaoSalvos) => void }) {
  const criar = useCriarLancamentos()
  const atualizar = useAtualizarLancamento()
  const descricaoRef = useRef<HTMLInputElement>(null)

  const [natureza, setNatureza] = useState<"receita" | "despesa">(
    editando?.natureza === "receita" ? "receita" : "despesa",
  )
  const categorias = useCategorias(natureza)
  const [descricao, setDescricao] = useState(editando?.descricao ?? "")
  const [valor, setValor] = useState<number | null>(editando?.valor ?? null)
  const [data, setData] = useState(editando?.data ?? hojeISO())
  const [status, setStatus] = useState<"pendente" | "pago" | null>(editando?.status ?? null)
  const [categoriaId, setCategoriaId] = useState(editando?.categoria_id ?? SEM_CATEGORIA)
  const [entidade, setEntidade] = useState<Entidade>(editando?.entidade ?? "pessoal")
  const [observacao, setObservacao] = useState(editando?.observacao ?? "")
  const [recorrente, setRecorrente] = useState(false)
  const [modoRec, setModoRec] = useState<ModoRecorrencia>("fim-ano-que-vem")
  const [mesFinal, setMesFinal] = useState(somarMeses(primeiroDiaDoMes(hojeISO()), 5).slice(0, 7))
  const [escopo, setEscopo] = useState<Escopo>("este")
  const [rascunhos, setRascunhos] = useState<Rascunho[]>([])

  // Sem escolha explícita: data futura = previsto; hoje ou passado = confirmado
  const statusEfetivo = status ?? (data > hojeISO() ? "pendente" : "pago")
  const recorrenteAte = recorrente ? fimDaRecorrencia(data, modoRec, mesFinal) : null
  const ocorrencias = datasDaRecorrencia(data, recorrenteAte)
  const formValido = descricao.trim() !== "" && !!valor && valor > 0 && !!data && ocorrencias.length > 0
  const formVazio = descricao.trim() === "" && !valor
  const salvando = criar.isPending || atualizar.isPending
  const receita = natureza === "receita"

  // Avisa o diálogo do que ainda não foi salvo (na edição não há lista)
  const qtdNaLista = rascunhos.length
  const formularioSujo = !editando && !formVazio
  useEffect(() => {
    onNaoSalvos({ lista: qtdNaLista, formulario: formularioSujo })
  }, [qtdNaLista, formularioSujo, onNaoSalvos])

  function rascunhoAtual(): Rascunho {
    return {
      chave: crypto.randomUUID(),
      natureza,
      descricao: descricao.trim(),
      valor: valor!,
      data,
      status: statusEfetivo,
      categoria_id: categoriaId === SEM_CATEGORIA ? null : categoriaId,
      entidade,
      observacao,
      recorrenteAte,
    }
  }

  function limparParaProximo() {
    setDescricao("")
    setValor(null)
    setObservacao("")
    setRecorrente(false)
    descricaoRef.current?.focus()
  }

  function adicionarALista() {
    if (!formValido) return
    setRascunhos((r) => [...r, rascunhoAtual()])
    limparParaProximo()
  }

  function editarRascunho(r: Rascunho) {
    setRascunhos((lista) => lista.filter((x) => x.chave !== r.chave))
    setNatureza(r.natureza)
    setDescricao(r.descricao)
    setValor(r.valor)
    setData(r.data)
    setStatus(r.status)
    setCategoriaId(r.categoria_id ?? SEM_CATEGORIA)
    setEntidade(r.entidade)
    setObservacao(r.observacao)
    setRecorrente(!!r.recorrenteAte)
    if (r.recorrenteAte) {
      setModoRec("mes")
      setMesFinal(r.recorrenteAte.slice(0, 7))
    }
  }

  const paraSalvar = editando ? [] : [...rascunhos, ...(formValido ? [rascunhoAtual()] : [])]

  async function salvar() {
    try {
      if (editando) {
        if (!formValido) return
        const n = await atualizar.mutateAsync({
          item: editando,
          escopo,
          campos: {
            natureza,
            descricao: descricao.trim(),
            valor: valor!,
            data,
            status: statusEfetivo,
            categoria_id: categoriaId === SEM_CATEGORIA ? null : categoriaId,
            entidade,
            observacao: observacao.trim() || null,
          },
        })
        toast.success(n > 1 ? `${n} lançamentos atualizados` : "Lançamento atualizado")
      } else {
        if (paraSalvar.length === 0) return
        const n = await criar.mutateAsync({ conta, rascunhos: paraSalvar })
        toast.success(n > 1 ? `${n} lançamentos salvos` : "Lançamento salvo")
      }
      onOpenChange(false)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editando ? "Editar lançamento" : "Novos lançamentos"}</DialogTitle>
        <DialogDescription>
          {editando ? conta.nome : "Preencha, toque em “Adicionar à lista” e repita. No fim, salve todos de uma vez."}
        </DialogDescription>
      </DialogHeader>

      <form
        className="grid min-w-0 grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (editando) void salvar()
          else adicionarALista()
        }}
      >
        <ToggleGroup
          type="single"
          variant="outline"
          value={natureza}
          onValueChange={(v) => {
            if (!v) return
            setNatureza(v as "receita" | "despesa")
            setCategoriaId(SEM_CATEGORIA)
          }}
          className="w-full"
        >
          <ToggleGroupItem
            value="despesa"
            className="flex-1 data-[state=on]:border-rose-500/50 data-[state=on]:bg-rose-500/15 data-[state=on]:text-rose-400"
          >
            <ArrowDownIcon /> Despesa
          </ToggleGroupItem>
          <ToggleGroupItem
            value="receita"
            className="flex-1 data-[state=on]:border-emerald-500/50 data-[state=on]:bg-emerald-500/15 data-[state=on]:text-emerald-400"
          >
            <ArrowUpIcon /> Receita
          </ToggleGroupItem>
        </ToggleGroup>

        <div className="grid gap-2">
          <Label htmlFor="lanc-descricao">Descrição</Label>
          <Input
            id="lanc-descricao"
            ref={descricaoRef}
            autoComplete="off"
            autoFocus
            placeholder={receita ? "Ex.: Salário" : "Ex.: Aluguel"}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="lanc-valor">Valor</Label>
            <MoneyInput id="lanc-valor" value={valor} onValueChange={setValor} placeholder="0,00" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="lanc-data">Data</Label>
            <Input id="lanc-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label>Situação</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              value={statusEfetivo}
              onValueChange={(v) => v && setStatus(v as "pendente" | "pago")}
              className="w-full"
            >
              <ToggleGroupItem value="pendente" className="flex-1">
                Previsto
              </ToggleGroupItem>
              <ToggleGroupItem value="pago" className="flex-1">
                Confirmado
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="grid gap-2">
            <Label>De quem</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              value={entidade}
              onValueChange={(v) => v && setEntidade(v as Entidade)}
              className="w-full"
            >
              <ToggleGroupItem value="pessoal" className="flex-1">
                Pessoal
              </ToggleGroupItem>
              <ToggleGroupItem value="empresa" className="flex-1">
                Empresa
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label>Categoria</Label>
            <Select value={categoriaId} onValueChange={setCategoriaId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Sem categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
                {categorias.data?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="lanc-obs">Observação</Label>
            <Input
              id="lanc-obs"
              autoComplete="off"
              placeholder="Opcional"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
            />
          </div>
        </div>

        {editando?.recorrencia_id ? (
          <div className="grid gap-2 rounded-lg border p-3">
            <Label className="font-normal">Este lançamento é recorrente. Aplicar a alteração em:</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              value={escopo}
              onValueChange={(v) => v && setEscopo(v as Escopo)}
              className="w-full"
            >
              <ToggleGroupItem value="este" className="flex-1">
                Só neste
              </ToggleGroupItem>
              <ToggleGroupItem value="seguintes" className="flex-1">
                Neste e nos próximos
              </ToggleGroupItem>
            </ToggleGroup>
            {escopo === "seguintes" && (
              <p className="text-xs text-muted-foreground">
                Data e situação mudam só neste; descrição, valor, categoria e o resto valem para os próximos.
              </p>
            )}
          </div>
        ) : !editando ? (
          <div className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="lanc-rec" className="flex items-center gap-2 font-normal">
                <RepeatIcon className="size-4 text-violet-400" /> Repetir todo mês
              </Label>
              <Switch id="lanc-rec" checked={recorrente} onCheckedChange={setRecorrente} />
            </div>
            {recorrente && (
              <>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={modoRec}
                  onValueChange={(v) => v && setModoRec(v as ModoRecorrencia)}
                  className="w-full"
                >
                  <ToggleGroupItem value="12" className="flex-1">
                    12 meses
                  </ToggleGroupItem>
                  <ToggleGroupItem value="fim-ano-que-vem" className="flex-1">
                    Até dez/{partesISO(hojeISO()).ano + 1}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="mes" className="flex-1">
                    Até o mês…
                  </ToggleGroupItem>
                </ToggleGroup>
                {modoRec === "mes" && (
                  <Input type="month" value={mesFinal} onChange={(e) => setMesFinal(e.target.value)} />
                )}
                <p className="text-xs text-muted-foreground">
                  {ocorrencias.length > 1
                    ? `Cria ${ocorrencias.length} lançamentos, de ${nomeCompetencia(ocorrencias[0])} a ${nomeCompetencia(ocorrencias[ocorrencias.length - 1])}. Os futuros entram como previstos.`
                    : "O mês final precisa ser depois do mês da data."}
                </p>
              </>
            )}
          </div>
        ) : null}

        {!editando && (
          <Button type="submit" variant="secondary" disabled={!formValido}>
            <PlusIcon /> Adicionar à lista
          </Button>
        )}

        {rascunhos.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-1.5">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Na lista ({rascunhos.length})
            </p>
            <ul className="divide-y rounded-lg border">
              {rascunhos.map((r) => {
                const qtd = datasDaRecorrencia(r.data, r.recorrenteAte).length
                return (
                  <li key={r.chave} className="flex min-w-0 items-center gap-1.5 px-3 py-2 text-sm">
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full",
                        r.natureza === "receita" ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400",
                      )}
                    >
                      {r.natureza === "receita" ? <ArrowUpIcon className="size-3.5" /> : <ArrowDownIcon className="size-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{r.descricao}</p>
                      <p className="text-xs text-muted-foreground">
                        {dataCurta(r.data)} · {r.status === "pendente" ? "previsto" : "confirmado"}
                        {qtd > 1 && ` · ${qtd}x até ${nomeCompetencia(r.recorrenteAte!).toLowerCase()}`}
                      </p>
                    </div>
                    {qtd > 1 && (
                      <Badge variant="outline" className="border-violet-500/40 text-violet-400">
                        <RepeatIcon className="size-3" />
                      </Badge>
                    )}
                    <span
                      className={cn(
                        "shrink-0 font-medium whitespace-nowrap tabular-nums",
                        r.natureza === "receita" ? "text-emerald-400" : "text-rose-400",
                      )}
                    >
                      {formatarMoeda(r.valor)}
                    </span>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Editar" onClick={() => editarRascunho(r)}>
                      <PencilIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remover"
                      onClick={() => setRascunhos((l) => l.filter((x) => x.chave !== r.chave))}
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onPedirParaFechar}>
            Cancelar
          </Button>
          {editando ? (
            <Button type="submit" disabled={!formValido || salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => void salvar()}
              disabled={paraSalvar.length === 0 || salvando || (!formVazio && !formValido)}
            >
              {salvando
                ? "Salvando..."
                : paraSalvar.length > 1
                  ? `Salvar todos (${paraSalvar.length})`
                  : "Salvar"}
            </Button>
          )}
        </DialogFooter>
      </form>
    </>
  )
}
