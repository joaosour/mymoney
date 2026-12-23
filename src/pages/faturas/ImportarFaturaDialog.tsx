import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CopyCheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  LayersIcon,
  UploadIcon,
  SparklesIcon,
} from "lucide-react"
import { toast } from "sonner"

import { BancoLogo, infoBanco } from "@/components/BancoLogo"
import { BotaoConfigArea } from "@/components/BotaoConfigArea"
import { MoneyInput } from "@/components/MoneyInput"
import { SeletorDoDia } from "@/components/SeletorDoDia"
import { Badge } from "@/components/ui/badge"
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
import { buscarConferenciaImportacao, useCategorias, useImportarFatura } from "@/lib/api"
import { dataCurta, datasDaFatura, nomeCompetencia, nomeMes, partesISO, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import {
  analisar,
  FORMATOS_SUPORTADOS,
  diasEntre,
  lerArquivoFatura,
  marcarDuplicadas,
  secaoDaLinha,
  sobrasDoApp,
  totalDepois,
  vaiTrazer,
  type AnaliseImportacao,
  type ExistenteDoCartao,
  type LeituraArquivo,
  type LinhaImportada,
  type SobraDoApp,
} from "@/lib/importacao"
import { lerConfigImportar, useConfigImportar } from "@/lib/importarConfig"
import { CampoCategoriaDaLinha } from "@/components/campos"
import { idDaCategoria } from "@/lib/categorias"
import { useCategoriasDaImportacao } from "@/lib/categoriasDaImportacao"
import type { Cartao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { CartaoForm } from "./CartaoForm"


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
      <DialogContent className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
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

type Revisao = {
  cartao: Cartao
  analise: AnaliseImportacao
  linhas: LinhaImportada[]
  competencia: string
  importadoAntes: string[]
  /** O que o app já tem no cartão e a fatura (do app) que corresponde ao arquivo */
  existentes: ExistenteDoCartao[]
  faturaId: string | null
  /** Registros fora do arquivo que vão para a fatura seguinte */
  mover: string[]
}

const mesesEntre = (de: string, ate: string) => {
  const a = partesISO(de)
  const b = partesISO(ate)
  return (b.ano - a.ano) * 12 + b.mes - a.mes
}

/** O que muda de fatura ao importar. Trocou a fatura de destino à mão: a comparação não vale mais. */
function mudancasDaRevisao(r: Revisao) {
  if (r.competencia !== r.analise.competencia) return []
  const sobram = new Set(sobrasDoApp(r.linhas, r.existentes, r.faturaId).map((s) => s.registro.id))
  return [
    ...r.mover.filter((id) => sobram.has(id)).map((id) => ({ id, meses: 1 })),
    ...r.linhas.filter(vaiTrazer).map((l) => ({ id: l.parecido!.id, meses: mesesEntre(l.parecido!.outraFatura!, r.competencia) })),
  ]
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
  const comCategorias = useCategoriasDaImportacao()
  const [lendo, setLendo] = useState(false)
  const [leitura, setLeitura] = useState<LeituraArquivo | null>(null)
  const [escolhendoCartao, setEscolhendoCartao] = useState(false)
  const [revisao, setRevisao] = useState<Revisao | null>(null)

  async function prepararRevisao(l: LeituraArquivo, cartao: Cartao) {
    const analise = analisar(l, cartao)
    const datas = analise.linhas.map((x) => x.data).sort()
    const conf = await buscarConferenciaImportacao(
      cartao.id,
      analise.competencia,
      l.meta.arquivo,
      datas.length ? { inicio: datas[0], fim: datas[datas.length - 1] } : undefined,
    )
    setRevisao({
      cartao,
      analise,
      linhas: marcarDuplicadas(
        analise.linhas.map((l) => ({ ...l, apelido: conf.apelidos.get(l.descricao.trim().toLowerCase()) ?? null })),
        conf.existentes,
        conf.faturaId,
        lerConfigImportar().desmarcarParecidos,
      ),
      competencia: analise.competencia,
      importadoAntes: conf.anteriores,
      existentes: conf.existentes,
      faturaId: conf.faturaId,
      mover: [],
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
  const linhas = comCategorias(revisao.linhas, daCompra)
  return (
    <RevisaoItens
      revisao={{ ...revisao, linhas }}
      setRevisao={setRevisao}
      salvando={importar.isPending}
      onTrocarCartao={() => setEscolhendoCartao(true)}
      onVoltar={() => {
        setLeitura(null)
        setRevisao(null)
      }}
      onImportar={async () => {
        const incluidas = linhas.filter((l) => l.incluir && l.tipo !== "pagamento")
        const chaves = new Set(incluidas.map((l) => l.chave))
        try {
          const cartao = revisao.cartao
          const r = await importar.mutateAsync({
            cartao,
            competencia: revisao.competencia,
            arquivo: leitura.meta.arquivo,
            mudancas: mudancasDaRevisao(revisao),
            dadosBrutos: { meta: leitura.meta, conferencias: revisao.analise.conferencias, linhas },
            itens: incluidas.map((l) => ({
              chave: l.chave,
              tipo: l.tipo as "compra" | "estorno" | "credito",
              descricao: l.descricao.trim(),
              valor: l.valor,
              data: l.data,
              categoria_id: idDaCategoria(l, categorias.data ?? []),
              entidade: l.entidade,
              parcela: l.parcela,
              grupoParcela: l.grupoParcela,
              lancarFuturas: l.lancarFuturas,
              origemChave: l.origemChave && chaves.has(l.origemChave) ? l.origemChave : null,
              finalCartao: l.finalCartao,
              apelido: l.apelido?.trim() || null,
            })),
          })
          const mudaram = r.mudados ? `${r.mudados} ${r.mudados === 1 ? "registro mudou" : "registros mudaram"} de fatura` : ""
          toast.success(r.importados ? `${r.importados} ${r.importados === 1 ? "item importado" : "itens importados"}` : mudaram, {
            description: [r.futuras ? `+ ${r.futuras} parcelas futuras lançadas` : "", r.importados ? mudaram : ""].filter(Boolean).join(" · ") || undefined,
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
                    <BancoLogo banco={c.banco} de={c.id} tamanho="sm" /> {c.nome} {c.final_cartao ? `· final ${c.final_cartao}` : ""}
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
const daCompra = (l: LinhaImportada) => (l.tipo === "compra" ? { tipo: "despesa" as const, descricao: l.descricao } : null)
const semCategoria = (l: LinhaImportada) => l.tipo === "compra" && !l.categoriaNome
// O que a própria linha ou a seção já dizem não se repete
const avisosVisiveis = (l: LinhaImportada) =>
  l.avisos.filter((a) => !/^(Parece já lançado|Já existe um item igual|Sem categoria sugerida|Pagamento da fatura anterior)/.test(a))
const NO_FILTRO: Record<Filtro, (l: LinhaImportada) => boolean> = {
  todos: () => true,
  avisos: (l) => semCategoria(l) || avisosVisiveis(l).length > 0,
  parcelas: (l) => !!l.parcela,
  creditos: (l) => l.tipo !== "compra",
}

/** Parte da revisão que abre e fecha */
function Secao({
  titulo,
  resumo,
  inicioAberta,
  children,
}: {
  titulo: string
  resumo: string
  inicioAberta: boolean
  children: ReactNode
}) {
  const [aberta, setAberta] = useState(inicioAberta)
  return (
    <section className="mb-3 grid grid-cols-1 rounded-xl border">
      <button type="button" aria-expanded={aberta} onClick={() => setAberta(!aberta)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{titulo}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">{resumo}</span>
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberta && "rotate-180")} />
      </button>
      {aberta && <div className="grid grid-cols-1 gap-3 border-t p-3">{children}</div>}
    </section>
  )
}

function RevisaoItens({
  revisao,
  setRevisao,
  salvando,
  onTrocarCartao,
  onVoltar,
  onImportar,
}: {
  revisao: Revisao
  setRevisao: (r: Revisao) => void
  salvando: boolean
  onTrocarCartao: () => void
  onVoltar: () => void
  onImportar: () => void
}) {
  const { analise, linhas, competencia, cartao } = revisao
  const { meta } = analise
  const [filtro, setFiltro] = useState<Filtro>("todos")
  // Configurações da importação (engrenagem no topo): mudar "desmarcar o que já parece lançado"
  // vale na hora para os itens que têm um registro igual (mesmo valor e data)
  const cfg = useConfigImportar()
  const desmarcarAntes = useRef(cfg.desmarcarParecidos)
  useEffect(() => {
    if (desmarcarAntes.current === cfg.desmarcarParecidos) return
    desmarcarAntes.current = cfg.desmarcarParecidos
    setRevisao({ ...revisao, linhas: linhas.map((l) => (l.parecido?.dias === 0 ? { ...l, incluir: !cfg.desmarcarParecidos } : l)) })
  }, [cfg.desmarcarParecidos, linhas, revisao, setRevisao])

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
      sugeridas: compras.filter((l) => l.incluir && l.categoriaSugerida).length,
      duplicadas: linhas.filter((l) => l.duplicada).length,
      lancados: linhas.filter((l) => l.parecido?.dias === 0).length,
      futuras: incluidas.filter((l) => l.lancarFuturas && l.parcela).reduce((a, l) => a + (l.parcela!.total - l.parcela!.numero), 0),
    }
  }, [linhas])

  // O que está nesta fatura do app e não veio no arquivo (só vale para a fatura que o arquivo indica)
  const mesmaFatura = competencia === analise.competencia
  const sobras = useMemo(
    () => (mesmaFatura ? sobrasDoApp(linhas, revisao.existentes, revisao.faturaId) : []),
    [linhas, mesmaFatura, revisao.existentes, revisao.faturaId],
  )
  const mudancas = mudancasDaRevisao(revisao)
  const movidos = mudancas.filter((m) => m.meses === 1 && revisao.mover.includes(m.id)).map((m) => m.id)
  const totalBanco = analise.meta.totalDeclarado ?? analise.totalLido
  const totalNoApp = totalDepois(linhas, revisao.existentes, revisao.faturaId, movidos)

  const conferencias = [
    ...analise.conferencias,
    ...(sobras.length
      ? [
          {
            ok: movidos.length === sobras.length,
            texto: `${sobras.length} ${sobras.length === 1 ? "registro do app não está" : "registros do app não estão"} no arquivo do banco${movidos.length ? ` · ${movidos.length} ${movidos.length === 1 ? "vai" : "vão"} para ${nomeMes(somarMeses(competencia, 1))}` : ""}`,
          },
        ]
      : []),
    ...(mesmaFatura
      ? [
          Math.abs(totalNoApp - totalBanco) < 0.005
            ? { ok: true, texto: `Depois de importar, a fatura no app fica com ${formatarMoeda(totalNoApp)}, igual ao banco` }
            : {
                ok: false,
                texto: `Depois de importar, a fatura no app fica com ${formatarMoeda(totalNoApp)}: ${formatarMoeda(Math.abs(totalNoApp - totalBanco))} a ${totalNoApp > totalBanco ? "mais" : "menos"} que no banco`,
              },
        ]
      : []),
    { ok: stats.comCategoria === stats.compras, texto: stats.comCategoria === stats.compras ? "Todas as compras com categoria" : `${stats.compras - stats.comCategoria} de ${stats.compras} compras sem categoria` },
    ...(stats.sugeridas ? [{ ok: true, texto: `${stats.sugeridas} ${stats.sugeridas === 1 ? "categoria é palpite (✨): confira" : "categorias são palpite (✨): confira"}` }] : []),
    {
      ok: revisao.importadoAntes.length === 0,
      texto:
        (revisao.importadoAntes.length > 0
          ? `Este arquivo já foi importado ${revisao.importadoAntes.length}x (último em ${dataCurta(revisao.importadoAntes[0].slice(0, 10))})`
          : "Arquivo ainda não importado") + (stats.duplicadas > 0 ? ` · ${stats.duplicadas} item(ns) já existem na fatura` : ""),
    },
    ...(stats.lancados
      ? [
          {
            ok: true,
            texto: `${stats.lancados} item(ns) parecem já lançados (mesmo valor e data)${cfg.desmarcarParecidos ? ": vieram desmarcados" : ""}`,
          },
        ]
      : []),
  ]
  const pendencias = conferencias.filter((c) => !c.ok)
  const [verAnalise, setVerAnalise] = useState(false)
  const { fechamento, vencimento } = datasDaFatura(competencia, cartao.dia_fechamento, cartao.dia_vencimento)

  const { doArquivo, outra, lancados, pagamentos } = useMemo(() => {
    // Parcelas antecipadas da mesma compra ficam juntas: só saem dos novos se todas já estiverem no app
    const gruposNovos = new Set(linhas.filter((l) => l.grupoParcela && secaoDaLinha(l) === "importar").map((l) => l.grupoParcela))
    const secao = (l: LinhaImportada) => (l.grupoParcela && gruposNovos.has(l.grupoParcela) ? "importar" : secaoDaLinha(l))
    return {
      doArquivo: linhas.filter((l) => secao(l) === "importar"),
      outra: linhas.filter((l) => secao(l) === "outra"),
      lancados: linhas.filter((l) => secao(l) === "lancados"),
      pagamentos: linhas.filter((l) => secao(l) === "pagamento"),
    }
  }, [linhas])
  const filtros = (
    [
      ["todos", "Todos"],
      ["avisos", "Com avisos"],
      ["parcelas", "Parcelas"],
      ["creditos", "Créditos"],
    ] as [Filtro, string][]
  )
    .map(([id, rotulo]) => ({ id, rotulo, n: doArquivo.filter(NO_FILTRO[id]).length }))
    .filter((f) => f.id === "todos" || f.n > 0)
  // O filtro escolhido pode ficar vazio (ex.: resolveu o último aviso): volta para todos
  const filtroAtual = filtros.some((f) => f.id === filtro) ? filtro : "todos"

  const blocos = useMemo(() => {
    const visivel = NO_FILTRO[filtroAtual]
    const porGrupo = new Map<string, LinhaImportada[]>()
    for (const l of doArquivo) if (l.grupoParcela) porGrupo.set(l.grupoParcela, [...(porGrupo.get(l.grupoParcela) ?? []), l])
    const vistos = new Set<string>()
    const out: ({ tipo: "linha"; linha: LinhaImportada } | { tipo: "grupo"; chave: string; linhas: LinhaImportada[] })[] = []
    for (const l of doArquivo) {
      if (!visivel(l)) continue
      const grupo = l.grupoParcela ? porGrupo.get(l.grupoParcela)! : null
      if (grupo && grupo.length > 1) {
        if (vistos.has(l.grupoParcela!)) continue
        vistos.add(l.grupoParcela!)
        out.push({ tipo: "grupo", chave: l.grupoParcela!, linhas: [...grupo].sort((a, b) => a.parcela!.numero - b.parcela!.numero) })
      } else out.push({ tipo: "linha", linha: l })
    }
    // Agrupa por dia (na ordem em que os dias aparecem no arquivo); as parcelas ficam no dia da primeira
    const dias = new Map<string, typeof out>()
    for (const b of out) {
      const data = b.tipo === "grupo" ? b.linhas[0].data : b.linha.data
      dias.set(data, [...(dias.get(data) ?? []), b])
    }
    return [...dias.entries()].map(([data, lista]) => ({
      data,
      lista,
      marcaveis: lista.flatMap((b) => (b.tipo === "grupo" ? b.linhas : [b.linha])).filter((l) => l.tipo !== "pagamento"),
    }))
  }, [doArquivo, filtroAtual])

  // Marcar / desmarcar em grupo (o pagamento da fatura anterior nunca entra)
  const marcaveis = blocos.flatMap((d) => d.marcaveis)
  const marcadosVisiveis = marcaveis.filter((l) => l.incluir).length
  const marcar = (lista: LinhaImportada[], incluir: boolean) =>
    alterar(
      lista.map((l) => l.chave),
      { incluir },
    )
  const cartaoDaLinha = (l: LinhaImportada, mostrarData: boolean) => (
    <LinhaCard
      key={l.chave}
      linha={l}
      mostrarData={mostrarData}
      grupoInfo={analise.grupos.find((g) => g.chave === l.grupoParcela) ?? null}
      origem={linhas.find((o) => o.chave === l.origemChave) ?? null}
      mostrarProximos={cfg.mostrarProximos}
      onAlterar={(campos) => alterar([l.chave], campos)}
    />
  )
  const resumoDe = (lista: LinhaImportada[]) =>
    `${lista.length} ${lista.length === 1 ? "item" : "itens"} · ${formatarMoeda(lista.reduce((a, l) => a + (l.tipo === "compra" ? l.valor : -l.valor), 0))}`
  const lancadosMarcados = lancados.filter((l) => l.incluir).length
  const aTrazer = outra.filter(vaiTrazer).length

  return (
    <>
      <DialogHeader className="border-b p-5 pb-4">
        <DialogTitle className="flex min-w-0 items-center gap-2 pr-8">
          <FileTextIcon className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{meta.arquivo}</span>
          <BotaoConfigArea area="importar" sempre className="-my-1" />
        </DialogTitle>
        <DialogDescription>Revise os itens antes de importar. Nada foi salvo ainda.</DialogDescription>
      </DialogHeader>

      <div className="flex-1 overflow-x-hidden overflow-y-auto p-5">
        {/* Análise da leitura: só o que precisa de atenção; o resto, ao tocar */}
        <section className="mb-3 grid grid-cols-1 rounded-xl border">
          <button type="button" aria-expanded={verAnalise} onClick={() => setVerAnalise(!verAnalise)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
            {pendencias.length === 0 ? (
              <CheckCircle2Icon className="size-5 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangleIcon className="size-5 shrink-0 text-amber-400" />
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {pendencias.length === 0 ? "Tudo confere" : pendencias.length === 1 ? "1 ponto para conferir" : `${pendencias.length} pontos para conferir`}
              </span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                No banco {formatarMoeda(totalBanco)}
                {mesmaFatura && ` · no app ficará ${formatarMoeda(totalNoApp)}`}
              </span>
            </span>
            <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", verAnalise && "rotate-180")} />
          </button>
          {(verAnalise || pendencias.length > 0 || analise.erros.length > 0) && (
            <ul className="grid gap-1.5 border-t px-4 py-3 text-xs">
              {(verAnalise ? conferencias : pendencias).map((c) => (
                <li key={c.texto} className="flex items-start gap-2">
                  {c.ok ? (
                    <CheckCircle2Icon className="mt-px size-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangleIcon className="mt-px size-3.5 shrink-0 text-amber-400" />
                  )}
                  <span>{c.texto}</span>
                </li>
              ))}
              {analise.erros.map((e) => (
                <li key={e.origem + e.conteudo} className="ml-5 font-mono break-all text-amber-400">
                  {e.origem}: {e.motivo}: {e.conteudo}
                </li>
              ))}
              {verAnalise && (
                <>
                  {analise.avisosGerais.map((a) => (
                    <li key={a} className="ml-5 text-amber-400">
                      {a}
                    </li>
                  ))}
                  <li className="ml-5 text-muted-foreground">
                    Total lido no arquivo: {formatarMoeda(analise.totalLido)}.{" "}
                    {meta.totalDeclarado == null && "Confira com o total da fatura no app do banco: se bater, a leitura está completa. "}
                    Fatura detectada pelo {analise.origemCompetencia}.
                  </li>
                </>
              )}
            </ul>
          )}
        </section>

        {/* Cartão e fatura de destino */}
        <section className="mb-3 grid grid-cols-1 gap-2 rounded-xl border px-4 py-3">
          <div className="flex items-center gap-3">
            <BancoLogo banco={cartao.banco} de={cartao.id} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{nomeCompetencia(competencia)}</p>
              <p className="truncate text-xs text-muted-foreground">
                fecha {dataCurta(fechamento)} · vence {dataCurta(vencimento)}
              </p>
              <button type="button" onClick={onTrocarCartao} className="block max-w-full truncate text-xs text-primary underline-offset-4 hover:underline">
                {cartao.nome} · trocar cartão
              </button>
            </div>
            <Button variant="outline" size="icon" aria-label="Fatura anterior" onClick={() => setRevisao({ ...revisao, competencia: somarMeses(competencia, -1) })}>
              <ChevronLeftIcon />
            </Button>
            <Button variant="outline" size="icon" aria-label="Próxima fatura" onClick={() => setRevisao({ ...revisao, competencia: somarMeses(competencia, 1) })}>
              <ChevronRightIcon />
            </Button>
          </div>
          {!mesmaFatura && (
            <p className="text-xs text-amber-400">Fatura escolhida manualmente: a comparação com o que já está no app não vale para ela.</p>
          )}
        </section>

        {sobras.length > 0 && (
          <ForaDoArquivo
            sobras={sobras}
            mover={movidos}
            competencia={competencia}
            onMover={(ids) => setRevisao({ ...revisao, mover: ids })}
            onMesma={(s) => {
              const { registro: e, talvez } = s
              if (!talvez) return
              alterar([talvez.chave], {
                incluir: false,
                mesma: true,
                parecido: { id: e.id, descricao: e.apelido || e.descricao, data: e.data, dias: diasEntre(e.data, talvez.data) },
              })
            }}
          />
        )}

        {doArquivo.length > 0 ? (
          <Secao titulo="Para importar" resumo={`${resumoDe(doArquivo)} · ${doArquivo.filter((l) => l.incluir).length} marcados`} inicioAberta>
            {filtros.length > 1 && (
              <div className="trilho -mx-3 px-3 pb-1">
                <ToggleGroup type="single" variant="outline" size="sm" value={filtroAtual} onValueChange={(v) => v && setFiltro(v as Filtro)}>
                  {filtros.map((f) => (
                    <ToggleGroupItem key={f.id} value={f.id}>
                      {f.rotulo} ({f.n})
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            )}
            <button
              type="button"
              className="justify-self-end text-xs text-primary underline-offset-4 hover:underline"
              onClick={() => marcar(marcaveis, marcadosVisiveis < marcaveis.length)}
            >
              {marcadosVisiveis < marcaveis.length ? "Marcar todos" : "Desmarcar todos"}
              {filtroAtual !== "todos" && " deste filtro"}
            </button>
            {blocos.map((d) => (
              <div key={d.data} className="grid grid-cols-1 gap-1.5">
                <SeletorDoDia
                  data={d.data}
                  marcados={d.marcaveis.filter((l) => l.incluir).length}
                  total={d.marcaveis.length}
                  onMarcar={(v) => marcar(d.marcaveis, v)}
                />
                {d.lista.map((b) =>
                  b.tipo === "grupo" ? <GrupoParcelasCard key={b.chave} linhas={b.linhas} onAlterar={alterar} /> : cartaoDaLinha(b.linha, false),
                )}
              </div>
            ))}
          </Secao>
        ) : (
          <p className="mb-3 rounded-xl border px-4 py-3 text-sm text-muted-foreground">Nenhum item novo: tudo do arquivo já está no app.</p>
        )}

        {outra.length > 0 && (
          <Secao titulo="Lançados em outra fatura" resumo={`${resumoDe(outra)} · ${aTrazer} ${aTrazer === 1 ? "vem" : "vêm"} para esta`} inicioAberta>
            {outra.map((l) => cartaoDaLinha(l, true))}
          </Secao>
        )}
        {lancados.length > 0 && (
          <Secao
            titulo="Já lançados no app"
            resumo={`${resumoDe(lancados)} · ${lancadosMarcados ? `${lancadosMarcados} ${lancadosMarcados === 1 ? "marcado: vai" : "marcados: vão"} duplicar` : "não entram de novo"}`}
            // Algum marcado (configuração desligada): já abre, para não duplicar sem você ver
            inicioAberta={lancadosMarcados > 0}
          >
            {lancados.map((l) => cartaoDaLinha(l, true))}
          </Secao>
        )}
        {pagamentos.length > 0 && (
          <Secao titulo="Pagamento da fatura anterior" resumo={`${resumoDe(pagamentos)} · não entra`} inicioAberta={false}>
            {pagamentos.map((l) => cartaoDaLinha(l, true))}
          </Secao>
        )}
      </div>

      <footer data-acoes className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-popover px-4 pt-3 pb-[calc(var(--seguro-baixo,0px)+0.75rem)]">
        <p className="w-full truncate text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{stats.incluidas}</span> {stats.incluidas === 1 ? "item" : "itens"} · {formatarMoeda(stats.total)}
          {stats.futuras > 0 && ` · + ${stats.futuras} parcelas futuras`}
          {mudancas.length > 0 && ` · ${mudancas.length} ${mudancas.length === 1 ? "muda" : "mudam"} de fatura`}
        </p>
        <Button variant="outline" onClick={onVoltar}>
          Outro arquivo
        </Button>
        <Button className="min-w-0 flex-1" onClick={onImportar} disabled={salvando || (stats.incluidas === 0 && mudancas.length === 0)}>
          {salvando
            ? "Importando..."
            : stats.incluidas === 0 && mudancas.length > 0
              ? `Mudar ${mudancas.length} de fatura`
              : `Importar ${stats.incluidas} ${stats.incluidas === 1 ? "item" : "itens"}`}
        </Button>
      </footer>
    </>
  )
}

/** Está no app nesta fatura, mas o banco não cobrou: passar para a seguinte, deixar ou apontar o item igual */
function ForaDoArquivo({
  sobras,
  mover,
  competencia,
  onMover,
  onMesma,
}: {
  sobras: SobraDoApp[]
  mover: string[]
  competencia: string
  onMover: (ids: string[]) => void
  onMesma: (s: SobraDoApp) => void
}) {
  const seguinte = nomeMes(somarMeses(competencia, 1))
  // Os que podem ser um item do arquivo ficam fora do "todos": passar para a frente duplicaria a compra
  const todos = sobras.filter((s) => !s.talvez).map((s) => s.registro.id)
  const todosVao = todos.every((id) => mover.includes(id))
  return (
    <section className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
      <div>
        <h3 className="flex items-center gap-2 font-semibold">
          <AlertTriangleIcon className="size-4 shrink-0 text-amber-400" /> No app, mas não no arquivo ({sobras.length})
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Está na fatura de {nomeMes(competencia)} do app e o banco não cobrou nela. Se ficou para a próxima, passe para {seguinte}. Só muda
          quando você confirmar a importação.
        </p>
      </div>
      {todos.length > 1 && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => onMover(todosVao ? mover.filter((id) => !todos.includes(id)) : [...new Set([...mover, ...todos])])}
        >
          {todosVao ? "Deixar todos aqui" : `Passar os ${todos.length} para ${seguinte}`}
        </Button>
      )}
      {sobras.map((s) => {
        const e = s.registro
        const nome = e.apelido || e.descricao
        const vai = mover.includes(e.id)
        return (
          <article key={e.id} className="grid grid-cols-1 gap-2.5 rounded-lg border bg-background p-3">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium break-words">{nome}</p>
                <p className="text-xs text-muted-foreground">
                  {dataCurta(e.data)}
                  {e.parcela && ` · parcela ${e.parcela.numero}/${e.parcela.total}`}
                  {e.importado ? " · importado" : " · lançado no app"}
                </p>
              </div>
              <span className={cn("shrink-0 font-semibold whitespace-nowrap tabular-nums", e.estorno ? "text-emerald-400" : "text-rose-400")}>
                {e.estorno ? "− " : ""}
                {formatarMoeda(e.valor)}
              </span>
            </div>
            {s.talvez ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
                <span className="min-w-0 flex-1 basis-40 break-words">
                  O arquivo tem “{s.talvez.descricao}” de mesmo valor em {dataCurta(s.talvez.data)}. É a mesma compra?
                </span>
                <Button variant="outline" size="sm" className="h-7" onClick={() => onMesma(s)}>
                  É a mesma
                </Button>
              </div>
            ) : (
              s.depoisDoArquivo && (
                <p className="text-xs text-amber-200">Feita depois da última compra do arquivo: deve vir na fatura de {seguinte}.</p>
              )
            )}
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={vai ? "mover" : "deixar"}
              onValueChange={(v) => v && onMover(v === "mover" ? [...mover, e.id] : mover.filter((id) => id !== e.id))}
              className="w-full"
            >
              <ToggleGroupItem value="deixar" className="flex-1">
                Deixar aqui
              </ToggleGroupItem>
              <ToggleGroupItem value="mover" className="flex-1">
                <ArrowRightIcon /> Para {seguinte}
              </ToggleGroupItem>
            </ToggleGroup>
            {vai && e.parcela && e.parcela.numero < e.parcela.total && (
              <p className="text-xs text-muted-foreground">As parcelas seguintes também andam um mês.</p>
            )}
          </article>
        )
      })}
    </section>
  )
}

const ROTULO_TIPO: Record<LinhaImportada["tipo"], string> = { compra: "Compra", estorno: "Estorno", credito: "Crédito", pagamento: "Pagamento" }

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
  mostrarProximos,
  mostrarData,
  onAlterar,
}: {
  linha: LinhaImportada
  /** Fora da lista por dia, a data vai na própria linha */
  mostrarData: boolean
  /** Mostrar também o registro de mesmo valor com 1 dia de diferença (letra pequena) */
  mostrarProximos: boolean
  grupoInfo: { antecipado: boolean; ultimaPresente: number; total: number } | null
  origem: LinhaImportada | null
  onAlterar: (campos: Partial<LinhaImportada>) => void
}) {
  const rotulo = ROTULO_TIPO[l.tipo]
  const podeFuturas =
    !!l.parcela && !!grupoInfo && !grupoInfo.antecipado && l.parcela.numero === grupoInfo.ultimaPresente && l.parcela.numero < l.parcela.total

  const [aberto, setAberto] = useState(false)
  const detalhes = [
    mostrarData ? dataCurta(l.data) : "",
    l.tipo === "compra" ? "" : rotulo,
    l.parcela ? `${l.parcela.numero}/${l.parcela.total}` : "",
    l.categoriaNome ?? "",
    l.entidade === "empresa" ? "Empresa" : "",
    l.incluir && podeFuturas && l.lancarFuturas ? `+ ${l.parcela!.total - l.parcela!.numero} futuras` : "",
  ].filter(Boolean)
  const faltaCategoria = l.incluir && semCategoria(l)

  return (
    <article className="grid min-w-0 grid-cols-1 gap-2.5 rounded-lg border px-3 py-2.5">
      <header className={cn("flex items-center gap-3 transition-opacity", !l.incluir && !l.trazer && "opacity-60")}>
        {l.tipo !== "pagamento" && (
          <Switch checked={l.incluir} onCheckedChange={(v) => onAlterar({ incluir: v })} aria-label={`Incluir ${l.apelido || l.descricao}`} />
        )}
        <button type="button" aria-expanded={aberto} onClick={() => setAberto(!aberto)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{l.apelido || l.descricao}</span>
            <span className="block truncate text-xs text-muted-foreground tabular-nums">
              {faltaCategoria && <span className="text-amber-400">Sem categoria{detalhes.length > 0 && " · "}</span>}
              {l.categoriaSugerida && l.categoriaNome && <SparklesIcon className="mr-1 inline size-3 text-amber-300" aria-label="Categoria sugerida" />}
              {detalhes.join(" · ")}
            </span>
          </span>
          <span className={cn("shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums", l.tipo === "compra" ? "text-rose-400" : "text-emerald-400")}>
            {l.tipo === "compra" ? "" : "− "}
            {formatarMoeda(l.valor)}
          </span>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
        </button>
      </header>

      {/* Registro do app que parece ser esta mesma compra (sem esmaecer) */}
      {l.parecido?.dias === 0 && (
        <p className="-mt-1 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
          <CopyCheckIcon className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 break-words">No app: “{l.parecido.descricao}”, mesmo valor e data</span>
        </p>
      )}
      {l.parecido?.dias === 0 && l.parecido.outraFatura && !l.incluir && (
        <div className="-mt-1 flex items-center justify-between gap-3 rounded-lg border p-3">
          <Label className="font-normal">
            Está na fatura de {nomeMes(l.parecido.outraFatura)}. Trazer para a deste arquivo
          </Label>
          <Switch checked={!!l.trazer} onCheckedChange={(v) => onAlterar({ trazer: v })} />
        </div>
      )}
      {l.parecido && l.parecido.dias > 0 && !l.incluir && (
        <p className="-mt-1 text-[11px] leading-snug break-words text-muted-foreground">
          No app: “{l.parecido.descricao}”, em {dataCurta(l.parecido.data)}. Não entra de novo.
        </p>
      )}
      {l.parecido?.dias === 1 && l.incluir && mostrarProximos && (
        <p className="-mt-1 text-[10px] leading-snug break-words text-muted-foreground/80">
          Mesmo valor em {dataCurta(l.parecido.data)} (1 dia de diferença): “{l.parecido.descricao}”
        </p>
      )}

      {aberto && (
        <p className="font-mono text-[11px] break-words text-muted-foreground">
          {l.descricaoOriginal} ({l.origem})
        </p>
      )}
      {aberto && l.incluir && (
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
                <CampoCategoriaDaLinha tipo="despesa" linha={l} descricao={l.descricao} onAlterar={onAlterar} />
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
      <Avisos avisos={avisosVisiveis(l)} />
    </article>
  )
}

function GrupoParcelasCard({
  linhas,
  onAlterar,
}: {
  linhas: LinhaImportada[]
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
              <CampoCategoriaDaLinha tipo="despesa" linha={primeira} descricao={primeira.descricao} onAlterar={(c) => onAlterar(chaves, c)} />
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
