import { useMemo, useState } from "react"
import { RotateCcwIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoCategoria, CampoEntidade } from "@/components/campos"
import { HistoricoAlteracoes } from "@/components/HistoricoAlteracoes"
import { MoneyInput } from "@/components/MoneyInput"
import { InfoDetalhe, TelaDetalhe } from "@/components/TelaDetalhe"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { useAtualizarTransacao } from "@/lib/api"
import { competenciaDaData, dataLonga, hojeISO, nomeCompetencia } from "@/lib/datas"
import type { Cartao, Entidade, Transacao } from "@/lib/tipos"

type Form = {
  descricao: string
  valor: number | null
  data: string
  outraData: boolean
  processamento: string
  categoria_id: string | null
  entidade: Entidade
  observacao: string
}

function formDe(item: Transacao): Form {
  return {
    descricao: item.descricao,
    valor: item.valor,
    data: item.data,
    outraData: !!item.data_processamento && !item.parcela_numero,
    processamento: item.data_processamento ?? hojeISO(),
    categoria_id: item.categoria_id,
    entidade: item.entidade,
    observacao: item.observacao ?? "",
  }
}

/** Visualização (travada) e edição de um item de fatura. */
export function DetalheItemFatura({
  item,
  cartao,
  competenciaFatura,
  editarAoAbrir,
  onFechar,
  onExcluir,
}: {
  item: Transacao
  cartao: Cartao
  competenciaFatura: string
  editarAoAbrir: boolean
  onFechar: () => void
  onExcluir: (item: Transacao) => void
}) {
  const atualizar = useAtualizarTransacao()
  const inicial = useMemo(() => formDe(item), [item])
  const [form, setForm] = useState<Form>(inicial)
  const [bloqueado, setBloqueado] = useState(!editarAoAbrir)
  const sujo = JSON.stringify(form) !== JSON.stringify(inicial)
  const estorno = item.natureza === "estorno"
  const valido = form.descricao.trim() !== "" && !!form.valor && form.valor > 0 && !!form.data
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  async function salvar() {
    if (!valido) return
    try {
      await atualizar.mutateAsync({
        id: item.id,
        descricao: form.descricao.trim(),
        valor: form.valor!,
        data: form.data,
        // Em parcelas a data de processamento é interna (define o mês de cada parcela): não mexe
        ...(item.parcela_numero ? {} : { data_processamento: form.outraData ? form.processamento : null }),
        categoria_id: form.categoria_id,
        entidade: form.entidade,
        observacao: form.observacao.trim() || null,
      })
      toast.success("Alterações salvas")
      setBloqueado(true)
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  const competenciaPelaData = competenciaDaData(
    form.outraData && !item.parcela_numero ? form.processamento : form.data,
    cartao.dia_fechamento,
  )

  return (
    <TelaDetalhe
      aberto
      titulo={item.descricao}
      subtitulo={`${estorno ? "Estorno" : "Compra"} · ${cartao.nome}`}
      icone={
        estorno ? (
          <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <RotateCcwIcon className="size-4" />
          </span>
        ) : (
          <BancoLogo banco={cartao.banco} tamanho="sm" className="size-8" />
        )
      }
      bloqueado={bloqueado}
      onBloqueioChange={setBloqueado}
      sujo={sujo}
      onDescartar={() => setForm(inicial)}
      onFechar={onFechar}
      rodape={
        <>
          <Button variant="destructive" onClick={() => onExcluir(item)} className="mr-auto">
            <Trash2Icon /> Excluir
          </Button>
          <Button onClick={() => void salvar()} disabled={!sujo || !valido || atualizar.isPending}>
            {atualizar.isPending ? "Salvando..." : "Salvar alterações"}
          </Button>
        </>
      }
    >
      <div className="grid gap-2">
        <Label htmlFor="det-descricao">Descrição</Label>
        <Input id="det-descricao" value={form.descricao} onChange={(e) => set("descricao", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="det-valor">{item.parcela_numero ? "Valor da parcela" : "Valor"}</Label>
          <MoneyInput id="det-valor" value={form.valor} onValueChange={(v) => set("valor", v)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="det-data">{estorno ? "Data do estorno" : "Data da compra"}</Label>
          <Input id="det-data" type="date" value={form.data} onChange={(e) => set("data", e.target.value)} />
        </div>
      </div>

      {!item.parcela_numero && (
        <div className="grid gap-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="det-outra" className="font-normal">
              Processada em outra data
            </Label>
            <Switch id="det-outra" checked={form.outraData} onCheckedChange={(v) => set("outraData", v)} />
          </div>
          {form.outraData && (
            <Input type="date" value={form.processamento} onChange={(e) => set("processamento", e.target.value)} />
          )}
        </div>
      )}

      {!estorno && (
        <div className="grid gap-2">
          <Label>Categoria</Label>
          <CampoCategoria tipo="despesa" valor={form.categoria_id} onChange={(v) => set("categoria_id", v)} />
        </div>
      )}
      <div className="grid gap-2">
        <Label>De quem</Label>
        <CampoEntidade valor={form.entidade} onChange={(v) => set("entidade", v)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="det-obs">Observação</Label>
        <Input id="det-obs" placeholder="Opcional" value={form.observacao} onChange={(e) => set("observacao", e.target.value)} />
      </div>

      <Separator />
      <div className="grid gap-2">
        <InfoDetalhe rotulo="Fatura">
          {nomeCompetencia(competenciaFatura)}
          {item.fatura_manual && <span className="text-amber-400"> · movida manualmente</span>}
        </InfoDetalhe>
        {!item.fatura_manual && competenciaPelaData !== competenciaFatura && sujo && (
          <p className="text-xs text-amber-400">
            Com essa data, a compra vai para a fatura de {nomeCompetencia(competenciaPelaData)}.
          </p>
        )}
        {item.parcela_numero && (
          <InfoDetalhe rotulo="Parcela">
            {item.parcela_numero} de {item.parcela_total}
          </InfoDetalhe>
        )}
        <InfoDetalhe rotulo="Registrado em">{dataLonga(item.criado_em.slice(0, 10))}</InfoDetalhe>
        {item.importacao_id && <InfoDetalhe rotulo="Origem">importado de arquivo</InfoDetalhe>}
      </div>
      <HistoricoAlteracoes registroId={item.id} />
    </TelaDetalhe>
  )
}
