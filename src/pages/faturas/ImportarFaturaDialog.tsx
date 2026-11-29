import { useMemo, useRef, useState } from "react"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  LayersIcon,
  RotateCcwIcon,
  UploadIcon,
} from "lucide-react"
import { toast } from "sonner"

import { BancoLogo, infoBanco } from "@/components/BancoLogo"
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
import { dataCurta, datasDaFatura, nomeCompetencia, partesISO, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import {
  analisar,
  FORMATOS_SUPORTADOS,
  lerArquivoFatura,
  type AnaliseImportacao,
  type LeituraArquivo,
  type LinhaImportada,
} from "@/lib/importacao"
import type { Cartao, Categoria } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { CartaoForm } from "./CartaoForm"

const SEM_CATEGORIA = "__nenhuma__"

export function ImportarFaturaDialog({
  open,
  onOpenChange,
  cartoes,
  onImportado,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  cartoes: Cartao[]
  onImportado: (cartao: Cartao, competencia: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94svh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        {open && <Importador cartoes={cartoes} onClose={() => onOpenChange(false)} onImportado={onImportado} />}
      </DialogContent>
    </Dialog>
  )
}

/**
 * O cartão é reconhecido só pelo banco: físico, virtual, temporário ou adicional
 * do mesmo banco caem todos no mesmo cartão (e na mesma fatura).
 */
function acharCartao(leitura: LeituraArquivo, cartoes: Cartao[]) {
  return cartoes.find((c) => c.banco === leitura.meta.banco) ?? null
}

function chaveDuplicata(data: string, valor: number, descricao: string) {
  return `${data}|${valor.toFixed(2)}|${descricao.trim().toLowerCase()}`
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
    return { ...l, duplicada: true, incluir: false, avisos: [...l.avisos, "Já existe um item igual nesta fatura (desmarcado para não duplicar)."] }
  })
}

type Revisao = {
  cartao: Cartao
  analise: AnaliseImportacao
  linhas: LinhaImportada[]
  competencia: string
  importadoAntes: string[]
}

function Importador({
  cartoes,
  onClose,
  onImportado,
}: {
  cartoes: Cartao[]
  onClose: () => void
  onImportado: (cartao: Cartao, competencia: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const categorias = useCategorias("despesa")
  const importar = useImportarFatura()
  const [lendo, setLendo] = useState(false)
  const [leitura, setLeitura] = useState<LeituraArquivo | null>(null)
  const [escolhendoCartao, setEscolhendoCartao] = useState(false)
  const [revisao, setRevisao] = useState<Revisao | null>(null)

  async function prepararRevisao(l: LeituraArquivo, cartao: Cartao) {
    const analise = analisar(l, cartao)
    const conf = await buscarConferenciaImportacao(cartao.id, analise.competencia, l.meta.arquivo)
    setRevisao({
      cartao,
      analise,
      linhas: marcarDuplicadas(
        analise.linhas.map((l) => ({ ...l, apelido: conf.apelidos.get(l.descricao.trim().toLowerCase()) ?? null })),
        conf.existentes,
      ),
      competencia: analise.competencia,
      importadoAntes: conf.anteriores,
    })
    setEscolhendoCartao(false)
  }

  async function carregar(arquivo: File) {
    setLendo(true)
    try {
      const l = await lerArquivoFatura(arquivo)
      if (l.linhas.length === 0) {
        toast.error("Nenhum lançamento encontrado no arquivo", {
          description: l.erros.length ? `${l.erros.length} linha(s) com erro.` : "O arquivo parece vazio.",
        })
        return
      }
      setLeitura(l)
      const cartao = acharCartao(l, cartoes)
      if (cartao) await prepararRevisao(l, cartao)
      else setEscolhendoCartao(true)
    } catch (e) {
      toast.error("Não foi possível ler o arquivo", { description: (e as Error).message })
    } finally {
      setLendo(false)
    }
  }

  // ---------- 1. Escolher arquivo ----------
  if (!leitura) {
    return (
      <>
        <DialogHeader className="p-6 pb-2">
          <DialogTitle>Importar fatura</DialogTitle>
          <DialogDescription>{FORMATOS_SUPORTADOS}. O cartão é reconhecido pelo arquivo.</DialogDescription>
        </DialogHeader>
        <div className="p-6 pt-2">
          <button
            type="button"
            disabled={lendo}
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
              <p className="font-medium">{lendo ? "Lendo arquivo..." : "Escolher arquivo (.csv ou .pdf)"}</p>
              <p className="mt-1 text-sm text-muted-foreground">ou arraste o arquivo para cá</p>
            </div>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.pdf,text/csv,application/pdf"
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

  // ---------- 2. Cartão (quando não foi reconhecido, ou ao trocar) ----------
  if (escolhendoCartao || !revisao) {
    return (
      <EscolhaCartao
        leitura={leitura}
        cartoes={cartoes}
        onVoltar={() => {
          setLeitura(null)
          setEscolhendoCartao(false)
          setRevisao(null)
        }}
        onEscolhido={(c) => void prepararRevisao(leitura, c)}
      />
    )
  }

  // ---------- 3. Revisão ----------
  return (
    <RevisaoItens
      revisao={revisao}
      setRevisao={setRevisao}
      categorias={categorias.data ?? []}
      salvando={importar.isPending}
      onTrocarCartao={() => setEscolhendoCartao(true)}
      onVoltar={() => {
        setLeitura(null)
        setRevisao(null)
      }}
      onImportar={async () => {
        const porNome = new Map((categorias.data ?? []).map((c) => [c.nome, c.id]))
        const incluidas = revisao.linhas.filter((l) => l.incluir && l.tipo !== "pagamento")
        const chaves = new Set(incluidas.map((l) => l.chave))
        try {
          const cartao = revisao.cartao
          const r = await importar.mutateAsync({
            cartao,
            competencia: revisao.competencia,
            arquivo: leitura.meta.arquivo,
            dadosBrutos: { meta: leitura.meta, conferencias: revisao.analise.conferencias, linhas: revisao.linhas },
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
              origemChave: l.origemChave && chaves.has(l.origemChave) ? l.origemChave : null,
              finalCartao: l.finalCartao,
              apelido: l.apelido?.trim() || null,
            })),
          })
          toast.success(`${r.importados} itens importados`, {
            description: r.futuras ? `+ ${r.futuras} parcelas futuras lançadas` : undefined,
          })
          onImportado(cartao, revisao.competencia)
          onClose()
        } catch (e) {
          toast.error("A importação falhou", { description: (e as Error).message })
        }
      }}
    />
  )
}

// ---------------- Cartão ----------------

function EscolhaCartao({
  leitura,
  cartoes,
  onVoltar,
  onEscolhido,
}: {
  leitura: LeituraArquivo
  cartoes: Cartao[]
  onVoltar: () => void
  onEscolhido: (c: Cartao) => void
}) {
  const { meta } = leitura
  const banco = infoBanco(meta.banco)
  const [modo, setModo] = useState<"novo" | "existente">("novo")
  const [escolhido, setEscolhido] = useState(cartoes[0]?.id ?? "")
  const vencDia = meta.vencimento ? partesISO(meta.vencimento).dia : undefined
  const produto = meta.nomeProduto
    ? " " + meta.nomeProduto.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase())
    : ""

  return (
    <>
      <DialogHeader className="border-b p-5 pb-4">
        <DialogTitle className="flex items-center gap-2">
          <BancoLogo banco={meta.banco} tamanho="sm" /> Fatura {banco.nome}
        </DialogTitle>
        <DialogDescription>
          {meta.arquivo} · {leitura.linhas.length} lançamentos
        </DialogDescription>
      </DialogHeader>
      <div className="flex-1 overflow-x-hidden overflow-y-auto p-5">
        <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm">
          Não encontrei um cartão cadastrado para esta fatura. Cadastre agora (os campos já vêm preenchidos com os dados da
          fatura; confira) ou escolha um cartão existente.
        </p>
        {cartoes.length > 0 && (
          <ToggleGroup type="single" variant="outline" value={modo} onValueChange={(v) => v && setModo(v as typeof modo)} className="mb-4 w-full">
            <ToggleGroupItem value="novo" className="flex-1">
              Cadastrar cartão
            </ToggleGroupItem>
            <ToggleGroupItem value="existente" className="flex-1">
              Usar cartão existente
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        {modo === "novo" ? (
          <CartaoForm
            inicial={{
              nome: `${banco.nome}${produto}`,
              banco: meta.banco,
              final_cartao: meta.finais[0] ?? null,
              dia_fechamento: meta.diaFechamentoSugerido ?? undefined,
              dia_vencimento: vencDia,
              limite: meta.limite,
            }}
            textoSalvar="Cadastrar e continuar"
            onCancelar={onVoltar}
            onSalvo={onEscolhido}
          />
        ) : (
          <div className="grid gap-4">
            <Select value={escolhido} onValueChange={setEscolhido}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cartoes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <BancoLogo banco={c.banco} tamanho="sm" /> {c.nome} {c.final_cartao ? `· final ${c.final_cartao}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {cartoes.find((c) => c.id === escolhido)?.banco !== meta.banco && (
              <p className="flex items-start gap-2 text-sm text-amber-400">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" /> Este cartão é de outro banco. Confira antes de continuar.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onVoltar}>
                Outro arquivo
              </Button>
              <Button
                disabled={!escolhido}
                onClick={() => {
                  const c = cartoes.find((x) => x.id === escolhido)
                  if (c) onEscolhido(c)
                }}
              >
                Continuar
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

// ---------------- Revisão ----------------

type Filtro = "todos" | "avisos" | "parcelas" | "creditos"

function RevisaoItens({
  revisao,
  setRevisao,
  categorias,
  salvando,
  onTrocarCartao,
  onVoltar,
  onImportar,
}: {
  revisao: Revisao
  setRevisao: (r: Revisao) => void
  categorias: Categoria[]
  salvando: boolean
  onTrocarCartao: () => void
  onVoltar: () => void
  onImportar: () => void
}) {
  const { analise, linhas, competencia, cartao } = revisao
  const { meta } = analise
  const [filtro, setFiltro] = useState<Filtro>("todos")

  function alterar(chaves: string[], campos: Partial<LinhaImportada>) {
    const set = new Set(chaves)
    setRevisao({ ...revisao, linhas: linhas.map((l) => (set.has(l.chave) ? { ...l, ...campos } : l)) })
  }

  const stats = useMemo(() => {
    const incluidas = linhas.filter((l) => l.incluir && l.tipo !== "pagamento")
    const compras = linhas.filter((l) => l.tipo === "compra")
    return {
      incluidas: incluidas.length,
      total: Math.round(incluidas.reduce((a, l) => a + (l.tipo === "compra" ? l.valor : -l.valor), 0) * 100) / 100,
      compras: compras.length,
      comCategoria: compras.filter((l) => l.categoriaNome).length,
      duplicadas: linhas.filter((l) => l.duplicada).length,
      comAviso: linhas.filter((l) => l.avisos.length > 0).length,
      futuras: incluidas.filter((l) => l.lancarFuturas && l.parcela).reduce((a, l) => a + (l.parcela!.total - l.parcela!.numero), 0),
    }
  }, [linhas])

  const conferencias = [
    ...analise.conferencias,
    { ok: stats.comCategoria === stats.compras, texto: `Categoria sugerida para ${stats.comCategoria} de ${stats.compras} compras` },
    {
      ok: stats.duplicadas === 0 && revisao.importadoAntes.length === 0,
      texto:
        (revisao.importadoAntes.length > 0
          ? `Este arquivo já foi importado ${revisao.importadoAntes.length}x (último em ${dataCurta(revisao.importadoAntes[0].slice(0, 10))})`
          : "Arquivo ainda não importado") + (stats.duplicadas > 0 ? ` · ${stats.duplicadas} item(ns) já existem na fatura` : ""),
    },
  ]
  const tudoOk = conferencias.every((c) => c.ok)
  const { fechamento, vencimento } = datasDaFatura(competencia, cartao.dia_fechamento, cartao.dia_vencimento)

  const blocos = useMemo(() => {
    const visivel = (l: LinhaImportada) =>
      filtro === "avisos" ? l.avisos.length > 0 : filtro === "parcelas" ? !!l.parcela : filtro === "creditos" ? l.tipo !== "compra" : true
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
        out.push({ tipo: "grupo", chave: l.grupoParcela!, linhas: [...grupo].sort((a, b) => a.parcela!.numero - b.parcela!.numero) })
      } else out.push({ tipo: "linha", linha: l })
    }
    return out
  }, [linhas, filtro])

  return (
    <>
      <DialogHeader className="border-b p-5 pb-4">
        <DialogTitle className="flex min-w-0 items-center gap-2">
          <FileTextIcon className="size-5 shrink-0 text-muted-foreground" />
          <span className="truncate">{meta.arquivo}</span>
        </DialogTitle>
        <DialogDescription>Revise os itens antes de importar. Nada foi salvo ainda.</DialogDescription>
      </DialogHeader>

      <div className="flex-1 overflow-x-hidden overflow-y-auto p-5">
        {/* Análise da leitura */}
        <section className="mb-5 grid gap-3 rounded-xl border p-4">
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
            {analise.erros.map((e) => (
              <li key={e.origem + e.conteudo} className="ml-6 font-mono text-xs break-all text-amber-400">
                {e.origem}: {e.motivo}: {e.conteudo}
              </li>
            ))}
            {analise.avisosGerais.map((a) => (
              <li key={a} className="ml-6 text-xs text-amber-400">
                {a}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2.5">
            <div>
              <p className="text-xs text-muted-foreground">Total lido no arquivo</p>
              <p className="text-xl font-semibold tabular-nums">{formatarMoeda(analise.totalLido)}</p>
            </div>
            <p className="max-w-64 text-xs text-muted-foreground">
              {meta.totalDeclarado != null
                ? `A fatura informa ${formatarMoeda(meta.totalDeclarado)}${meta.vencimento ? `, vencimento ${dataCurta(meta.vencimento)}` : ""}.`
                : "Confira com o total da fatura no app do banco: se bater, a leitura está completa."}
            </p>
          </div>
        </section>

        {/* Cartão e fatura de destino */}
        <section className="mb-5 grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
          <div className="flex items-center gap-3">
            <BancoLogo banco={cartao.banco} />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Cartão</p>
              <p className="truncate font-semibold">{cartao.nome}</p>
              <button type="button" onClick={onTrocarCartao} className="text-xs text-primary underline-offset-4 hover:underline">
                Trocar cartão
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Fatura de destino</p>
              <p className="font-semibold">{nomeCompetencia(competencia)}</p>
              <p className="text-xs text-muted-foreground">
                fecha {dataCurta(fechamento)} · vence {dataCurta(vencimento)}
              </p>
            </div>
            <div className="flex gap-1">
              <Button variant="outline" size="icon" aria-label="Fatura anterior" onClick={() => setRevisao({ ...revisao, competencia: somarMeses(competencia, -1) })}>
                <ChevronLeftIcon />
              </Button>
              <Button variant="outline" size="icon" aria-label="Próxima fatura" onClick={() => setRevisao({ ...revisao, competencia: somarMeses(competencia, 1) })}>
                <ChevronRightIcon />
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {competencia === analise.competencia ? `Fatura detectada pelo ${analise.origemCompetencia}.` : "Fatura escolhida manualmente."}
          </p>
        </section>

        <div className="trilho -mx-5 mb-3 px-5 pb-1">
          <ToggleGroup type="single" variant="outline" size="sm" value={filtro} onValueChange={(v) => v && setFiltro(v as Filtro)}>
            <ToggleGroupItem value="todos">Todos ({linhas.length})</ToggleGroupItem>
            <ToggleGroupItem value="avisos">Com avisos ({stats.comAviso})</ToggleGroupItem>
            <ToggleGroupItem value="parcelas">Parcelas</ToggleGroupItem>
            <ToggleGroupItem value="creditos">Créditos</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {blocos.map((b) =>
            b.tipo === "grupo" ? (
              <GrupoParcelasCard key={b.chave} linhas={b.linhas} categorias={categorias} onAlterar={alterar} />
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

function CampoCategoriaNome({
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
          <SelectItem key={c.id} value={c.nome} className={c.nivel ? "pl-6" : undefined}>
            {c.rotulo}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function CampoEntidade({ valor, onChange }: { valor: string; onChange: (v: "pessoal" | "empresa") => void }) {
  return (
    <ToggleGroup type="single" variant="outline" value={valor} onValueChange={(v) => v && onChange(v as "pessoal" | "empresa")} className="w-full">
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

  return (
    <article className={cn("grid min-w-0 grid-cols-1 gap-3 rounded-xl border p-4 transition-opacity", !l.incluir && "opacity-50")}>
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
            <span className="text-xs text-muted-foreground">{l.origem}</span>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={l.descricaoOriginal}>
            {l.descricaoOriginal}
          </p>
        </div>
        <span className={cn("shrink-0 font-semibold whitespace-nowrap tabular-nums", l.tipo === "compra" ? "text-rose-400" : "text-emerald-400")}>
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
            <div className="col-span-2 grid gap-1.5 sm:col-span-3">
              <Label className="text-xs">Nome personalizado{l.apelido ? "" : " (opcional)"}</Label>
              <Input
                placeholder="Como você quer ver esta compra"
                value={l.apelido ?? ""}
                onChange={(e) => onAlterar({ apelido: e.target.value || null })}
              />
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
                <CampoCategoriaNome valor={l.categoriaNome} categorias={categorias} onChange={(n) => onAlterar({ categoriaNome: n })} />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs">De quem</Label>
                <CampoEntidade valor={l.entidade} onChange={(v) => onAlterar({ entidade: v })} />
              </div>
            </div>
          ) : origem ? (
            <p className="text-xs text-muted-foreground">
              Vinculado à compra <strong className="text-foreground">{origem.descricao}</strong> ({origem.origem})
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
        <Switch checked={!desativado} onCheckedChange={(v) => onAlterar(chaves, { incluir: v })} aria-label="Incluir parcelas" className="mt-0.5" />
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
        <span className="shrink-0 font-semibold whitespace-nowrap text-rose-400 tabular-nums">{formatarMoeda(total)}</span>
      </header>

      {!desativado && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label className="text-xs">Nome personalizado (todas)</Label>
              <Input
                placeholder={primeira.descricao}
                value={primeira.apelido ?? ""}
                onChange={(e) => onAlterar(chaves, { apelido: e.target.value || null })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs">Categoria (todas)</Label>
              <CampoCategoriaNome valor={primeira.categoriaNome} categorias={categorias} onChange={(n) => onAlterar(chaves, { categoriaNome: n })} />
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
                  <Switch checked={l.incluir} onCheckedChange={(v) => onAlterar([l.chave], { incluir: v })} aria-label={`Incluir parcela ${l.parcela!.numero}`} />
                  <span className="w-12 tabular-nums">
                    {l.parcela!.numero}/{l.parcela!.total}
                  </span>
                  <span className="flex-1 text-xs text-muted-foreground">
                    {dataCurta(l.data)} · {l.origem}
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
