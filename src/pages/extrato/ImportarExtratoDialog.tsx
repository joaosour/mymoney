import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  AlertTriangleIcon,
  ArrowLeftRightIcon,
  CheckCircle2Icon,
  CheckCheckIcon,
  ChevronDownIcon,
  CopyCheckIcon,
  CreditCardIcon,
  FileTextIcon,
  HistoryIcon,
  ImageIcon,
  MinusCircleIcon,
  RepeatIcon,
  TagIcon,
  UploadIcon,
  SparklesIcon,
} from "lucide-react"
import { toast } from "sonner"

import { BancoLogo, useNomeBanco } from "@/components/BancoLogo"
import { BotaoConfigArea } from "@/components/BotaoConfigArea"
import { CampoBanco, CampoCategoriaDaLinha, CampoEntidade, CampoEtiquetas } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { SeletorDoDia } from "@/components/SeletorDoDia"
import { Badge } from "@/components/ui/badge"
import { oferecerBaixa } from "@/components/JaLancado"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { useCategorias } from "@/lib/api"
import {
  buscarExistentesDaConta,
  importacoesAnteriores,
  somaConfirmadaDaConta,
  useConfiguracoes,
  useCriarConta,
  useImportarExtrato,
  useSalvarConfiguracao,
} from "@/lib/api-extrato"
import { dataCurta, ehDataValida } from "@/lib/datas"
import {
  analisarExtrato,
  FORMATOS_EXTRATO,
  lerArquivoExtrato,
  type AnaliseExtrato,
  type LeituraExtrato,
  type MovimentoImportado,
  type TipoMovimento,
} from "@/lib/extrato"
import { juntarLeituras } from "@/lib/extrato/juntar"
import { ehImagem } from "@/lib/extrato/lerImagem"
import { ColarPrint, PainelPrints } from "./ColarPrint"
import { DivergenciaExtrato } from "./DivergenciaExtrato"
import { formatarMoeda } from "@/lib/format"
import { lerConfigImportar, useConfigImportar } from "@/lib/importarConfig"
import { limpar } from "@/components/SugestoesDescricao"
import { idDaCategoria } from "@/lib/categorias"
import { useCategoriasDaImportacao } from "@/lib/categoriasDaImportacao"
import { avisarLancado } from "@/lib/lancados"
import type { Cartao, Categoria, Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { usePrints } from "./usePrints"

const fmtData = (iso: string) => iso.split("-").reverse().join("/")

export function ImportarExtratoDialog({
  open,
  onOpenChange,
  contas,
  cartoes,
  onImportado,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  contas: Conta[]
  cartoes: Cartao[]
  onImportado: (conta: Conta, mes: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        {open && <Importador contas={contas} cartoes={cartoes} onClose={() => onOpenChange(false)} onImportado={onImportado} />}
      </DialogContent>
    </Dialog>
  )
}

/** Sem "Débito ·", "Pix enviado ·": é assim que o histórico guarda, e só assim a descrição sai igual */
const semPrefixo = (m: MovimentoImportado) => limpar({ descricao: m.titulo, apelido: null }).trim()
/** Só receita e despesa têm categoria */
const doMovimento = (m: MovimentoImportado) => (m.tipo === "receita" || m.tipo === "despesa" ? { tipo: m.tipo, descricao: semPrefixo(m) } : null)

type Revisao = {
  conta: Conta
  analise: AnaliseExtrato
  movimentos: MovimentoImportado[]
  anteriores: string[]
  usarSaldoSugerido: boolean
}

function Importador({
  contas,
  cartoes,
  onClose,
  onImportado,
}: {
  contas: Conta[]
  cartoes: Cartao[]
  onClose: () => void
  onImportado: (conta: Conta, mes: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const config = useConfiguracoes()
  const salvarConfig = useSalvarConfiguracao()
  const importar = useImportarExtrato()
  const despesas = useCategorias("despesa")
  const receitas = useCategorias("receita")
  const [lendo, setLendo] = useState(false)
  const [leitura, setLeitura] = useState<LeituraExtrato | null>(null)
  const [criandoConta, setCriandoConta] = useState(false)
  const [revisao, setRevisao] = useState<Revisao | null>(null)

  const dataInicio = config.data?.dataInicio ?? "2026-10-01"
  const comCategorias = useCategoriasDaImportacao()
  const prints = usePrints({ contas, cartoes, titular: config.data?.titular ?? null, dataInicio })

  async function preparar(l: LeituraExtrato, conta: Conta, todasContas: Conta[]) {
    const periodo = l.meta.periodo ?? { inicio: l.movimentos[0].data, fim: l.movimentos[l.movimentos.length - 1].data }
    const [existentes, anteriores] = await Promise.all([
      buscarExistentesDaConta(conta.id, periodo.inicio, periodo.fim),
      importacoesAnteriores(conta.id, l.meta.arquivo),
    ])
    const analise = analisarExtrato(l, {
      conta,
      contas: todasContas,
      cartoes,
      titular: config.data?.titular ?? null,
      dataInicio,
      existentes,
      desmarcarParecidos: lerConfigImportar().desmarcarParecidos,
      diasZeroAZero: lerConfigImportar().zeroAZero ? lerConfigImportar().diasZeroAZero : null,
    })
    const sugerirSaldo =
      analise.saldoInicioPeriodo != null && periodo.inicio >= dataInicio && conta.data_saldo_inicial > periodo.inicio
    setRevisao({ conta, analise, movimentos: analise.movimentos, anteriores, usarSaldoSugerido: sugerirSaldo })
    setCriandoConta(false)
  }

  /** Um ou mais arquivos do mesmo banco (ex.: novembro e dezembro): viram uma leitura só */
  async function carregar(arquivos: File[]) {
    if (!arquivos.length) return
    const imagens = arquivos.filter(ehImagem)
    if (imagens.length) {
      if (imagens.length < arquivos.length) toast.error("Prints e arquivos não se misturam", { description: "Li só os prints. Importe o arquivo separado." })
      return prints.adicionar(imagens)
    }
    setLendo(true)
    try {
      const l = juntarLeituras(await Promise.all(arquivos.map((a) => lerArquivoExtrato(a))))
      if (l.movimentos.length === 0) {
        toast.error("Nenhum movimento encontrado no arquivo")
        return
      }
      const conta = contas.find((c) => c.banco === l.meta.banco)
      if (conta) {
        // Só avança se a revisão ficar pronta (se falhar, continua na escolha do arquivo)
        await preparar(l, conta, contas)
        setLeitura(l)
      } else {
        setLeitura(l)
        setCriandoConta(true)
      }
    } catch (e) {
      toast.error("Não foi possível ler o arquivo", { description: (e as Error).message })
    } finally {
      setLendo(false)
    }
  }

  const categoriasPorTipo = { receita: receitas.data ?? [], despesa: despesas.data ?? [] }

  if (!leitura && prints.leitura && prints.conta) {
    const { conta } = prints
    const analise = prints.analise && { ...prints.analise, movimentos: comCategorias(prints.analise.movimentos, doMovimento) }
    if (!analise)
      return (
        <>
          <DialogHeader className="p-6 pb-2">
            <DialogTitle>Prints do extrato</DialogTitle>
            <DialogDescription>{prints.erro ? `Não consegui conferir com a conta: ${prints.erro.message}` : "Conferindo com o que já está na conta..."}</DialogDescription>
          </DialogHeader>
          <div className="p-6 pt-2">
            <PainelPrints p={prints} contas={contas} />
          </div>
        </>
      )
    return (
      <RevisaoExtrato
        leitura={prints.leitura}
        revisao={{ conta, analise, movimentos: analise.movimentos, anteriores: [], usarSaldoSugerido: false }}
        setRevisao={(r) => prints.editar(analise.movimentos, r.movimentos)}
        cartoes={cartoes}
        categorias={categoriasPorTipo}
        painel={<PainelPrints p={prints} contas={contas} />}
        esperar={prints.lendo > 0 || prints.conferindo}
        salvando={importar.isPending}
        onVoltar={() => prints.descartar()}
        onImportar={async () => {
          const incluidos = analise.movimentos.filter((m) => m.incluir)
          if (incluidos.some((m) => !m.valor)) return void toast.error("Tem linha marcada sem valor", { description: "Preencha o valor ou desmarque." })
          try {
            const r = await importar.mutateAsync({ conta, cartoes, meta: prints.leitura!.meta, movimentos: incluidos, categorias: categoriasPorTipo, novoSaldoInicial: null })
            avisarDosPrints(conta, incluidos)
            prints.descartar(false)
            toast.success(`${r.inseridos} movimentos importados`, { description: r.conciliados ? `${r.conciliados} previsto(s) confirmado(s)` : undefined })
            onImportado(conta, incluidos[0].data.slice(0, 7) + "-01")
            onClose()
            void oferecerBaixa(r.ids)
          } catch (e) {
            toast.error("A importação falhou", { description: (e as Error).message })
          }
        }}
      />
    )
  }

  if (!leitura) {
    return (
      <>
        <DialogHeader className="p-6 pb-2">
          <DialogTitle>Importar extrato</DialogTitle>
          <DialogDescription>
            {FORMATOS_EXTRATO}, ou prints da tela do banco e das notificações dele. No arquivo, a conta é reconhecida pelo arquivo. Movimentos antes de {fmtData(dataInicio)} ficam de fora.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto p-6 pt-2">
          {contas.length > 0 && (
            <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <ImageIcon className="size-4 text-muted-foreground" /> Por print da tela do banco
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Lê a data, a hora, a descrição e o valor, do extrato ou de uma notificação do banco. Dá para colar vários, um depois do outro. A imagem é lida pela IA do assistente e não fica guardada.
                </p>
              </div>
              <ColarPrint lendo={prints.lendo} onImagens={(f) => void prints.adicionar(f)} />
            </section>
          )}
          <h3 className="-mb-3 flex items-center gap-2 text-sm font-semibold">
            <FileTextIcon className="size-4 text-muted-foreground" /> Por arquivo
          </h3>
          <button
            type="button"
            disabled={lendo}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void carregar([...e.dataTransfer.files])
            }}
            className="flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors hover:border-primary/50 hover:bg-muted/30"
          >
            <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
              <UploadIcon className="size-5" />
            </div>
            <div>
              <p className="font-medium">{lendo ? "Lendo..." : "Escolher extrato (.ofx, .csv ou .pdf)"}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                ou arraste para cá · dá para escolher mais de um do mesmo banco (ex.: novembro e dezembro): viram uma lista só, para achar diferenças
              </p>
            </div>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".ofx,.qfx,.csv,.pdf,text/csv,application/pdf,application/x-ofx"
            className="hidden"
            multiple
            onChange={(e) => {
              void carregar([...(e.target.files ?? [])])
              e.target.value = ""
            }}
          />
        </div>
      </>
    )
  }

  if (criandoConta || !revisao) {
    return (
      <NovaContaDoExtrato
        leitura={leitura}
        dataInicio={dataInicio}
        contas={contas}
        onVoltar={() => {
          setLeitura(null)
          setCriandoConta(false)
        }}
        onCriada={(c) => void preparar(leitura, c, [...contas, c])}
      />
    )
  }

  const movimentos = comCategorias(revisao.movimentos, doMovimento)
  return (
    <RevisaoExtrato
      leitura={leitura}
      revisao={{ ...revisao, movimentos }}
      setRevisao={setRevisao}
      cartoes={cartoes}
      categorias={categoriasPorTipo}
      salvando={importar.isPending}
      onVoltar={() => {
        setLeitura(null)
        setRevisao(null)
      }}
      onImportar={async () => {
        const incluidos = movimentos.filter((m) => m.incluir)
        try {
          const r = await importar.mutateAsync({
            conta: revisao.conta,
            cartoes,
            meta: leitura.meta,
            movimentos: incluidos,
            categorias: categoriasPorTipo,
            novoSaldoInicial:
              revisao.usarSaldoSugerido && revisao.analise.saldoInicioPeriodo != null && leitura.meta.periodo
                ? { valor: revisao.analise.saldoInicioPeriodo, data: leitura.meta.periodo.inicio }
                : null,
          })
          // Guarda o nome do titular para reconhecer transferências também em CSV (que não traz o nome)
          if (!config.data?.titular && leitura.meta.titular) {
            salvarConfig.mutate({ chave: "titular", valor: leitura.meta.titular })
          }
          toast.success(`${r.inseridos} movimentos importados`, {
            description: r.conciliados ? `${r.conciliados} previsto(s) confirmado(s)` : undefined,
          })
          onImportado(revisao.conta, (leitura.meta.periodo?.inicio ?? incluidos[0].data).slice(0, 7) + "-01")
          onClose()
          void oferecerBaixa(r.ids)
        } catch (e) {
          toast.error("A importação falhou", { description: (e as Error).message })
        }
      }}
    />
  )
}

// ---------------- Nova conta ----------------

function NovaContaDoExtrato({
  leitura,
  dataInicio,
  contas,
  onVoltar,
  onCriada,
}: {
  leitura: LeituraExtrato
  dataInicio: string
  /** Contas que já existem: o arquivo pode ser de uma delas (ex.: OFX sem o banco reconhecido) */
  contas: Conta[]
  onVoltar: () => void
  onCriada: (c: Conta) => void
}) {
  const criar = useCriarConta()
  const { meta } = leitura
  const nomeBanco = useNomeBanco(meta.banco)
  const primeiro = leitura.movimentos.find((m) => m.saldoApos != null)
  const saldoSugerido = meta.saldoInicial ?? (primeiro ? Math.round((primeiro.saldoApos! - primeiro.valor) * 100) / 100 : null)
  const dataSugerida = meta.periodo && meta.periodo.inicio >= dataInicio ? meta.periodo.inicio : dataInicio
  const [nome, setNome] = useState(nomeBanco)
  const [banco, setBanco] = useState(meta.banco)
  const [entidade, setEntidade] = useState<"pessoal" | "empresa">(meta.banco === "mercadopago" ? "empresa" : "pessoal")
  const [saldo, setSaldo] = useState<number | null>(saldoSugerido != null ? Math.abs(saldoSugerido) : 0)
  const [data, setData] = useState(dataSugerida)

  async function enviar() {
    try {
      const c = await criar.mutateAsync({
        nome: nome.trim(),
        banco,
        entidade_padrao: entidade,
        saldo_inicial: (saldo ?? 0) * (saldoSugerido != null && saldoSugerido < 0 ? -1 : 1),
        data_saldo_inicial: data,
      })
      toast.success("Conta cadastrada")
      onCriada({ ...c, saldo_inicial: Number(c.saldo_inicial), entidade_padrao: entidade })
    } catch (e) {
      toast.error("Não foi possível cadastrar a conta", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader className="border-b p-5 pb-4">
        <DialogTitle className="flex items-center gap-2">
          <BancoLogo banco={meta.banco} tamanho="sm" /> Nova conta: {nomeBanco}
        </DialogTitle>
        <DialogDescription>
          {meta.arquivo} · {leitura.movimentos.length} movimentos. Ainda não há uma conta {nomeBanco} no app.
        </DialogDescription>
      </DialogHeader>
      <div className="grid flex-1 auto-rows-max gap-4 overflow-y-auto p-5">
        {contas.length > 0 && (
          <div className="grid gap-2 rounded-xl border p-3">
            <Label>Este arquivo é de uma conta que já existe?</Label>
            <div className="flex flex-wrap gap-1.5">
              {contas.map((c) => (
                <Button key={c.id} type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => onCriada(c)}>
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-4" /> {c.nome}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Toque na conta para importar nela. Ou cadastre uma conta nova abaixo.</p>
          </div>
        )}
        <div className="grid grid-cols-[1fr_10rem] gap-3">
          <div className="grid gap-2">
            <Label htmlFor="nc-nome">Nome da conta</Label>
            <Input id="nc-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label>Banco</Label>
            <CampoBanco valor={banco} onChange={setBanco} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label>Uso principal</Label>
          <CampoEntidade valor={entidade} onChange={setEntidade} />
          <p className="text-xs text-muted-foreground">Os movimentos importados entram com esse uso; dá para mudar um a um.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="nc-saldo">Saldo no começo do dia</Label>
            <MoneyInput id="nc-saldo" value={saldo} onValueChange={setSaldo} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="nc-data">Data</Label>
            <Input id="nc-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          {saldoSugerido != null
            ? `Saldo inicial tirado do extrato: ${formatarMoeda(saldoSugerido)} em ${fmtData(meta.periodo?.inicio ?? data)}.`
            : "Este arquivo não informa o saldo: preencha o saldo real da conta no começo da data."}
        </p>
      </div>
      <footer data-acoes className={RODAPE}>
        <Button variant="outline" onClick={onVoltar}>
          Outro arquivo
        </Button>
        <Button className="min-w-0 flex-1" onClick={() => void enviar()} disabled={!nome.trim() || !data || criar.isPending}>
          {criar.isPending ? "Salvando..." : "Cadastrar e continuar"}
        </Button>
      </footer>
    </>
  )
}

// ---------------- Revisão ----------------

type Filtro = "todos" | "receitas" | "despesas" | "transferencias" | "faturas" | "iphone" | "avisos" | "lancados" | "zero" | "fora"

/**
 * Por que o movimento está desmarcado (null: marcado). Aparece em toda linha desmarcada, sem
 * precisar abrir. `tom`: "zero" (entrou e saiu, 0 a 0), "lancado" (já está no app), "fora".
 */
function motivoFora(m: MovimentoImportado): { texto: string; tom: "zero" | "lancado" | "fora" } | null {
  if (m.incluir) return null
  if (m.antesDoInicio) return { texto: "Antes do início do app: não entra", tom: "fora" }
  if (m.zeroAZero) {
    const z = m.zeroAZero
    const [entrada, saida] = m.valor > 0 ? [m.data, z.data] : [z.data, m.data]
    const dias = z.dias === 0 ? "no mesmo dia" : `${z.dias} dia${z.dias > 1 ? "s" : ""} ${saida >= entrada ? "depois" : "antes"}`
    return {
      texto: `0 a 0 com “${z.titulo}”: entrou ${formatarMoeda(Math.abs(m.valor))} em ${dataCurta(entrada)} e saiu ${saida === entrada ? "no mesmo dia" : `em ${dataCurta(saida)} (${dias})`}. Está no extrato, mas não no app`,
      tom: "zero",
    }
  }
  if (m.duplicada) {
    const junto = m.avisos.find((a) => a.startsWith("Já lançado como"))
    return { texto: junto ? junto.replace(/: desmarcado para não duplicar\.$/, "") : "Já importado antes: o mesmo registro já está na conta", tom: "lancado" }
  }
  if (m.parecido?.dias === 0) return { texto: `Já lançado com outro nome: “${m.parecido.descricao}”, mesmo valor e data`, tom: "lancado" }
  return { texto: "Desmarcado por você", tom: "fora" }
}

/** Barra de ações das telas de importação: colada embaixo, sem as margens do rodapé padrão dos modais */
const RODAPE = "flex shrink-0 items-center gap-2 border-t bg-popover px-4 pt-3 pb-[calc(var(--seguro-baixo,0px)+0.75rem)]"

const ROTULO: Record<TipoMovimento, { texto: string; classe: string }> = {
  receita: { texto: "Receita", classe: "text-emerald-400" },
  despesa: { texto: "Despesa", classe: "text-rose-400" },
  transferencia_entrada: { texto: "Transferência recebida", classe: "text-sky-400" },
  transferencia_saida: { texto: "Transferência enviada", classe: "text-sky-400" },
  pagamento_fatura: { texto: "Pagamento de fatura", classe: "text-orange-400" },
}

function RevisaoExtrato({
  leitura,
  revisao,
  setRevisao,
  cartoes,
  categorias,
  salvando,
  painel,
  esperar,
  onVoltar,
  onImportar,
}: {
  /** Importação por prints: o que vai no topo (conta e colar mais). Libera corrigir dia, hora e valor */
  painel?: ReactNode
  /** Ainda lendo ou conferindo: não deixa salvar */
  esperar?: boolean
  leitura: LeituraExtrato
  revisao: Revisao
  setRevisao: (r: Revisao) => void
  cartoes: Cartao[]
  categorias: { receita: Categoria[]; despesa: Categoria[] }
  salvando: boolean
  onVoltar: () => void
  onImportar: () => void
}) {
  const { conta, analise, movimentos } = revisao
  const { meta } = leitura
  const [filtro, setFiltro] = useState<Filtro>("todos")
  const [aberto, setAberto] = useState<string | null>(null)
  // Configurações da importação (engrenagem no topo): mudar "desmarcar o que já parece lançado"
  // vale na hora para os movimentos que têm um registro igual (mesmo valor e data)
  const cfg = useConfigImportar()
  const desmarcarAntes = useRef(cfg.desmarcarParecidos)
  useEffect(() => {
    if (desmarcarAntes.current === cfg.desmarcarParecidos) return
    desmarcarAntes.current = cfg.desmarcarParecidos
    setRevisao({
      ...revisao,
      movimentos: movimentos.map((m) => (m.parecido?.dias === 0 && !m.antesDoInicio ? { ...m, incluir: !cfg.desmarcarParecidos } : m)),
    })
  }, [cfg.desmarcarParecidos, movimentos, revisao, setRevisao])

  // Ligar/desligar o 0 a 0 na engrenagem vale na hora para os pares já achados
  const zeroAntes = useRef(cfg.zeroAZero)
  useEffect(() => {
    if (zeroAntes.current === cfg.zeroAZero) return
    zeroAntes.current = cfg.zeroAZero
    setRevisao({ ...revisao, movimentos: movimentos.map((m) => (m.zeroAZero && !m.antesDoInicio ? { ...m, incluir: !cfg.zeroAZero } : m)) })
  }, [cfg.zeroAZero, movimentos, revisao, setRevisao])

  function alterar(chaves: string[], campos: Partial<MovimentoImportado>) {
    const set = new Set(chaves)
    setRevisao({ ...revisao, movimentos: movimentos.map((m) => (set.has(m.chave) ? { ...m, ...campos } : m)) })
  }

  const visiveis = movimentos.filter((m) => {
    switch (filtro) {
      case "receitas":
        return m.tipo === "receita"
      case "despesas":
        return m.tipo === "despesa"
      case "transferencias":
        return m.tipo.startsWith("transferencia")
      case "faturas":
        return m.tipo === "pagamento_fatura"
      case "iphone":
        return m.etiquetas.includes("iPhone")
      case "avisos":
        return m.avisos.length > 0
      case "lancados":
        return m.parecido?.dias === 0 || m.duplicada
      case "zero":
        return !!m.zeroAZero
      case "fora":
        return !m.incluir
      default:
        return true
    }
  })

  const stats = useMemo(() => {
    const inc = movimentos.filter((m) => m.incluir)
    const soma = (f: (m: MovimentoImportado) => boolean) => inc.filter(f).reduce((a, m) => a + Math.abs(m.valor), 0)
    return {
      incluidos: inc.length,
      receitas: soma((m) => m.tipo === "receita"),
      despesas: soma((m) => m.tipo === "despesa"),
      transferencias: inc.filter((m) => m.tipo.startsWith("transferencia")).length,
      faturas: inc.filter((m) => m.tipo === "pagamento_fatura").length,
      iphone: inc.filter((m) => m.etiquetas.includes("iPhone")).length,
      duplicados: movimentos.filter((m) => m.duplicada).length,
      antes: movimentos.filter((m) => m.antesDoInicio).length,
      conciliados: inc.reduce((a, m) => a + (m.previstoId ? 1 : (m.previstosJuntos?.length ?? 0)), 0),
      avisos: movimentos.filter((m) => m.avisos.length).length,
      lancados: movimentos.filter((m) => m.parecido?.dias === 0 || m.duplicada).length,
      zero: movimentos.filter((m) => m.zeroAZero).length,
      sugeridas: inc.filter((m) => m.categoriaSugerida).length,
      fora: movimentos.filter((m) => !m.incluir).length,
      somaIncluida: inc.reduce((a, m) => a + m.valor, 0),
    }
  }, [movimentos])

  // Prova do saldo: com o saldo inicial (sugerido ou o atual da conta) + o que já está na conta + o que vai entrar,
  // o saldo no fim do período tem que ser igual ao saldo final do extrato.
  const base =
    revisao.usarSaldoSugerido && analise.saldoInicioPeriodo != null && meta.periodo
      ? { valor: analise.saldoInicioPeriodo, data: meta.periodo.inicio }
      : { valor: conta.saldo_inicial, data: conta.data_saldo_inicial }
  const fim = meta.periodo?.fim ?? null
  const existentes = useQuery({
    queryKey: ["extrato", "soma", conta.id, base.data, fim],
    enabled: meta.saldoFinal != null && !!fim && base.data <= fim,
    queryFn: () => somaConfirmadaDaConta(conta.id, base.data, fim!),
  })
  const novosNoPeriodo = movimentos
    .filter((m) => m.incluir && m.data >= base.data && (!fim || m.data <= fim))
    .reduce((a, m) => a + m.valor, 0)
  const esperado = existentes.data != null ? Math.round((base.valor + existentes.data + novosNoPeriodo) * 100) / 100 : null

  const conferencias = [
    ...analise.conferencias,
    ...(revisao.anteriores.length
      ? [{ ok: false, texto: `Este arquivo já foi importado ${revisao.anteriores.length}x nesta conta (último em ${dataCurta(revisao.anteriores[0].slice(0, 10))})` }]
      : []),
    ...(stats.duplicados ? [{ ok: true, texto: `${stats.duplicados} movimento(s) já existiam e ficaram de fora` }] : []),
    ...(stats.lancados
      ? [
          {
            ok: true,
            texto: `${stats.lancados} movimento(s) parecem já lançados (mesmo valor e data)${cfg.desmarcarParecidos ? ": vieram desmarcados" : ""}`,
          },
        ]
      : []),
    ...(stats.sugeridas ? [{ ok: true, texto: `${stats.sugeridas} ${stats.sugeridas === 1 ? "categoria é palpite (✨): confira" : "categorias são palpite (✨): confira"}` }] : []),
    ...(esperado != null && meta.saldoFinal != null
      ? [
          {
            ok: Math.abs(esperado - meta.saldoFinal) < 0.005,
            texto:
              Math.abs(esperado - meta.saldoFinal) < 0.005
                ? `Depois de importar, o saldo da conta em ${dataCurta(fim!)} fica ${formatarMoeda(esperado)} = saldo do extrato`
                : `Depois de importar, o saldo da conta em ${dataCurta(fim!)} fica ${formatarMoeda(esperado)}, mas o extrato diz ${formatarMoeda(meta.saldoFinal)} (diferença ${formatarMoeda(meta.saldoFinal - esperado)})`,
          },
        ]
      : []),
  ]
  const tudoOk = conferencias.every((c) => c.ok)

  const grupos = useMemo(() => {
    const mapa = new Map<string, MovimentoImportado[]>()
    for (const m of visiveis) mapa.set(m.data, [...(mapa.get(m.data) ?? []), m])
    return [...mapa.entries()]
  }, [visiveis])

  // Marcar / desmarcar em grupo (não mexe no que é de antes do início do app)
  const marcaveis = visiveis.filter((m) => !m.antesDoInicio)
  const marcadosVisiveis = marcaveis.filter((m) => m.incluir).length
  const marcar = (lista: MovimentoImportado[], incluir: boolean) =>
    alterar(
      lista.filter((m) => !m.antesDoInicio).map((m) => m.chave),
      { incluir },
    )
  const chavesVisiveis = visiveis.filter((m) => m.incluir).map((m) => m.chave)
  const todosIphone = chavesVisiveis.length > 0 && visiveis.filter((m) => m.incluir).every((m) => m.etiquetas.includes("iPhone"))

  return (
    <>
      <DialogHeader className="border-b p-5 pb-4">
        <DialogTitle className="flex min-w-0 items-center gap-2 pr-8">
          {painel ? <ImageIcon className="size-5 shrink-0 text-muted-foreground" /> : <FileTextIcon className="size-5 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate">{meta.arquivo}</span>
          <BotaoConfigArea area="importar" sempre className="-my-1" />
        </DialogTitle>
        <DialogDescription className="flex items-center gap-1.5">
          <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="size-5" /> {conta.nome}
          {meta.periodo && ` · ${dataCurta(meta.periodo.inicio)} a ${dataCurta(meta.periodo.fim)}`} · nada foi salvo ainda
        </DialogDescription>
      </DialogHeader>

      <div className="flex-1 overflow-x-hidden overflow-y-auto p-5">
        {painel}
        {/* Nos prints só aparece quando há algo para ver: a lista precisa ficar logo embaixo do colar */}
        {(!painel || !tudoOk || conferencias.length > 1) && <section className="mb-4 grid gap-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Análise da leitura</h3>
            <Badge variant="outline" className={tudoOk ? "border-emerald-500/40 text-emerald-400" : "border-amber-500/40 text-amber-400"}>
              {tudoOk ? "Tudo confere" : "Verifique os avisos"}
            </Badge>
          </div>
          <ul className="grid gap-1.5 text-sm">
            {conferencias.map((c) => (
              <li key={c.texto} className="flex items-start gap-2">
                {c.ok ? (
                  <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-400" />
                )}
                <span>{c.texto}</span>
              </li>
            ))}
            {leitura.erros.map((e) => (
              <li key={e.origem + e.conteudo} className="ml-6 font-mono text-xs break-all text-amber-400">
                {e.origem}: {e.motivo}: {e.conteudo}
              </li>
            ))}
          </ul>
          {!painel && <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted px-3 py-2.5 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Receitas</p>
              <p className="font-semibold text-emerald-400 tabular-nums">{formatarMoeda(stats.receitas)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Despesas</p>
              <p className="font-semibold text-rose-400 tabular-nums">{formatarMoeda(stats.despesas)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Transferências</p>
              <p className="font-semibold tabular-nums">{stats.transferencias}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Faturas pagas</p>
              <p className="font-semibold tabular-nums">{stats.faturas}</p>
            </div>
          </div>}
        </section>}

        {/* Print é só um pedaço do extrato: comparar o período inteiro acusaria falta do que não foi printado */}
        {!painel && <DivergenciaExtrato
          contaId={conta.id}
          entidade={conta.entidade_padrao === "empresa" ? "empresa" : "pessoal"}
          movimentos={movimentos}
          saldoInicioBanco={analise.saldoInicioPeriodo}
          base={base}
          fim={fim}
          onIrPara={(chave) => {
            setFiltro("todos")
            setAberto(chave)
            setTimeout(() => document.getElementById(`mov-${chave}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80)
          }}
        />}

        {analise.saldoInicioPeriodo != null && meta.periodo && (
          <section className="mb-4 flex items-start justify-between gap-3 rounded-xl border p-4">
            <div className="text-sm">
              <p className="font-medium">Saldo inicial da conta</p>
              <p className="text-xs text-muted-foreground">
                Usar {formatarMoeda(analise.saldoInicioPeriodo)} em {fmtData(meta.periodo.inicio)} (do extrato). Hoje a conta parte de{" "}
                {formatarMoeda(conta.saldo_inicial)} em {fmtData(conta.data_saldo_inicial)}.
              </p>
            </div>
            <Switch
              checked={revisao.usarSaldoSugerido}
              onCheckedChange={(v) => setRevisao({ ...revisao, usarSaldoSugerido: v })}
              aria-label="Usar o saldo do extrato como saldo inicial"
            />
          </section>
        )}

        <div className="trilho -mx-5 mb-3 px-5 pb-1">
          <ToggleGroup type="single" variant="outline" size="sm" value={filtro} onValueChange={(v) => v && setFiltro(v as Filtro)}>
            <ToggleGroupItem value="todos">Todos ({movimentos.length})</ToggleGroupItem>
            <ToggleGroupItem value="receitas">Receitas</ToggleGroupItem>
            <ToggleGroupItem value="despesas">Despesas</ToggleGroupItem>
            <ToggleGroupItem value="transferencias">Transf.</ToggleGroupItem>
            <ToggleGroupItem value="faturas">Faturas</ToggleGroupItem>
            <ToggleGroupItem value="iphone">iPhone ({stats.iphone})</ToggleGroupItem>
            <ToggleGroupItem value="avisos">Avisos ({stats.avisos})</ToggleGroupItem>
            <ToggleGroupItem value="lancados">Já lançados ({stats.lancados})</ToggleGroupItem>
            {stats.zero > 0 && <ToggleGroupItem value="zero">0 a 0 ({stats.zero})</ToggleGroupItem>}
            <ToggleGroupItem value="fora">Fora ({stats.fora})</ToggleGroupItem>
          </ToggleGroup>
        </div>

        {marcaveis.length > 0 && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-xs">
            <span className="min-w-0 flex-1 text-muted-foreground">
              <span className="font-semibold text-foreground tabular-nums">{marcadosVisiveis}</span> de {marcaveis.length} marcados
              {filtro !== "todos" && " (neste filtro)"}
            </span>
            <Button variant="outline" size="sm" className="h-7" disabled={marcadosVisiveis === marcaveis.length} onClick={() => marcar(marcaveis, true)}>
              <CheckCheckIcon /> Marcar todos
            </Button>
            <Button variant="outline" size="sm" className="h-7" disabled={marcadosVisiveis === 0} onClick={() => marcar(marcaveis, false)}>
              Desmarcar
            </Button>
          </div>
        )}

        {chavesVisiveis.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Nos {chavesVisiveis.length} visíveis:</span>
            <Button
              variant="outline"
              size="sm"
              className="h-7"
              onClick={() =>
                setRevisao({
                  ...revisao,
                  movimentos: movimentos.map((m) =>
                    chavesVisiveis.includes(m.chave)
                      ? { ...m, etiquetas: todosIphone ? m.etiquetas.filter((e) => e !== "iPhone") : [...new Set([...m.etiquetas, "iPhone"])] }
                      : m,
                  ),
                })
              }
            >
              <TagIcon /> {todosIphone ? "Tirar iPhone" : "Marcar iPhone"}
            </Button>
            <Button variant="outline" size="sm" className="h-7" onClick={() => alterar(chavesVisiveis, { entidade: "empresa" })}>
              Empresa
            </Button>
            <Button variant="outline" size="sm" className="h-7" onClick={() => alterar(chavesVisiveis, { entidade: "pessoal" })}>
              Pessoal
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          {grupos.map(([data, lista]) => (
            <section key={data}>
              <SeletorDoDia
                data={data}
                marcados={lista.filter((m) => !m.antesDoInicio && m.incluir).length}
                total={lista.filter((m) => !m.antesDoInicio).length}
                onMarcar={(v) => marcar(lista, v)}
              />
              <ul className="divide-y rounded-xl border">
                {lista.map((m) => (
                  <LinhaMovimento
                    key={m.chave}
                    m={m}
                    aberto={aberto === m.chave}
                    onAbrir={() => setAberto(aberto === m.chave ? null : m.chave)}
                    cartoes={cartoes}
                    categorias={categorias}
                    corrigir={!!painel}
                    mostrarProximos={cfg.mostrarProximos}
                    onAlterar={(campos) => alterar([m.chave], campos)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>

      <footer data-acoes className={cn(RODAPE, "flex-wrap")}>
        <p className="w-full truncate text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{stats.incluidos}</span> de {movimentos.length} para importar
          {stats.conciliados > 0 && ` · ${stats.conciliados} previsto(s) confirmado(s)`} · saldo do período {formatarMoeda(stats.somaIncluida)}
        </p>
        <Button variant="outline" onClick={onVoltar}>
          {painel ? "Descartar" : "Outro arquivo"}
        </Button>
        <Button className="min-w-0 flex-1" onClick={onImportar} disabled={salvando || esperar || stats.incluidos === 0}>
          {salvando ? "Importando..." : esperar ? "Conferindo..." : `Importar ${stats.incluidos}`}
        </Button>
      </footer>
    </>
  )
}

/** Dá nome ao aviso de que o saldo do banco acompanhou (quem muda é o OfertaSaldoReal) */
function avisarDosPrints(conta: Conta, movimentos: MovimentoImportado[]) {
  const n = movimentos.length
  avisarLancado({ tipo: "conta", contaId: conta.id, delta: movimentos.reduce((a, m) => a + m.valor, 0), descricao: n === 1 ? movimentos[0].titulo : `${n} itens dos prints` })
}

function LinhaMovimento({
  m,
  aberto,
  onAbrir,
  cartoes,
  categorias,
  mostrarProximos,
  corrigir,
  onAlterar,
}: {
  m: MovimentoImportado
  /** Leitura de imagem pode errar: deixa corrigir dia, hora, valor e se entrou ou saiu */
  corrigir?: boolean
  /** Mostrar também o registro de mesmo valor com 1 dia de diferença (letra pequena) */
  mostrarProximos: boolean
  aberto: boolean
  onAbrir: () => void
  cartoes: Cartao[]
  categorias: { receita: Categoria[]; despesa: Categoria[] }
  onAlterar: (campos: Partial<MovimentoImportado>) => void
}) {
  const rotulo = ROTULO[m.tipo]
  const entrada = m.valor > 0 || Object.is(m.valor, 0)
  const tiposPossiveis: TipoMovimento[] = entrada
    ? ["receita", "transferencia_entrada"]
    : ["despesa", "transferencia_saida", "pagamento_fatura"]
  const listaCategorias = m.tipo === "receita" ? categorias.receita : m.tipo === "despesa" ? categorias.despesa : []
  const idCategoria = idDaCategoria(m, listaCategorias)
  const categoria = idCategoria ? (listaCategorias.find((c) => c.id === idCategoria)?.rotulo ?? m.categoriaNome) : null
  const fora = motivoFora(m)

  return (
    <li
      id={`mov-${m.chave}`}
      className={cn(
        // Desmarcado: faixa colorida à esquerda e fundo, com o motivo logo embaixo
        fora?.tom === "zero" && "border-l-4 border-l-violet-400 bg-violet-500/[0.07]",
        fora?.tom === "lancado" && "border-l-4 border-l-amber-400 bg-amber-500/[0.05]",
        fora?.tom === "fora" && "border-l-4 border-l-muted-foreground/40 bg-muted/20",
      )}
    >
      <div className={cn("flex items-center gap-2 px-3 py-2", fora && "[&_.titulo-mov]:text-muted-foreground")}>
        <Switch checked={m.incluir} onCheckedChange={(v) => onAlterar({ incluir: v })} aria-label="Incluir na importação" />
        <button type="button" onClick={onAbrir} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <div className="min-w-0 flex-1">
            <p className="titulo-mov truncate text-sm">{m.titulo}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              {corrigir && m.hora && <span className="tabular-nums">{m.hora} ·</span>}
              <span className={rotulo.classe}>{rotulo.texto}</span>
              {categoria && (
                <span>
                  · {m.categoriaSugerida && <SparklesIcon className="mr-1 inline size-3 text-amber-300" aria-label="Categoria sugerida" />}
                  {categoria}
                </span>
              )}
              {m.entidade === "empresa" && <span className="text-sky-400">· empresa</span>}
              {m.etiquetas.map((e) => (
                <span key={e} className="text-fuchsia-300">
                  · {e}
                </span>
              ))}
              {m.previstoId && <span className="text-emerald-400">· confirma previsto</span>}
              {!m.previstoId && !!m.previstosJuntos?.length && (
                <span className="text-emerald-400">· confirma {m.previstosJuntos.length} previstos juntos</span>
              )}
              {m.avisos.length > 0 && <AlertTriangleIcon className="size-3 text-amber-400" />}
            </p>
          </div>
          <span className={cn("shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums", entrada ? "text-emerald-400" : "text-rose-400")}>
            {entrada ? "+ " : "− "}
            {formatarMoeda(Math.abs(m.valor))}
          </span>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
        </button>
      </div>

      {/* Por que está desmarcado: sempre visível, sem precisar abrir */}
      {fora && (
        <p
          className={cn(
            "-mt-1 flex items-start gap-1.5 px-3 pb-2 text-[11px] leading-snug font-medium",
            fora.tom === "zero" ? "text-violet-300" : fora.tom === "lancado" ? "text-amber-300" : "text-muted-foreground",
          )}
        >
          {fora.tom === "zero" ? (
            <RepeatIcon className="mt-px size-3.5 shrink-0" />
          ) : fora.tom === "lancado" ? (
            <CopyCheckIcon className="mt-px size-3.5 shrink-0" />
          ) : m.antesDoInicio ? (
            <HistoryIcon className="mt-px size-3.5 shrink-0" />
          ) : (
            <MinusCircleIcon className="mt-px size-3.5 shrink-0" />
          )}
          <span className="min-w-0 break-words">Fora da importação · {fora.texto}</span>
        </p>
      )}
      {/* Marcado de volta, mas parece o mesmo de um registro do app */}
      {m.incluir && m.parecido?.dias === 0 && (
        <p className="-mt-1 flex items-start gap-1.5 px-3 pb-2 text-[11px] leading-snug text-amber-300">
          <CopyCheckIcon className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 break-words">
            Marcado, mas parece já lançado em {dataCurta(m.parecido.data)}: “{m.parecido.descricao}” · mesmo valor e data
          </span>
        </p>
      )}
      {m.incluir && m.zeroAZero && (
        <p className="-mt-1 flex items-start gap-1.5 px-3 pb-2 text-[11px] leading-snug text-violet-300/80">
          <RepeatIcon className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 break-words">Marcado, mas forma 0 a 0 com “{m.zeroAZero.titulo}” ({dataCurta(m.zeroAZero.data)})</span>
        </p>
      )}
      {m.parecido?.dias === 1 && mostrarProximos && (
        <p className="-mt-1 px-3 pb-1.5 text-[10px] leading-snug break-words text-muted-foreground/80">
          Mesmo valor em {dataCurta(m.parecido.data)} (1 dia de diferença): “{m.parecido.descricao}”
        </p>
      )}

      {aberto && (
        <div className="grid gap-3 border-t bg-muted/20 px-3 py-3">
          <p className="font-mono text-[11px] break-words text-muted-foreground">{m.descricao}</p>
          <div className="grid gap-1.5">
            <Label className="text-xs">Descrição</Label>
            <Input value={m.titulo} onChange={(e) => onAlterar({ titulo: e.target.value })} />
          </div>
          {corrigir && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid min-w-0 gap-1.5">
                <Label className="text-xs">Data</Label>
                <Input type="date" aria-label="Data" value={m.data} onChange={(e) => ehDataValida(e.target.value) && e.target.value >= "2000" && onAlterar({ data: e.target.value })} />
              </div>
              <div className="grid min-w-0 gap-1.5">
                <Label className="text-xs">Hora</Label>
                <Input type="time" aria-label="Hora" value={m.hora ?? ""} onChange={(e) => onAlterar({ hora: e.target.value || null })} />
              </div>
              <div className="grid min-w-0 gap-1.5">
                <Label className="text-xs">Valor</Label>
                <MoneyInput aria-label="Valor" value={Math.abs(m.valor)} onValueChange={(v) => onAlterar({ valor: (entrada ? 1 : -1) * (v ?? 0) })} />
              </div>
              <div className="grid min-w-0 gap-1.5">
                <Label className="text-xs">O dinheiro</Label>
                <ToggleGroup type="single" variant="outline" className="w-full" value={entrada ? "entrou" : "saiu"} onValueChange={(v) => v && (v === "entrou") !== entrada && onAlterar({ valor: -m.valor })}>
                  <ToggleGroupItem value="saiu" className="flex-1">Saiu</ToggleGroupItem>
                  <ToggleGroupItem value="entrou" className="flex-1">Entrou</ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label className="text-xs">Tipo</Label>
              <Select
                value={m.tipo}
                onValueChange={(v) =>
                  onAlterar({
                    tipo: v as TipoMovimento,
                    ...(v === m.tipo ? {} : { categoriaNome: null, categoriaId: undefined, categoriaSugerida: false }),
                    cartaoPagoId: v === "pagamento_fatura" ? (m.cartaoPagoId ?? cartoes[0]?.id ?? null) : null,
                  })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tiposPossiveis.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t.startsWith("transferencia") ? <ArrowLeftRightIcon /> : t === "pagamento_fatura" ? <CreditCardIcon /> : null}
                      {ROTULO[t].texto}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {m.tipo === "pagamento_fatura" ? (
              <div className="grid gap-1.5">
                <Label className="text-xs">Fatura do cartão</Label>
                <Select value={m.cartaoPagoId ?? ""} onValueChange={(v) => onAlterar({ cartaoPagoId: v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Escolha o cartão" />
                  </SelectTrigger>
                  <SelectContent>
                    {cartoes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        <BancoLogo banco={c.banco} de={c.id} tamanho="sm" /> {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : m.tipo === "receita" || m.tipo === "despesa" ? (
              <div className="grid gap-1.5">
                <Label className="text-xs">Categoria</Label>
                <CampoCategoriaDaLinha tipo={m.tipo} linha={m} descricao={semPrefixo(m)} onAlterar={onAlterar} />
              </div>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs">De quem</Label>
            <CampoEntidade valor={m.entidade} onChange={(v) => onAlterar({ entidade: v })} />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs">Etiquetas</Label>
            <CampoEtiquetas valor={m.etiquetas} onChange={(v) => onAlterar({ etiquetas: v })} />
          </div>
          {m.avisos.length > 0 && (
            <ul className="grid gap-1 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {m.avisos.map((a) => (
                <li key={a} className="flex gap-1.5">
                  <AlertTriangleIcon className="mt-px size-3.5 shrink-0" /> {a}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  )
}
