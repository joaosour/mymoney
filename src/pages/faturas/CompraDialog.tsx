import { useState } from "react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAtualizarTransacao, useCategorias, useCriarCompra } from "@/lib/api"
import {
  competenciaDaData,
  datasDaFatura,
  dataCurta,
  hojeISO,
  nomeCompetencia,
  nomeMes,
  somarMeses,
} from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Cartao, Entidade, Transacao } from "@/lib/tipos"

const SEM_CATEGORIA = "__nenhuma__"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  cartao: Cartao
  /** Fatura que o usuário está vendo (usada para parcelas de compras antigas). */
  competenciaVista: string
  /** Quando informado, o diálogo edita esta compra. */
  editando?: Transacao | null
}

export function CompraDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        {props.open && <CompraForm key={props.editando?.id ?? "nova"} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

function CompraForm({ onOpenChange, cartao, competenciaVista, editando }: Props) {
  const categorias = useCategorias("despesa")
  const criar = useCriarCompra()
  const atualizar = useAtualizarTransacao()

  const [descricao, setDescricao] = useState(editando?.descricao ?? "")
  const [valor, setValor] = useState<number | null>(editando?.valor ?? null)
  const [data, setData] = useState(editando?.data ?? hojeISO())
  const [outraData, setOutraData] = useState(!!editando?.data_processamento)
  const [processamento, setProcessamento] = useState(editando?.data_processamento ?? hojeISO())
  const [categoriaId, setCategoriaId] = useState(editando?.categoria_id ?? SEM_CATEGORIA)
  const [entidade, setEntidade] = useState<Entidade>(editando?.entidade ?? "pessoal")
  const [parcelada, setParcelada] = useState(false)
  const [parcelaAtual, setParcelaAtual] = useState(1)
  const [parcelaTotal, setParcelaTotal] = useState(2)
  const [lancarSeguintes, setLancarSeguintes] = useState(true)

  const parcelaAntiga = parcelada && parcelaAtual > 1
  const competenciaDestino = parcelaAntiga
    ? competenciaVista
    : competenciaDaData(outraData ? processamento : data, cartao.dia_fechamento)
  const { fechamento } = datasDaFatura(competenciaDestino, cartao.dia_fechamento, cartao.dia_vencimento)
  const parcelasValidas = !parcelada || (parcelaTotal >= 2 && parcelaAtual >= 1 && parcelaAtual <= parcelaTotal)
  const podeSalvar = descricao.trim() !== "" && !!valor && valor > 0 && !!data && parcelasValidas
  const salvando = criar.isPending || atualizar.isPending
  const qtdSeguintes = parcelaTotal - parcelaAtual

  async function salvar() {
    if (!podeSalvar) return
    const campos = {
      descricao: descricao.trim(),
      valor: valor!,
      data,
      data_processamento: outraData ? processamento : null,
      categoria_id: categoriaId === SEM_CATEGORIA ? null : categoriaId,
      entidade,
    }
    try {
      if (editando) {
        await atualizar.mutateAsync({ id: editando.id, ...campos })
        toast.success("Compra atualizada")
      } else {
        const qtd = await criar.mutateAsync({
          cartao,
          ...campos,
          parcelamento: parcelada
            ? {
                atual: parcelaAtual,
                total: parcelaTotal,
                lancarSeguintes,
                competenciaParcelaAtual: parcelaAntiga ? competenciaVista : null,
              }
            : null,
        })
        toast.success(qtd > 1 ? `${qtd} parcelas lançadas` : "Compra lançada")
      }
      onOpenChange(false)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editando ? "Editar compra" : "Nova compra"}</DialogTitle>
        <DialogDescription>{cartao.nome}</DialogDescription>
      </DialogHeader>

      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="descricao">Descrição</Label>
          <Input
            id="descricao"
            autoComplete="off"
            placeholder="Ex.: Mercado Extra"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="valor">{parcelada ? "Valor da parcela" : "Valor"}</Label>
            <MoneyInput id="valor" value={valor} onValueChange={setValor} placeholder="0,00" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="data">Data da compra</Label>
            <Input id="data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>

        {!parcelaAntiga && (
          <div className="grid gap-2 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="outra-data" className="font-normal">
                Processada em outra data
              </Label>
              <Switch id="outra-data" checked={outraData} onCheckedChange={setOutraData} />
            </div>
            {outraData && (
              <Input type="date" value={processamento} onChange={(e) => setProcessamento(e.target.value)} />
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label>Categoria</Label>
            <Select value={categoriaId} onValueChange={setCategoriaId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Sem categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
                {categorias.data?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>De quem</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              value={entidade}
              onValueChange={(v) => v && setEntidade(v as Entidade)}
              className="w-full"
            >
              <ToggleGroupItem value="pessoal" className="flex-1">
                Pessoal
              </ToggleGroupItem>
              <ToggleGroupItem value="empresa" className="flex-1">
                Empresa
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        {!editando && (
          <div className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="parcelada" className="font-normal">
                Compra parcelada
              </Label>
              <Switch id="parcelada" checked={parcelada} onCheckedChange={setParcelada} />
            </div>
            {parcelada && (
              <>
                <div className="flex items-center gap-2 text-sm">
                  Parcela
                  <Input
                    type="number"
                    min={1}
                    className="w-16 tabular-nums"
                    value={parcelaAtual}
                    onChange={(e) => setParcelaAtual(Number(e.target.value))}
                  />
                  de
                  <Input
                    type="number"
                    min={2}
                    max={72}
                    className="w-16 tabular-nums"
                    value={parcelaTotal}
                    onChange={(e) => setParcelaTotal(Number(e.target.value))}
                  />
                </div>
                {qtdSeguintes > 0 && parcelasValidas && (
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="seguintes" className="font-normal text-muted-foreground">
                      {qtdSeguintes === 1
                        ? `Lançar também a parcela ${parcelaTotal} na próxima fatura`
                        : `Lançar também as parcelas ${parcelaAtual + 1} a ${parcelaTotal} nas próximas faturas`}
                    </Label>
                    <Switch id="seguintes" checked={lancarSeguintes} onCheckedChange={setLancarSeguintes} />
                  </div>
                )}
                {valor && parcelasValidas ? (
                  <p className="text-xs text-muted-foreground">
                    Total da compra: {formatarMoeda(valor * parcelaTotal)}
                    {lancarSeguintes && qtdSeguintes > 0 &&
                      ` · última parcela em ${nomeMes(somarMeses(competenciaDestino, qtdSeguintes))}`}
                  </p>
                ) : null}
              </>
            )}
          </div>
        )}

        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          {parcelada ? `Parcela ${parcelaAtual} vai` : "Vai"} para a fatura de{" "}
          <strong>{nomeCompetencia(competenciaDestino)}</strong>{" "}
          <span className="text-muted-foreground">(fecha {dataCurta(fechamento)})</span>
        </p>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!podeSalvar || salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
