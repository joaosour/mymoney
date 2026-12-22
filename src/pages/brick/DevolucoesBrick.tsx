// Aba Devoluções do Brick: o que foi devolvido ao fornecedor, o que ainda volta (aparelho da troca
// ou dinheiro do reembolso), a data prevista da volta, e o registro de uma devolução nova.
import { useMemo, useState } from "react"
import { ArrowLeftRightIcon, BanknoteArrowDownIcon, CalendarClockIcon, CheckIcon, PlusIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"

import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { emEstoque, useInvalidarBrick, type ProdutoBrick, type ProdutoCompleto } from "@/lib/api-brick"
import { nomeDoItem, type Pedido, type PedidoItem } from "@/lib/api-pedidos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { Manutencao } from "./DevolucaoCliente"
import { ReembolsoDialog } from "./ReembolsoDialog"
import { desligarReembolso } from "./reembolso"
import { desfazerDevolucao, mudarPrevisao, mudarTipo, registrarDevolucao, useDevolucoes, voltando, type Devolucao } from "./capital"

export function DevolucoesBrick({ produtos, onVerPedido, onAbrirProduto }: { produtos: ProdutoCompleto[]; onVerPedido: (id: number) => void; onAbrirProduto?: (p: ProdutoCompleto) => void }) {
  const dev = useDevolucoes(produtos)
  const invalidar = useInvalidarBrick()
  const [nova, setNova] = useState(false)
  const [previsao, setPrevisao] = useState<Devolucao | null>(null)
  /** Janela do reembolso: aparelho em que tocou, ou "varios" pelo botão da lista */
  const [recebendo, setRecebendo] = useState<Devolucao | "varios" | null>(null)
  const hoje = hojeISO()

  const pendentes = useMemo(() => [...dev.pendentes].sort((a, b) => (a.prevista ?? "9999").localeCompare(b.prevista ?? "9999")), [dev.pendentes])
  const encerradas = useMemo(() => dev.lista.filter((d) => !voltando(d)).sort((a, b) => (b.devolvidoEm ?? "").localeCompare(a.devolvidoEm ?? "")), [dev.lista])

  /** Devolve se deu certo (para a janela só fechar depois de gravar) */
  async function executar(acao: () => Promise<unknown>, ok: string) {
    try {
      await acao()
      await invalidar()
      toast.success(ok)
      return true
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
      return false
    }
  }

  /** Já reembolsado (mesmo em parte): desfazer ou mudar o tipo deixaria o dinheiro recebido sem aparelho */
  function reembolsado(d: Devolucao) {
    if (!d.reembolso) return false
    toast.error("Este aparelho já foi reembolsado", {
      description: "Use antes “Desligar reembolso”.",
    })
    return true
  }

  async function desligar(d: Devolucao) {
    const r = d.reembolso
    if (!r) return
    const outros = r.junto > 0 ? ` e os outros ${r.junto} do mesmo recebimento voltam` : " volta"
    const sim = await perguntar({
      titulo: "Desligar o reembolso?",
      descricao: `${d.nome}${outros} para “Aguardando volta”. A entrada do dinheiro continua no extrato; se ela estiver errada, apague por lá.`,
      sim: "Desligar",
      nao: "Cancelar",
    })
    if (sim) await executar(() => desligarReembolso(r.ligacoes), "Reembolso desligado")
  }

  async function chegou(d: Devolucao) {
    if (reembolsado(d)) return
    const troca = d.tipo === "troca"
    const sim = await perguntar({
      titulo: troca ? "O aparelho da troca chegou?" : "Desfazer esta devolução?",
      descricao: `${d.nome}: sai das devoluções${d.produto ? " e volta para o estoque como disponível" : ""}.`,
      sim: troca ? "Chegou" : "Desfazer",
      nao: "Cancelar",
    })
    if (sim) await executar(() => desfazerDevolucao(d), troca ? "Troca concluída" : "Devolução desfeita")
  }

  async function trocarTipo(d: Devolucao) {
    if (reembolsado(d)) return
    const novo = d.tipo === "troca" ? "reembolso" : "troca"
    const sim = await perguntar({
      titulo: novo === "troca" ? "Mudar para troca?" : "Mudar para reembolso?",
      descricao:
        novo === "troca"
          ? `${d.nome}: o fornecedor vai mandar outro aparelho. Conta ${formatarMoeda(d.bruto)} em “Voltando do fornecedor” até você marcar que chegou.`
          : `${d.nome}: o fornecedor vai devolver o dinheiro. Conta em “Voltando do fornecedor” até o reembolso ser ligado ao pedido.`,
      sim: novo === "troca" ? "Mudar para troca" : "Mudar para reembolso",
      nao: "Cancelar",
    })
    if (sim) await executar(() => mudarTipo(d, novo), novo === "troca" ? "Agora é troca" : "Agora é reembolso")
  }

  const linha = (d: Devolucao) => {
    const pendente = voltando(d)
    const vencida = pendente && !!d.prevista && d.prevista < hoje
    return (
      <li key={d.chave} className="grid gap-1.5 rounded-lg border px-3 py-2.5">
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-snug font-medium break-words">{d.nome}</p>
            <p className="text-[11px] leading-snug text-muted-foreground">
              {d.devolvidoEm ? `Devolvido ${dataCurta(d.devolvidoEm)}` : "Sem data da devolução"}
              {d.motivo ? ` · ${d.motivo}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatarMoeda(pendente ? d.aVoltar : d.bruto)}</p>
            {pendente && Math.abs(d.aVoltar - d.bruto) > 0.005 && <p className="text-[11px] text-muted-foreground tabular-nums">de {formatarMoeda(d.bruto)}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={cn("rounded-full border px-2 py-0.5 font-medium", d.tipo === "troca" ? "border-amber-400/50 bg-amber-400/15 text-amber-300" : "border-sky-500/50 bg-sky-500/15 text-sky-300")}>
            {d.tipo === "troca" ? "Troca: vem outro aparelho" : "Reembolso: volta o dinheiro"}
          </span>
          {pendente ? (
            <span className={cn("rounded-full border px-2 py-0.5 font-medium", vencida ? "border-rose-500/50 bg-rose-500/15 text-rose-300" : "text-muted-foreground")}>
              {d.prevista ? `${vencida ? "Previsão vencida" : "Volta"} ${dataCurta(d.prevista)}` : "Sem previsão de volta"}
            </span>
          ) : (
            <span className="rounded-full border px-2 py-0.5 text-muted-foreground">{d.reembolso ? "Reembolsado" : d.tipo === "reembolso" && d.pedido ? "Reembolsado ou lançado como prejuízo" : "Sem previsão de volta: fora do capital"}</span>
          )}
          {d.reembolso && (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
              Recebido {formatarMoeda(d.reembolso.valor)} em {dataCurta(d.reembolso.data)}
              {d.reembolso.junto > 0 ? ` · junto com mais ${d.reembolso.junto} aparelho${d.reembolso.junto === 1 ? "" : "s"}` : ""}
            </span>
          )}
          {d.pedido && (
            <button type="button" onClick={() => onVerPedido(d.pedido!.id)} className="text-primary underline underline-offset-2">
              pedido #{d.pedido.id}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {pendente && (
            <Button size="sm" className="h-7 px-2" onClick={() => setRecebendo(d)}>
              <BanknoteArrowDownIcon /> Recebi o reembolso
            </Button>
          )}
          {(pendente || !d.reembolso) && (
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setPrevisao(d)}>
              <CalendarClockIcon /> {d.prevista ? "Mudar previsão" : "Definir previsão"}
            </Button>
          )}
          {!d.reembolso && (
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => void trocarTipo(d)}>
              <ArrowLeftRightIcon /> {d.tipo === "troca" ? "Mudar para reembolso" : "Mudar para troca"}
            </Button>
          )}
          {d.reembolso && (
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => void desligar(d)}>
              <Undo2Icon /> Desligar reembolso
            </Button>
          )}
          {d.tipo === "troca" && pendente && (
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => void chegou(d)}>
              <CheckIcon /> Chegou
            </Button>
          )}
          {!d.reembolso && (d.tipo !== "troca" || !pendente) && (
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => void chegou({ ...d, tipo: "reembolso" })}>
              <Undo2Icon /> Desfazer
            </Button>
          )}
        </div>
      </li>
    )
  }

  return (
    <div className="grid min-w-0 gap-3">
      <Manutencao produtos={produtos} onAbrirProduto={onAbrirProduto} />
      <Card className="min-w-0 gap-1 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Voltando do fornecedor</p>
            {dev.carregando ? (
              <Skeleton className="h-7 w-32" />
            ) : (
              <p className="text-2xl font-semibold tracking-tight tabular-nums">
                {formatarMoeda(dev.total)}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  · {pendentes.length} ite{pendentes.length === 1 ? "m" : "ns"}
                </span>
              </p>
            )}
          </div>
          <Button size="sm" onClick={() => setNova(true)}>
            <PlusIcon /> Registrar devolução
          </Button>
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Soma do valor bruto dos itens devolvidos que ainda voltam: o aparelho da troca ou o dinheiro do reembolso. Quando o dinheiro cair, use “Recebi o reembolso”: um Pix só pode cobrir vários aparelhos. O que virar prejuízo sai daqui.
        </p>
      </Card>

      <section className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Aguardando volta ({pendentes.length})</h2>
          {pendentes.length > 1 && (
            <Button size="sm" variant="outline" onClick={() => setRecebendo("varios")}>
              <BanknoteArrowDownIcon /> Reembolso de vários
            </Button>
          )}
        </div>
        {pendentes.length === 0 ? <p className="text-sm text-muted-foreground">Nada devolvido aguardando volta.</p> : <ul className="grid gap-2">{pendentes.map(linha)}</ul>}
      </section>

      {encerradas.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">Encerradas ({encerradas.length})</h2>
          <ul className="grid gap-2 opacity-80">{encerradas.map(linha)}</ul>
        </section>
      )}

      <NovaDevolucao aberto={nova} produtos={produtos} pedidos={dev.pedidos} onFechar={() => setNova(false)} onSalvar={(alvo, d) => executar(() => registrarDevolucao(alvo, d), "Devolução registrada")} />
      <ReembolsoDialog alvo={recebendo} pendentes={pendentes} onFechar={() => setRecebendo(null)} />
      <PrevisaoDialog d={previsao} onFechar={() => setPrevisao(null)} onSalvar={(d, data) => executar(() => mudarPrevisao(d, data), data ? "Previsão salva" : "Previsão removida")} />
    </div>
  )
}

function PrevisaoDialog({ d, onFechar, onSalvar }: { d: Devolucao | null; onFechar: () => void; onSalvar: (d: Devolucao, data: string | null) => Promise<boolean> }) {
  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{d && <FormPrevisao key={d.chave} d={d} onFechar={onFechar} onSalvar={onSalvar} />}</DialogContent>
    </Dialog>
  )
}

function FormPrevisao({ d, onFechar, onSalvar }: { d: Devolucao; onFechar: () => void; onSalvar: (d: Devolucao, data: string | null) => Promise<boolean> }) {
  const [data, setData] = useState(d.prevista ?? "")
  const salvar = (v: string | null) => void onSalvar(d, v).then((ok) => ok && onFechar())
  return (
    <>
      <DialogHeader>
        <DialogTitle>Previsão de volta</DialogTitle>
        <DialogDescription>
          {d.nome}: quando {d.tipo === "troca" ? "o aparelho novo deve chegar" : "o dinheiro deve voltar"}.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="dev-prev">Data prevista</Label>
        <Input id="dev-prev" type="date" value={data} onChange={(e) => setData(e.target.value)} />
      </div>
      <DialogFooter>
        {d.prevista && (
          <Button variant="ghost" onClick={() => salvar(null)}>
            Tirar previsão
          </Button>
        )}
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!ehDataValida(data)} onClick={() => salvar(data)}>
          Salvar
        </Button>
      </DialogFooter>
    </>
  )
}

type Alvo = { chave: string; rotulo: string; bruto: number; item: PedidoItem | null; produto: ProdutoBrick | null }

function NovaDevolucao({
  aberto,
  produtos,
  pedidos,
  onFechar,
  onSalvar,
}: {
  aberto: boolean
  produtos: ProdutoBrick[]
  pedidos: Pedido[]
  onFechar: () => void
  onSalvar: (alvo: { item: PedidoItem | null; produto: ProdutoBrick | null }, d: { data: string; motivo: string; tipo: "reembolso" | "troca"; trocaPrevista: string | null }) => Promise<boolean>
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-sm">{aberto && <FormNova produtos={produtos} pedidos={pedidos} onFechar={onFechar} onSalvar={onSalvar} />}</DialogContent>
    </Dialog>
  )
}

function FormNova({ produtos, pedidos, onFechar, onSalvar }: Omit<Parameters<typeof NovaDevolucao>[0], "aberto">) {
  const [chave, setChave] = useState("")
  const [tipo, setTipo] = useState<"reembolso" | "troca">("troca")
  const [data, setData] = useState(hojeISO())
  const [prevista, setPrevista] = useState("")
  const [motivo, setMotivo] = useState("")
  const [salvando, setSalvando] = useState(false)

  // Aparelhos em estoque (com o item do pedido, se vieram de um) e itens de pedido ainda sem aparelho
  const { doEstoque, dosPedidos } = useMemo(() => {
    const itemDe = new Map<number, PedidoItem>()
    for (const p of pedidos) for (const i of p.itens) if (i.produto_id) itemDe.set(i.produto_id, i)
    const doEstoque: Alvo[] = produtos
      .filter((p) => emEstoque(p.status))
      .map((p) => {
        const item = itemDe.get(p.id) ?? null
        return { chave: `p-${p.id}`, rotulo: `#${p.id} ${p.produto ?? "Sem nome"}`, bruto: item ? item.custo_bruto : Number(p.custo ?? 0), item, produto: p }
      })
    const dosPedidos: Alvo[] = pedidos.flatMap((p) =>
      p.itens.filter((i) => !i.produto_id && !i.devolvido_em && !i.devolucao_tipo).map((i) => ({ chave: `i-${i.id}`, rotulo: `${nomeDoItem(i)} (pedido #${p.id})`, bruto: i.custo_bruto, item: i, produto: null })),
    )
    return { doEstoque, dosPedidos }
  }, [produtos, pedidos])
  const alvo = [...doEstoque, ...dosPedidos].find((a) => a.chave === chave)
  const motivos = [!alvo && "escolha o aparelho", !ehDataValida(data) && "data da devolução inválida", !!prevista && !ehDataValida(prevista) && "data prevista inválida", !motivo.trim() && "informe o motivo"]

  return (
    <>
      <DialogHeader>
        <DialogTitle>Registrar devolução</DialogTitle>
        <DialogDescription>Aparelho devolvido ao fornecedor. Se estiver no estoque, ele sai de lá até voltar.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label>Aparelho</Label>
          <Select value={chave} onValueChange={setChave}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha o aparelho" />
            </SelectTrigger>
            <SelectContent position="popper" side="bottom" align="start" className="max-h-64 w-(--radix-select-trigger-width)">
              {doEstoque.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Em estoque</SelectLabel>
                  {doEstoque.map((a) => (
                    <SelectItem key={a.chave} value={a.chave}>
                      {a.rotulo} · {formatarMoeda(a.bruto)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {dosPedidos.length > 0 && (
                <SelectGroup>
                  <SelectLabel>De pedidos (sem aparelho cadastrado)</SelectLabel>
                  {dosPedidos.map((a) => (
                    <SelectItem key={a.chave} value={a.chave}>
                      {a.rotulo} · {formatarMoeda(a.bruto)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
          {alvo && <p className="text-xs text-muted-foreground">Valor bruto que entra em “Voltando do fornecedor”: {formatarMoeda(alvo.bruto)}</p>}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ["troca", "Troca", "o fornecedor manda outro"],
              ["reembolso", "Reembolso", "o fornecedor devolve o dinheiro"],
            ] as const
          ).map(([v, r, a]) => (
            <button key={v} type="button" onClick={() => setTipo(v)} className={cn("rounded-lg border border-dashed p-2 text-left text-xs text-muted-foreground", tipo === v && "border-solid border-primary bg-primary text-primary-foreground")}>
              <span className="block font-medium">{r}</span>
              <span className="block opacity-80">{a}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="nd-data">Devolvido em</Label>
            <Input id="nd-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nd-prev">Volta em (previsto)</Label>
            <Input id="nd-prev" type="date" value={prevista} onChange={(e) => setPrevista(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="nd-motivo">Motivo *</Label>
          <Input id="nd-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: defeito, não era o modelo pedido" />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando}
          onClickCapture={barrarSe(motivos)}
          onClick={() => {
            if (!alvo) return
            setSalvando(true)
            void onSalvar({ item: alvo.item, produto: alvo.produto }, { data, motivo: motivo.trim(), tipo, trocaPrevista: prevista || null })
              .then((ok) => ok && onFechar())
              .finally(() => setSalvando(false))
          }}
        >
          Registrar
        </Button>
      </DialogFooter>
    </>
  )
}
