import { useState } from "react"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { nomeDoItem, usePedidos } from "@/lib/api-pedidos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Simulacao } from "@/lib/projecao"
import type { Conta } from "@/lib/tipos"

import { PreviaSimulacao, type VisaoDaPrevia } from "./PreviaSimulacao"

type Opcao = { origem: string; nome: string; rotulo: string; preco: number; custo: number | null; nota: string; data?: string }

/**
 * Simula uma entrada numa data, só para ver como fica a projeção: venda de um aparelho
 * do estoque, de um aparelho de pedido a caminho, ou um valor avulso.
 * Nada é gravado: a simulação vive enquanto a tela está aberta.
 */
export function SimularVenda({
  contas,
  contaPadrao,
  inicial,
  simuladas,
  visao,
  onSalvar,
  onRemover,
  onFechar,
}: {
  contas: Conta[]
  contaPadrao: string | null
  inicial: Simulacao | null
  /** O que já está na simulação (aparelhos já simulados não aparecem de novo na lista) */
  simuladas: Simulacao[]
  /** Visão da tela de projeção (conta e filtro de iPhone), para a prévia do pior dia */
  visao: VisaoDaPrevia
  onSalvar: (s: Simulacao) => void
  onRemover: (id: string) => void
  onFechar: () => void
}) {
  const produtos = useProdutosBrick()
  const pedidos = usePedidos()
  const [origem, setOrigem] = useState<string>(inicial?.origem ?? "")
  const [descricao, setDescricao] = useState(inicial?.origem === "avulsa" ? inicial.nome : "")
  const [valor, setValor] = useState<number | null>(inicial?.valor ?? null)
  const [data, setData] = useState(inicial?.data ?? hojeISO())
  const [contaId, setContaId] = useState(inicial?.contaId ?? contaPadrao ?? contas[0]?.id ?? "")

  const hoje = hojeISO()
  const livre = (o: string) => !simuladas.some((s) => s.origem === o) || o === inicial?.origem
  // Entradas incluídas sem fechar a janela ("Incluir e simular outra")
  const [incluidas, setIncluidas] = useState(0)
  const doEstoque: Opcao[] = (produtos.data ?? [])
    .filter((p) => (emEstoque(p.status) || p.status === "em_troca") && livre(`p-${p.id}`))
    .map((p) => ({
      origem: `p-${p.id}`,
      nome: p.produto ?? `Aparelho #${p.id}`,
      rotulo: `#${p.id} ${p.produto ?? "Sem nome"}`,
      preco: p.preco_venda ?? 0,
      custo: p.custo_total ?? 0,
      nota: p.status === "em_troca" ? "em troca" : "em estoque",
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome))
  // Pedidos ainda não entregues: aparelhos comprados que não estão no estoque
  const aCaminho: Opcao[] = (pedidos.data ?? [])
    .filter((p) => p.status === "pendente" || p.status === "em_transito")
    .flatMap((p) =>
      p.itens
        .filter((i) => !i.produto_id && !i.devolvido_em && livre(`i-${i.id}`))
        .map((i) => {
          const chegada = (p.data_entrega_prevista ?? "").slice(0, 10)
          return {
            origem: `i-${i.id}`,
            nome: nomeDoItem(i),
            rotulo: `${nomeDoItem(i)} (pedido #${p.id})`,
            preco: i.preco_venda_previsto ?? 0,
            custo: i.custo_final || i.custo_bruto,
            nota: `a caminho, pedido #${p.id}${chegada ? `, chega ${dataCurta(chegada)}` : ""}`,
            data: chegada > hoje ? chegada : undefined,
          }
        }),
    )
  const opcoes = [...doEstoque, ...aCaminho]
  const avulsa = origem === "avulsa"
  const escolhida = opcoes.find((o) => o.origem === origem)
  const lucro = escolhida?.custo != null && valor != null ? valor - escolhida.custo : null
  const pronto = (avulsa ? descricao.trim().length > 0 : !!escolhida) && !!valor && valor > 0 && ehDataValida(data) && !!contaId
  const carregando = produtos.isLoading || pedidos.isLoading

  // O que está sendo digitado, para a prévia mudar a cada tecla
  const rascunho: Simulacao | null =
    valor && valor > 0 && ehDataValida(data) && contaId
      ? { id: inicial?.id ?? "rascunho", origem: origem || "avulsa", nome: (avulsa ? descricao.trim() : escolhida?.nome) || "Esta entrada", valor, data, contaId }
      : null

  function salvar(continuar: boolean) {
    if (!pronto || !valor) return
    onSalvar({
      id: inicial?.id ?? `sim-${Date.now()}`,
      origem,
      nome: avulsa ? descricao.trim() : escolhida!.nome,
      valor,
      data,
      contaId,
    })
    if (!continuar) return onFechar()
    // Fica aberta para a próxima: mantém data e conta, limpa o resto
    setIncluidas((n) => n + 1)
    setOrigem("")
    setDescricao("")
    setValor(null)
  }

  function escolher(o: string) {
    setOrigem(o)
    const op = opcoes.find((x) => x.origem === o)
    if (op?.preco) setValor(op.preco)
    // aparelho a caminho: não dá para vender antes de chegar
    if (op?.data && data < op.data) setData(op.data)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Simular entrada</DialogTitle>
          <DialogDescription>
            Veja como fica a projeção se você vender um aparelho (do estoque ou a caminho) ou receber um valor avulso. Nada é gravado: some ao sair da tela.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {!inicial && simuladas.length > 0 && (
            <div className="grid gap-1 rounded-lg bg-violet-500/10 px-2.5 py-2 text-xs">
              <p className="flex justify-between gap-2 font-medium">
                <span>
                  Já na simulação: {simuladas.length} {simuladas.length === 1 ? "entrada" : "entradas"}
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">+ {formatarMoeda(simuladas.reduce((a, s) => a + s.valor, 0))}</span>
              </p>
              <ul className="grid max-h-24 gap-0.5 overflow-y-auto text-muted-foreground">
                {simuladas.map((s) => (
                  <li key={s.id} className="flex min-w-0 gap-2">
                    <span className="shrink-0 tabular-nums">{dataCurta(s.data)}</span>
                    <span className="min-w-0 flex-1 truncate">{s.nome}</span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums">{formatarMoeda(s.valor)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label>{incluidas > 0 ? "Próxima entrada" : "O que entra"}</Label>
            <Select value={origem} onValueChange={escolher}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={carregando ? "Carregando..." : "Escolha um aparelho ou entrada avulsa"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="avulsa">Entrada avulsa (sem aparelho)</SelectItem>
                {doEstoque.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Em estoque</SelectLabel>
                    {doEstoque.map((o) => (
                      <SelectItem key={o.origem} value={o.origem}>
                        {o.rotulo}
                        {o.preco ? ` · ${formatarMoeda(o.preco)}` : ""}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {aCaminho.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>A caminho</SelectLabel>
                    {aCaminho.map((o) => (
                      <SelectItem key={o.origem} value={o.origem}>
                        {o.rotulo}
                        {o.preco ? ` · ${formatarMoeda(o.preco)}` : ""}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
            {escolhida && (
              <p className="text-xs text-muted-foreground">
                {escolhida.nota} · custo total {formatarMoeda(escolhida.custo ?? 0)}
                {escolhida.preco ? ` · preço previsto ${formatarMoeda(escolhida.preco)}` : " · sem preço previsto"}
              </p>
            )}
          </div>
          {avulsa && (
            <div className="grid gap-1.5">
              <Label htmlFor="sim-desc">Descrição</Label>
              <Input id="sim-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: empréstimo que vou receber" />
            </div>
          )}
          <div className="grid grid-cols-2 items-start gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="sim-valor">Valor recebido</Label>
              <MoneyInput id="sim-valor" value={valor} onValueChange={setValor} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sim-data">Data</Label>
              <Input id="sim-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
          </div>
          {lucro != null && (
            <p className="text-xs text-muted-foreground">
              Lucro nessa venda: <span className={lucro < 0 ? "text-rose-400" : "text-emerald-400"}>{formatarMoeda(lucro)}</span>
            </p>
          )}
          <div className="grid gap-1.5">
            <Label>Cai em qual conta</Label>
            <Select value={contaId} onValueChange={setContaId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Conta" />
              </SelectTrigger>
              <SelectContent>
                {contas.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <PreviaSimulacao contas={contas} visao={visao} outras={simuladas.filter((s) => s.id !== inicial?.id)} rascunho={rascunho} />
        </div>
        <DialogFooter>
          {inicial && (
            <Button
              variant="outline"
              className="text-rose-400 sm:mr-auto"
              onClick={() => {
                onRemover(inicial.id)
                onFechar()
              }}
            >
              Remover simulação
            </Button>
          )}
          <Button variant="outline" onClick={onFechar}>
            {incluidas > 0 ? "Concluir" : "Cancelar"}
          </Button>
          {!inicial && (
            <Button variant="outline" disabled={!pronto} onClick={() => salvar(true)}>
              Incluir e simular outra
            </Button>
          )}
          <Button disabled={!pronto} onClick={() => salvar(false)}>
            {inicial ? "Atualizar" : "Simular"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
