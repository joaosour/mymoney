// "Dividir com outras pessoas" numa despesa: quem deve quanto, a minha parte (a que conta nas
// análises) e o Pix de volta de cada pessoa (ligado à parte dela, fora das receitas).
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2Icon, PlusIcon, SearchIcon, Trash2Icon, UsersIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCartoes } from "@/lib/api"
import { useContas } from "@/lib/api-lancamentos"
import { avisarFeito } from "@/lib/avisoAcao"
import { chaveNome } from "@/lib/categorias"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import {
  lancarRecebimento,
  ligarRecebimento,
  partesDe,
  partesIguais,
  problemaDaDivisao,
  salvarDivisao,
  sobraParaMim,
  type ParteDivisao,
} from "@/lib/divisao"
import { useEmprestimos, useInvalidarAcerto, type EmprestimoCompleto } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { temEmprestimos } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Item = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "natureza" | "conta_id" | "cartao_id"> & {
  troca?: boolean
  emprestimo_id?: string | null
}

/** Dá para dividir? Só despesa que não é empréstimo/troca inteira */
export const podeDividir = (t: Item) => t.natureza === "despesa" && !t.troca && !t.emprestimo_id && temEmprestimos()

/** Partes já gravadas de uma despesa (e quanto é meu) */
export function useDivisao(item: Pick<Item, "id" | "valor">) {
  const emprestimos = useEmprestimos()
  const partes = useMemo(() => partesDe(emprestimos.data, item.id), [emprestimos.data, item.id])
  const dosOutros = Math.round(partes.reduce((a, p) => a + p.valor, 0) * 100) / 100
  return { partes, dosOutros, minha: Math.round((item.valor - dosOutros) * 100) / 100, carregando: emprestimos.isLoading }
}

/** Seção nos detalhes do registro */
export function DividirRegistro({ item }: { item: Item }) {
  const { partes, minha } = useDivisao(item)
  const [editando, setEditando] = useState(false)
  const [recebendo, setRecebendo] = useState<EmprestimoCompleto | null>(null)
  if (!podeDividir(item) && !partes.length) return null

  return (
    <section className="grid min-w-0 gap-2 overflow-hidden rounded-xl border p-3">
      <div className="flex min-w-0 items-start justify-between gap-3 text-sm">
        <span className="min-w-0 flex-1">
          <UsersIcon className="mr-1.5 inline size-4 text-sky-300" />
          Dividir com outras pessoas
          <span className="block text-xs break-words text-muted-foreground">
            {partes.length
              ? "Nos gastos e nas categorias conta só a sua parte. O saldo do banco continua com o valor inteiro."
              : "Pagou a conta e outras pessoas vão te mandar a parte delas (ex.: restaurante)? Nos gastos fica só a sua parte."}
          </span>
        </span>
        <Button size="sm" variant="outline" className="shrink-0" onClick={() => setEditando(true)}>
          {partes.length ? "Editar" : "Dividir"}
        </Button>
      </div>

      {partes.length > 0 && (
        <div className="grid gap-1.5 border-t pt-2 text-xs">
          <p className="flex items-baseline justify-between gap-2">
            <span>Sua parte</span>
            <strong className="tabular-nums">
              {formatarMoeda(minha)} <span className="font-normal text-muted-foreground">de {formatarMoeda(item.valor)}</span>
            </strong>
          </p>
          {partes.map((p) => (
            <LinhaParte key={p.id} parte={p} onReceber={() => setRecebendo(p)} />
          ))}
        </div>
      )}

      <DividirDialog item={item} aberto={editando} onFechar={() => setEditando(false)} />
      <RecebimentoDialog item={item} parte={recebendo} onFechar={() => setRecebendo(null)} />
    </section>
  )
}

function LinhaParte({ parte, onReceber }: { parte: EmprestimoCompleto; onReceber: () => void }) {
  const recebido = parte.status === "quitado"
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
      <span className="min-w-0 flex-1 truncate">{parte.devedor}</span>
      <span className="shrink-0 tabular-nums">{formatarMoeda(parte.valor)}</span>
      {recebido ? (
        <span className="flex shrink-0 items-center gap-1 text-emerald-300">
          <CheckCircle2Icon className="size-3.5" /> Recebido
        </span>
      ) : parte.status === "ignorado" ? (
        <span className="shrink-0 text-muted-foreground">Ignorado</span>
      ) : (
        <button type="button" onClick={onReceber} className="shrink-0 rounded-md border border-emerald-500/40 px-2 py-0.5 text-emerald-300 hover:bg-emerald-500/10">
          {parte.devolvido > 0 ? `Falta ${formatarMoeda(parte.falta)}` : "Recebi"}
        </button>
      )}
    </div>
  )
}

/** Quem recebe de volta: a conta que pagou (ou a que paga a fatura do cartão) */
function useCredor(item: Pick<Item, "conta_id" | "cartao_id">) {
  const contas = useContas()
  const cartoes = useCartoes()
  const cartao = cartoes.data?.find((c) => c.id === item.cartao_id)
  const conta = contas.data?.find((c) => c.id === (item.conta_id ?? cartao?.conta_pagamento_id))
  return conta ? { id: conta.id, nome: conta.nome } : { id: null, nome: cartao?.nome ?? "Eu" }
}

type Linha = { chave: string; emprestimoId?: string; nome: string; valor: number | null }
let seq = 0
const novaLinha = (nome = "", valor: number | null = null): Linha => ({ chave: `l${++seq}`, nome, valor })

/** Janela de dividir (ou editar a divisão): quem e quanto, a minha parte ao vivo */
export function DividirDialog({ item, aberto, onFechar }: { item: Item; aberto: boolean; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden sm:max-w-md">{aberto && <FormDividir item={item} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormDividir({ item, onFechar }: { item: Item; onFechar: () => void }) {
  const { partes } = useDivisao(item)
  const emprestimos = useEmprestimos()
  const invalidar = useInvalidarAcerto()
  const credor = useCredor(item)
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    partes.length ? partes.map((p) => ({ ...novaLinha(p.devedor, p.valor), emprestimoId: p.id })) : [novaLinha()],
  )
  const [salvando, setSalvando] = useState(false)
  // Nomes já usados no Acerto (para escolher sem digitar de novo)
  const nomes = useMemo(() => {
    const vistos = new Map<string, string>()
    for (const e of emprestimos.data ?? []) if (!e.devedor_conta_id && e.devedor) vistos.set(chaveNome(e.devedor), e.devedor)
    return [...vistos.values()].slice(0, 30)
  }, [emprestimos.data])

  const prontas = linhas.map((l) => ({ emprestimoId: l.emprestimoId, nome: l.nome, valor: l.valor ?? 0 }))
  const minha = sobraParaMim(item.valor, prontas)
  const problema = problemaDaDivisao(item.valor, prontas)
  const mudar = (chave: string, campos: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...campos } : l)))

  /** Divide igualmente em N (contando com você): ajusta a quantidade de linhas e os valores */
  function igualmente(n: number) {
    const valores = partesIguais(item.valor, n)
    setLinhas((ls) => valores.map((v, i) => (ls[i] ? { ...ls[i], valor: v } : novaLinha("", v))))
  }

  async function salvar(lista: ParteDivisao[]) {
    setSalvando(true)
    try {
      const antes = partes.length
      await salvarDivisao(item, lista, partes, credor)
      await invalidar()
      const dosOutros = lista.reduce((a, p) => a + p.valor, 0)
      avisarFeito({
        mensagem: lista.length ? (antes ? "Divisão atualizada" : "Conta dividida") : "Divisão tirada",
        linhas: lista.length
          ? [`Sua parte: ${formatarMoeda(item.valor - dosOutros)} de ${formatarMoeda(item.valor)}`, ...lista.map((p) => `${p.nome.trim()} deve ${formatarMoeda(p.valor)} (Acerto de contas)`)]
          : ["Volta a contar o valor inteiro nos gastos"],
        descricaoSaldo: nomeDe(item),
        // Desfazer a primeira divisão: tira tudo (as partes ainda não têm Pix ligado)
        desfazer: !antes && lista.length ? () => desfazerDivisao(item, credor).then(invalidar) : null,
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar a divisão", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader className="min-w-0">
        <DialogTitle>Dividir com outras pessoas</DialogTitle>
        <DialogDescription className="text-xs break-words">
          {nomeDe(item)} · {formatarMoeda(item.valor)} em {dataCurta(item.data)}. Diga quanto é de cada pessoa; o que sobra é seu.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-1.5">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Dividir igualmente (contando com você)</p>
        <div className="flex flex-wrap gap-1.5">
          {[2, 3, 4, 5, 6].map((n) => (
            <button key={n} type="button" onClick={() => igualmente(n)} className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted/50">
              Em {n}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 gap-2">
        {linhas.map((l, i) => (
          <div key={l.chave} className="flex min-w-0 items-center gap-1.5">
            <Input
              value={l.nome}
              onChange={(e) => mudar(l.chave, { nome: e.target.value })}
              placeholder={`Pessoa ${i + 1}`}
              aria-label={`Nome da pessoa ${i + 1}`}
              list="dividir-nomes"
              autoCapitalize="words"
              className="h-9 min-w-0 flex-1"
            />
            <MoneyInput
              value={l.valor}
              onValueChange={(v) => mudar(l.chave, { valor: v })}
              aria-label={`Parte da pessoa ${i + 1}`}
              className="h-9 w-28 shrink-0"
            />
            <button
              type="button"
              aria-label={`Tirar a pessoa ${i + 1}`}
              onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}
              className="shrink-0 rounded p-1.5 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-4" />
            </button>
          </div>
        ))}
        <datalist id="dividir-nomes">
          {nomes.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={() => setLinhas((ls) => [...ls, novaLinha()])}
          className="inline-flex w-fit items-center gap-1 rounded-md border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted/40"
        >
          <PlusIcon className="size-3.5" /> Adicionar pessoa
        </button>
      </div>

      <div className={cn("flex items-baseline justify-between rounded-lg px-3 py-2 text-sm", minha < 0 ? "bg-rose-500/10 text-rose-300" : "bg-muted")}>
        <span>Sua parte (conta nos gastos)</span>
        <strong className="tabular-nums">{formatarMoeda(minha)}</strong>
      </div>
      {problema && linhas.some((l) => l.nome || l.valor) && <p className="text-xs text-amber-300">{problema}</p>}
      {partes.some((p) => p.devolvido > 0) && (
        <p className="text-[11px] text-muted-foreground">Tirar uma pessoa que já mandou Pix: o Pix continua no app, só deixa de estar ligado (volta a ser receita).</p>
      )}

      <DialogFooter className="gap-2">
        {partes.length > 0 && (
          <Button variant="ghost" className="sm:mr-auto" disabled={salvando} onClick={() => void salvar([])}>
            <Trash2Icon /> Tirar a divisão
          </Button>
        )}
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!!problema || salvando} onClick={() => void salvar(prontas)}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Desfaz a primeira divisão: tira as partes que acabaram de ser criadas */
async function desfazerDivisao(item: Item, credor: { id: string | null; nome: string }) {
  if (!supabase) return
  const { data, error } = await supabase.from("emprestimos").select("id").eq("divisao_transacao_id", item.id)
  if (error) throw new Error(error.message)
  await salvarDivisao(item, [], (data ?? []) as { id: string }[], credor)
}

type Candidato = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "conta_id">

/** A pessoa mandou a parte dela: ligar o Pix que já está no app, ou lançar agora */
function RecebimentoDialog({ item, parte, onFechar }: { item: Item; parte: EmprestimoCompleto | null; onFechar: () => void }) {
  return (
    <Dialog open={!!parte} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden sm:max-w-md">{parte && <FormRecebimento item={item} parte={parte} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormRecebimento({ item, parte, onFechar }: { item: Item; parte: EmprestimoCompleto; onFechar: () => void }) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const credor = useCredor(item)
  const [modo, setModo] = useState<"ligar" | "lancar">("ligar")
  const [busca, setBusca] = useState("")
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [valor, setValor] = useState<number | null>(parte.falta)
  const [data, setData] = useState(hojeISO())
  const [contaId, setContaId] = useState<string | null>(credor.id)
  const [salvando, setSalvando] = useState(false)
  // Entradas soltas (sem ligação) desde uns dias antes da compra
  const candidatos = useQuery({
    queryKey: ["lancamentos", "recebimentos-divisao", item.id],
    enabled: !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, conta_id")
        .eq("natureza", "receita")
        .is("emprestimo_id", null)
        .gte("data", somarDias(item.data, -3))
        .lte("data", somarDias(hojeISO(), 1))
        .limit(500)
      if (error) throw new Error(error.message)
      return (data ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as Candidato[]
    },
  })
  const q = chaveNome(busca)
  const lista = (candidatos.data ?? [])
    .filter((t) => !q || chaveNome(`${nomeDe(t)} ${t.descricao} ${t.valor.toFixed(2).replace(".", ",")}`).includes(q))
    // Primeiro os de valor igual ao que falta e com o nome da pessoa
    .sort((a, b) => peso(a, parte) - peso(b, parte) || b.data.localeCompare(a.data))
    .slice(0, 40)
  const nomeConta = (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? ""

  async function confirmar() {
    setSalvando(true)
    try {
      let linhas: string[]
      if (modo === "ligar") {
        await ligarRecebimento(parte, [...marcados])
        const escolhidos = (candidatos.data ?? []).filter((t) => marcados.has(t.id))
        linhas = escolhidos.map((t) => `${nomeDe(t)} · ${formatarMoeda(t.valor)} em ${dataCurta(t.data)}`)
      } else {
        await lancarRecebimento(parte, { valor: valor!, data, contaId: contaId! })
        linhas = [`Entrada de ${formatarMoeda(valor!)} no ${nomeConta(contaId)} em ${dataCurta(data)}`]
      }
      await invalidar()
      avisarFeito({ mensagem: `Parte de ${parte.devedor} recebida`, linhas: [...linhas, "Não conta como receita"], descricaoSaldo: nomeDe(item) })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const pronto = modo === "ligar" ? marcados.size > 0 : !!valor && valor > 0 && !!contaId && !!data

  return (
    <>
      <DialogHeader className="min-w-0">
        <DialogTitle>{parte.devedor} mandou a parte</DialogTitle>
        <DialogDescription className="text-xs break-words">
          {formatarMoeda(parte.valor)} de {nomeDe(item)}
          {parte.devolvido > 0 ? ` · falta ${formatarMoeda(parte.falta)}` : ""}. O Pix fica ligado a esta parte e não conta como receita.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-1 rounded-lg border p-0.5">
        {(
          [
            ["ligar", "Já está no app"],
            ["lancar", "Lançar agora"],
          ] as const
        ).map(([m, r]) => (
          <button
            key={m}
            type="button"
            onClick={() => setModo(m)}
            className={cn("rounded-md py-1.5 text-xs font-medium text-muted-foreground", modo === m && "bg-primary text-primary-foreground")}
          >
            {r}
          </button>
        ))}
      </div>

      {modo === "ligar" ? (
        <>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou valor" className="pl-9" />
          </div>
          <ul className="grid max-h-72 min-w-0 gap-1 overflow-x-hidden overflow-y-auto">
            {candidatos.isLoading && <li className="text-sm text-muted-foreground">Carregando…</li>}
            {!candidatos.isLoading && lista.length === 0 && (
              <li className="text-xs text-muted-foreground">Nenhuma entrada solta desde a compra. Use “Lançar agora”.</li>
            )}
            {lista.map((t) => {
              const m = marcados.has(t.id)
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
                    className={cn("flex w-full min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs", m && "border-emerald-500/60 bg-emerald-500/10")}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{nomeDe(t)}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {dataCurta(t.data)} · {nomeConta(t.conta_id)}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-emerald-400 tabular-nums">{formatarMoeda(t.valor)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <div className="grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <MoneyInput value={valor} onValueChange={setValor} aria-label="Valor recebido" className="h-9" />
            <Input type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Data do recebimento" className="h-9" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(contas.data ?? []).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setContaId(c.id)}
                className={cn("rounded-full border px-3 py-1 text-xs text-muted-foreground", contaId === c.id && "border-primary bg-primary text-primary-foreground")}
              >
                {c.nome}
              </button>
            ))}
          </div>
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!pronto || salvando} onClick={() => void confirmar()}>
          {salvando ? "Salvando..." : modo === "ligar" ? "Ligar" : "Lançar"}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Quanto menor, mais parecido: mesmo valor do que falta e o nome da pessoa na descrição */
function peso(t: Candidato, parte: EmprestimoCompleto) {
  const nome = chaveNome(parte.devedor).split(" ")[0]
  const temNome = nome && chaveNome(`${t.descricao} ${t.apelido ?? ""}`).includes(nome) ? 0 : 1
  return Math.abs(t.valor - parte.falta) + temNome * 0.5
}
