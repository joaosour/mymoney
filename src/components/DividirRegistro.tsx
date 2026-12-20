// "Dividir com outras pessoas" numa despesa: quem deve quanto, a minha parte (a que conta nas
// análises) e o Pix de volta de cada pessoa (ligado à parte dela, fora das receitas).
// O editor (EditorDivisao) serve para os detalhes do registro, a Classificar e os formulários de
// lançamento: em cada pessoa dá para dizer que ela já pagou (o Pix do extrato ou lançar agora).
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2Icon, DownloadIcon, PlusIcon, SearchIcon, Trash2Icon, UsersIcon, XIcon } from "lucide-react"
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
  nomeNoRecebimento,
  partesDe,
  partesIguais,
  problemaDaDivisao,
  salvarDivisao,
  sobraParaMim,
  valorRecebido,
  type ParteDivisao,
  type RecebimentoDivisao,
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
export function useCredor(item: Pick<Item, "conta_id" | "cartao_id">) {
  const contas = useContas()
  const cartoes = useCartoes()
  const cartao = cartoes.data?.find((c) => c.id === item.cartao_id)
  const conta = contas.data?.find((c) => c.id === (item.conta_id ?? cartao?.conta_pagamento_id))
  return conta ? { id: conta.id, nome: conta.nome } : { id: null, nome: cartao?.nome ?? "Eu" }
}

// ---------------------------------------------------------------------------
// Editor da divisão (detalhes, Classificar e formulários de lançamento)

/** Uma pessoa no editor; `jaRecebido`: o que ela já tinha mandado antes (editando) */
export type LinhaDivisao = {
  chave: string
  emprestimoId?: string
  nome: string
  valor: number | null
  recebimento?: RecebimentoDivisao | null
  jaRecebido?: number
}
let seq = 0
export const novaLinha = (nome = "", valor: number | null = null): LinhaDivisao => ({ chave: `l${Date.now().toString(36)}${++seq}`, nome, valor })
/** Linha vazia (sem nome, valor nem Pix) é ignorada */
const vazia = (l: LinhaDivisao) => !l.emprestimoId && !l.nome.trim() && !l.valor && !l.recebimento
export const paraPartes = (linhas: LinhaDivisao[]): ParteDivisao[] =>
  linhas.filter((l) => !vazia(l)).map((l) => ({ emprestimoId: l.emprestimoId, nome: l.nome, valor: l.valor ?? 0, recebimento: l.recebimento ?? null }))
export const linhasDe = (partes: ParteDivisao[] | undefined): LinhaDivisao[] =>
  partes?.length ? partes.map((p) => ({ ...novaLinha(p.nome, p.valor), emprestimoId: p.emprestimoId, recebimento: p.recebimento })) : [novaLinha()]

/** Texto curto do que a pessoa já mandou */
function textoRecebimento(r: RecebimentoDivisao, nomeConta: (id: string | null) => string) {
  if (r.tipo === "lancar") return `Lançar ${formatarMoeda(r.valor)} no ${nomeConta(r.contaId)} em ${dataCurta(r.data)}`
  return r.itens.length === 1
    ? `Ligar ${r.itens[0].nome} · ${formatarMoeda(r.itens[0].valor)}`
    : `Ligar ${r.itens.length} entradas · ${formatarMoeda(valorRecebido(r))}`
}

export function EditorDivisao({
  total,
  linhas,
  onChange,
  dataBase,
  contaPadrao,
  descricao = "",
}: {
  total: number
  linhas: LinhaDivisao[]
  onChange: (f: (ls: LinhaDivisao[]) => LinhaDivisao[]) => void
  /** Data da compra (para achar os Pix de volta) */
  dataBase: string
  /** Conta onde o Pix costuma cair (a que pagou) */
  contaPadrao: string | null
  /** Descrição da despesa (sai do texto do Pix para achar o nome da pessoa) */
  descricao?: string
}) {
  const emprestimos = useEmprestimos()
  const contas = useContas()
  const [pagando, setPagando] = useState<string | null>(null)
  const [puxando, setPuxando] = useState(false)
  // Nomes já usados no Acerto (para escolher sem digitar de novo)
  const nomes = useMemo(() => {
    const vistos = new Map<string, string>()
    for (const e of emprestimos.data ?? []) if (!e.devedor_conta_id && e.devedor) vistos.set(chaveNome(e.devedor), e.devedor)
    return [...vistos.values()].slice(0, 30)
  }, [emprestimos.data])
  const nomeConta = (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? ""

  const prontas = paraPartes(linhas)
  const minha = sobraParaMim(total, prontas)
  const problema = problemaDaDivisao(total, prontas)
  const mudar = (chave: string, campos: Partial<LinhaDivisao>) => onChange((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...campos } : l)))
  const linhaPagando = linhas.find((l) => l.chave === pagando) ?? null
  // Pix já escolhidos em outras pessoas não aparecem de novo
  const ocupados = new Set(linhas.filter((l) => puxando || l.chave !== pagando).flatMap((l) => (l.recebimento?.tipo === "ligar" ? l.recebimento.itens.map((x) => x.id) : [])))

  const nomeDoPix = (nome: string) => nomeNoRecebimento(nome, descricao, nomes)

  /** O Pix escolhido numa pessoa: o valor dela passa a ser o do Pix, e o nome vem do Pix se estiver vazio */
  function usarRecebimento(l: LinhaDivisao, r: RecebimentoDivisao) {
    const nome = l.nome.trim() || (r.tipo === "ligar" ? nomeDoPix(r.itens[0]?.nome ?? "") : "")
    mudar(l.chave, { recebimento: r, nome, valor: Math.round(((l.jaRecebido ?? 0) + valorRecebido(r)) * 100) / 100 })
  }

  /** Vários Pix de uma vez: cada pessoa (pelo nome no Pix) vira uma linha com o valor que mandou */
  function puxarDoExtrato(r: RecebimentoDivisao) {
    if (r.tipo !== "ligar") return
    const grupos = new Map<string, LinhaDivisao>()
    for (const it of r.itens) {
      const nome = nomeDoPix(it.nome)
      const k = nome ? chaveNome(nome) : it.id
      const g = grupos.get(k)
      if (g && g.recebimento?.tipo === "ligar") {
        g.recebimento.itens.push(it)
        g.valor = Math.round(((g.valor ?? 0) + it.valor) * 100) / 100
      } else grupos.set(k, { ...novaLinha(nome, it.valor), recebimento: { tipo: "ligar", itens: [it] } })
    }
    onChange((ls) => [...ls.filter((l) => !vazia(l)), ...grupos.values()])
  }

  /** Divide igualmente em N (contando com você): ajusta a quantidade de linhas e os valores */
  function igualmente(n: number) {
    const valores = partesIguais(total, n)
    onChange((ls) => valores.map((v, i) => (ls[i] ? { ...ls[i], valor: v } : novaLinha("", v))))
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-1.5">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Dividir igualmente (contando com você)</p>
        <div className="flex flex-wrap gap-1.5">
          {[2, 3, 4, 5, 6].map((n) => (
            <button
              key={n}
              type="button"
              disabled={!(total > 0)}
              onClick={() => igualmente(n)}
              className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted/50 disabled:opacity-50"
            >
              Em {n}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 gap-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Outras pessoas (você não entra aqui)</p>
          <button
            type="button"
            onClick={() => setPuxando(true)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/10"
          >
            <DownloadIcon className="size-3.5" /> Puxar Pix do extrato
          </button>
        </div>
        {linhas.map((l, i) => {
          const antes = l.jaRecebido ?? 0
          const quitada = antes > 0 && antes >= (l.valor ?? 0) - 0.005
          return (
            <div key={l.chave} className="grid min-w-0 gap-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <Input
                  value={l.nome}
                  onChange={(e) => mudar(l.chave, { nome: e.target.value })}
                  placeholder="Nome da pessoa"
                  aria-label={`Nome da pessoa ${i + 1}`}
                  list="dividir-nomes"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  className="h-9 min-w-0 flex-1"
                />
                <MoneyInput
                  value={l.valor}
                  onValueChange={(v) => mudar(l.chave, { valor: v })}
                  aria-label={`Parte da pessoa ${i + 1}`}
                  onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  className="h-9 w-28 shrink-0"
                />
                <button
                  type="button"
                  aria-label={`Tirar a pessoa ${i + 1}`}
                  onClick={() => onChange((ls) => ls.filter((x) => x.chave !== l.chave))}
                  className="shrink-0 rounded p-1.5 text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-4" />
                </button>
              </div>
              {quitada ? (
                <span className="flex items-center gap-1 pl-1 text-[11px] text-emerald-300">
                  <CheckCircle2Icon className="size-3" /> Já recebido
                </span>
              ) : l.recebimento ? (
                <span className="flex min-w-0 items-center gap-1 pl-1 text-[11px] text-emerald-300">
                  <CheckCircle2Icon className="size-3 shrink-0" />
                  <span className="min-w-0 truncate">Já pagou: {textoRecebimento(l.recebimento, nomeConta)}</span>
                  <button
                    type="button"
                    aria-label={`Desfazer o pagamento da pessoa ${i + 1}`}
                    onClick={() => mudar(l.chave, { recebimento: null })}
                    className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setPagando(l.chave)}
                  className="w-fit pl-1 text-[11px] text-sky-300 underline-offset-2 hover:underline"
                >
                  {antes > 0 ? `Já mandou ${formatarMoeda(antes)}. Mandou o resto?` : "Já me pagou? Puxar o Pix do extrato ou lançar"}
                </button>
              )}
            </div>
          )
        })}
        <datalist id="dividir-nomes">
          {nomes.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={() => onChange((ls) => [...ls, novaLinha()])}
          className="inline-flex w-fit items-center gap-1 rounded-md border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted/40"
        >
          <PlusIcon className="size-3.5" /> Adicionar pessoa
        </button>
      </div>

      <div className={cn("flex items-baseline justify-between rounded-lg px-3 py-2 text-sm", minha < 0 ? "bg-rose-500/10 text-rose-300" : "bg-muted")}>
        <span>
          Sua parte <span className="text-xs text-muted-foreground">(o que sobra · conta nos gastos)</span>
        </span>
        <strong className="tabular-nums">{formatarMoeda(minha)}</strong>
      </div>
      {problema && linhas.some((l) => l.nome || l.valor) && <p className="text-xs text-amber-300">{problema}</p>}

      <EscolherRecebimentoDialog
        aberto={!!linhaPagando}
        nome={linhaPagando?.nome.trim() || "A pessoa"}
        falta={Math.max(0, Math.round(((linhaPagando?.valor ?? 0) - (linhaPagando?.jaRecebido ?? 0)) * 100) / 100)}
        explicacao="O valor da pessoa passa a ser o do Pix. Fica guardado e é ligado quando você salvar. O Pix não conta como receita."
        dataBase={dataBase}
        contaPadrao={contaPadrao}
        ocupados={ocupados}
        descricao={descricao}
        nomeDoPix={linhaPagando?.nome.trim() ? undefined : nomeDoPix}
        rotulo={{ ligar: "Usar", lancar: "Usar" }}
        onConfirmar={(r) => {
          if (linhaPagando) usarRecebimento(linhaPagando, r)
        }}
        onFechar={() => setPagando(null)}
      />
      <EscolherRecebimentoDialog
        aberto={puxando}
        variasPessoas
        nome=""
        falta={0}
        explicacao="Marque os Pix de quem já te pagou. Cada pessoa vira uma linha com o nome e o valor do Pix; a sua parte é o que sobra. O Pix não conta como receita."
        dataBase={dataBase}
        contaPadrao={contaPadrao}
        ocupados={ocupados}
        descricao={descricao}
        nomeDoPix={nomeDoPix}
        rotulo={{ ligar: "Adicionar", lancar: "Adicionar" }}
        onConfirmar={puxarDoExtrato}
        onFechar={() => setPuxando(false)}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Dividir uma despesa que já existe

/** Janela de dividir (ou editar a divisão): quem e quanto, a minha parte ao vivo */
export function DividirDialog({ item, aberto, onFechar }: { item: Item; aberto: boolean; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-md">{aberto && <FormDividir item={item} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormDividir({ item, onFechar }: { item: Item; onFechar: () => void }) {
  const { partes } = useDivisao(item)
  const invalidar = useInvalidarAcerto()
  const credor = useCredor(item)
  const contas = useContas()
  const [linhas, setLinhas] = useState<LinhaDivisao[]>(() =>
    partes.length ? partes.map((p) => ({ ...novaLinha(p.devedor, p.valor), emprestimoId: p.id, jaRecebido: p.devolvido })) : [novaLinha()],
  )
  const [salvando, setSalvando] = useState(false)
  const prontas = paraPartes(linhas)
  const problema = problemaDaDivisao(item.valor, prontas)
  const nomeConta = (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? ""

  async function salvar(lista: ParteDivisao[]) {
    setSalvando(true)
    try {
      const antes = partes.length
      await salvarDivisao(item, lista, partes, credor)
      await invalidar()
      const dosOutros = lista.reduce((a, p) => a + p.valor, 0)
      const lancou = lista.some((p) => p.recebimento?.tipo === "lancar")
      avisarFeito({
        mensagem: lista.length ? (antes ? "Divisão atualizada" : "Conta dividida") : "Divisão tirada",
        linhas: lista.length
          ? [
              `Sua parte: ${formatarMoeda(item.valor - dosOutros)} de ${formatarMoeda(item.valor)}`,
              ...lista.map((p) =>
                p.recebimento
                  ? `${p.nome.trim()}: ${formatarMoeda(p.valor)}, já pagou (${textoRecebimento(p.recebimento, nomeConta).replace(/^./, (c) => c.toLowerCase())})`
                  : `${p.nome.trim()} deve ${formatarMoeda(p.valor)} (Acerto de contas)`,
              ),
            ]
          : ["Volta a contar o valor inteiro nos gastos"],
        descricaoSaldo: nomeDe(item),
        // Desfazer a primeira divisão: tira as partes (e desliga os Pix ligados). Com entrada lançada, não.
        desfazer: !antes && lista.length && !lancou ? () => desfazerDivisao(item, credor).then(invalidar) : null,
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
          {nomeDe(item)} · {formatarMoeda(item.valor)} em {dataCurta(item.data)}. Diga só as outras pessoas (ou puxe o Pix delas do extrato); o que sobra é seu.
        </DialogDescription>
      </DialogHeader>

      <EditorDivisao total={item.valor} linhas={linhas} onChange={setLinhas} dataBase={item.data} contaPadrao={credor.id} descricao={nomeDe(item)} />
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

/** A pessoa mandou a parte dela (divisão já salva): liga ou lança na hora */
function RecebimentoDialog({ item, parte, onFechar }: { item: Item; parte: EmprestimoCompleto | null; onFechar: () => void }) {
  const invalidar = useInvalidarAcerto()
  const credor = useCredor(item)
  const contas = useContas()
  const nomeConta = (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? ""
  return (
    <EscolherRecebimentoDialog
      aberto={!!parte}
      nome={parte?.devedor ?? ""}
      falta={parte?.falta ?? 0}
      explicacao={
        parte
          ? `${formatarMoeda(parte.valor)} de ${nomeDe(item)}${parte.devolvido > 0 ? ` · falta ${formatarMoeda(parte.falta)}` : ""}. O Pix fica ligado a esta parte e não conta como receita.`
          : ""
      }
      dataBase={item.data}
      contaPadrao={credor.id}
      descricao={nomeDe(item)}
      ocupados={new Set()}
      rotulo={{ ligar: "Ligar", lancar: "Lançar" }}
      onConfirmar={async (r) => {
        if (!parte) return
        if (r.tipo === "ligar") await ligarRecebimento(parte, r.itens.map((x) => x.id))
        else await lancarRecebimento(parte, r)
        await invalidar()
        avisarFeito({
          mensagem: `Parte de ${parte.devedor} recebida`,
          linhas: [
            ...(r.tipo === "ligar"
              ? r.itens.map((t) => `${t.nome} · ${formatarMoeda(t.valor)} em ${dataCurta(t.data)}`)
              : [`Entrada de ${formatarMoeda(r.valor)} no ${nomeConta(r.contaId)} em ${dataCurta(r.data)}`]),
            "Não conta como receita",
          ],
          descricaoSaldo: nomeDe(item),
        })
      }}
      onFechar={onFechar}
    />
  )
}

// ---------------------------------------------------------------------------
// Escolher o que a pessoa mandou: o Pix que já está no extrato, ou lançar agora

type Candidato = Pick<Transacao, "id" | "descricao" | "apelido" | "valor" | "data" | "conta_id">

type PropsRecebimento = {
  aberto: boolean
  nome: string
  falta: number
  explicacao: string
  dataBase: string
  contaPadrao: string | null
  /** Entradas já escolhidas para outra pessoa */
  ocupados: Set<string>
  rotulo: { ligar: string; lancar: string }
  /** Descrição da despesa (os Pix com ela no texto aparecem primeiro) */
  descricao?: string
  /** Mostra em cada Pix o nome da pessoa que vai ser usado */
  nomeDoPix?: (nome: string) => string
  /** Escolher os Pix de várias pessoas de uma vez (só "Já está no extrato") */
  variasPessoas?: boolean
  onConfirmar: (r: RecebimentoDivisao) => void | Promise<void>
  onFechar: () => void
}

function EscolherRecebimentoDialog(props: PropsRecebimento) {
  return (
    <Dialog open={props.aberto} onOpenChange={(o) => !o && props.onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-md">{props.aberto && <FormRecebimento {...props} />}</DialogContent>
    </Dialog>
  )
}

function FormRecebimento({ nome, falta, explicacao, dataBase, contaPadrao, ocupados, rotulo, descricao = "", nomeDoPix, variasPessoas, onConfirmar, onFechar }: PropsRecebimento) {
  const contas = useContas()
  const [modo, setModo] = useState<"ligar" | "lancar">("ligar")
  const [busca, setBusca] = useState("")
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [valor, setValor] = useState<number | null>(falta || null)
  const [data, setData] = useState(hojeISO())
  const [contaId, setContaId] = useState<string | null>(contaPadrao)
  const [salvando, setSalvando] = useState(false)
  // Entradas soltas (sem ligação) desde uns dias antes da compra
  const candidatos = useQuery({
    queryKey: ["lancamentos", "recebimentos-divisao", dataBase],
    enabled: !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, conta_id")
        .eq("natureza", "receita")
        .is("emprestimo_id", null)
        .gte("data", somarDias(dataBase, -3))
        .lte("data", somarDias(hojeISO(), 1))
        .limit(500)
      if (error) throw new Error(error.message)
      return (data ?? []).map((t) => ({ ...t, valor: Number(t.valor) })) as Candidato[]
    },
  })
  const q = chaveNome(busca)
  const lista = (candidatos.data ?? [])
    .filter((t) => !ocupados.has(t.id))
    .filter((t) => !q || chaveNome(`${nomeDe(t)} ${t.descricao} ${t.valor.toFixed(2).replace(".", ",")}`).includes(q))
    // Primeiro os de valor igual ao que falta e com o nome da pessoa
    .sort((a, b) => peso(a, nome, falta, descricao) - peso(b, nome, falta, descricao) || b.data.localeCompare(a.data))
    .slice(0, 40)
  const nomeConta = (id: string | null) => contas.data?.find((c) => c.id === id)?.nome ?? ""

  async function confirmar() {
    setSalvando(true)
    try {
      const escolhidos = (candidatos.data ?? []).filter((t) => marcados.has(t.id))
      await onConfirmar(
        modo === "ligar"
          ? { tipo: "ligar", itens: escolhidos.map((t) => ({ id: t.id, nome: nomeDe(t), valor: t.valor, data: t.data })) }
          : { tipo: "lancar", valor: valor!, data, contaId: contaId! },
      )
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
        <DialogTitle>{variasPessoas ? "Quem já te pagou?" : `${nome} mandou a parte`}</DialogTitle>
        <DialogDescription className="text-xs break-words">{explicacao}</DialogDescription>
      </DialogHeader>
      <div className={cn("grid grid-cols-2 gap-1 rounded-lg border p-0.5", variasPessoas && "hidden")}>
        {(
          [
            ["ligar", "Já está no extrato"],
            ["lancar", "Lançar no extrato"],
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
              <li className="text-xs text-muted-foreground">Nenhuma entrada solta desde a compra. Use “Lançar no extrato”.</li>
            )}
            {lista.map((t) => {
              const m = marcados.has(t.id)
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={m}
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
                      {nomeDoPix && nomeDoPix(nomeDe(t)) && (
                        <span className="mt-0.5 block truncate text-[11px] text-sky-300">Pessoa: {nomeDoPix(nomeDe(t))}</span>
                      )}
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
          <p className="text-[11px] text-muted-foreground">Entra no extrato da conta como Pix recebido, fora das receitas.</p>
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!pronto || salvando} onClick={() => void confirmar()}>
          {salvando ? "Salvando..." : modo === "ligar" ? (variasPessoas && marcados.size > 1 ? `${rotulo.ligar} ${marcados.size}` : rotulo.ligar) : rotulo.lancar}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Quanto menor, mais parecido: mesmo valor do que falta, o nome da pessoa e o nome da despesa no Pix */
function peso(t: Candidato, nome: string, falta: number, descricao: string) {
  const texto = chaveNome(`${t.descricao} ${t.apelido ?? ""}`)
  const primeiro = chaveNome(nome).split(" ")[0]
  const temNome = primeiro && texto.includes(primeiro) ? 0 : 1
  const daDespesa = chaveNome(descricao).split(" ").filter((p) => p.length >= 3)
  const temDespesa = daDespesa.some((p) => texto.includes(p)) ? 0 : 1
  return (falta > 0 ? Math.abs(t.valor - falta) : 0) + temNome * 0.5 + temDespesa * 0.5
}
