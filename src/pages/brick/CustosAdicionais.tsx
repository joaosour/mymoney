// Custos adicionais de um aparelho: histórico (data, tipo, o que foi feito, valor), lançar novo,
// editar, excluir e detalhar o valor antigo (de antes do histórico). Cada mudança já grava e
// atualiza o custo adicional / custo total do produto (e o lucro, se já foi vendido).
import { useState } from "react"
import { BanknoteIcon, CheckIcon, PencilIcon, PlusIcon, Trash2Icon, WrenchIcon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { abrirTransacaoDaVenda } from "@/components/VendaGlobal"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useInvalidarTudo, useProdutosBrick, type ProdutoBrick } from "@/lib/api-brick"
import {
  NOMES_TIPO_CUSTO,
  SQL_CUSTOS_ADICIONAIS,
  SQL_CUSTOS_TRANSACAO,
  adicionarCusto,
  detalharSemDetalhe,
  editarCusto,
  excluirCusto,
  semDetalhe,
  useCustosAdicionais,
  type CustoAdicional,
  type TipoCusto,
} from "@/lib/api-custos-adicionais"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const n = (v: unknown) => (v == null ? 0 : Number(v))
const TIPOS = Object.keys(NOMES_TIPO_CUSTO) as TipoCusto[]

/** Ícone de "passou por manutenção" ao lado do nome do aparelho */
export function SeloManutencao({ className }: { className?: string }) {
  return (
    <span title="Passou por manutenção" aria-label="Passou por manutenção" className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-300 ring-1 ring-orange-400/30", className)}>
      <WrenchIcon className="size-3" />
    </span>
  )
}

export function CustosAdicionaisDialog({
  produto,
  tipoInicial,
  onFechar,
  onMudou,
}: {
  produto: ProdutoBrick | null
  /** Abrir já lançando um custo deste tipo (ex.: manutenção) */
  tipoInicial?: TipoCusto
  onFechar: () => void
  /** Avisa o novo custo adicional (ex.: para o formulário do cadastro acompanhar) */
  onMudou?: (adicional: number) => void
}) {
  return (
    <Dialog open={!!produto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">
        {produto && <Conteudo key={produto.id} base={produto} tipoInicial={tipoInicial} onMudou={onMudou} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

type Editando = { c: CustoAdicional | "novo" | "sem-detalhe" } | null

function Conteudo({ base, tipoInicial, onMudou, onFechar }: { base: ProdutoBrick; tipoInicial?: TipoCusto; onMudou?: (v: number) => void; onFechar: () => void }) {
  const produtos = useProdutosBrick()
  const custos = useCustosAdicionais()
  const invalidar = useInvalidarTudo()
  // O produto atualizado (depois de cada gravação a lista recarrega)
  const p = produtos.data?.find((x) => x.id === base.id) ?? base
  const lista = custos.data?.get(p.id) ?? []
  const resto = semDetalhe(p, lista)
  const [editando, setEditando] = useState<Editando>(tipoInicial ? { c: "novo" } : null)
  const custoTotal = n(p.custo_total) || n(p.custo) + n(p.custo_adicional)
  const vendido = p.status === "vendido"
  const preco = vendido ? n(p.preco_venda_final) : n(p.preco_venda)
  const semTabela = custos.data === null
  // Sem a coluna transacao_id (migração não rodada) não dá para ligar o custo à despesa
  const semLigacao = lista.length > 0 && !("transacao_id" in lista[0])

  /** Fecha esta janela e abre a despesa do custo já preenchida (fica ligada a ele) */
  function lancarNoExtrato(c: Pick<CustoAdicional, "id" | "valor" | "data" | "tipo" | "descricao">) {
    onFechar()
    setTimeout(
      () =>
        abrirTransacaoDaVenda({
          produto: p,
          valor: c.valor,
          data: c.data,
          tipo: "custo",
          custo: { id: c.id, descricao: c.descricao?.trim() || NOMES_TIPO_CUSTO[c.tipo], tipo: c.tipo },
        }),
      250,
    )
  }

  async function feito(acao: () => Promise<number>, msg: string) {
    try {
      const novo = await acao()
      await invalidar()
      onMudou?.(novo)
      toast.success(msg)
      setEditando(null)
      return true
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
      return false
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Custos adicionais</DialogTitle>
        <DialogDescription>{p.produto}: manutenções, peças, frete… Cada um soma no custo total do aparelho{vendido ? " e sai do lucro da venda" : ""}.</DialogDescription>
      </DialogHeader>

      {semLigacao && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Para lançar os custos no extrato, rode a migração {SQL_CUSTOS_TRANSACAO} no Supabase.</p>
      )}
      {semTabela && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Rode a migração {SQL_CUSTOS_ADICIONAIS} no Supabase para guardar o histórico.</p>}

      <dl className="grid grid-cols-3 gap-2 rounded-xl bg-black/20 px-3 py-2.5 text-xs ring-1 ring-white/5">
        <div>
          <dt className="text-muted-foreground">Compra</dt>
          <dd className="font-medium tabular-nums">{formatarMoeda(n(p.custo))}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Adicionais</dt>
          <dd className="font-medium tabular-nums text-orange-300">{formatarMoeda(n(p.custo_adicional))}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Custo total</dt>
          <dd className="font-semibold tabular-nums">{formatarMoeda(custoTotal)}</dd>
        </div>
        {preco > 0 && (
          <div className="col-span-3 flex justify-between border-t border-white/10 pt-1.5">
            <dt className="text-muted-foreground">{vendido ? `Lucro na venda (${formatarMoeda(preco)})` : `Lucro vendendo por ${formatarMoeda(preco)}`}</dt>
            <dd className={cn("font-medium tabular-nums", (vendido && p.lucro != null ? n(p.lucro) : preco - custoTotal) >= 0 ? "text-emerald-300" : "text-rose-300")}>
              {formatarMoeda(vendido && p.lucro != null ? n(p.lucro) : preco - custoTotal)}
            </dd>
          </div>
        )}
      </dl>

      <ul className="grid gap-1.5">
        {lista.length === 0 && resto <= 0.004 && <li className="text-xs text-muted-foreground">Nenhum custo adicional lançado.</li>}
        {resto > 0.004 && (
          <li className="grid gap-1 rounded-lg border border-dashed px-3 py-2 text-xs">
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Sem detalhe</span>
                <span className="block text-muted-foreground">{p.desc_adicional || "Lançado antes do histórico (sem data)"}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatarMoeda(resto)}</span>
            </div>
            {!semTabela && (
              <Button size="sm" variant="outline" className="h-7 justify-self-start px-2" onClick={() => setEditando({ c: "sem-detalhe" })}>
                <PencilIcon /> Detalhar (data, tipo, o que foi feito)
              </Button>
            )}
          </li>
        )}
        {lista.map((c) => (
          <li key={c.id} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-xs", c.tipo === "manutencao" && "border-orange-500/30 bg-orange-500/[0.05]")}>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-medium">
                {c.tipo === "manutencao" && <WrenchIcon className="size-3.5 text-orange-300" />}
                {NOMES_TIPO_CUSTO[c.tipo]} · {dataCurta(c.data)}
              </span>
              {c.descricao && <span className="block break-words text-muted-foreground">{c.descricao}</span>}
            </span>
            <span className="grid shrink-0 justify-items-end gap-1">
              <span className="font-semibold tabular-nums">{formatarMoeda(c.valor)}</span>
              {c.transacao_id ? (
                <span className="flex items-center gap-0.5 rounded border border-emerald-500/40 px-1 text-[10px] text-emerald-300">
                  <CheckIcon className="size-3" /> no extrato
                </span>
              ) : (
                !semLigacao && (
                  <button type="button" onClick={() => lancarNoExtrato(c)} className="flex items-center gap-0.5 rounded border border-sky-500/40 px-1 text-[10px] text-sky-300 hover:bg-sky-500/10">
                    <BanknoteIcon className="size-3" /> Lançar no extrato
                  </button>
                )
              )}
            </span>
            <Button size="icon-sm" variant="ghost" aria-label="Editar custo" onClick={() => setEditando({ c })}>
              <PencilIcon />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Excluir custo"
              onClick={async () => {
                if (!(await perguntar({ titulo: "Excluir este custo?", descricao: `${NOMES_TIPO_CUSTO[c.tipo]} de ${formatarMoeda(c.valor)}: sai do custo do aparelho.${c.transacao_id ? " A despesa lançada no extrato continua lá (apague por lá, se for o caso)." : ""}`, sim: "Excluir", nao: "Cancelar" }))) return
                await feito(() => excluirCusto(p, lista, c), "Custo excluído")
              }}
            >
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>

      {editando ? (
        <FormCusto
          key={typeof editando.c === "object" ? editando.c.id : editando.c}
          inicial={typeof editando.c === "object" ? editando.c : null}
          semDetalhe={editando.c === "sem-detalhe" ? resto : null}
          tipoInicial={tipoInicial}
          onCancelar={() => setEditando(null)}
          onSalvar={(c) => {
            if (editando.c === "sem-detalhe") return feito(() => detalharSemDetalhe(p, lista, c), "Custo detalhado")
            if (editando.c === "novo") {
              let novoId = 0
              return feito(async () => {
                const r = await adicionarCusto(p, lista, c)
                novoId = r.id
                return r.adicional
              }, "Custo lançado").then(async (ok) => {
                if (!ok || !novoId) return ok
                const sim = await perguntar({
                  titulo: "Lançar no extrato?",
                  descricao: `Abre a despesa de ${formatarMoeda(c.valor)} (${c.descricao.trim() || NOMES_TIPO_CUSTO[c.tipo]}) já preenchida para conferir e salvar.`,
                  sim: "Lançar no extrato",
                  nao: "Agora não",
                })
                if (sim) lancarNoExtrato({ id: novoId, valor: c.valor, data: c.data, tipo: c.tipo, descricao: c.descricao })
                return ok
              })
            }
            const antigo = editando.c
            return feito(() => editarCusto(p, lista, antigo, c), "Custo atualizado")
          }}
        />
      ) : (
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Fechar
          </Button>
          <Button disabled={semTabela} onClick={() => setEditando({ c: "novo" })}>
            <PlusIcon /> Lançar custo
          </Button>
        </DialogFooter>
      )}
    </>
  )
}

function FormCusto({
  inicial,
  semDetalhe: valorFixo,
  tipoInicial,
  onCancelar,
  onSalvar,
}: {
  inicial: CustoAdicional | null
  /** Detalhando o valor antigo: o valor já é esse (só data, tipo e descrição) */
  semDetalhe: number | null
  tipoInicial?: TipoCusto
  onCancelar: () => void
  onSalvar: (c: { data: string; valor: number; tipo: TipoCusto; descricao: string }) => Promise<boolean>
}) {
  const [data, setData] = useState(inicial?.data ?? hojeISO())
  const [valor, setValor] = useState<number | null>(inicial?.valor ?? valorFixo ?? null)
  const [tipo, setTipo] = useState<TipoCusto>(inicial?.tipo ?? tipoInicial ?? "manutencao")
  const [descricao, setDescricao] = useState(inicial?.descricao ?? "")
  const [salvando, setSalvando] = useState(false)
  const motivos = [!(valor && valor > 0) && "informe o valor", !ehDataValida(data) && "data inválida"]
  return (
    <div className="grid gap-2.5 rounded-xl border bg-muted/30 p-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{inicial ? "Editar custo" : valorFixo != null ? "Detalhar o valor antigo" : "Novo custo"}</p>
      <div className="flex flex-wrap gap-1">
        {TIPOS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTipo(t)}
            className={cn("rounded-full border px-2.5 py-1 text-xs", tipo === t ? "border-primary bg-primary text-primary-foreground" : "border-dashed text-muted-foreground")}
          >
            {NOMES_TIPO_CUSTO[t]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <Label htmlFor="ca-valor" className="text-xs">
            Valor
          </Label>
          <MoneyInput id="ca-valor" value={valor} onValueChange={setValor} disabled={valorFixo != null} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="ca-data" className="text-xs">
            Data
          </Label>
          <Input id="ca-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </div>
      </div>
      <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que foi feito (ex.: troca da tela na assistência X)" aria-label="O que foi feito" />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={salvando}
          onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void onSalvar({ data, valor: valor!, tipo, descricao }).finally(() => setSalvando(false))
          }}
        >
          Salvar
        </Button>
      </div>
    </div>
  )
}
