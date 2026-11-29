import { useState } from "react"
import { useNavigate } from "react-router"
import { CreditCardIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { DetalheTransacao, linkFatura } from "@/components/transacoes"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { NOMES_FORMA, useExcluirAparelho, useSalvarAparelho, type Aparelho, type FormaCompra } from "@/lib/api-empresa"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const SEM = "__nenhuma__"

/** Valor da compra (parcelada conta pelo total). */
export function custoDaTransacao(t: Transacao, todas: Transacao[]) {
  if (!t.parcelamento_id) return t.valor
  return todas.filter((x) => x.parcelamento_id === t.parcelamento_id).reduce((a, x) => a + x.valor, 0)
}

/** Cadastro / edição de um aparelho (iPhone): compra, venda e lucro. */
export function AparelhoDialog({
  aberto,
  aparelho,
  compraInicial,
  comprasLivres,
  todasIphone,
  onFechar,
}: {
  aberto: boolean
  aparelho: Aparelho | null
  /** Criar a partir de uma transação de compra */
  compraInicial: Transacao | null
  /** Compras de iPhone ainda sem aparelho (para vincular) */
  comprasLivres: Transacao[]
  todasIphone: Transacao[]
  onFechar: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[94svh] overflow-x-hidden overflow-y-auto sm:max-w-md">
        {aberto && (
          <Formulario
            key={aparelho?.id ?? compraInicial?.id ?? "novo"}
            aparelho={aparelho}
            compraInicial={compraInicial}
            comprasLivres={comprasLivres}
            todasIphone={todasIphone}
            onFechar={onFechar}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Formulario({
  aparelho,
  compraInicial,
  comprasLivres,
  todasIphone,
  onFechar,
}: {
  aparelho: Aparelho | null
  compraInicial: Transacao | null
  comprasLivres: Transacao[]
  todasIphone: Transacao[]
  onFechar: () => void
}) {
  const navigate = useNavigate()
  const salvar = useSalvarAparelho()
  const excluir = useExcluirAparelho()
  const [verTransacao, setVerTransacao] = useState<Transacao | null>(null)

  const formaDe = (t: Transacao): FormaCompra => (t.cartao_id ? "cartao" : "pix")
  const [modelo, setModelo] = useState(aparelho?.modelo ?? (compraInicial ? nomeDe(compraInicial).replace(/^compra\s+/i, "") : "iPhone "))
  const [imei, setImei] = useState(aparelho?.imei ?? "")
  const [origem, setOrigem] = useState<Aparelho["origem"]>(aparelho?.origem ?? "fornecedor")
  const [contraparte, setContraparte] = useState(aparelho?.contraparte ?? "")
  const [dataCompra, setDataCompra] = useState(aparelho?.data_compra ?? compraInicial?.data ?? hojeISO())
  const [custo, setCusto] = useState<number | null>(
    aparelho?.custo ?? (compraInicial ? custoDaTransacao(compraInicial, todasIphone) : null),
  )
  const [forma, setForma] = useState<FormaCompra>(aparelho?.forma_compra ?? (compraInicial ? formaDe(compraInicial) : "pix"))
  const [compraId, setCompraId] = useState<string>(aparelho?.compra_transacao_id ?? compraInicial?.id ?? SEM)
  const [vendido, setVendido] = useState(aparelho?.status === "vendido")
  const [dataVenda, setDataVenda] = useState(aparelho?.data_venda ?? hojeISO())
  const [valorVenda, setValorVenda] = useState<number | null>(aparelho?.valor_venda ?? null)
  const [comprador, setComprador] = useState(aparelho?.comprador ?? "")
  const [observacao, setObservacao] = useState(aparelho?.observacao ?? "")

  const opcoes = [
    ...todasIphone.filter((t) => t.id === compraId),
    ...comprasLivres.filter((t) => t.id !== compraId),
  ]
  const compra = todasIphone.find((t) => t.id === compraId) ?? null
  const lucro = vendido && valorVenda != null && custo != null ? valorVenda - custo : null
  const valido =
    modelo.trim() !== "" &&
    ehDataValida(dataCompra) &&
    custo != null &&
    (!vendido || (valorVenda != null && ehDataValida(dataVenda)))

  async function enviar() {
    if (!valido) return
    try {
      await salvar.mutateAsync({
        id: aparelho?.id,
        modelo: modelo.trim(),
        imei: imei.trim() || null,
        origem,
        contraparte: contraparte.trim() || null,
        data_compra: dataCompra,
        custo: custo!,
        forma_compra: forma,
        compra_transacao_id: compraId === SEM ? null : compraId,
        status: vendido ? "vendido" : "estoque",
        data_venda: vendido ? dataVenda : null,
        valor_venda: vendido ? valorVenda : null,
        comprador: vendido ? comprador.trim() || null : null,
        observacao: observacao.trim() || null,
      })
      toast.success(aparelho ? "Aparelho atualizado" : "Aparelho cadastrado")
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{aparelho ? "Aparelho" : "Novo aparelho"}</DialogTitle>
        <DialogDescription>Compra, venda e lucro do iPhone</DialogDescription>
      </DialogHeader>

      <form
        className="grid min-w-0 grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void enviar()
        }}
      >
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <div className="grid gap-2">
            <Label htmlFor="ap-modelo">Modelo</Label>
            <Input id="ap-modelo" value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="iPhone 13 128GB" />
          </div>
          <div className="grid w-32 gap-2">
            <Label htmlFor="ap-imei">IMEI</Label>
            <Input id="ap-imei" inputMode="numeric" value={imei} onChange={(e) => setImei(e.target.value)} placeholder="opcional" />
          </div>
        </div>

        <fieldset className="grid gap-3 rounded-lg border p-3">
          <legend className="px-1 text-xs font-medium text-muted-foreground">Compra</legend>
          <div className="grid gap-2">
            <Label>Comprado de</Label>
            <ToggleGroup type="single" variant="outline" value={origem} onValueChange={(v) => v && setOrigem(v as Aparelho["origem"])} className="w-full">
              <ToggleGroupItem value="fornecedor" className="flex-1">
                Fornecedor
              </ToggleGroupItem>
              <ToggleGroupItem value="cliente" className="flex-1">
                Cliente
              </ToggleGroupItem>
            </ToggleGroup>
            <Input
              aria-label={origem === "fornecedor" ? "Nome do fornecedor" : "Nome do cliente"}
              placeholder={origem === "fornecedor" ? "Nome do fornecedor" : "Nome do cliente"}
              value={contraparte}
              onChange={(e) => setContraparte(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="ap-custo">Custo</Label>
              <MoneyInput id="ap-custo" value={custo} onValueChange={setCusto} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ap-data">Data</Label>
              <Input id="ap-data" type="date" value={dataCompra} onChange={(e) => setDataCompra(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Pago com</Label>
            <ToggleGroup type="single" variant="outline" size="sm" value={forma} onValueChange={(v) => v && setForma(v as FormaCompra)} className="w-full">
              {(Object.keys(NOMES_FORMA) as FormaCompra[]).map((f) => (
                <ToggleGroupItem key={f} value={f} className="flex-1 text-xs">
                  {f === "cartao" ? "Cartão" : NOMES_FORMA[f]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="grid gap-2">
            <Label>Transação da compra</Label>
            <Select
              value={compraId}
              onValueChange={(v) => {
                setCompraId(v)
                const t = todasIphone.find((x) => x.id === v)
                if (t) {
                  setForma(formaDe(t))
                  setDataCompra(t.data)
                  if (custo == null) setCusto(custoDaTransacao(t, todasIphone))
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Sem vínculo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Sem vínculo</SelectItem>
                {opcoes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {dataCurta(t.data)} · {nomeDe(t)} · {formatarMoeda(custoDaTransacao(t, todasIphone))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {compra && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setVerTransacao(compra)}>
                  <ExternalLinkIcon /> Ver transação
                </Button>
                {compra.cartao_id && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(linkFatura(compra.cartao_id!, compra.fatura?.competencia))}
                  >
                    <CreditCardIcon /> Abrir fatura
                    {compra.fatura && <span className="text-muted-foreground">· vence {dataCurta(compra.fatura.data_vencimento)}</span>}
                  </Button>
                )}
              </div>
            )}
          </div>
        </fieldset>

        <fieldset className="grid gap-3 rounded-lg border p-3">
          <legend className="px-1 text-xs font-medium text-muted-foreground">Venda</legend>
          <ToggleGroup type="single" variant="outline" size="sm" value={vendido ? "vendido" : "estoque"} onValueChange={(v) => v && setVendido(v === "vendido")} className="w-full">
            <ToggleGroupItem value="estoque" className="flex-1">
              Em estoque
            </ToggleGroupItem>
            <ToggleGroupItem value="vendido" className="flex-1">
              Vendido
            </ToggleGroupItem>
          </ToggleGroup>
          {vendido && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="ap-venda">Valor de venda</Label>
                  <MoneyInput id="ap-venda" value={valorVenda} onValueChange={setValorVenda} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="ap-data-venda">Data</Label>
                  <Input id="ap-data-venda" type="date" value={dataVenda} onChange={(e) => setDataVenda(e.target.value)} />
                </div>
              </div>
              <Input aria-label="Comprador" placeholder="Comprador (opcional)" value={comprador} onChange={(e) => setComprador(e.target.value)} />
              {lucro != null && (
                <p
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm",
                    lucro >= 0 ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300",
                  )}
                >
                  Lucro: <strong className="tabular-nums">{formatarMoeda(lucro)}</strong>
                  {custo ? <span className="opacity-80"> · margem {Math.round((lucro / custo) * 100)}%</span> : null}
                </p>
              )}
            </>
          )}
        </fieldset>

        <div className="grid gap-2">
          <Label htmlFor="ap-obs">Observação</Label>
          <Input id="ap-obs" placeholder="Opcional (cor, estado, garantia...)" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </div>

        <DialogFooter className="flex-row items-center">
          {aparelho && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-destructive"
              onClick={() =>
                excluir
                  .mutateAsync(aparelho.id)
                  .then(() => {
                    toast.success("Aparelho excluído")
                    onFechar()
                  })
                  .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
              }
            >
              <Trash2Icon /> Excluir
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!valido || salvar.isPending}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </form>
      {verTransacao && <DetalheTransacao item={verTransacao} onFechar={() => setVerTransacao(null)} />}
    </>
  )
}
