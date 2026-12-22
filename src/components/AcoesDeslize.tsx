// Ações ao deslizar um registro nas listas (Extrato, Lançamentos, Faturas), conforme
// Configurações → Deslizar registros. Cada tela passa o que só ela sabe fazer (excluir com a
// confirmação dela, abrir para editar, confirmar previsto, mover de fatura); o resto é feito aqui,
// com janelas rápidas que já salvam (data, nome, valor, hora, categoria, banco) e Desfazer.
import { useMemo, useState, type ReactNode } from "react"
import {
  BanknoteIcon,
  BriefcaseIcon,
  CalendarClockIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  ClockIcon,
  GaugeIcon,
  LandmarkIcon,
  PencilIcon,
  TagsIcon,
  Trash2Icon,
  TypeIcon,
  UndoIcon,
} from "lucide-react"
import { toast } from "sonner"

import { CategoriaDialog, HoraDialog } from "@/components/AcoesRapidasRegistro"
import { AdiarDialog } from "@/components/AdiarDialog"
import { moverProximosDaSerie, perguntarEscopoDaData } from "@/lib/dataRecorrente"
import type { LadoDeslize, VisualAcaoDeslize } from "@/components/Deslizavel"
import { MoneyInput } from "@/components/MoneyInput"
import { MoverContaDialog } from "@/components/MoverConta"
import { entraNoOrcamento, ReclassificarDialog } from "@/components/OrcamentoDoGasto"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useAtualizarLancamento, type CamposLancamento } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { ACOES_DESLIZE, useConfigDeslize, type AcaoDeslize, type PaginaDeslize } from "@/lib/deslizar"
import { formatarMoeda } from "@/lib/format"
import { classeDaCategoria } from "@/lib/orcamento"
import { prepararTeclado } from "@/lib/rolagem"
import { supabase } from "@/lib/supabase"
import { ehTransferencia, nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const ICONE = "size-5"

/** Ícone e cor de cada ação (o rótulo muda com o registro: ex.: "Empresa" quando ele é pessoal) */
export function visualDaAcao(a: AcaoDeslize, t?: Transacao): VisualAcaoDeslize {
  const base = { id: a, rotulo: ACOES_DESLIZE[a].rotulo }
  switch (a) {
    case "editar":
      return { ...base, icone: <PencilIcon className={ICONE} />, classe: "bg-slate-600" }
    case "excluir":
      return { ...base, icone: <Trash2Icon className={ICONE} />, classe: "bg-rose-600" }
    case "data":
      return { ...base, icone: <CalendarIcon className={ICONE} />, classe: "bg-indigo-600" }
    case "hora":
      return { ...base, icone: <ClockIcon className={ICONE} />, classe: "bg-sky-600" }
    case "titulo":
      return { ...base, icone: <TypeIcon className={ICONE} />, classe: "bg-teal-600" }
    case "valor":
      return { ...base, icone: <BanknoteIcon className={ICONE} />, classe: "bg-emerald-600" }
    case "categoria":
      return { ...base, icone: <TagsIcon className={ICONE} />, classe: "bg-violet-600" }
    case "banco":
      return { ...base, icone: <LandmarkIcon className={ICONE} />, classe: "bg-cyan-700" }
    case "entidade":
      return { ...base, rotulo: t ? (t.entidade === "empresa" ? "Pessoal" : "Empresa") : base.rotulo, icone: <BriefcaseIcon className={ICONE} />, classe: "bg-amber-600" }
    case "nivel":
      return { ...base, rotulo: t ? "Nível" : base.rotulo, icone: <GaugeIcon className={ICONE} />, classe: "bg-pink-600" }
    case "situacao":
      return t?.status === "pendente"
        ? { ...base, rotulo: "Confirmar", icone: <CircleCheckIcon className={ICONE} />, classe: "bg-lime-600" }
        : { ...base, rotulo: t ? "Previsto" : base.rotulo, icone: t ? <UndoIcon className={ICONE} /> : <CircleCheckIcon className={ICONE} />, classe: t ? "bg-zinc-500" : "bg-lime-600" }
    case "adiar":
      return { ...base, icone: <CalendarClockIcon className={ICONE} />, classe: "bg-fuchsia-700" }
    case "fatura-anterior":
      return { ...base, icone: <ChevronLeftIcon className={ICONE} />, classe: "bg-orange-600" }
    case "fatura-seguinte":
      return { ...base, icone: <ChevronRightIcon className={ICONE} />, classe: "bg-orange-600" }
  }
}

type Opcoes = {
  onExcluir: (t: Transacao) => void
  onEditar: (t: Transacao) => void
  onSituacao?: (t: Transacao) => void
  onMoverFatura?: (t: Transacao, delta: -1 | 1) => void
}

/**
 * Deslizar numa tela: devolve as props da linha (ações de cada lado) e as janelas que precisam
 * ficar montadas na tela.
 */
export function useAcoesDeslize(pagina: PaginaDeslize, opcoes: Opcoes) {
  const cfg = useConfigDeslize()
  const lados = cfg.paginas[pagina]
  const [aberta, setAberta] = useState<{ acao: "hora" | "categoria" | "data" | "titulo" | "valor" | "banco" | "adiar" | "nivel"; t: Transacao } | null>(null)
  const atualizar = useAtualizarLancamento()
  const config = useConfiguracoes().data
  const despesas = useCategorias("despesa").data
  const cats = useMemo(() => new Map((despesas ?? []).map((c) => [c.id, c])), [despesas])

  // Data, valor e banco de transferência/pagamento de fatura mexem nos dois lados: abre o formulário
  const precisaFormulario = (t: Transacao, a: AcaoDeslize) => (a === "data" || a === "valor" || a === "banco") && (ehTransferencia(t.natureza) || t.natureza === "pagamento_fatura")

  function executar(t: Transacao, a: AcaoDeslize) {
    if (precisaFormulario(t, a)) {
      toast.info(t.natureza === "pagamento_fatura" ? "Pagamento de fatura: altere pelo formulário" : "Transferência: altere pelo formulário", { description: "Assim os dois lados ficam certos." })
      return opcoes.onEditar(t)
    }
    switch (a) {
      case "editar":
        return opcoes.onEditar(t)
      case "excluir":
        return opcoes.onExcluir(t)
      case "situacao":
        return opcoes.onSituacao?.(t)
      case "fatura-anterior":
      case "fatura-seguinte":
        return opcoes.onMoverFatura?.(t, a === "fatura-seguinte" ? 1 : -1)
      case "entidade": {
        const nova = t.entidade === "empresa" ? "pessoal" : "empresa"
        void (async () => {
          if (!supabase) return
          const marco = await marcoSeguro()
          const { error } = await supabase.from("transacoes").update({ entidade: nova }).eq("id", t.id)
          if (error) return toast.error("Não foi possível alterar", { description: error.message })
          await recarregarTudo()
          avisarComDesfazer(nova === "empresa" ? "Marcado como empresa" : "Marcado como pessoal", marco)
        })()
        return
      }
      case "nivel":
        if (!entraNoOrcamento(t) || classeDaCategoria(t.categoria_id, cats, config?.orcamento?.categorias).fora)
          return toast.info("Este registro não entra no orçamento", { description: "Nível e tipo valem para despesas pessoais." })
        return setAberta({ acao: a, t })
      case "adiar":
      case "hora":
      case "titulo":
      case "valor":
        // No iPhone o teclado só abre se o foco vier dentro do toque
        prepararTeclado()
        return setAberta({ acao: a, t })
      default:
        return setAberta({ acao: a, t })
    }
  }

  /** Salva campos simples com Desfazer (data, nome, valor) */
  async function salvar(t: Transacao, campos: CamposLancamento, mensagem: string) {
    // Data de um recorrente: só este ou toda a recorrência
    const mudanca = campos.data ? [{ item: t, data: campos.data }] : []
    const escopoData = await perguntarEscopoDaData(mudanca)
    if (!escopoData) return
    const marco = await marcoSeguro()
    await atualizar.mutateAsync({ item: t, campos, escopo: "este" })
    const outros = escopoData === "serie" ? await moverProximosDaSerie(mudanca) : 0
    await recarregarTudo()
    avisarComDesfazer(outros ? `${mensagem} (+${outros} da recorrência)` : mensagem, marco)
  }

  const fechar = () => setAberta(null)
  const t = aberta?.t
  const dialogos: ReactNode = (
    <>
      <AdiarDialog item={aberta?.acao === "adiar" && t ? t : null} onFechar={fechar} />
      {aberta?.acao === "hora" && t && <HoraDialog item={t} onFechar={fechar} />}
      {aberta?.acao === "categoria" && t && <CategoriaDialog item={t} onFechar={fechar} onReabrir={() => setAberta({ acao: "categoria", t })} />}
      {t && <MoverContaDialog item={t} aberto={aberta?.acao === "banco"} onFechar={fechar} />}
      <ReclassificarDialog item={aberta?.acao === "nivel" && t ? t : null} onFechar={fechar} />
      {aberta?.acao === "data" && t && <DataDialog item={t} onFechar={fechar} onSalvar={(data) => salvar(t, { data }, `Data: ${dataCurta(data)}`)} />}
      {aberta?.acao === "titulo" && t && <TituloDialog item={t} onFechar={fechar} onSalvar={(apelido) => salvar(t, { apelido }, apelido ? "Nome alterado" : "Voltou ao nome original")} />}
      {aberta?.acao === "valor" && t && <ValorDialog item={t} onFechar={fechar} onSalvar={(valor) => salvar(t, { valor }, `Valor: ${formatarMoeda(valor)}`)} />}
    </>
  )

  /** Props para <Deslizavel> de um registro */
  const propsDaLinha = (item: Transacao) => ({
    esquerda: lados.esquerda.map((a) => visualDaAcao(a, item)),
    direita: lados.direita.map((a) => visualDaAcao(a, item)),
    longo: cfg.longo,
    onAcao: (lado: LadoDeslize, i: number) => {
      const a = lados[lado][i]
      if (a) executar(item, a)
    },
  })

  return { propsDaLinha, dialogos }
}

// ---------------------------------------------------------------------------
// Janelas rápidas

function useSalvando(onSalvar: () => Promise<void>, onFechar: () => void) {
  const [salvando, setSalvando] = useState(false)
  const ir = () => {
    setSalvando(true)
    onSalvar()
      .then(onFechar)
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
      .finally(() => setSalvando(false))
  }
  return { salvando, ir }
}

function Cabecalho({ titulo, item }: { titulo: string; item: Transacao }) {
  return (
    <DialogHeader>
      <DialogTitle>{titulo}</DialogTitle>
      <DialogDescription className="truncate">
        {nomeDe(item)} · {formatarMoeda(item.valor)} · {dataCurta(item.data)}
      </DialogDescription>
    </DialogHeader>
  )
}

function DataDialog({ item, onFechar, onSalvar }: { item: Transacao; onFechar: () => void; onSalvar: (data: string) => Promise<void> }) {
  const [data, setData] = useState(item.data)
  const { salvando, ir } = useSalvando(() => onSalvar(data), onFechar)
  const hoje = hojeISO()
  const atalhos: [string, string][] = [
    ["Hoje", hoje],
    ["Ontem", somarDias(hoje, -1)],
    ["−1 dia", somarDias(data || item.data, -1)],
    ["+1 dia", somarDias(data || item.data, 1)],
  ]
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <Cabecalho titulo="Data" item={item} />
        <div className="grid gap-2">
          <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          <div className="flex flex-wrap gap-1">
            {atalhos.map(([r, v]) => (
              <button key={r} type="button" onClick={() => setData(v)} className={cn("rounded-lg border px-2.5 py-1 text-xs text-muted-foreground", data === v && "border-primary bg-primary/10 text-foreground")}>
                {r}
              </button>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={salvando || !data || data === item.data} onClick={ir}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TituloDialog({ item, onFechar, onSalvar }: { item: Transacao; onFechar: () => void; onSalvar: (apelido: string | null) => Promise<void> }) {
  const [texto, setTexto] = useState(item.apelido ?? "")
  const novo = texto.trim() || null
  const { salvando, ir } = useSalvando(() => onSalvar(novo), onFechar)
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <Cabecalho titulo="Nome personalizado" item={item} />
        <form
          className="grid gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (novo !== (item.apelido ?? null)) ir()
          }}
        >
          <Input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Como quer ver na lista" enterKeyHint="done" />
          <p className="text-[11px] break-words text-muted-foreground">Original: {item.descricao}. Vazio volta a mostrar o original.</p>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={salvando || novo === (item.apelido ?? null)} onClick={ir}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ValorDialog({ item, onFechar, onSalvar }: { item: Transacao; onFechar: () => void; onSalvar: (valor: number) => Promise<void> }) {
  const [valor, setValor] = useState<number | null>(item.valor)
  const { salvando, ir } = useSalvando(() => onSalvar(valor!), onFechar)
  const valido = valor != null && valor > 0 && valor !== item.valor
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <Cabecalho titulo="Valor" item={item} />
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (valido) ir()
          }}
        >
          <MoneyInput autoFocus value={valor} onValueChange={setValor} enterKeyHint="done" />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={salvando || !valido} onClick={ir}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
