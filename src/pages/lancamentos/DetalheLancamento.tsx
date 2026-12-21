import { useEffect, useMemo, useState } from "react"
import { moverProximosDaSerie, perguntarEscopoDaData } from "@/lib/dataRecorrente"
import { apagarRascunho, avisarRascunhoRecuperado, gravarRascunho, lerRascunho } from "@/lib/rascunhoForm"
import { useRetomavel } from "@/lib/sessaoApp"
import { ArrowDownIcon, ArrowUpIcon, CreditCardIcon, RepeatIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { formatarHora, temColunaHora } from "@/lib/hora"
import { useNavigate } from "react-router"
import { ArrowLeftRightIcon, ReceiptTextIcon, ShoppingBagIcon } from "lucide-react"
import { MoverContaDialog } from "@/components/MoverConta"
import { abrirVendaDaTransacao } from "@/components/VendaGlobal"

import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"

import { CampoLogo } from "@/components/EscolherLogo"
import { CampoCategoria, CampoEntidade, CampoEtiquetas, CampoNatureza, CampoSituacao } from "@/components/campos"
import { HistoricoAlteracoes } from "@/components/HistoricoAlteracoes"
import { MoneyInput } from "@/components/MoneyInput"
import { InfoDetalhe, TelaDetalhe, type LadoFluxo } from "@/components/TelaDetalhe"
import { useQuery } from "@tanstack/react-query"
import { useCartoes } from "@/lib/api"
import { useContas } from "@/lib/api-lancamentos"
import { LogoTransacao } from "@/lib/logos"
import { supabase } from "@/lib/supabase"
import { CartaoLocal } from "@/components/mapa/LocalTransacao"
import { TrocaRegistro } from "@/components/TrocaRegistro"
import { EmprestimoRegistro } from "@/components/EmprestimoRegistro"
import { DividirRegistro } from "@/components/DividirRegistro"
import { OrcamentoDoGasto } from "@/components/OrcamentoDoGasto"
import { RecebimentoDoRegistro } from "@/components/RecebimentoJunto"
import { LembretesDoRegistro } from "@/components/Lembretes"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CampoTextoLongo } from "@/components/CampoTextoLongo"
import { CampoHora } from "@/components/CampoHora"
import { aoVoltarParaPrevisto, dataAoConfirmar } from "@/lib/confirmarData"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAtualizarLancamento, type Escopo } from "@/lib/api-lancamentos"
import { dataLonga } from "@/lib/datas"
import { ehEntrada, ehTransferencia, nomeDe, type Conta, type Entidade, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

type Form = {
  natureza: "receita" | "despesa"
  /** Transferência entre contas próprias (não conta como receita/despesa) */
  transferencia: boolean
  etiquetas: string[]
  apelido: string
  descricao: string
  valor: number | null
  data: string
  hora: string
  status: "pendente" | "pago"
  categoria_id: string | null
  entidade: Entidade
  observacao: string
}

function formDe(item: Transacao): Form {
  return {
    natureza: ehEntrada(item.natureza) ? "receita" : "despesa",
    transferencia: ehTransferencia(item.natureza),
    etiquetas: item.etiquetas ?? [],
    apelido: item.apelido ?? "",
    descricao: item.descricao,
    valor: item.valor,
    data: item.data,
    hora: formatarHora(item.hora) ?? "",
    status: item.status,
    categoria_id: item.categoria_id,
    entidade: item.entidade,
    observacao: item.observacao ?? "",
  }
}

/** Visualização (travada) e edição de um lançamento da conta. */
export function DetalheLancamento({
  item,
  conta,
  editarAoAbrir,
  onFechar,
  onExcluir,
}: {
  item: Transacao
  conta: Conta
  editarAoAbrir: boolean
  onFechar: () => void
  onExcluir: (item: Transacao) => void
}) {
  const atualizar = useAtualizarLancamento()
  const navigate = useNavigate()
  const inicial = useMemo(() => formDe(item), [item])
  // Rascunho de edição deste registro (guardado ao sair com "Salvar rascunho"): volta liberado e preenchido
  const chaveRascunho = `detalhe-lancamento:${item.id}`
  const [salvo] = useState(() => lerRascunho<Form>(chaveRascunho))
  const [form, setForm] = useState<Form>(() => (salvo ? { ...inicial, ...salvo } : inicial))
  const [escopo, setEscopo] = useState<Escopo>("este")
  const [bloqueado, setBloqueado] = useState(!editarAoAbrir && !salvo)
  useEffect(() => {
    if (salvo)
      avisarRascunhoRecuperado(() => {
        apagarRascunho(chaveRascunho)
        setForm(inicial)
      })
  }, [salvo, chaveRascunho, inicial])
  const sujo = JSON.stringify(form) !== JSON.stringify(inicial)
  // App fechado com o registro aberto: reabre (e, se estava editando, com o que mudou) — ver lib/sessaoApp
  useRetomavel(
    true,
    () => ({ tipo: "transacao", chave: chaveRascunho, args: { item } }),
    () => (sujo ? form : null),
  )
  const pagamentoFatura = item.natureza === "pagamento_fatura"
  const receita = form.natureza === "receita"
  const valido = form.descricao.trim() !== "" && !!form.valor && form.valor > 0 && !!form.data
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const fluxo = useFluxo(item, conta)
  const [movendo, setMovendo] = useState(false)

  async function salvar() {
    if (!valido) return
    try {
      // Previsto → confirmado: pergunta se a data vira a de hoje (se for diferente)
      // Voltar para previsto: data prevista de antes e hora (conforme Configurações / pergunta)
      const volta = item.status === "pago" && form.status === "pendente" ? await aoVoltarParaPrevisto({ id: item.id, data: form.data, hora: form.hora || null }) : null
      const dataFinal = item.status === "pendente" && form.status === "pago" ? await dataAoConfirmar(form.data) : (volta?.data ?? form.data)
      const horaFinal = volta && "hora" in volta ? "" : form.hora
      // Data mudada à mão num recorrente: só este ou toda a recorrência
      const mudancaData = form.data !== item.data && dataFinal === form.data ? [{ item, data: form.data }] : []
      const escopoData = await perguntarEscopoDaData(mudancaData)
      if (!escopoData) return
      const marco = await marcoSeguro()
      const n = await atualizar.mutateAsync({
        item,
        escopo,
        campos: {
          ...(pagamentoFatura
            ? {}
            : {
                natureza: form.transferencia
                  ? form.natureza === "receita"
                    ? "transferencia_entrada"
                    : "transferencia_saida"
                  : form.natureza,
                categoria_id: form.transferencia ? null : form.categoria_id,
              }),
          etiquetas: form.etiquetas,
          descricao: form.descricao.trim(),
          apelido: form.apelido.trim() || null,
          valor: form.valor!,
          data: dataFinal,
          ...(temColunaHora() ? { hora: horaFinal || null } : {}),
          status: form.status,
          entidade: form.entidade,
          observacao: form.observacao.trim() || null,
        },
      })
      const outros = escopoData === "serie" ? await moverProximosDaSerie(mudancaData) : 0
      apagarRascunho(chaveRascunho)
      avisarComDesfazer(n + outros > 1 ? `${n + outros} lançamentos atualizados` : "Alterações salvas", marco)
      setBloqueado(true)
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <TelaDetalhe
        depois={
          <>
            <RecebimentoDoRegistro item={item} onAbrir={onFechar} />
            <OrcamentoDoGasto item={item} />
            <DividirRegistro item={item} />
            <EmprestimoRegistro item={item} />
            <LembretesDoRegistro item={item} url="/lancamentos" />
            <TrocaRegistro item={item} />
            <CartaoLocal item={item} />
          </>
        }
      aberto
      titulo={nomeDe(item)}
      subtitulo={`${pagamentoFatura ? "Pagamento de fatura" : form.transferencia ? (receita ? "Transferência recebida" : "Transferência enviada") : receita ? "Receita" : "Despesa"} · ${dataLonga(item.data)}`}
      fluxo={fluxo}
      icone={
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg",
            receita ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400",
          )}
        >
          {pagamentoFatura ? (
            <CreditCardIcon className="size-4" />
          ) : receita ? (
            <ArrowUpIcon className="size-4" />
          ) : (
            <ArrowDownIcon className="size-4" />
          )}
        </span>
      }
      bloqueado={bloqueado}
      onBloqueioChange={setBloqueado}
      sujo={sujo}
      onDescartar={() => {
        apagarRascunho(chaveRascunho)
        setForm(inicial)
        setEscopo("este")
      }}
      onSalvarRascunho={() => {
        gravarRascunho(chaveRascunho, form)
        setForm(inicial)
        setEscopo("este")
      }}
      onFechar={onFechar}
      acoesTopo={
        <>
        {item.conta_id && item.natureza !== "pagamento_fatura" && (
          <Button variant="outline" size="sm" title="Mover para outro banco" onClick={() => setMovendo(true)}>
            <ArrowLeftRightIcon /> Mover
          </Button>
        )}
        {item.natureza === "receita" && item.entidade === "empresa" && (
          <Button
            variant="outline"
            size="sm"
            title="Registrar a venda do Brick ligada a esta receita"
            onClick={() => {
              onFechar()
              abrirVendaDaTransacao(item)
            }}
          >
            <ShoppingBagIcon /> Venda
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onFechar()
            navigate(`/extrato?conta=${item.conta_id}&mes=${item.data.slice(0, 7)}-01&destaque=${item.id}`)
          }}
        >
          <ReceiptTextIcon /> Extrato
        </Button>
        </>
      }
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
      {!pagamentoFatura && (
        <CampoNatureza
          valor={form.natureza}
          onChange={(v) => setForm((f) => ({ ...f, natureza: v, categoria_id: v === f.natureza ? f.categoria_id : null }))}
        />
      )}
      <div className="grid gap-2">
        <Label htmlFor="detl-apelido">Nome personalizado</Label>
        <CampoTextoLongo
          id="detl-apelido"
          placeholder="Opcional: como quer ver na lista"
          value={form.apelido}
          onChange={(e) => set("apelido", e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="detl-descricao">{item.importacao_id ? "Nome no extrato (original)" : "Descrição (original)"}</Label>
        <CampoTextoLongo
          id="detl-descricao"
          value={form.descricao}
          // O nome que veio do banco fica guardado como está; para mudar o que aparece, use o nome personalizado
          readOnly={!!item.importacao_id}
          className={item.importacao_id ? "text-muted-foreground" : undefined}
          onChange={(e) => set("descricao", e.target.value)}
        />
        <p className="text-[11px] leading-snug text-muted-foreground">
          O nome personalizado é o que aparece nas listas. O nome original ({item.importacao_id ? "do extrato" : "a descrição"}) fica guardado e aparece pequeno embaixo.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="detl-valor">Valor</Label>
          <MoneyInput id="detl-valor" value={form.valor} onValueChange={(v) => set("valor", v)} />
        </div>
        {/* Data e hora lado a lado, cada um com espaço próprio (não passa da largura da tela) */}
        <div className="grid min-w-0 grid-cols-1 gap-3">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="detl-data">Data</Label>
            <Input id="detl-data" type="date" value={form.data} onChange={(e) => set("data", e.target.value)} className="w-full min-w-0" />
          </div>
          {temColunaHora() && (
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="detl-hora">Hora</Label>
              <CampoHora id="detl-hora" value={form.hora} onChange={(v) => set("hora", v)} className="w-full min-w-0" />
            </div>
          )}
        </div>
      </div>
      <div className="grid gap-2">
        <Label>Situação</Label>
        <CampoSituacao valor={form.status} onChange={(v) => set("status", v)} />
      </div>
      {!pagamentoFatura && (
        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <Label htmlFor="detl-transf" className="font-normal">
            Transferência entre minhas contas
            <span className="block text-xs text-muted-foreground">Não conta como receita nem despesa</span>
          </Label>
          <Switch id="detl-transf" checked={form.transferencia} onCheckedChange={(v) => set("transferencia", v)} />
        </div>
      )}
      {!pagamentoFatura && !form.transferencia && (
        <div className="grid gap-2">
          <Label>Categoria</Label>
          <CampoCategoria tipo={form.natureza} valor={form.categoria_id} onChange={(v) => set("categoria_id", v)} />
        </div>
      )}
      <div className="grid gap-2">
        <Label>De quem</Label>
        <CampoEntidade valor={form.entidade} onChange={(v) => set("entidade", v)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="detl-obs">Observação</Label>
        <Input id="detl-obs" placeholder="Opcional" value={form.observacao} onChange={(e) => set("observacao", e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label>Etiquetas</Label>
        <CampoEtiquetas valor={form.etiquetas} onChange={(v) => set("etiquetas", v)} />
      </div>
      <div className="grid gap-2">
        <Label>Logo</Label>
        <CampoLogo item={item} />
      </div>

      {item.recorrencia_id && !bloqueado && (
        <div className="grid gap-2 rounded-lg border p-3">
          <Label className="font-normal">Lançamento recorrente. Aplicar a alteração em:</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            value={escopo}
            onValueChange={(v) => v && setEscopo(v as Escopo)}
            className="w-full"
          >
            <ToggleGroupItem value="este" className="flex-1">
              Só neste
            </ToggleGroupItem>
            <ToggleGroupItem value="seguintes" className="flex-1">
              Neste e nos próximos
            </ToggleGroupItem>
          </ToggleGroup>
          {escopo === "seguintes" && (
            <p className="text-xs text-muted-foreground">
              Data e situação mudam só neste; o resto vale para os próximos meses.
            </p>
          )}
        </div>
      )}

      <Separator />
      <div className="grid gap-2">
        {item.recorrencia_id && (
          <InfoDetalhe rotulo="Recorrência">
            <span className="inline-flex items-center gap-1 text-violet-400">
              <RepeatIcon className="size-3.5" /> mensal
            </span>
          </InfoDetalhe>
        )}
        <InfoDetalhe rotulo="Registrado em">{dataLonga(item.criado_em.slice(0, 10))}</InfoDetalhe>
      </div>
      <HistoricoAlteracoes registroId={item.id} />
      <MoverContaDialog item={item} aberto={movendo} onFechar={() => setMovendo(false)} onMovido={onFechar} />
    </TelaDetalhe>
  )
}

/**
 * De onde saiu → para onde foi: a conta do registro e o outro lado (a conta da transferência,
 * o cartão da fatura paga ou o estabelecimento/pessoa).
 */
function useFluxo(item: Transacao, conta: Conta): { de: LadoFluxo; para: LadoFluxo } {
  const contas = useContas()
  const cartoes = useCartoes()
  const transferencia = ehTransferencia(item.natureza) && !!item.vinculo_id
  const pagamentoFatura = item.natureza === "pagamento_fatura" && !!item.fatura_paga_id
  const outro = useQuery({
    queryKey: ["lancamentos", "outro-lado", item.id, item.vinculo_id, item.fatura_paga_id],
    enabled: !!supabase && (transferencia || pagamentoFatura),
    queryFn: async () => {
      if (transferencia) {
        const { data } = await supabase!.from("transacoes").select("conta_id").eq("vinculo_id", item.vinculo_id!).neq("id", item.id).limit(1)
        return { contaId: (data?.[0]?.conta_id as string | null) ?? null, cartaoId: null }
      }
      const { data } = await supabase!.from("faturas").select("cartao_id").eq("id", item.fatura_paga_id!).maybeSingle()
      return { contaId: null, cartaoId: (data?.cartao_id as string | null) ?? null }
    },
  })
  const daConta: LadoFluxo = { nome: conta.nome, banco: conta.banco }
  let outroLado: LadoFluxo = {
    nome: nomeDe(item),
    icone: <LogoTransacao item={item} className="size-5 shrink-0 rounded-full" reserva={<span className="size-5 shrink-0 rounded-full bg-muted" />} />,
  }
  const outraConta = contas.data?.find((c) => c.id === outro.data?.contaId)
  const cartao = cartoes.data?.find((c) => c.id === outro.data?.cartaoId)
  if (outraConta) outroLado = { nome: outraConta.nome, banco: outraConta.banco }
  else if (cartao) outroLado = { nome: `Fatura ${cartao.nome}`, banco: cartao.banco }
  else if (item.natureza === "pagamento_fatura") outroLado = { nome: "Fatura do cartão", icone: <CreditCardIcon className="size-4 shrink-0 text-muted-foreground" /> }
  return ehEntrada(item.natureza) ? { de: outroLado, para: daConta } : { de: daConta, para: outroLado }
}
