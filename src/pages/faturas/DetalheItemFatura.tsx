import { useEffect, useMemo, useState } from "react"
import { apagarRascunho, avisarRascunhoRecuperado, gravarRascunho, lerRascunho } from "@/lib/rascunhoForm"
import { useRetomavel } from "@/lib/sessaoApp"
import { ListOrderedIcon, MinusCircleIcon, RepeatIcon, RotateCcwIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoLogo } from "@/components/EscolherLogo"
import { CampoCategoria, CampoEntidade, CampoEtiquetas } from "@/components/campos"
import { HistoricoAlteracoes } from "@/components/HistoricoAlteracoes"
import { CampoHora, horaValida } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { InfoDetalhe, TelaDetalhe, type LadoFluxo } from "@/components/TelaDetalhe"
import { LogoTransacao } from "@/lib/logos"
import { CartaoLocal } from "@/components/mapa/LocalTransacao"
import { TrocaRegistro } from "@/components/TrocaRegistro"
import { EmprestimoRegistro } from "@/components/EmprestimoRegistro"
import { DividirRegistro } from "@/components/DividirRegistro"
import { OrcamentoDoGasto } from "@/components/OrcamentoDoGasto"
import { LembretesDoRegistro } from "@/components/Lembretes"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CampoTextoLongo } from "@/components/CampoTextoLongo"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { useAtualizarItemEGrupo } from "@/lib/api"
import { AjustarParcelasDialog } from "./AjustarParcelasDialog"
import { formatarHora, temColunaHora } from "@/lib/hora"
import { competenciaDaData, dataLonga, ehDataValida, hojeISO, nomeCompetencia } from "@/lib/datas"
import { nomeDe, type Cartao, type Entidade, type Transacao } from "@/lib/tipos"

type Form = {
  apelido: string
  descricao: string
  valor: number | null
  data: string
  hora: string
  outraData: boolean
  processamento: string
  categoria_id: string | null
  entidade: Entidade
  observacao: string
  etiquetas: string[]
  credito: boolean
}

function formDe(item: Transacao): Form {
  return {
    apelido: item.apelido ?? "",
    descricao: item.descricao,
    valor: item.valor,
    data: item.data,
    hora: formatarHora(item.hora) ?? "",
    outraData: !!item.data_processamento && !item.parcela_numero && !item.recorrencia_id,
    processamento: item.data_processamento ?? hojeISO(),
    categoria_id: item.categoria_id,
    entidade: item.entidade,
    observacao: item.observacao ?? "",
    etiquetas: item.etiquetas ?? [],
    credito: item.natureza === "estorno",
  }
}

/** Campos que, alterados, motivam a pergunta "só esta ou todas?" */
const CAMPOS_GRUPO: (keyof Form)[] = ["apelido", "descricao", "categoria_id", "entidade", "observacao", "etiquetas"]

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
  const atualizar = useAtualizarItemEGrupo()
  const inicial = useMemo(() => formDe(item), [item])
  // Rascunho de edição desta compra (ver lib/rascunhoForm)
  const chaveRascunho = `detalhe-item-fatura:${item.id}`
  const [salvo] = useState(() => lerRascunho<Form>(chaveRascunho))
  const [form, setForm] = useState<Form>(() => (salvo ? { ...inicial, ...salvo } : inicial))
  const [bloqueado, setBloqueado] = useState(!editarAoAbrir && !salvo)
  useEffect(() => {
    if (salvo)
      avisarRascunhoRecuperado(() => {
        apagarRascunho(chaveRascunho)
        setForm(inicial)
      })
  }, [salvo, chaveRascunho, inicial])
  const [perguntarGrupo, setPerguntarGrupo] = useState(false)
  const sujo = JSON.stringify(form) !== JSON.stringify(inicial)
  // App fechado com o registro aberto: reabre (e, se estava editando, com o que mudou) — ver lib/sessaoApp
  useRetomavel(
    true,
    () => ({ tipo: "transacao", chave: chaveRascunho, args: { item } }),
    () => (sujo ? form : null),
  )
  const estorno = form.credito
  const importado = !!item.importacao_id
  const valido = form.descricao.trim() !== "" && !!form.valor && form.valor > 0 && ehDataValida(form.data) && (form.hora === "" || !!horaValida(form.hora)) && (!form.outraData || ehDataValida(form.processamento))
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  const parcelado = !!item.parcelamento_id
  const [ajustandoParcelas, setAjustandoParcelas] = useState(false)
  const recorrente = !!item.recorrencia_id
  const mudouCampoDeGrupo =
    CAMPOS_GRUPO.some((k) => JSON.stringify(form[k]) !== JSON.stringify(inicial[k])) || (recorrente && form.valor !== inicial.valor)

  function pedirSalvar() {
    if (!valido) return
    if ((parcelado || recorrente) && mudouCampoDeGrupo) setPerguntarGrupo(true)
    else void salvar(false)
  }

  async function salvar(aplicarNoGrupo: boolean) {
    setPerguntarGrupo(false)
    try {
      const marco = await marcoSeguro()
      const n = await atualizar.mutateAsync({
        item,
        aplicarNoGrupo,
        campos: {
          apelido: form.apelido.trim() || null,
          descricao: form.descricao.trim(),
          valor: form.valor!,
          data: form.data,
          ...(temColunaHora() ? { hora: horaValida(form.hora) } : {}),
          // Em parcelas e recorrências a data de processamento é interna (define o mês): não mexe
          ...(item.parcela_numero || recorrente ? {} : { data_processamento: form.outraData ? form.processamento : null }),
          categoria_id: form.categoria_id,
          entidade: form.entidade,
          observacao: form.observacao.trim() || null,
          etiquetas: form.etiquetas,
          ...(form.credito !== inicial.credito ? { natureza: form.credito ? ("estorno" as const) : ("despesa" as const) } : {}),
        },
      })
      apagarRascunho(chaveRascunho)
      avisarComDesfazer(n > 1 ? `${n} lançamentos atualizados` : "Alterações salvas", marco)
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
    <>
      <TelaDetalhe
        depois={
          <>
            <OrcamentoDoGasto item={item} />
            <DividirRegistro item={item} />
            <EmprestimoRegistro item={item} />
            <LembretesDoRegistro item={item} url="/faturas" />
            <TrocaRegistro item={item} />
            <CartaoLocal item={item} />
          </>
        }
        aberto
        titulo={nomeDe(item)}
        subtitulo={`${estorno ? "Estorno" : "Compra no cartão"} · ${dataLonga(item.data)}`}
        fluxo={(() => {
          // Compra: sai do cartão para o estabelecimento; estorno: volta do estabelecimento para o cartão
          const doCartao: LadoFluxo = { nome: cartao.nome, banco: cartao.banco }
          const loja: LadoFluxo = {
            nome: nomeDe(item),
            icone: <LogoTransacao item={item} className="size-5 shrink-0 rounded-full" reserva={<span className="size-5 shrink-0 rounded-full bg-muted" />} />,
          }
          return estorno ? { de: loja, para: doCartao } : { de: doCartao, para: loja }
        })()}
        icone={
          estorno ? (
            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <RotateCcwIcon className="size-4" />
            </span>
          ) : (
            <BancoLogo banco={cartao.banco} de={cartao.id} tamanho="sm" className="size-8" />
          )
        }
        bloqueado={bloqueado}
        onBloqueioChange={setBloqueado}
        sujo={sujo}
        onDescartar={() => {
          apagarRascunho(chaveRascunho)
          setForm(inicial)
        }}
        onSalvarRascunho={() => {
          gravarRascunho(chaveRascunho, form)
          setForm(inicial)
        }}
        onFechar={onFechar}
        rodape={
          <>
            <Button variant="destructive" onClick={() => onExcluir(item)} className="mr-auto">
              <Trash2Icon /> Excluir
            </Button>
            <Button onClick={pedirSalvar} disabled={!sujo || !valido || atualizar.isPending}>
              {atualizar.isPending ? "Salvando..." : "Salvar alterações"}
            </Button>
          </>
        }
      >
        <div className="grid gap-2">
          <Label htmlFor="det-apelido">Nome personalizado</Label>
          <CampoTextoLongo
            id="det-apelido"
            placeholder="Opcional: como quer ver na lista"
            value={form.apelido}
            onChange={(e) => set("apelido", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="det-descricao">{importado ? "Nome na fatura (original)" : "Descrição (original)"}</Label>
          <CampoTextoLongo
            id="det-descricao"
            value={form.descricao}
            // O nome que veio do banco fica guardado como está; para mudar o que aparece, use o nome personalizado
            readOnly={importado}
            className={importado ? "text-muted-foreground" : undefined}
            onChange={(e) => set("descricao", e.target.value)}
          />
          <p className="text-[11px] leading-snug text-muted-foreground">
          O nome personalizado é o que aparece nas listas. O nome original ({importado ? "da fatura" : "a descrição"}) fica guardado e aparece pequeno embaixo.
        </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="det-valor">{item.parcela_numero ? "Valor da parcela" : "Valor"}</Label>
            <MoneyInput
              id="det-valor"
              value={form.valor}
              onValueChange={(v) => set("valor", v)}
              className={estorno ? "text-emerald-400" : undefined}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="det-data">{estorno ? "Data do estorno" : "Data da compra"}</Label>
            <Input id="det-data" type="date" value={form.data} onChange={(e) => set("data", e.target.value)} />
          </div>
        </div>
        {temColunaHora() && (
          <div className="grid gap-2">
            <Label htmlFor="det-hora">Hora</Label>
            <CampoHora id="det-hora" value={form.hora} onChange={(v) => set("hora", v)} aria-invalid={form.hora !== "" && !horaValida(form.hora)} />
          </div>
        )}

        {!parcelado && (
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <Label htmlFor="det-credito" className="flex items-center gap-2 font-normal">
              <MinusCircleIcon className="size-4 text-emerald-400" />
              <span>
                Valor negativo (crédito)
                <span className="block text-xs text-muted-foreground">Diminui o total da fatura</span>
              </span>
            </Label>
            <Switch id="det-credito" checked={form.credito} onCheckedChange={(v) => set("credito", v)} />
          </div>
        )}

        {!item.parcela_numero && !recorrente && (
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
        <div className="grid gap-2">
          <Label>Etiquetas</Label>
          <CampoEtiquetas valor={form.etiquetas} onChange={(v) => set("etiquetas", v)} />
        </div>
        <div className="grid gap-2">
          <Label>Logo</Label>
          <CampoLogo item={item} />
        </div>

        {parcelado && (
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <span className="text-sm">
              Parcela {item.parcela_numero} de {item.parcela_total}
              <span className="block text-xs text-muted-foreground">Errou a quantidade ou o valor de alguma parcela?</span>
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => setAjustandoParcelas(true)}>
              <ListOrderedIcon /> Ajustar parcelas
            </Button>
          </div>
        )}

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
          {recorrente && (
            <InfoDetalhe rotulo="Recorrência">
              <span className="inline-flex items-center gap-1 text-violet-400">
                <RepeatIcon className="size-3.5" /> mensal
              </span>
            </InfoDetalhe>
          )}
          <InfoDetalhe rotulo="Registrado em">{dataLonga(item.criado_em.slice(0, 10))}</InfoDetalhe>
          {importado && <InfoDetalhe rotulo="Origem">importado de arquivo</InfoDetalhe>}
        </div>
        <HistoricoAlteracoes registroId={item.id} />
      </TelaDetalhe>

      {parcelado && (
        <AjustarParcelasDialog
          aberto={ajustandoParcelas}
          item={item}
          cartao={cartao}
          onFechar={() => setAjustandoParcelas(false)}
          // As parcelas mudaram: fecha o detalhe para a lista recarregar com os valores novos
          onSalvo={onFechar}
        />
      )}

      <AlertDialog open={perguntarGrupo} onOpenChange={setPerguntarGrupo}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{parcelado ? "Aplicar em todas as parcelas?" : "Aplicar nos próximos meses?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {parcelado
                ? `Esta é a parcela ${item.parcela_numero} de ${item.parcela_total}. O nome, a categoria e o pessoal/empresa podem valer para todas as parcelas da compra.`
                : "Esta compra se repete todo mês. As alterações (inclusive o valor) podem valer também para os meses seguintes."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => void salvar(false)}>Só nesta</AlertDialogCancel>
            <AlertDialogAction onClick={() => void salvar(true)}>
              {parcelado ? "Em todas as parcelas" : "Nesta e nas próximas"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
