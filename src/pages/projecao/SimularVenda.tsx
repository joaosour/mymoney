import { useState } from "react"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { emEstoque, useProdutosBrick } from "@/lib/api-brick"
import { ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Simulacao } from "@/lib/projecao"
import type { Conta } from "@/lib/tipos"

/**
 * Simula o recebimento da venda de um aparelho do estoque numa data, só para ver
 * como fica a projeção. Nada é gravado: a simulação vive enquanto a tela está aberta.
 */
export function SimularVenda({
  contas,
  contaPadrao,
  inicial,
  jaSimulados,
  onSalvar,
  onRemover,
  onFechar,
}: {
  contas: Conta[]
  contaPadrao: string | null
  inicial: Simulacao | null
  /** Aparelhos que já têm simulação (não aparecem de novo na lista) */
  jaSimulados: number[]
  onSalvar: (s: Simulacao) => void
  onRemover: (id: string) => void
  onFechar: () => void
}) {
  const produtos = useProdutosBrick()
  const [produtoId, setProdutoId] = useState<string>(inicial ? String(inicial.produtoId) : "")
  const [valor, setValor] = useState<number | null>(inicial?.valor ?? null)
  const [data, setData] = useState(inicial?.data ?? hojeISO())
  const [contaId, setContaId] = useState(inicial?.contaId ?? contaPadrao ?? contas[0]?.id ?? "")

  const disponiveis = (produtos.data ?? [])
    .filter((p) => (emEstoque(p.status) || p.status === "em_troca") && (!jaSimulados.includes(p.id) || p.id === inicial?.produtoId))
    .sort((a, b) => (a.produto ?? "").localeCompare(b.produto ?? ""))
  const produto = disponiveis.find((p) => String(p.id) === produtoId)
  const lucro = produto && valor != null ? valor - (produto.custo_total ?? 0) : null
  const pronto = !!produto && !!valor && valor > 0 && ehDataValida(data) && !!contaId

  function escolher(id: string) {
    setProdutoId(id)
    const p = disponiveis.find((x) => String(x.id) === id)
    if (p?.preco_venda) setValor(p.preco_venda)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Simular venda</DialogTitle>
          <DialogDescription>
            Veja como fica a projeção se você receber a venda de um aparelho do estoque. Nada é gravado: some ao sair da tela.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Aparelho</Label>
            <Select value={produtoId} onValueChange={escolher}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={produtos.isLoading ? "Carregando..." : disponiveis.length ? "Escolha um aparelho do estoque" : "Nenhum aparelho em estoque"} />
              </SelectTrigger>
              <SelectContent>
                {disponiveis.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    #{p.id} {p.produto ?? "Sem nome"}
                    {p.preco_venda ? ` · ${formatarMoeda(p.preco_venda)}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {produto && (
              <p className="text-xs text-muted-foreground">
                Custo total {formatarMoeda(produto.custo_total ?? 0)}
                {produto.preco_venda ? ` · preço previsto ${formatarMoeda(produto.preco_venda)}` : " · sem preço previsto"}
              </p>
            )}
          </div>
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
            Cancelar
          </Button>
          <Button
            disabled={!pronto}
            onClick={() => {
              if (!produto || !valor) return
              onSalvar({
                id: inicial?.id ?? `sim-${produto.id}-${Date.now()}`,
                produtoId: produto.id,
                nome: produto.produto ?? `Aparelho #${produto.id}`,
                valor,
                data,
                contaId,
              })
              onFechar()
            }}
          >
            {inicial ? "Atualizar" : "Simular"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
