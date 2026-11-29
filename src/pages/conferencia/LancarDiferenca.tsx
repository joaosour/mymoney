// Lançar de uma vez os registros que explicam a diferença entre o app e o banco (opcional).
import { useMemo, useState } from "react"
import { BadgeCheckIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCriarCompra, useItensFatura } from "@/lib/api"
import { useLancamentos } from "@/lib/api-lancamentos"
import { DetalheTransacao, LinhaTransacao } from "@/components/transacoes"
import type { Transacao } from "@/lib/tipos"
import { diferenca as difDe, useConferencia, type ItemConferencia } from "@/lib/conferencia"
import { dataDentroDaFatura, hojeISO, somarDias } from "@/lib/datas"
import { recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { horaAgora, comHora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

type Linha = { id: string; descricao: string; valor: number | null; positivo: boolean; data: string }

const r2 = (v: number) => Math.round(v * 100) / 100

export function LancarDiferenca({ item, diferenca: inicial, onFechar }: { item: ItemConferencia; diferenca: number; onFechar: () => void }) {
  const criarCompra = useCriarCompra()
  const conferencia = useConferencia()
  const vivo =
    item.tipo === "conta"
      ? conferencia.contas?.find((i) => i.conta.id === item.conta.id)
      : conferencia.faturas?.find((i) => i.fatura.id === item.fatura.id)
  const diferenca = (vivo && difDe(vivo)) ?? inicial
  const [aberto, setAberto] = useState<Transacao | null>(null)
  const ehConta = item.tipo === "conta"
  const hoje = hojeISO()
  // "positivo" = o que aumenta o número do app: entrada na conta, compra na fatura
  const [linhas, setLinhas] = useState<Linha[]>([
    { id: crypto.randomUUID(), descricao: "", valor: Math.abs(diferenca), positivo: diferenca > 0, data: hoje },
  ])
  const [salvando, setSalvando] = useState(false)
  const somado = r2(linhas.reduce((a, l) => a + (l.valor ?? 0) * (l.positivo ? 1 : -1), 0))
  const falta = r2(diferenca - somado)
  const validas = linhas.filter((l) => l.descricao.trim() && l.valor && l.valor > 0)
  const rotulos = ehConta ? (["Entrada", "Saída"] as const) : (["Compra", "Estorno"] as const)

  const mudar = (id: string, campos: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, ...campos } : l)))

  async function salvar() {
    if (!supabase || validas.length === 0) return
    setSalvando(true)
    try {
      if (item.tipo === "conta") {
        const { error } = await supabase.from("transacoes").insert(
          validas.map((l) =>
            comHora(
              {
                natureza: l.positivo ? "receita" : "despesa",
                descricao: l.descricao.trim(),
                valor: l.valor,
                data: l.data,
                status: l.data > hoje ? "pendente" : "pago",
                conta_id: item.conta.id,
                entidade: item.conta.entidade_padrao ?? "pessoal",
                categoria_id: null,
                etiquetas: [],
              },
              l.data === hoje ? horaAgora() : null,
            ),
          ),
        )
        if (error) throw new Error(error.message)
      } else {
        if (!item.cartao) throw new Error("Cartão não encontrado")
        // Garante que cai nesta fatura, qualquer que seja a data da compra
        const naFatura = dataDentroDaFatura(item.fatura.competencia, item.cartao.dia_fechamento)
        for (const l of validas)
          await criarCompra.mutateAsync({
            cartao: item.cartao,
            descricao: l.descricao.trim(),
            credito: !l.positivo,
            valor: l.valor!,
            data: l.data,
            data_processamento: naFatura,
            categoria_id: null,
            entidade: "pessoal",
            parcelamento: null,
          })
      }
      recarregarTudo()
      toast.success(validas.length > 1 ? `${validas.length} registros lançados` : "Registro lançado", {
        description: Math.abs(falta) < 0.005 ? "A diferença com o banco foi fechada." : `Ainda falta ${formatarMoeda(Math.abs(falta))}.`,
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível lançar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Acertar a diferença com o banco</DialogTitle>
          <DialogDescription>
            O banco está {diferenca > 0 ? "acima" : "abaixo"} do app em <strong>{formatarMoeda(Math.abs(diferenca))}</strong>. Pode faltar
            lançar algo no app, ou pode haver registro no app que não existe no banco (ou com valor errado). Compare os últimos registros
            com o app do banco: toque num deles para corrigir ou excluir, e lance aqui o que faltar.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <section className="grid min-w-0 content-start gap-2">
        <p className="text-sm font-medium">Lançar no app</p>
        <ul className="grid gap-2">
          {linhas.map((l, k) => (
            <li key={l.id} className="grid gap-1.5 rounded-lg border p-2">
              <div className="flex gap-1.5">
                <Input
                  autoFocus={k === 0}
                  value={l.descricao}
                  onChange={(e) => mudar(l.id, { descricao: e.target.value })}
                  placeholder={ehConta ? "Ex.: Pix, tarifa, rendimento" : "Ex.: compra no mercado"}
                  autoCapitalize="sentences"
                  className="min-w-0 flex-1"
                />
                {linhas.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" aria-label="Tirar linha" onClick={() => setLinhas((ls) => ls.filter((x) => x.id !== l.id))}>
                    <Trash2Icon />
                  </Button>
                )}
              </div>
              <div className="flex gap-1.5">
                <div className="grid h-9 shrink-0 grid-cols-2 gap-0.5 rounded-lg border p-0.5">
                  {[true, false].map((p) => (
                    <button
                      key={String(p)}
                      type="button"
                      onClick={() => mudar(l.id, { positivo: p })}
                      className={cn(
                        "rounded-md px-2 text-xs font-medium text-muted-foreground",
                        l.positivo === p && (p === ehConta ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"),
                      )}
                    >
                      {p ? rotulos[0] : rotulos[1]}
                    </button>
                  ))}
                </div>
                <Input type="date" value={l.data} onChange={(e) => mudar(l.id, { data: e.target.value })} className="h-9 min-w-0 flex-1 px-2 text-sm" />
              </div>
              <MoneyInput value={l.valor} onValueChange={(v) => mudar(l.id, { valor: v })} className="h-10 text-base" />
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              setLinhas((ls) => [
                ...ls,
                { id: crypto.randomUUID(), descricao: "", valor: Math.abs(falta) || null, positivo: falta > 0 || (falta === 0 && diferenca > 0), data: hoje },
              ])
            }
          >
            <PlusIcon /> Mais um
          </Button>
          <span className={cn("text-xs tabular-nums", Math.abs(falta) < 0.005 ? "text-emerald-400" : "text-amber-300")}>
            {Math.abs(falta) < 0.005 ? (
              <span className="flex items-center gap-1">
                <BadgeCheckIcon className="size-3.5" /> Fecha a diferença
              </span>
            ) : (
              `Falta ${formatarMoeda(Math.abs(falta))}`
            )}
          </span>
        </div>

        </section>

        {/* Últimos registros no app, do mais recente ao mais antigo, para comparar com o banco */}
        <section className="grid min-w-0 content-start gap-2">
          <p className="text-sm font-medium">
            Últimos registros no app <span className="text-xs font-normal text-muted-foreground">(toque para corrigir ou excluir)</span>
          </p>
          <UltimosRegistros item={item} onAbrir={setAberto} />
        </section>
        </div>

        <DialogFooter className="flex-row flex-wrap">
          <Button type="button" variant="ghost" className="mr-auto" onClick={onFechar}>
            Fechar
          </Button>
          <Button type="button" disabled={validas.length === 0 || salvando} onClick={() => void salvar()}>
            {salvando ? "Lançando..." : `Lançar ${validas.length > 1 ? validas.length : ""}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
      {aberto && <DetalheTransacao item={aberto} onFechar={() => setAberto(null)} />}
    </Dialog>
  )
}

/** Últimos registros da conta (ou da fatura), do mais recente ao mais antigo */
function UltimosRegistros({ item, onAbrir }: { item: ItemConferencia; onAbrir: (t: Transacao) => void }) {
  const hoje = hojeISO()
  const [qtd, setQtd] = useState(15)
  const daConta = useLancamentos(somarDias(hoje, -90), hoje, item.tipo === "conta" ? item.conta.id : null, { semModo: true })
  const daFatura = useItensFatura(item.tipo === "fatura" ? item.fatura.id : undefined)
  const lista = useMemo(() => {
    const base = item.tipo === "conta" ? (daConta.data ?? []).filter((t) => t.status === "pago") : (daFatura.data ?? [])
    return [...base].sort((a, b) => b.data.localeCompare(a.data) || b.criado_em.localeCompare(a.criado_em))
  }, [item.tipo, daConta.data, daFatura.data])
  const carregando = item.tipo === "conta" ? daConta.isLoading : daFatura.isLoading
  if (carregando) return <div className="h-48 animate-pulse rounded-lg bg-muted/40" />
  if (lista.length === 0) return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum registro recente.</p>
  return (
    <>
      <ul className="-mx-1 grid max-h-[50svh] overflow-y-auto rounded-lg border px-1 md:max-h-[26rem]">
        {lista.slice(0, qtd).map((t) => (
          <LinhaTransacao key={t.id} item={t} onAbrir={onAbrir} mostrarData />
        ))}
      </ul>
      {lista.length > qtd && (
        <Button type="button" variant="ghost" size="sm" className="justify-self-center" onClick={() => setQtd((q) => q + 15)}>
          Mostrar mais ({lista.length - qtd})
        </Button>
      )}
    </>
  )
}
