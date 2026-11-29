import { useMemo, useRef, useState } from "react"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileSpreadsheetIcon,
  LayersIcon,
  RotateCcwIcon,
  UploadIcon,
} from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Badge } from "@/components/ui/badge"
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
import { buscarConferenciaImportacao, useCategorias, useImportarFatura } from "@/lib/api"
import { dataCurta, datasDaFatura, nomeCompetencia, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { analisarCsvNubank, type AnaliseImportacao, type LinhaImportada } from "@/lib/importacao-nubank"
import type { Cartao, Categoria } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const SEM_CATEGORIA = "__nenhuma__"

type Estado = {
  arquivo: string
  analise: AnaliseImportacao
  linhas: LinhaImportada[]
  competencia: string
  importadoAntes: string[]
}

export function ImportarFaturaDialog({
  open,
  onOpenChange,
  cartao,
  onImportado,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  cartao: Cartao
  onImportado: (competencia: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94svh] flex-col gap-0 p-0 sm:max-w-3xl">
        {open && <Importador cartao={cartao} onClose={() => onOpenChange(false)} onImportado={onImportado} />}
      </DialogContent>
    </Dialog>
  )
}

function chaveDuplicata(data: string, valor: number, descricao: string) {
  return `${data}|${valor.toFixed(2)}|${descricao.trim().toLowerCase()}`
}

function Importador({
  cartao,
  onClose,
  onImportado,
}: {
  cartao: Cartao
  onClose: () => void
  onImportado: (competencia: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const categorias = useCategorias("despesa")
  const importar = useImportarFatura()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [lendo, setLendo] = useState(false)

  async function carregar(arquivo: File) {
    setLendo(true)
    try {
      const texto = await arquivo.text()
      const analise = analisarCsvNubank(texto, {
        nomeArquivo: arquivo.name,
        diaFechamento: cartao.dia_fechamento,
        diaVencimento: cartao.dia_vencimento,
      })
      if (analise.linhas.length === 0) {
        toast.error("Nenhum item encontrado no arquivo", {
          description: analise.erros.length ? `${analise.erros.length} linha(s) com erro.` : "O arquivo parece vazio.",
        })
        return
      }
      const conf = await buscarConferenciaImportacao(cartao.id, analise.competencia, arquivo.name)
      setEstado({
        arquivo: arquivo.name,
        analise,
        linhas: marcarDuplicadas(analise.linhas, conf.existentes),
        competencia: analise.competencia,
        importadoAntes: conf.anteriores,
      })
    } catch (e) {
      toast.error("Não foi possível ler o arquivo", { description: (e as Error).message })
    } finally {
      setLendo(false)
    }
  }

  if (!estado) {
    return (
      <>
        <DialogHeader className="p-6 pb-2">
          <DialogTitle>Importar fatura (CSV)</DialogTitle>
          <DialogDescription>{cartao.nome} · formato do Nubank (date, title, amount)</DialogDescription>
        </DialogHeader>
        <div className="p-6 pt-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const f = e.dataTransfer.files[0]
              if (f) void carregar(f)
            }}
            className="flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors hover:border-primary/50 hover:bg-muted/30"
          >
            <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
              <UploadIcon className="size-5" />
            </div>
            <div>
              <p className="font-medium">{lendo ? "Lendo arquivo..." : "Escolher arquivo .csv"}</p>
              <p className="mt-1 text-sm text-muted-foreground">ou arraste o arquivo para cá</p>
            </div>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void carregar(f)
              e.target.value = ""
            }}
          />
        </div>
      </>
    )
  }

  return (
    <Revisao
      cartao={cartao}
      estado={estado}
      setEstado={setEstado}
      categorias={categorias.data ?? []}
      salvando={importar.isPending}
      onVoltar={() => setEstado(null)}
      onImportar={async () => {
        const porNome = new Map((categorias.data ?? []).map((c) => [c.nome, c.id]))
        const incluidas = estado.linhas.filter((l) => l.incluir && l.tipo !== "pagamento")
        const chavesIncluidas = new Set(incluidas.map((l) => l.chave))
        try {
          const r = await importar.mutateAsync({
            cartao,
            competencia: estado.competencia,
            arquivo: estado.arquivo,
            dadosBrutos: { analise: { ...estado.analise, linhas: undefined }, linhas: estado.linhas },
            itens: incluidas.map((l) => ({
              chave: l.chave,
              tipo: l.tipo as "compra" | "estorno" | "credito",
              descricao: l.descricao.trim(),
              valor: l.valor,
              data: l.data,
              categoria_id: l.categoriaNome ? (porNome.get(l.categoriaNome) ?? null) : null,
              entidade: l.entidade,
              parcela: l.parcela,
              grupoParcela: l.grupoParcela,
              lancarFuturas: l.lancarFuturas,
              origemChave: l.origemChave && chavesIncluidas.has(l.origemChave) ? l.origemChave : null,
            })),
          })
          toast.success(`${r.importados} itens importados`, {
            description: r.futuras ? `+ ${r.futuras} parcelas futuras lançadas` : undefined,
          })
          onImportado(estado.competencia)
          onClose()
        } catch (e) {
          toast.error("A importação falhou", { description: (e as Error).message })
        }
      }}
    />
  )
}

function marcarDuplicadas(
  linhas: LinhaImportada[],
  existentes: { data: string; valor: number; descricao: string }[],
): LinhaImportada[] {
  const restantes = new Map<string, number>()
  for (const e of existentes) {
    const k = chaveDuplicata(e.data, e.valor, e.descricao)
    restantes.set(k, (restantes.get(k) ?? 0) + 1)
  }
  return linhas.map((l) => {
    const k = chaveDuplicata(l.data, l.valor, l.descricao)
    const n = restantes.get(k) ?? 0
    if (n === 0) return l
    restantes.set(k, n - 1)
    return {
      ...l,
      duplicada: true,
      incluir: false,
      avisos: [...l.avisos, "Já existe um item igual nesta fatura (desmarcado para não duplicar)."],
    }
  })
}

// ---------------- Revisão ----------------

type Filtro = "todos" | "avisos" | "parcelas" | "creditos"

function Revisao({
  cartao,
  estado,
  setEstado,
  categorias,
  salvando,
  onVoltar,
  onImportar,
}: {
  cartao: Cartao
  estado: Estado
  setEstado: (e: Estado) => void
  categorias: Categoria[]
  salvando: boolean
  onVoltar: () => void
  onImportar: () => void
}) {
  const { analise, linhas, competencia } = estado
  const [filtro, setFiltro] = useState<Filtro>("todos")

  function alterar(chaves: string[], campos: Partial<LinhaImportada>) {
    const set = new Set(chaves)
    setEstado({ ...estado, linhas: linhas.map((l) => (set.has(l.chave) ? { ...l, ...campos } : l)) })
  }

  const stats = useMemo(() => {
    const incluidas = linhas.filter((l) => l.incluir && l.tipo !== "pagamento")
    const total = incluidas.reduce((a, l) => a + (l.tipo === "compra" ? l.valor : -l.valor), 0)
    const compras = linhas.filter((l) => l.tipo === "compra")
    const futuras = incluidas
      .filter((l) => l.lancarFuturas && l.parcela)
      .reduce((a, l) => a + (l.parcela!.total - l.parcela!.numero), 0)
    return {
      incluidas: incluidas.length,
      total: Math.round(total * 100) / 100,
      compras: compras.length,
      creditos: linhas.filter((l) => l.tipo === "estorno" || l.tipo === "credito").length,
      pagamentos: linhas.filter((l) => l.tipo === "pagamento").length,
      comCategoria: compras.filter((l) => l.categoriaNome).length,
      duplicadas: linhas.filter((l) => l.duplicada).length,
      comAviso: linhas.filter((l) => l.avisos.length > 0).length,
      futuras,
    }
  }, [linhas])

  const lidas = analise.linhas.length
  const totalArq = analise.totalLinhasArquivo
  const precisao = totalArq ? Math.round((lidas / totalArq) * 100) : 0
  const { fechamento, vencimento } = datasDaFatura(competencia, cartao.dia_fechamento, cartao.dia_vencimento)

  // Blocos: compras parceladas com mais de uma linha viram um grupo; o resto fica avulso
  const blocos = useMemo(() => {
    const visivel = (l: LinhaImportada) =>
      filtro === "avisos"
        ? l.avisos.length > 0
        : filtro === "parcelas"
          ? !!l.parcela
          : filtro === "creditos"
            ? l.tipo !== "compra"
            : true
    const porGrupo = new Map<string, LinhaImportada[]>()
    for (const l of linhas) if (l.grupoParcela) porGrupo.set(l.grupoParcela, [...(porGrupo.get(l.grupoParcela) ?? []), l])
    const vistos = new Set<string>()
    const out: ({ tipo: "linha"; linha: LinhaImportada } | { tipo: "grupo"; chave: string; linhas: LinhaImportada[] })[] = []
    for (const l of linhas) {
      if (!visivel(l)) continue
      const grupo = l.grupoParcela ? porGrupo.get(l.grupoParcela)! : null
      if (grupo && grupo.length > 1) {
        if (vistos.has(l.grupoParcela!)) continue
        vistos.add(l.grupoParcela!)
        out.push({
          tipo: "grupo",
          chave: l.grupoParcela!,
          linhas: [...grupo].sort((a, b) => a.parcela!.numero - b.parcela!.numero),
        })
      } else out.push({ tipo: "linha", linha: l })
    }
    return out
  }, [linhas, filtro])

  return (
    <>
      <DialogHeader className="border-b p-5 pb-4">
        <DialogTitle className="flex items-center gap-2">
          <FileSpreadsheetIcon className="size-5 text-muted-foreground" /> {estado.arquivo}
        </DialogTitle>
        <DialogDescription>Revise os itens antes de importar. Nada foi salvo ainda.</DialogDescription>
      </DialogHeader>

      <div className="flex-1 overflow-x-hidden overflow-y-auto p-5">
        {/* Análise da leitura */}
        <section className="mb-5 grid gap-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Análise da leitura</h3>
            <Badge
              variant="outline"
              className={cn(
                precisao === 100 ? "border-emerald-500/40 text-emerald-400" : "border-amber-500/40 text-amber-400",
              )}
            >
              {precisao}% das linhas lidas
            </Badge>
          </div>
          <ul className="grid gap-1.5 text-sm">
            <Checagem ok={analise.erros.length === 0}>
              {lidas} de {totalArq} linhas lidas
              {analise.erros.length > 0 && ` · ${analise.erros.length} com erro`}
            </Checagem>
            {analise.erros.map((e) => (
              <li key={e.linhaArquivo} className="ml-6 font-mono text-xs text-amber-400">
                linha {e.linhaArquivo}: {e.motivo} — {e.conteudo}
              </li>
            ))}
            <Checagem ok>
              {stats.compras} compras · {stats.creditos} créditos/estornos
              {stats.pagamentos > 0 && ` · ${stats.pagamentos} pagamento(s) ignorado(s)`}
            </Checagem>
            <Checagem ok={analise.grupos.length === 0 || analise.grupos.every((g) => g.antecipado || g.ultimaPresente <= g.total)}>
              {analise.grupos.length} compra(s) parcelada(s)
              {analise.grupos.filter((g) => g.antecipado).length > 0 &&
                ` · ${analise.grupos.filter((g) => g.antecipado).length} com parcelas antecipadas`}
            </Checagem>
            <Checagem ok={stats.comCategoria === stats.compras}>
              Categoria sugerida para {stats.comCategoria} de {stats.compras} compras
            </Checagem>
            <Checagem ok={stats.duplicadas === 0 && estado.importadoAntes.length === 0}>
              {estado.importadoAntes.length > 0
                ? `Este arquivo já foi importado ${estado.importadoAntes.length}x (último em ${dataCurta(estado.importadoAntes[0].slice(0, 10))})`
                : "Arquivo ainda não importado"}
              {stats.duplicadas > 0 && ` · ${stats.duplicadas} item(ns) já existem na fatura`}
            </Checagem>
            {analise.periodo && (
              <Checagem ok={analise.avisosGerais.length === 0}>
                Compras de {dataCurta(analise.periodo.inicio)} a {dataCurta(analise.periodo.fim)}
              </Checagem>
            )}
            {analise.avisosGerais.map((a) => (
              <li key={a} className="ml-6 text-xs text-amber-400">
                {a}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2.5">
            <div>
              <p className="text-xs text-muted-foreground">Total lido no arquivo</p>
              <p className="text-xl font-semibold tabular-nums">{formatarMoeda(analise.totalArquivo)}</p>
            </div>
            <p className="max-w-64 text-xs text-muted-foreground">
              Confira com o total da fatura no app do Nubank: se bater, a leitura está completa.
            </p>
          </div>
        </section>

        {/* Fatura de destino */}
        <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
          <div>
            <p className="text-xs text-muted-foreground">Fatura de destino</p>
            <p className="font-semibold">{nomeCompetencia(competencia)}</p>
            <p className="text-xs text-muted-foreground">
              fecha {dataCurta(fechamento)} · vence {dataCurta(vencimento)}
              {competencia === analise.competencia && ` · detectada pelo ${analise.origemCompetencia}`}
            </p>
          </div>
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Fatura anterior"
              onClick={() => setEstado({ ...estado, competencia: somarMeses(competencia, -1) })}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Próxima fatura"
              onClick={() => setEstado({ ...estado, competencia: somarMeses(competencia, 1) })}
            >
              <ChevronRightIcon />
            </Button>
          </div>
        </section>

        <div className="-mx-5 mb-3 overflow-x-auto px-5 pb-1">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={filtro}
            onValueChange={(v) => v && setFiltro(v as Filtro)}
          >
            <ToggleGroupItem value="todos">Todos ({linhas.length})</ToggleGroupItem>
            <ToggleGroupItem value="avisos">Com avisos ({stats.comAviso})</ToggleGroupItem>
            <ToggleGroupItem value="parcelas">Parcelas</ToggleGroupItem>
            <ToggleGroupItem value="creditos">Créditos</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {blocos.map((b) =>
            b.tipo === "grupo" ? (
              <GrupoParcelasCard
                key={b.chave}
                linhas={b.linhas}
                categorias={categorias}
                onAlterar={alterar}
              />
            ) : (
              <LinhaCard
                key={b.linha.chave}
                linha={b.linha}
                grupoInfo={analise.grupos.find((g) => g.chave === b.linha.grupoParcela) ?? null}
                origem={linhas.find((l) => l.chave === b.linha.origemChave) ?? null}
                categorias={categorias}
                onAlterar={(campos) => alterar([b.linha.chave], campos)}
              />
            ),
          )}
        </div>
      </div>

      <DialogFooter className="flex-row items-center justify-between gap-3 border-t p-4 sm:justify-between">
        <Button variant="ghost" onClick={onVoltar}>
          Outro arquivo
        </Button>
        <div className="flex items-center gap-3">
          <div className="hidden text-right text-xs text-muted-foreground sm:block">
            <p className="font-medium text-foreground tabular-nums">{formatarMoeda(stats.total)}</p>
            {stats.futuras > 0 && <p>+ {stats.futuras} parcelas futuras</p>}
          </div>
          <Button onClick={onImportar} disabled={salvando || stats.incluidas === 0}>
            {salvando ? "Importando..." : `Importar ${stats.incluidas} itens`}
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}

function Checagem({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-400" />
      ) : (
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-400" />
      )}
      <span>{children}</span>
    </li>
  )
}

const ROTULO_TIPO: Record<string, { texto: string; classe: string }> = {
  compra: { texto: "Compra", classe: "border-rose-500/40 text-rose-400" },
  estorno: { texto: "Estorno", classe: "border-emerald-500/40 text-emerald-400" },
  credito: { texto: "Crédito", classe: "border-emerald-500/40 text-emerald-400" },
  pagamento: { texto: "Pagamento", classe: "text-muted-foreground" },
}

function Avisos({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null
  return (
    <ul className="grid gap-1 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      {avisos.map((a) => (
        <li key={a} className="flex gap-1.5">
          <AlertTriangleIcon className="mt-px size-3.5 shrink-0" /> {a}
        </li>
      ))}
    </ul>
  )
}

function CampoCategoria({
  valor,
  categorias,
  onChange,
}: {
  valor: string | null
  categorias: Categoria[]
  onChange: (nome: string | null) => void
}) {
  return (
    <Select value={valor ?? SEM_CATEGORIA} onValueChange={(v) => onChange(v === SEM_CATEGORIA ? null : v)}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder="Sem categoria" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
        {categorias.map((c) => (
          <SelectItem key={c.id} value={c.nome}>
            {c.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function CampoEntidade({ valor, onChange }: { valor: string; onChange: (v: "pessoal" | "empresa") => void }) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={valor}
      onValueChange={(v) => v && onChange(v as "pessoal" | "empresa")}
      className="w-full"
    >
      <ToggleGroupItem value="pessoal" className="flex-1">
        Pessoal
      </ToggleGroupItem>
      <ToggleGroupItem value="empresa" className="flex-1">
        Empresa
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

function LinhaCard({
  linha: l,
  grupoInfo,
  origem,
  categorias,
  onAlterar,
}: {
  linha: LinhaImportada
  grupoInfo: { antecipado: boolean; ultimaPresente: number; total: number } | null
  origem: LinhaImportada | null
  categorias: Categoria[]
  onAlterar: (campos: Partial<LinhaImportada>) => void
}) {
  const rotulo = ROTULO_TIPO[l.tipo]
  const podeFuturas =
    !!l.parcela && !!grupoInfo && !grupoInfo.antecipado && l.parcela.numero === grupoInfo.ultimaPresente && l.parcela.numero < l.parcela.total
  const desativada = !l.incluir

  return (
    <article className={cn("grid min-w-0 grid-cols-1 gap-3 rounded-xl border p-4 transition-opacity", desativada && "opacity-50")}>
      <header className="flex items-start gap-3">
        <Switch
          checked={l.incluir}
          disabled={l.tipo === "pagamento"}
          onCheckedChange={(v) => onAlterar({ incluir: v })}
          aria-label="Incluir na importação"
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className={rotulo.classe}>
              {l.tipo === "compra" ? null : <RotateCcwIcon className="size-3" />}
              {rotulo.texto}
            </Badge>
            {l.parcela && (
              <Badge variant="secondary" className="tabular-nums">
                {l.parcela.numero}/{l.parcela.total}
              </Badge>
            )}
            <span className="text-xs text-muted-foreground">linha {l.linhaArquivo}</span>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={l.descricaoOriginal}>
            {l.descricaoOriginal}
          </p>
        </div>
        <span
          className={cn(
            "font-semibold tabular-nums",
            l.tipo === "compra" ? "text-rose-400" : "text-emerald-400",
          )}
        >
          {l.tipo === "compra" ? "" : "− "}
          {formatarMoeda(l.valor)}
        </span>
      </header>

      {l.incluir && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_9rem_9rem]">
            <div className="col-span-2 grid gap-1.5 sm:col-span-1">
              <Label className="text-xs">Descrição</Label>
              <Input value={l.descricao} onChange={(e) => onAlterar({ descricao: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs">Valor</Label>
              <MoneyInput value={l.valor} onValueChange={(v) => v && onAlterar({ valor: v })} />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs">Data</Label>
              <Input type="date" value={l.data} onChange={(e) => e.target.value && onAlterar({ data: e.target.value })} />
            </div>
          </div>
          {l.tipo === "compra" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label className="text-xs">Categoria</Label>
                <CampoCategoria valor={l.categoriaNome} categorias={categorias} onChange={(n) => onAlterar({ categoriaNome: n })} />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs">De quem</Label>
                <CampoEntidade valor={l.entidade} onChange={(v) => onAlterar({ entidade: v })} />
              </div>
            </div>
          ) : origem ? (
            <p className="text-xs text-muted-foreground">
              Vinculado à compra <strong className="text-foreground">{origem.descricao}</strong> (linha {origem.linhaArquivo})
            </p>
          ) : null}
          {podeFuturas && (
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <Label className="font-normal">
                Lançar as parcelas {l.parcela!.numero + 1} a {l.parcela!.total} nas próximas faturas
              </Label>
              <Switch checked={l.lancarFuturas} onCheckedChange={(v) => onAlterar({ lancarFuturas: v })} />
            </div>
          )}
        </>
      )}
      <Avisos avisos={l.avisos} />
    </article>
  )
}

function GrupoParcelasCard({
  linhas,
  categorias,
  onAlterar,
}: {
  linhas: LinhaImportada[]
  categorias: Categoria[]
  onAlterar: (chaves: string[], campos: Partial<LinhaImportada>) => void
}) {
  const [aberto, setAberto] = useState(false)
  const primeira = linhas[0]
  const chaves = linhas.map((l) => l.chave)
  const incluidas = linhas.filter((l) => l.incluir)
  const numeros = linhas.map((l) => l.parcela!.numero)
  const total = incluidas.reduce((a, l) => a + l.valor, 0)
  const desativado = incluidas.length === 0

  return (
    <article className={cn("grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-violet-500/30 p-4", desativado && "opacity-50")}>
      <header className="flex items-start gap-3">
        <Switch
          checked={!desativado}
          onCheckedChange={(v) => onAlterar(chaves, { incluir: v })}
          aria-label="Incluir parcelas"
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="border-violet-500/40 text-violet-400">
              <LayersIcon className="size-3" /> {linhas.length} parcelas
            </Badge>
            <Badge variant="secondary" className="tabular-nums">
              {Math.min(...numeros)} a {Math.max(...numeros)} de {primeira.parcela!.total}
            </Badge>
          </div>
          <p className="mt-1 truncate text-sm font-medium">{primeira.descricao}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {linhas.length} × {formatarMoeda(primeira.valor)}
          </p>
        </div>
        <span className="font-semibold text-rose-400 tabular-nums">{formatarMoeda(total)}</span>
      </header>

      {!desativado && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label className="text-xs">Descrição (todas)</Label>
              <Input value={primeira.descricao} onChange={(e) => onAlterar(chaves, { descricao: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs">Categoria (todas)</Label>
              <CampoCategoria
                valor={primeira.categoriaNome}
                categorias={categorias}
                onChange={(n) => onAlterar(chaves, { categoriaNome: n })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs">De quem (todas)</Label>
              <CampoEntidade valor={primeira.entidade} onChange={(v) => onAlterar(chaves, { entidade: v })} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAberto(!aberto)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronDownIcon className={cn("size-3.5 transition-transform", aberto && "rotate-180")} />
            {aberto ? "Esconder parcelas" : "Ver cada parcela"}
          </button>
          {aberto && (
            <ul className="grid gap-1 rounded-lg border p-2">
              {linhas.map((l) => (
                <li key={l.chave} className="flex items-center gap-3 px-1 py-1 text-sm">
                  <Switch
                    checked={l.incluir}
                    onCheckedChange={(v) => onAlterar([l.chave], { incluir: v })}
                    aria-label={`Incluir parcela ${l.parcela!.numero}`}
                  />
                  <span className="w-12 tabular-nums">
                    {l.parcela!.numero}/{l.parcela!.total}
                  </span>
                  <span className="flex-1 text-xs text-muted-foreground">
                    {dataCurta(l.data)} · linha {l.linhaArquivo}
                  </span>
                  <span className="tabular-nums">{formatarMoeda(l.valor)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Avisos avisos={[...new Set(linhas.flatMap((l) => l.avisos))]} />
    </article>
  )
}
