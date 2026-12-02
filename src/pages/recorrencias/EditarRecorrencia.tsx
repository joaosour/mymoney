// Editar uma recorrência com cuidado: escolhe o que muda (nome, valor, dia, categoria, pessoal/
// empresa) e QUAIS lançamentos (só os previstos daqui pra frente, daqui pra frente, um mês ou
// todos). Antes de aplicar, mostra tudo o que vai mudar e o botão Confirmar só libera depois de
// 5 segundos (para ler com calma). Depois dá para desfazer.
import { useEffect, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, CircleAlertIcon } from "lucide-react"
import { toast } from "sonner"

import { CampoCategoria } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { valorComSinal } from "@/lib/api-extrato"
import type { Serie } from "@/lib/api-recorrencias"
import { avisarFeito } from "@/lib/avisoAcao"
import { hojeISO } from "@/lib/datas"
import { desfazerDesde, marcoSeguro } from "@/lib/desfazer"
import type { Delta } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

type Linha = {
  id: string
  data: string
  valor: number
  status: "pago" | "pendente"
  descricao: string
  apelido: string | null
  categoria_id: string | null
  entidade: "pessoal" | "empresa"
  conta_id: string | null
  natureza: string
}

type Escopo = "abertos" | "daqui" | "um" | "todos"
const ESCOPOS: [Escopo, string, string][] = [
  ["abertos", "Só os previstos daqui pra frente", "Recomendado: não mexe em nada que já foi confirmado"],
  ["daqui", "Daqui pra frente (inclusive confirmados)", "De hoje em diante, mesmo os já confirmados"],
  ["um", "Só um mês", "Escolha o mês"],
  ["todos", "Todos, inclusive os anteriores", "Muda também o histórico (meses que já passaram)"],
]

const SEGUNDOS = 5
/** "2026-12-06" → "06/12/2026" (no resumo, o ano importa) */
const comAno = (d: string) => d.split("-").reverse().join("/")

/** "2026-02-30" não existe: o dia vira o último do mês */
function comDia(data: string, dia: number) {
  const [y, m] = data.split("-").map(Number)
  const ultimo = new Date(y, m, 0).getDate()
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`
}

export function EditarRecorrenciaDialog({ serie, onFechar }: { serie: Serie | null; onFechar: () => void }) {
  return (
    <Dialog open={!!serie} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">{serie && <Form key={serie.id} serie={serie} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function Form({ serie, onFechar }: { serie: Serie; onFechar: () => void }) {
  const qc = useQueryClient()
  const hoje = hojeISO()
  const linhas = useQuery({
    queryKey: ["lancamentos", "recorrencia-linhas", serie.id],
    enabled: !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("id, data, valor, status, descricao, apelido, categoria_id, entidade, conta_id, natureza")
        .eq("recorrencia_id", serie.id)
        .order("data")
      if (error) throw new Error(error.message)
      return (data ?? []).map((l) => ({ ...l, valor: Number(l.valor) })) as Linha[]
    },
  })
  const todas = linhas.data ?? []
  // Referência: a próxima (ou a última) — é o que aparece preenchido
  const ref = todas.find((l) => l.data >= hoje) ?? todas[todas.length - 1]

  const [nome, setNome] = useState<string | null>(null)
  const [valor, setValor] = useState<number | null>(null)
  const [dia, setDia] = useState<number | null>(null)
  const [categoria, setCategoria] = useState<string | null | undefined>(undefined)
  const [entidade, setEntidade] = useState<"pessoal" | "empresa" | null>(null)
  const [escopo, setEscopo] = useState<Escopo>("abertos")
  const [mes, setMes] = useState((ref?.data ?? hoje).slice(0, 7))
  const [etapa, setEtapa] = useState<"editar" | "confirmar">("editar")
  const [restante, setRestante] = useState(SEGUNDOS)
  const [aplicando, setAplicando] = useState(false)

  const nomeAtual = ref ? ref.apelido || ref.descricao : serie.nome
  const diaAtual = ref ? Number(ref.data.slice(8, 10)) : 1
  const mudancas = useMemo(() => {
    const m: { campo: string; de: string; para: string }[] = []
    if (nome !== null && nome.trim() && nome.trim() !== nomeAtual) m.push({ campo: "Nome", de: nomeAtual, para: nome.trim() })
    if (valor !== null && ref && Math.abs(valor - ref.valor) > 0.004) m.push({ campo: "Valor", de: formatarMoeda(ref.valor), para: formatarMoeda(valor) })
    if (dia !== null && dia !== diaAtual) m.push({ campo: "Dia do mês", de: String(diaAtual), para: String(dia) })
    if (categoria !== undefined && categoria !== (ref?.categoria_id ?? null)) m.push({ campo: "Categoria", de: "atual", para: categoria ? "nova categoria" : "sem categoria" })
    if (entidade !== null && entidade !== ref?.entidade) m.push({ campo: "De quem", de: ref?.entidade === "empresa" ? "Empresa" : "Pessoal", para: entidade === "empresa" ? "Empresa" : "Pessoal" })
    return m
  }, [nome, valor, dia, categoria, entidade, ref, nomeAtual, diaAtual])

  const afetadas = todas.filter((l) =>
    escopo === "abertos" ? l.data >= hoje && l.status === "pendente" : escopo === "daqui" ? l.data >= hoje : escopo === "um" ? l.data.slice(0, 7) === mes : true,
  )
  const confirmadas = afetadas.filter((l) => l.status === "pago")
  const passadas = afetadas.filter((l) => l.data < hoje)

  // Contagem dos 5 segundos na tela de confirmação
  useEffect(() => {
    if (etapa !== "confirmar") return
    setRestante(SEGUNDOS)
    const t = setInterval(() => setRestante((r) => (r <= 1 ? (clearInterval(t), 0) : r - 1)), 1000)
    return () => clearInterval(t)
  }, [etapa])

  async function aplicar() {
    setAplicando(true)
    try {
      const marco = await marcoSeguro()
      const deltas: Delta[] = []
      for (const l of afetadas) {
        const campos: Record<string, unknown> = {}
        if (nome !== null && nome.trim() && nome.trim() !== nomeAtual) campos[l.apelido ? "apelido" : "descricao"] = nome.trim()
        if (valor !== null && Math.abs(valor - l.valor) > 0.004) campos.valor = valor
        if (dia !== null && dia !== diaAtual) campos.data = comDia(l.data, dia)
        if (categoria !== undefined) campos.categoria_id = categoria
        if (entidade !== null) campos.entidade = entidade
        if (!Object.keys(campos).length) continue
        const { error } = await supabase!.from("transacoes").update(campos).eq("id", l.id)
        if (error) throw new Error(error.message)
        // Valor de um confirmado mudou: o saldo do banco muda junto
        if ("valor" in campos && l.status === "pago" && l.conta_id && l.data <= hoje)
          deltas.push({ contaId: l.conta_id, delta: valorComSinal(l.natureza, valor!) - valorComSinal(l.natureza, l.valor) })
      }
      await qc.invalidateQueries()
      avisarFeito({
        mensagem: `Recorrência alterada (${afetadas.length} lançamento${afetadas.length > 1 ? "s" : ""})`,
        linhas: mudancas.map((m) => `${m.campo}: ${m.de} → ${m.para}`),
        deltas,
        descricaoSaldo: `Recorrência: ${nomeAtual}`,
        desfazer: marco === null ? null : () => desfazerDesde(marco),
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível alterar", { description: (e as Error).message })
    } finally {
      setAplicando(false)
    }
  }

  if (linhas.isLoading || !ref) return <p className="p-2 text-sm text-muted-foreground">Carregando…</p>

  if (etapa === "confirmar")
    return (
      <>
        <DialogHeader>
          <DialogTitle>Confirme as alterações</DialogTitle>
          <DialogDescription>Leia com atenção: isto altera vários lançamentos de uma vez.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3 text-sm">
          <div className="grid gap-1 rounded-lg bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">O que muda</p>
            {mudancas.map((m) => (
              <p key={m.campo} className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{m.campo}:</span>
                <span className="text-muted-foreground line-through">{m.de}</span>
                <ArrowRightIcon className="size-3.5" />
                <span className="font-medium text-emerald-300">{m.para}</span>
              </p>
            ))}
          </div>
          <div className="grid gap-1 rounded-lg bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">Em quais lançamentos</p>
            <p>
              <strong>{afetadas.length}</strong> de {todas.length}: {ESCOPOS.find((e) => e[0] === escopo)![1].toLowerCase()}
              {escopo === "um" ? ` (${mes.slice(5, 7)}/${mes.slice(0, 4)})` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              De {comAno(afetadas[0].data)} a {comAno(afetadas[afetadas.length - 1].data)}
            </p>
          </div>
          {(confirmadas.length > 0 || passadas.length > 0) && (
            <div className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-300" />
              <span className="min-w-0">
                {confirmadas.length > 0 && (
                  <span className="block">
                    {confirmadas.length} já {confirmadas.length > 1 ? "foram confirmados" : "foi confirmado"}: o histórico{mudancas.some((m) => m.campo === "Valor") ? " e o saldo" : ""} desses
                    meses mudam.
                  </span>
                )}
                {passadas.length > 0 && <span className="block">{passadas.length} são de datas que já passaram.</span>}
              </span>
            </div>
          )}
          <p className="text-xs text-muted-foreground">Depois de aplicar, dá para desfazer pelo aviso que aparece.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={aplicando} onClick={() => setEtapa("editar")}>
            Voltar
          </Button>
          {/* Travado por 5 s: a barra enche e libera */}
          <Button disabled={restante > 0 || aplicando} onClick={() => void aplicar()} className="relative overflow-hidden">
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 bg-emerald-500/40 transition-[width] duration-1000 ease-linear"
              style={{ width: `${((SEGUNDOS - restante) / SEGUNDOS) * 100}%` }}
            />
            <span className="relative">{aplicando ? "Aplicando..." : restante > 0 ? `Leia antes (${restante}s)` : "Confirmar alterações"}</span>
          </Button>
        </DialogFooter>
      </>
    )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Editar “{serie.nome}”</DialogTitle>
        <DialogDescription>Mude só o que precisar; o resto continua igual.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        <section className="grid gap-3 rounded-xl border bg-muted/30 p-3">
          <p className="-mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">O que muda</p>
          <div className="grid gap-1.5">
            <Label htmlFor="rec-nome">Nome</Label>
            <Input id="rec-nome" value={nome ?? nomeAtual} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="rec-valor">Valor</Label>
              <MoneyInput id="rec-valor" value={valor ?? ref.valor} onValueChange={setValor} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rec-dia">Dia do mês</Label>
              <Input id="rec-dia" type="number" min={1} max={31} value={dia ?? diaAtual} onChange={(e) => setDia(Math.max(1, Math.min(31, Number(e.target.value) || 1)))} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Categoria</Label>
            <CampoCategoria tipo={serie.natureza} valor={categoria === undefined ? ref.categoria_id : categoria} onChange={(v) => setCategoria(v)} />
          </div>
          <div className="flex gap-1">
            {(["pessoal", "empresa"] as const).map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEntidade(e)}
                className={cn(
                  "flex-1 rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                  (entidade ?? ref.entidade) === e && "border-solid border-primary bg-primary text-primary-foreground",
                )}
              >
                {e === "pessoal" ? "Pessoal" : "Empresa"}
              </button>
            ))}
          </div>
        </section>
        <section className="grid gap-2 rounded-xl border bg-muted/30 p-3">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Em quais lançamentos</p>
          {ESCOPOS.map(([v, r, d]) => {
            const n = todas.filter((l) =>
              v === "abertos" ? l.data >= hoje && l.status === "pendente" : v === "daqui" ? l.data >= hoje : v === "um" ? l.data.slice(0, 7) === mes : true,
            ).length
            return (
              <button
                key={v}
                type="button"
                onClick={() => setEscopo(v)}
                className={cn(
                  "grid rounded-lg border border-dashed px-3 py-2 text-left text-sm",
                  escopo === v && "border-solid border-primary bg-primary text-primary-foreground",
                  v === "todos" && escopo !== v && "border-rose-500/40",
                )}
              >
                <span className="font-medium">
                  {r} <span className={cn("text-xs font-normal", escopo === v ? "text-primary-foreground/70" : "text-muted-foreground")}>({n})</span>
                </span>
                <span className={cn("text-xs", escopo === v ? "text-primary-foreground/80" : "text-muted-foreground")}>{d}</span>
              </button>
            )
          })}
          {escopo === "um" && <Input type="month" className="campo-compacto h-9" value={mes} onChange={(e) => setMes(e.target.value)} />}
        </section>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={mudancas.length === 0 || afetadas.length === 0} onClick={() => setEtapa("confirmar")}>
          {mudancas.length === 0 ? "Nada mudou" : afetadas.length === 0 ? "Nenhum lançamento" : "Revisar alterações"}
        </Button>
      </DialogFooter>
    </>
  )
}
