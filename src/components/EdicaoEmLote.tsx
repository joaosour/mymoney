// Editar vários registros de uma vez. Para cada campo: não mudar, igual para todos, ou um a um
// (aí cada registro da lista ganha o seu campo).
import { moverProximosDaSerie, perguntarEscopoDaData } from "@/lib/dataRecorrente"
import { useMemo, useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { ChipsCategoria } from "@/components/ChipsCategoria"
import { CampoHora, horaValida } from "@/components/CampoHora"
import { compararRecentes, formatarHora, temColunaHora, temColunaTroca } from "@/lib/hora"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCategorias } from "@/lib/api"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { aoVoltarParaPrevisto, dataAoConfirmar } from "@/lib/confirmarData"
import { avisarMudancaDeSituacao } from "@/lib/lancados"
import { recalcularFaturasDe } from "@/lib/situacaoFatura"
import { atualizarQuitacaoDe } from "@/lib/emprestimos"
import { ehEntrada, nomeDe, type Entidade, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Vals = {
  apelido: string
  valor: number | null
  data: string
  /** "HH:MM" ou "" */
  hora: string
  status: "pago" | "pendente"
  categoria_id: string | null
  entidade: Entidade
  observacao: string
  troca: boolean
}
type Campo = keyof Vals
type Modo = "nao" | "todos" | "cada"

const CAMPOS: { id: Campo; nome: string }[] = [
  { id: "apelido", nome: "Nome" },
  { id: "valor", nome: "Valor" },
  { id: "data", nome: "Data" },
  { id: "hora", nome: "Hora" },
  { id: "status", nome: "Situação" },
  { id: "categoria_id", nome: "Categoria" },
  { id: "entidade", nome: "Pessoal/Empresa" },
  { id: "observacao", nome: "Observação" },
  { id: "troca", nome: "Troca" },
]

function valsDe(t: Transacao): Vals {
  return {
    apelido: t.apelido ?? "",
    valor: t.valor,
    data: t.data,
    hora: formatarHora(t.hora) ?? "",
    status: t.status === "pendente" ? "pendente" : "pago",
    categoria_id: t.categoria_id,
    entidade: t.entidade,
    observacao: t.observacao ?? "",
    troca: !!t.troca,
  }
}

/** Vals → colunas da tabela (só os campos pedidos) */
function colunas(v: Partial<Vals>, campos: Campo[]) {
  const c: Record<string, unknown> = {}
  for (const k of campos) {
    if (k === "apelido") c.apelido = v.apelido?.trim() || null
    else if (k === "observacao") c.observacao = v.observacao?.trim() || null
    else if (k === "hora") c.hora = horaValida(v.hora ?? "") ?? null
    else if (k === "data") {
      if (v.data && ehDataValida(v.data)) c.data = v.data
    } else if (k === "valor") {
      if (v.valor && v.valor > 0) c.valor = v.valor
    } else c[k] = v[k]
  }
  return c
}

export function EdicaoEmLoteDialog({
  itens,
  tipoCategoria,
  onFechar,
  onConcluido,
}: {
  itens: Transacao[]
  tipoCategoria: "receita" | "despesa"
  onFechar: () => void
  onConcluido: () => void
}) {
  const qc = useQueryClient()
  const [modos, setModos] = useState<Record<Campo, Modo>>({
    apelido: "nao",
    valor: "nao",
    data: "nao",
    hora: "nao",
    status: "nao",
    categoria_id: "nao",
    entidade: "nao",
    observacao: "nao",
    troca: "nao",
  })
  const [todos, setTodos] = useState<Vals>({ ...valsDe(itens[0]), apelido: "", observacao: "", valor: null, data: hojeISO() })
  const [cada, setCada] = useState<Record<string, Vals>>(() => Object.fromEntries(itens.map((t) => [t.id, valsDe(t)])))
  const [salvando, setSalvando] = useState(false)
  // Situação (previsto/confirmado) só existe nos lançamentos da conta
  const soConta = itens.every((t) => t.conta_id)
  const campos = CAMPOS.filter((c) => (c.id !== "status" || soConta) && (c.id !== "hora" || temColunaHora()) && (c.id !== "troca" || temColunaTroca()))
  const refsHora = useRef(new Map<string, HTMLInputElement>())

  // Lista na ordem "mais recente no topo", já com a data/hora editadas (hora só conta quando completa)
  const ordenados = useMemo(() => {
    const efetivo = (t: Transacao) => {
      const v = cada[t.id]
      const data = modos.data === "cada" && ehDataValida(v.data) ? v.data : modos.data === "todos" && ehDataValida(todos.data) ? todos.data : t.data
      const horaEditada = modos.hora === "cada" ? horaValida(v.hora) : modos.hora === "todos" ? horaValida(todos.hora) : null
      return { data, hora: horaEditada ?? (modos.hora === "nao" ? t.hora : v.hora === "" ? null : t.hora), criado_em: t.criado_em }
    }
    return [...itens].sort((a, b) => compararRecentes(efetivo(a), efetivo(b)))
  }, [itens, cada, todos, modos])

  /** Hora completa num registro: vai direto para a hora do próximo da lista */
  const proximaHora = (id: string) => {
    const k = ordenados.findIndex((t) => t.id === id)
    const prox = ordenados[k + 1]
    if (prox) requestAnimationFrame(() => refsHora.current.get(prox.id)?.focus())
  }
  const emTodos = campos.filter((c) => modos[c.id] === "todos").map((c) => c.id)
  const emCada = campos.filter((c) => modos[c.id] === "cada").map((c) => c.id)
  const qtd = emTodos.length + emCada.length

  async function aplicar() {
    if (!supabase || qtd === 0) return
    setSalvando(true)
    try {
      // Previstos que viram confirmados: pergunta uma vez se a data vira a de hoje
      const novoStatus = (t: Transacao) =>
        emCada.includes("status") ? cada[t.id].status : emTodos.includes("status") ? todos.status : t.status
      const viramConfirmados = itens.filter((t) => t.status === "pendente" && novoStatus(t) === "pago" && !emTodos.includes("data") && !emCada.includes("data"))
      const comOutraData = viramConfirmados.filter((t) => t.data !== hojeISO())
      const paraHoje = comOutraData.length > 0 && (await dataAoConfirmar(comOutraData[0].data, comOutraData.length)) === hojeISO()
      // Data nova de recorrentes: só estes ou toda a recorrência
      const mudancasData = itens.flatMap((t) => {
        const d = emCada.includes("data") ? cada[t.id].data : emTodos.includes("data") ? todos.data : null
        return d && ehDataValida(d) && d !== t.data ? [{ item: t, data: d }] : []
      })
      const escopoData = await perguntarEscopoDaData(mudancasData)
      if (!escopoData) return
      const marco = await marcoSeguro()
      const ids = itens.map((t) => t.id)
      const comuns = colunas(todos, emTodos)
      if (Object.keys(comuns).length) {
        const r = await supabase.from("transacoes").update(comuns).in("id", ids)
        if (r.error) throw new Error(r.error.message)
        // Categoria e pessoal/empresa valem para todas as parcelas da compra
        const daCompra = Object.fromEntries(Object.entries(comuns).filter(([k]) => k === "categoria_id" || k === "entidade"))
        const parcelamentos = [...new Set(itens.map((t) => t.parcelamento_id).filter(Boolean))] as string[]
        if (Object.keys(daCompra).length && parcelamentos.length) {
          const r2 = await supabase.from("transacoes").update(daCompra).in("parcelamento_id", parcelamentos)
          if (r2.error) throw new Error(r2.error.message)
        }
      }
      if (emCada.length)
        for (const t of itens) {
          const c = colunas(cada[t.id], emCada)
          if (!Object.keys(c).length) continue
          const r = await supabase.from("transacoes").update(c).eq("id", t.id)
          if (r.error) throw new Error(r.error.message)
        }
      if (paraHoje) {
        const r = await supabase.from("transacoes").update({ data: hojeISO() }).in("id", comOutraData.map((t) => t.id))
        if (r.error) throw new Error(r.error.message)
      }
      // Confirmados que voltam para previsto: se tinham outra data prevista, pergunta se volta a ela
      if (!emTodos.includes("data") && !emCada.includes("data"))
        for (const t of itens.filter((x) => x.status === "pago" && novoStatus(x) === "pendente")) {
          const campos = await aoVoltarParaPrevisto({ id: t.id, data: t.data, hora: t.hora })
          if (Object.keys(campos).length) {
            const r = await supabase.from("transacoes").update(campos).eq("id", t.id)
            if (r.error) throw new Error(r.error.message)
          }
        }
      if (escopoData === "serie") await moverProximosDaSerie(mudancasData)
      // Pagamentos de fatura mudaram de situação/valor: recalcula as faturas
      await recalcularFaturasDe(itens)
      await atualizarQuitacaoDe(itens)
      // Avisa a conferência com o banco (somar ao confirmar / subtrair ao voltar para previsto)
      for (const t of itens) avisarMudancaDeSituacao(t, novoStatus(t), paraHoje ? hojeISO() : undefined)
      await Promise.all(
        ["lancamentos", "itens", "fatura", "faturas-a-pagar", "historico", "categorias"].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      )
      avisarComDesfazer(`${itens.length} registro${itens.length > 1 ? "s" : ""} editado${itens.length > 1 ? "s" : ""}`, marco)
      onConcluido()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Editar {itens.length} registro{itens.length === 1 ? "" : "s"}
          </DialogTitle>
          <DialogDescription>Para cada campo: deixe como está, aplique o mesmo valor em todos, ou edite um a um na lista.</DialogDescription>
        </DialogHeader>

        {/* O que mudar e como */}
        <div className="grid gap-1.5">
          {campos.map((c) => (
            <div key={c.id} className="flex items-center gap-2">
              <span className="w-[5.5rem] shrink-0 text-xs sm:w-28 sm:text-sm">{c.nome}</span>
              <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg border p-0.5">
                {(
                  [
                    ["nao", "Manter"],
                    ["todos", "Todos iguais"],
                    ["cada", "Um a um"],
                  ] as const
                ).map(([m, r]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModos((x) => ({ ...x, [c.id]: m }))}
                    className={cn(
                      "rounded-md py-1 text-[11px] font-medium whitespace-nowrap text-muted-foreground",
                      modos[c.id] === m && (m === "nao" ? "bg-muted text-foreground" : "bg-primary/20 text-foreground"),
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Valor para todos */}
        {emTodos.length > 0 && (
          <div className="grid gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
            <p className="text-xs font-medium text-muted-foreground">Igual para todos</p>
            {emTodos.map((k) => (
              <Rotulado key={k} rotulo={CAMPOS.find((c) => c.id === k)!.nome}>
                {k === "categoria_id" ? (
                  <ChipsCategoria tipo={tipoCategoria} valor={todos.categoria_id} onChange={(v) => setTodos((x) => ({ ...x, categoria_id: v }))} />
                ) : (
                  <CampoVal campo={k} vals={todos} onChange={(v) => setTodos((x) => ({ ...x, ...v }))} tipoCategoria={tipoCategoria} />
                )}
              </Rotulado>
            ))}
          </div>
        )}

        {/* Os registros (com os campos "um a um") */}
        <ul className="grid gap-2">
          {ordenados.map((t) => {
            const entrada = ehEntrada(t.natureza) || t.natureza === "estorno"
            return (
              <li key={t.id} className="grid gap-2 rounded-lg border p-2.5">
                <div className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{nomeDe(t)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {dataCurta(t.data)}
                    {t.hora && ` ${formatarHora(t.hora)}`}
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")}>
                    {entrada ? "+" : "−"}
                    {formatarMoeda(t.valor)}
                  </span>
                </div>
                {emCada.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {emCada.map((k) => (
                      <Rotulado key={k} rotulo={CAMPOS.find((c) => c.id === k)!.nome}>
                        {k === "hora" ? (
                          <CampoHora
                            ref={(el) => {
                              if (el) refsHora.current.set(t.id, el)
                              else refsHora.current.delete(t.id)
                            }}
                            value={cada[t.id].hora}
                            onChange={(v) => setCada((x) => ({ ...x, [t.id]: { ...x[t.id], hora: v } }))}
                            onCompleto={() => proximaHora(t.id)}
                            enterKeyHint="next"
                            onKeyDown={(e) => {
                              if (e.key !== "Enter") return
                              e.preventDefault()
                              proximaHora(t.id)
                            }}
                            className="h-9"
                          />
                        ) : (
                          <CampoVal
                            campo={k}
                            vals={cada[t.id]}
                            onChange={(v) => setCada((x) => ({ ...x, [t.id]: { ...x[t.id], ...v } }))}
                            tipoCategoria={ehEntrada(t.natureza) ? "receita" : "despesa"}
                          />
                        )}
                      </Rotulado>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={qtd === 0 || salvando} onClick={() => void aplicar()}>
            {salvando ? "Salvando..." : qtd ? `Salvar ${qtd} campo${qtd > 1 ? "s" : ""}` : "Escolha o que mudar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Rotulado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1">
      <span className="text-[11px] text-muted-foreground">{rotulo}</span>
      {children}
    </div>
  )
}

/** Um campo compacto (o "um a um" usa seletor nativo de categoria, que cabe na linha). */
function CampoVal({
  campo,
  vals,
  onChange,
  tipoCategoria,
}: {
  campo: Campo
  vals: Vals
  onChange: (v: Partial<Vals>) => void
  tipoCategoria: "receita" | "despesa"
}) {
  const categorias = useCategorias(tipoCategoria)
  switch (campo) {
    case "apelido":
      return <Input value={vals.apelido} onChange={(e) => onChange({ apelido: e.target.value })} placeholder="Vazio = nome original" className="h-9" />
    case "observacao":
      return <Input value={vals.observacao} onChange={(e) => onChange({ observacao: e.target.value })} placeholder="Vazio = sem observação" className="h-9" />
    case "valor":
      return <MoneyInput value={vals.valor} onValueChange={(v) => onChange({ valor: v })} className="h-9" />
    case "data":
      return <Input type="date" value={vals.data} onChange={(e) => onChange({ data: e.target.value })} className="h-9 text-sm" />
    case "hora":
      return <CampoHora value={vals.hora} onChange={(v) => onChange({ hora: v })} className="h-9" />
    case "troca":
      return (
        <div className="grid h-9 grid-cols-2 gap-0.5 rounded-lg border p-0.5">
          {([true, false] as const).map((v) => (
            <button
              key={String(v)}
              type="button"
              onClick={() => onChange({ troca: v })}
              className={cn("rounded-md text-xs font-medium text-muted-foreground", vals.troca === v && "bg-primary text-primary-foreground")}
            >
              {v ? "É troca" : "Não é troca"}
            </button>
          ))}
        </div>
      )
    case "status":
    case "entidade": {
      const ops = campo === "status" ? ([["pago", "Confirmado"], ["pendente", "Previsto"]] as const) : ([["pessoal", "Pessoal"], ["empresa", "Empresa"]] as const)
      return (
        <div className="grid h-9 grid-cols-2 gap-0.5 rounded-lg border p-0.5">
          {ops.map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => onChange({ [campo]: v } as Partial<Vals>)}
              className={cn("rounded-md text-xs font-medium text-muted-foreground", vals[campo] === v && "bg-primary text-primary-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
      )
    }
    case "categoria_id":
      return (
        <select
          value={vals.categoria_id ?? ""}
          onChange={(e) => onChange({ categoria_id: e.target.value || null })}
          className="h-9 w-full min-w-0 rounded-md border bg-transparent px-2 text-sm [&>option]:bg-card"
        >
          <option value="">Sem categoria</option>
          {(categorias.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.rotulo}
            </option>
          ))}
        </select>
      )
  }
}
