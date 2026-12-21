import { useEffect, useMemo, useRef, useState } from "react"
import { moverProximosDaSerie, perguntarEscopoDaData } from "@/lib/dataRecorrente"
import { CheckCircle2Icon, ChevronLeftIcon, ChevronRightIcon, CreditCardIcon, Settings2Icon, TagIcon, UsersIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoEntidade, CampoEtiquetas } from "@/components/campos"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { MesNavegador } from "@/components/MesNavegador"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useAtualizarItemEGrupo, useCartoes, useCategorias } from "@/lib/api"
import { CLASSIFICACAO_PADRAO, useConfiguracoes, useSalvarConfiguracao, type CampoClassificacao, type ConfigClassificacao } from "@/lib/api-extrato"
import { useAtualizarLancamento, useContas } from "@/lib/api-lancamentos"
import { dataEfetiva, useTransacoesPeriodo } from "@/lib/api-movimentos"
import { dataLonga, dataMedia, ehDataValida, hojeISO, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Entidade, Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { areaDeRolagem, useTecladoAberto } from "@/lib/rolagem"
import { formatarHora } from "@/lib/hora"

import { ConfigClassificacaoDialog, ORDEM_CAMPOS } from "./ConfigClassificacao"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { DividirDialog, podeDividir, useDivisao } from "@/components/DividirRegistro"
import { BotaoOpcao, COR_NIVEL, COR_TIPO, entraNoOrcamento, EtiquetasOrc, OrcamentoDoGasto, useClasseDaCategoria } from "@/components/OrcamentoDoGasto"
import { NIVEIS, NIVEIS_GASTO, TIPOS, TIPOS_GASTO, type NivelGasto, type TipoGasto } from "@/lib/orcamento"
import { supabase } from "@/lib/supabase"
import { registrarCategoriaRecente } from "@/lib/categoriasRecentes"
import { BarraSelecao, MenuSelecao, useSelecao } from "@/components/selecao"
import { LinhaTransacao } from "@/components/transacoes"

type Form = {
  /** De qual registro é este formulário */
  id: string
  apelido: string
  categoria_id: string | null
  observacao: string
  entidade: Entidade
  etiquetas: string[]
  data: string
  valor: number | null
  /** Orçamento: null = o da categoria */
  orc_tipo: TipoGasto | null
  orc_nivel: NivelGasto | null
}

type ComOrc = Transacao & { orc_tipo?: TipoGasto | null; orc_nivel?: NivelGasto | null }

/** Nomes curtos para a barra "Classificar agora" */
const CURTO: Record<CampoClassificacao, string> = {
  nome: "Nome",
  categoria: "Categoria",
  nivel: "Nível",
  tipo: "Tipo",
  observacao: "Observação",
  entidade: "De quem",
  etiquetas: "Etiquetas",
  data: "Data",
  valor: "Valor",
}
const NOME_FILA: Record<ConfigClassificacao["fila"], string> = { sem_categoria: "Sem categoria", sem_nivel: "Sem nível", todas: "Todas" }

const formDe = (t: Transacao): Form => ({
  id: t.id,
  apelido: t.apelido ?? "",
  categoria_id: t.categoria_id,
  observacao: t.observacao ?? "",
  entidade: t.entidade,
  etiquetas: t.etiquetas,
  data: t.data,
  valor: t.valor,
  orc_tipo: (t as ComOrc).orc_tipo ?? null,
  orc_nivel: (t as ComOrc).orc_nivel ?? null,
})

/** Classificação rápida: uma despesa por vez, editar nome/categoria e seguir para a próxima. */
export function ClassificarPage() {
  const config = useConfiguracoes()
  const cfg = config.data?.classificacao ?? CLASSIFICACAO_PADRAO
  const [mes, setMes] = useState(primeiroDiaDoMes(hojeISO()))
  const fim = somarDias(somarMeses(mes, 1), -1)
  const transacoes = useTransacoesPeriodo(mes, fim)
  const cartoes = useCartoes()
  const contas = useContas()
  const atualizarItem = useAtualizarItemEGrupo()
  const atualizarLanc = useAtualizarLancamento()
  const [configAberta, setConfigAberta] = useState(false)
  const salvarConfig = useSalvarConfiguracao()
  // "Classificar agora": marcar na própria tela o que aparece (e qual fila); fica salvo
  function mudarConfig(c: ConfigClassificacao) {
    salvarConfig.mutate({ chave: "classificacao", valor: c }, { onError: (e) => toast.error("Não foi possível salvar", { description: e.message }) })
  }
  function alternarCampo(campo: CampoClassificacao) {
    const ligado = cfg.campos.includes(campo)
    if (ligado && cfg.campos.length === 1) return
    mudarConfig({ ...cfg, campos: ligado ? cfg.campos.filter((k) => k !== campo) : ORDEM_CAMPOS.filter((k) => k === campo || cfg.campos.includes(k)) })
  }

  // A fila é "congelada" ao carregar: classificar um item não o tira da lista (o índice não pula)
  const [fila, setFila] = useState<string[] | null>(null)
  const [indice, setIndice] = useState(0)
  const chaveFila = `${mes}|${cfg.fila}|${cfg.origem}`
  const ultimaChave = useRef("")
  useEffect(() => {
    if (!transacoes.data || ultimaChave.current === chaveFila) return
    ultimaChave.current = chaveFila
    const ids = transacoes.data
      // Despesas, receitas e estornos já acontecidos (o previsto ainda não entra), como no Extrato
      .filter((t) => (t.natureza === "despesa" || t.natureza === "receita" || t.natureza === "estorno") && t.status !== "pendente")
      .filter((t) => cfg.origem === "tudo" || (cfg.origem === "cartao" ? !!t.cartao_id : !!t.conta_id))
      .filter((t) => (cfg.fila === "sem_categoria" ? !t.categoria_id : cfg.fila === "sem_nivel" ? entraNoOrcamento(t) && !(t as ComOrc).orc_nivel : true))
      .sort((a, b) => dataEfetiva(a).localeCompare(dataEfetiva(b)))
      .map((t) => t.id)
    setFila(ids)
    setIndice(0)
  }, [transacoes.data, chaveFila, cfg.fila, cfg.origem])

  const porId = useMemo(() => new Map((transacoes.data ?? []).map((t) => [t.id, t])), [transacoes.data])
  const atual = fila && indice < fila.length ? porId.get(fila[indice]) : undefined
  const fimDaFila = !!fila && indice >= fila.length


  // Modo lista: marcar várias e mudar a categoria de uma vez
  const selecao = useSelecao()
  const itensFila = useMemo(() => (fila ?? []).map((id) => porId.get(id)).filter((t): t is Transacao => !!t), [fila, porId])

  const [formGuardado, setForm] = useState<Form | null>(null)
  const atualId = atual?.id
  // Logo ao trocar de registro, o guardado ainda é o do anterior: usa o do registro atual
  // (senão a escolha de categoria abria com a categoria do registro de antes)
  const form = formGuardado && formGuardado.id === atualId ? formGuardado : atual ? formDe(atual) : null
  useEffect(() => {
    // Carrega o formulário só quando muda de item (não sobrescreve o que está sendo digitado)
    const t = atualId ? porId.get(atualId) : undefined
    setForm(t ? formDe(t) : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atualId])

  const inicial = atual ? formDe(atual) : null
  const sujo = !!form && !!inicial && JSON.stringify(form) !== JSON.stringify(inicial)
  const salvando = atualizarItem.isPending || atualizarLanc.isPending
  const mostra = (c: (typeof cfg.campos)[number]) => cfg.campos.includes(c)
  const nomeRef = useRef<HTMLInputElement>(null)
  const registroRef = useRef<HTMLFormElement>(null)
  const tecladoAberto = useTecladoAberto()

  async function salvar(f: Form | null = form): Promise<boolean> {
    if (!atual || !f || !inicial || JSON.stringify(f) === JSON.stringify(inicial)) return true
    const form = f
    const valido = ehDataValida(form.data) && !!form.valor && form.valor > 0
    if (!valido) {
      toast.error("Confira a data e o valor")
      return false
    }
    const campos = {
      apelido: form.apelido.trim() || null,
      categoria_id: form.categoria_id,
      observacao: form.observacao.trim() || null,
      entidade: form.entidade,
      etiquetas: form.etiquetas,
      data: form.data,
      valor: form.valor!,
    }
    const mudouOrc = form.orc_tipo !== inicial.orc_tipo || form.orc_nivel !== inicial.orc_nivel
    const mudouResto = JSON.stringify({ ...form, orc_tipo: null, orc_nivel: null }) !== JSON.stringify({ ...inicial, orc_tipo: null, orc_nivel: null })
    try {
      if (mudouOrc && supabase) {
        // Tipo e nível só deste gasto (nas parcelas da mesma compra também)
        const orc = { orc_tipo: form.orc_tipo, orc_nivel: form.orc_nivel }
        const q = supabase.from("transacoes").update(orc)
        const { error } = await (atual.parcelamento_id ? q.eq("parcelamento_id", atual.parcelamento_id) : q.eq("id", atual.id))
        if (error) throw new Error(error.message)
        if (!mudouResto) await transacoes.refetch()
      }
      if (!mudouResto) return true
      if (atual.cartao_id) {
        // Parcelas da mesma compra recebem o mesmo nome/categoria
        await atualizarItem.mutateAsync({ item: atual, campos, aplicarNoGrupo: !!atual.parcelamento_id })
      } else {
        const { apelido, ...resto } = campos
        // Data de um recorrente: só este ou toda a recorrência
        const mudancaData = resto.data !== atual.data ? [{ item: atual, data: resto.data }] : []
        const escopoData = await perguntarEscopoDaData(mudancaData)
        if (!escopoData) return false
        await atualizarLanc.mutateAsync({ item: atual, escopo: "este", campos: resto })
        if (escopoData === "serie") await moverProximosDaSerie(mudancaData)
        if (apelido !== (atual.apelido ?? null)) await atualizarItem.mutateAsync({ item: atual, campos: { apelido }, aplicarNoGrupo: false })
      }
      // A categoria usada vai para o topo das "Mais usadas" do próximo registro
      if (campos.categoria_id !== atual.categoria_id) registrarCategoriaRecente(campos.categoria_id)
      return true
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
      return false
    }
  }

  async function ir(delta: number, f?: Form) {
    if (!(await salvar(f))) return
    setIndice((i) => Math.max(0, Math.min((fila?.length ?? 0), i + delta)))
    // O próximo registro aparece logo abaixo do cabeçalho: a barra "Classificar agora" fica acima,
    // fora da vista (rolando para cima ela volta). Opção em Configurar classificação.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (cfg.rolarAoTopo ?? true) rolarAteORegistro(registroRef.current)
        nomeRef.current?.focus({ preventScroll: true })
      }),
    )
  }

  const cartao = atual?.cartao_id ? cartoes.data?.find((c) => c.id === atual.cartao_id) : undefined
  const conta = atual?.conta_id ? contas.data?.find((c) => c.id === atual.conta_id) : undefined
  const total = fila?.length ?? 0

  return (
    <>
      <PageHeader
        titulo="Classificar" descricao={DESCRICOES.classificar}
        acoes={
          <MenuSelecao
            selecao={selecao}
            itens={[{ rotulo: "Configurar classificação", icone: <Settings2Icon />, onSelect: () => setConfigAberta(true) }]}
          />
        }
      >
        <MesNavegador
          mes={mes}
          onChange={async (m) => {
            if (await salvar()) setMes(m)
          }}
          solto
        />
        {total > 0 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(Math.min(indice, total) / total) * 100}%` }} />
            </div>
            <span className="tabular-nums">
              {Math.min(indice + 1, total)} de {total}
            </span>
          </div>
        )}
      </PageHeader>

      {/* Classificar agora: o que aparece em cada registro e qual fila (ex.: só o nível, de um em um) */}
      {!selecao.ativo && (
        <div className="mb-3 grid gap-2 rounded-xl border p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">Classificar agora:</span>
            {ORDEM_CAMPOS.map((c) => (
              <BotaoOpcao key={c} pequeno ativo={cfg.campos.includes(c)} onClick={() => alternarCampo(c)}>
                {CURTO[c]}
              </BotaoOpcao>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">Fila:</span>
            {(Object.keys(NOME_FILA) as ConfigClassificacao["fila"][]).map((f) => (
              <BotaoOpcao
                key={f}
                pequeno
                ativo={cfg.fila === f}
                onClick={async () => {
                  if (f !== cfg.fila && (await salvar())) mudarConfig({ ...cfg, fila: f })
                }}
              >
                {NOME_FILA[f]}
              </BotaoOpcao>
            ))}
          </div>
          {soOrcamento(cfg.campos) && <p className="text-[11px] text-muted-foreground">Toque no {cfg.campos[0] === "nivel" ? "nível" : "tipo"} e já vai para o próximo.</p>}
        </div>
      )}

      {selecao.ativo ? (
        <Card className="py-1">
          <CardContent className="px-2">
            <p className="px-2 py-2 text-xs text-muted-foreground">Toque para marcar. Depois escolha a categoria na barra de baixo.</p>
            <ul className="grid">
              {itensFila.map((t) => (
                <LinhaTransacao
                  key={t.id}
                  item={t}
                  mostrarData
                  onAbrir={(x) => selecao.alternar(x.id)}
                  marcado={selecao.ids.has(t.id)}
                />
              ))}
            </ul>
            <div className="h-36" />
          </CardContent>
          <BarraSelecao selecao={selecao} itens={itensFila} todosIds={itensFila.map((t) => t.id)} />
        </Card>
      ) : transacoes.isLoading || !fila ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : total === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
            <CheckCircle2Icon className="size-8 text-emerald-400" />
            {cfg.fila === "sem_categoria" ? "Nenhuma despesa sem categoria neste mês." : cfg.fila === "sem_nivel" ? "Nenhum gasto pessoal sem nível neste mês." : "Nenhuma despesa neste mês."}
          </CardContent>
        </Card>
      ) : fimDaFila ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <CheckCircle2Icon className="size-10 text-emerald-400" />
            <p className="font-medium">Fim da fila! {total} despesa{total > 1 ? "s" : ""} revisada{total > 1 ? "s" : ""}.</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIndice(total - 1)}>
                <ChevronLeftIcon /> Voltar à última
              </Button>
              <Button
                onClick={() => {
                  ultimaChave.current = ""
                  setFila(null)
                  void transacoes.refetch()
                }}
              >
                Recomeçar a fila
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : atual && form ? (
        <form
          ref={registroRef}
          onSubmit={(e) => {
            e.preventDefault()
            void ir(cfg.avancarAoSalvar ? 1 : 0)
          }}
          // Enter num campo vai para o próximo campo; no último, salva (como antes)
          onKeyDown={(e) => {
            const alvo = e.target as HTMLElement
            if (e.key !== "Enter" || !(alvo instanceof HTMLInputElement) || alvo.type === "checkbox") return
            const campos = [...e.currentTarget.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([type=checkbox]):not([disabled])")].filter(
              (i) => i.offsetParent !== null,
            )
            const k = campos.indexOf(alvo)
            if (k >= 0 && k < campos.length - 1) {
              e.preventDefault()
              campos[k + 1].focus()
            }
          }}
          // Altura mínima: sobra rolagem para o registro subir até o cabeçalho mesmo com poucos campos
          className="grid min-h-[calc(100dvh-9rem)] content-start gap-4"
        >
          <Card className="gap-0 py-0">
            {/* Cabeçalho na cor do tipo: verde = entrada (receita/estorno), vermelho = despesa */}
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-t-xl border-b px-4 py-3",
                atual.natureza === "despesa" ? "border-rose-500/30 bg-rose-500/12" : "border-emerald-500/30 bg-emerald-500/12",
              )}
            >
              <BancoLogo banco={cartao?.banco ?? conta?.banco} de={cartao?.id ?? conta?.id} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={atual.descricao}>
                  {atual.descricao}
                </p>
                <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                  {cartao && <CreditCardIcon className="size-3" />}
                  {cartao?.nome ?? conta?.nome} · {atual.hora ? dataMedia(dataEfetiva(atual)) : dataLonga(dataEfetiva(atual))}
                  {atual.hora && <span className="tabular-nums"> · {formatarHora(atual.hora)}</span>}
                  {atual.parcela_numero ? ` · ${atual.parcela_numero}/${atual.parcela_total}` : ""}
                </p>
              </div>
              <span className={cn("text-lg font-semibold tabular-nums", atual.natureza !== "despesa" ? "text-emerald-400" : "text-rose-400")}>
                {atual.natureza !== "despesa" ? "+ " : "− "}
                {formatarMoeda(atual.valor)}
              </span>
              {/* Linha inteira embaixo: categoria e subcategoria (ou que não tem) */}
              <CategoriaNoCabecalho tipo={atual.natureza === "receita" ? "receita" : "despesa"} id={form.categoria_id} salva={atual.categoria_id} />
              {entraNoOrcamento(atual) && <OrcNoCabecalho form={form} />}
            </div>

            <CardContent className="grid gap-4 px-4 py-4">
              {mostra("entidade") && (
                <div className="grid gap-2">
                  <Label>De quem</Label>
                  <CampoEntidade valor={form.entidade} onChange={(v) => setForm({ ...form, entidade: v })} />
                </div>
              )}

              {mostra("nome") && (
                <div className="grid gap-2">
                  <Label htmlFor="cl-nome">Nome</Label>
                  <Input
                    id="cl-nome"
                    ref={nomeRef}
                    autoComplete="off"
                    placeholder={atual.descricao}
                    value={form.apelido}
                    onChange={(e) => setForm({ ...form, apelido: e.target.value })}
                  />
                  {/* Nome original inteiro (o do campo corta quando é grande) */}
                  <p className="text-[11px] leading-snug break-words text-muted-foreground">{atual.descricao}</p>
                </div>
              )}

              {/* Nível e tipo primeiro (são curtos); a lista de categorias, que é longa, vem depois */}
              {(mostra("nivel") || mostra("tipo")) && (
                <CamposOrcamento
                  item={{ ...atual, entidade: form.entidade, etiquetas: form.etiquetas }}
                  form={form}
                  nivel={mostra("nivel")}
                  tipo={mostra("tipo")}
                  onChange={(novo) => {
                    setForm(novo)
                    if (soOrcamento(cfg.campos)) void ir(1, novo)
                  }}
                />
              )}

              {mostra("categoria") && (
                <div className="grid gap-2">
                  <Label>Categoria</Label>
                  <ChipsCategoria key={atual.id} tipo={atual.natureza === "receita" ? "receita" : "despesa"} valor={form.categoria_id} onChange={(v) => setForm({ ...form, categoria_id: v })} />
                </div>
              )}

              {/* Conta dividida (ex.: restaurante): nos gastos fica só a minha parte */}
              <DividirNaClassificacao key={`dividir-${atual.id}`} item={atual} />
              {!mostra("nivel") && !mostra("tipo") && <OrcamentoDoGasto key={`orc-${atual.id}`} item={{ ...atual, categoria_id: form.categoria_id }} compacto />}

              {mostra("observacao") && (
                <div className="grid gap-2">
                  <Label htmlFor="cl-obs">Observação</Label>
                  <Input
                    id="cl-obs"
                    autoComplete="off"
                    placeholder="Opcional"
                    value={form.observacao}
                    onChange={(e) => setForm({ ...form, observacao: e.target.value })}
                  />
                </div>
              )}

              {mostra("etiquetas") && (
                <div className="grid gap-2">
                  <Label>Etiquetas</Label>
                  <CampoEtiquetas valor={form.etiquetas} onChange={(v) => setForm({ ...form, etiquetas: v })} />
                </div>
              )}

              {(mostra("data") || mostra("valor")) && (
                <div className="grid grid-cols-2 gap-3">
                  {mostra("data") && (
                    <div className="grid gap-2">
                      <Label htmlFor="cl-data">Data</Label>
                      <Input id="cl-data" type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} />
                    </div>
                  )}
                  {mostra("valor") && (
                    <div className="grid gap-2">
                      <Label htmlFor="cl-valor">Valor</Label>
                      <MoneyInput id="cl-valor" value={form.valor} onValueChange={(v) => setForm({ ...form, valor: v })} />
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Navegação: as setas salvam o que mudou antes de trocar */}
          <div
            className={cn(
              "sticky bottom-2 z-20 grid grid-cols-[auto_1fr_auto] gap-2 rounded-2xl border bg-card/90 p-2 shadow-lg backdrop-blur md:bottom-4",
              // Teclado aberto: some para sobrar tela (volta quando o teclado fecha)
              tecladoAberto && "hidden",
            )}
          >
            <Button type="button" variant="outline" size="lg" aria-label="Anterior" disabled={indice === 0 || salvando} onClick={() => void ir(-1)}>
              <ChevronLeftIcon />
            </Button>
            <Button type="submit" size="lg" disabled={salvando}>
              {salvando ? "Salvando..." : sujo ? (cfg.avancarAoSalvar ? "Salvar e próxima" : "Salvar") : "Próxima"}
            </Button>
            <Button type="button" variant="outline" size="lg" aria-label="Próxima" disabled={salvando} onClick={() => void ir(1)}>
              <ChevronRightIcon />
            </Button>
          </div>
          {sujo && <p className="-mt-2 text-center text-xs text-amber-400">Alterações não salvas: as setas salvam antes de trocar.</p>}
        </form>
      ) : (
        <Skeleton className="h-80 rounded-xl" />
      )}

      <ConfigClassificacaoDialog aberto={configAberta} onFechar={() => setConfigAberta(false)} />
    </>
  )
}

/** Tipo e nível do registro em etiquetas coloridas, no cabeçalho do card (o que está no formulário) */
function OrcNoCabecalho({ form }: { form: Form }) {
  const daCategoria = useClasseDaCategoria(form.categoria_id)
  if (daCategoria.fora) return null
  return (
    <p className="basis-full">
      <EtiquetasOrc tipo={form.orc_tipo ?? daCategoria.tipo} nivel={form.orc_nivel ?? daCategoria.nivel} daCategoria={!form.orc_tipo && !form.orc_nivel} />
    </p>
  )
}

/** Categoria e subcategoria do registro (ou que não tem), no cabeçalho do card */
function CategoriaNoCabecalho({ tipo, id, salva }: { tipo: "receita" | "despesa"; id: string | null; salva: string | null }) {
  const categorias = useCategorias(tipo)
  const cat = id ? categorias.data?.find((c) => c.id === id) : undefined
  const mae = cat?.categoria_pai_id ? categorias.data?.find((c) => c.id === cat.categoria_pai_id) : undefined
  const [categoria, sub] = cat ? (mae ? [mae.nome, cat.nome] : [cat.nome, null]) : [null, null]
  return (
    <p className="flex min-w-0 basis-full items-center gap-1 text-xs">
      <TagIcon className="size-3 shrink-0 text-muted-foreground" />
      <span className="min-w-0">
        {categoria ? <span className="text-foreground">{categoria}</span> : <span className="text-amber-300">Sem categoria</span>}
        <span className="text-muted-foreground"> › </span>
        {sub ? <span className="text-foreground">{sub}</span> : <span className="text-muted-foreground">sem subcategoria</span>}
        {id !== salva && <span className="text-amber-300"> (não salvo)</span>}
      </span>
    </p>
  )
}

/** Rola a tela até o registro ficar logo abaixo do cabeçalho fixo da página */
function rolarAteORegistro(el: HTMLElement | null) {
  const area = areaDeRolagem()
  if (!area || !el) return
  const cabecalho = area.querySelector<HTMLElement>("header.sticky")
  const alto = cabecalho ? cabecalho.getBoundingClientRect().bottom - area.getBoundingClientRect().top : 0
  const destino = area.scrollTop + el.getBoundingClientRect().top - area.getBoundingClientRect().top - alto - 8
  area.scrollTo({ top: Math.max(0, destino), behavior: "smooth" })
}

/** Só o nível (ou só o tipo) marcado: tocar já salva e passa para o próximo */
const soOrcamento = (campos: CampoClassificacao[]) => campos.length === 1 && (campos[0] === "nivel" || campos[0] === "tipo")

/** Tipo e nível do gasto no orçamento ("Da categoria" = não escolher) */
function CamposOrcamento({ item, form, nivel, tipo, onChange }: { item: Transacao; form: Form; nivel: boolean; tipo: boolean; onChange: (f: Form) => void }) {
  const daCategoria = useClasseDaCategoria(form.categoria_id)
  if (!entraNoOrcamento(item)) {
    return <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">Não entra no orçamento pessoal (receita, empresa ou troca): sem nível.</p>
  }
  if (daCategoria.fora) {
    return <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">A categoria deste registro está fora do orçamento.</p>
  }
  return (
    <>
      {nivel && (
        <div className="grid gap-2">
          <Label>Nível</Label>
          <div className="flex flex-wrap gap-1.5">
            {NIVEIS_GASTO.map((n) => (
              <BotaoOpcao key={n} ativo={form.orc_nivel === n} onClick={() => onChange({ ...form, orc_nivel: n })} cor={COR_NIVEL[n].chip}>
                {n} · {NIVEIS[n].nome}
              </BotaoOpcao>
            ))}
            <BotaoOpcao ativo={form.orc_nivel === null} onClick={() => onChange({ ...form, orc_nivel: null })} cor={COR_NIVEL[daCategoria.nivel].chip}>
              Da categoria ({daCategoria.nivel})
            </BotaoOpcao>
          </div>
          <p className="text-[11px] text-muted-foreground">{NIVEIS[form.orc_nivel ?? daCategoria.nivel].desc}</p>
        </div>
      )}
      {tipo && (
        <div className="grid gap-2">
          <Label>Tipo</Label>
          <div className="flex flex-wrap gap-1.5">
            {TIPOS_GASTO.map((tp) => (
              <BotaoOpcao key={tp} ativo={form.orc_tipo === tp} onClick={() => onChange({ ...form, orc_tipo: tp })} cor={COR_TIPO[tp]}>
                {TIPOS[tp].nome}
              </BotaoOpcao>
            ))}
            <BotaoOpcao ativo={form.orc_tipo === null} onClick={() => onChange({ ...form, orc_tipo: null })} cor={COR_TIPO[daCategoria.tipo]}>
              Da categoria ({TIPOS[daCategoria.tipo].nome})
            </BotaoOpcao>
          </div>
          <p className="text-[11px] text-muted-foreground">{TIPOS[form.orc_tipo ?? daCategoria.tipo].desc}</p>
        </div>
      )}
    </>
  )
}

/** Dividir com outras pessoas, sem sair da classificação (salva na hora, à parte do formulário) */
function DividirNaClassificacao({ item }: { item: Transacao }) {
  const { partes, minha } = useDivisao(item)
  const [aberto, setAberto] = useState(false)
  if (!podeDividir(item) && !partes.length) return null
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs">
      <UsersIcon className="size-4 shrink-0 text-sky-300" />
      <span className="min-w-0 flex-1 text-muted-foreground">
        {partes.length ? (
          <>
            Dividida com {partes.map((p) => p.devedor).join(", ")}. Sua parte: <strong className="text-foreground tabular-nums">{formatarMoeda(minha)}</strong>
          </>
        ) : (
          "Outras pessoas vão te pagar parte disto?"
        )}
      </span>
      <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => setAberto(true)}>
        {partes.length ? "Editar" : "Dividir"}
      </Button>
      <DividirDialog item={item} aberto={aberto} onFechar={() => setAberto(false)} />
    </div>
  )
}
