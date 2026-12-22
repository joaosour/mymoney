// "No orçamento": o tipo (fixo, comum, eventual) e o nível (A a D) de um gasto, e as partes dele com
// outro nível (ex.: na compra do mês, o refrigerante é desejável). Normalmente vêm da categoria; aqui
// se troca só o deste gasto. Usado nos formulários de lançamento, nos detalhes, na Classificar e no
// Orçamento. Veja lib/orcamento.
import { useMemo, useState } from "react"
import { GaugeIcon, PlusIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { CampoCategoria } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { dataCurta } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { minhaParte } from "@/lib/divisao"
import { formatarMoeda } from "@/lib/format"
import { ehEmpresa } from "@/lib/modo"
import { classeDaCategoria, escolhaVazia, NIVEIS, NIVEIS_GASTO, partesValidas, TIPOS, TIPOS_GASTO, type EscolhaOrc, type NivelGasto, type ParteOrc, type TipoGasto } from "@/lib/orcamento"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export const COR_NIVEL: Record<NivelGasto, { barra: string; texto: string; chip: string }> = {
  A: { barra: "bg-emerald-500", texto: "text-emerald-300", chip: "border-emerald-500/50 bg-emerald-500/15 text-emerald-200" },
  B: { barra: "bg-sky-500", texto: "text-sky-300", chip: "border-sky-500/50 bg-sky-500/15 text-sky-200" },
  C: { barra: "bg-amber-400", texto: "text-amber-300", chip: "border-amber-400/50 bg-amber-400/15 text-amber-200" },
  D: { barra: "bg-rose-500", texto: "text-rose-300", chip: "border-rose-500/50 bg-rose-500/15 text-rose-200" },
}
export const COR_TIPO: Record<TipoGasto, string> = {
  fixo: "border-violet-500/50 bg-violet-500/15 text-violet-200",
  comum: "border-cyan-500/50 bg-cyan-500/15 text-cyan-200",
  eventual: "border-orange-500/50 bg-orange-500/15 text-orange-200",
}


type ComOrc = Transacao & { orc_tipo?: TipoGasto | null; orc_nivel?: NivelGasto | null; orc_partes?: ParteOrc[] | null }

/** Entra no orçamento pessoal? Despesa pessoal que não é troca/empréstimo */
export const entraNoOrcamento = (t: Pick<Transacao, "natureza" | "troca" | "entidade" | "etiquetas" | "categoria">) =>
  t.natureza === "despesa" && !t.troca && !ehEmpresa({ ...t, etiquetas: t.etiquetas ?? [] })

/** Tipo e nível que a categoria dá (para mostrar "Da categoria (Comum · A)") */
export function useClasseDaCategoria(categoriaId: string | null) {
  const categorias = useCategorias("despesa")
  const config = useConfiguracoes()
  const cats = useMemo(() => new Map((categorias.data ?? []).map((c) => [c.id, c])), [categorias.data])
  return classeDaCategoria(categoriaId, cats, config.data?.orcamento?.categorias)
}

export function BotaoOpcao({ ativo, onClick, cor, children, pequeno }: { ativo: boolean; onClick: () => void; cor?: string; children: React.ReactNode; pequeno?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "rounded-full border text-muted-foreground",
        pequeno ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        // Marcado: a cor do nível/tipo (os outros ficam na cor padrão, sem cor)
        ativo && (cor ?? "border-primary bg-primary/15 text-foreground"),
        ativo && "font-medium",
      )}
    >
      {children}
    </button>
  )
}

/** Escolher tipo, nível e as partes de outro nível. `total` = a minha parte do gasto */
export function EditorOrcamento({ valor, onChange, categoriaId, total, semPartes, grande }: { valor: EscolhaOrc; onChange: (e: EscolhaOrc) => void; categoriaId: string | null; total: number; semPartes?: boolean; /** Botões maiores (na janela) */ grande?: boolean }) {
  const daCategoria = useClasseDaCategoria(categoriaId)
  const nivelResto = valor.nivel ?? daCategoria.nivel
  const somaPartes = Math.round(valor.partes.reduce((s, p) => s + (p.valor || 0), 0) * 100) / 100
  const resto = Math.round((total - somaPartes) * 100) / 100
  const mudarParte = (i: number, campos: Partial<ParteOrc>) => onChange({ ...valor, partes: valor.partes.map((p, j) => (j === i ? { ...p, ...campos } : p)) })

  return (
    <div className="grid min-w-0 gap-2.5">
      <div className="grid gap-1">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Tipo</p>
        <div className="flex flex-wrap gap-1">
          <BotaoOpcao pequeno={!grande} ativo={valor.tipo === null} onClick={() => onChange({ ...valor, tipo: null })} cor={COR_TIPO[daCategoria.tipo]}>
            Da categoria ({TIPOS[daCategoria.tipo].nome})
          </BotaoOpcao>
          {TIPOS_GASTO.map((tp) => (
            <BotaoOpcao key={tp} pequeno={!grande} ativo={valor.tipo === tp} onClick={() => onChange({ ...valor, tipo: tp })} cor={COR_TIPO[tp]}>
              {TIPOS[tp].nome}
            </BotaoOpcao>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">{TIPOS[valor.tipo ?? daCategoria.tipo].desc}</p>
      </div>
      <div className="grid gap-1">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Nível</p>
        <div className="flex flex-wrap gap-1">
          <BotaoOpcao pequeno={!grande} ativo={valor.nivel === null} onClick={() => onChange({ ...valor, nivel: null })} cor={COR_NIVEL[daCategoria.nivel].chip}>
            Da categoria ({daCategoria.nivel})
          </BotaoOpcao>
          {NIVEIS_GASTO.map((n) => (
            <BotaoOpcao key={n} pequeno={!grande} ativo={valor.nivel === n} onClick={() => onChange({ ...valor, nivel: n })} cor={COR_NIVEL[n].chip}>
              {n} · {NIVEIS[n].nome}
            </BotaoOpcao>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">{NIVEIS[nivelResto].desc}</p>
      </div>

      {!semPartes && <div className="grid gap-1.5 rounded-lg border border-dashed p-2">
        <p className="text-[11px] text-muted-foreground">
          Tem coisa de outro nível nesta compra? Separe aqui (ex.: na compra do mês, R$ 30 de refrigerante e doce = C). O lançamento continua um só.
        </p>
        {valor.partes.map((p, i) => (
          <div key={i} className="grid gap-1 rounded-md bg-muted/30 p-1.5">
            <div className="flex items-center gap-1.5">
              <MoneyInput value={p.valor || null} onValueChange={(v) => mudarParte(i, { valor: v ?? 0 })} aria-label={`Valor da parte ${i + 1}`} className="h-8 w-28" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
              <div className="flex flex-1 flex-wrap gap-1">
                {NIVEIS_GASTO.map((n) => (
                  <BotaoOpcao key={n} pequeno ativo={p.nivel === n} onClick={() => mudarParte(i, { nivel: n })} cor={COR_NIVEL[n].chip}>
                    {n}
                  </BotaoOpcao>
                ))}
              </div>
              <button type="button" aria-label={`Tirar a parte ${i + 1}`} onClick={() => onChange({ ...valor, partes: valor.partes.filter((_, j) => j !== i) })} className="rounded p-1 text-muted-foreground hover:text-foreground">
                <XIcon className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <BotaoOpcao pequeno ativo={!p.tipo} onClick={() => mudarParte(i, { tipo: null })} cor={COR_TIPO[valor.tipo ?? daCategoria.tipo]}>
                Mesmo tipo
              </BotaoOpcao>
              {TIPOS_GASTO.map((tp) => (
                <BotaoOpcao key={tp} pequeno ativo={p.tipo === tp} onClick={() => mudarParte(i, { tipo: tp })} cor={COR_TIPO[tp]}>
                  {TIPOS[tp].nome}
                </BotaoOpcao>
              ))}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...valor, partes: [...valor.partes, { valor: 0, nivel: nivelResto === "C" ? "D" : "C" }] })}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted/40"
          >
            <PlusIcon className="size-3.5" /> Separar uma parte
          </button>
          {valor.partes.length > 0 && (
            <span className={cn("text-[11px] tabular-nums", resto < 0 ? "text-rose-300" : "text-muted-foreground")}>
              {resto < 0 ? `As partes passam do valor em ${formatarMoeda(-resto)}` : `O resto (${formatarMoeda(resto)}) fica ${nivelResto}`}
            </span>
          )}
        </div>
      </div>}
    </div>
  )
}

/** Texto curto do que foi escolhido (para a revisão): "Eventual · B Importante · R$ 30,00 C à parte" */
export function textoEscolha(e: EscolhaOrc) {
  return [e.tipo && TIPOS[e.tipo].nome, e.nivel && `${e.nivel} ${NIVEIS[e.nivel].nome}`, e.partes.length && e.partes.map((p) => `${formatarMoeda(p.valor)} ${p.nivel}`).join(", ") + " à parte"]
    .filter(Boolean)
    .join(" · ")
}

/** Bloco recolhido nos formulários de lançamento: "No orçamento: da categoria (Comum · A)" e o editor */
export function BlocoOrcamento({ valor, onChange, categoriaId, total, semPartes }: { valor: EscolhaOrc; onChange: (e: EscolhaOrc) => void; categoriaId: string | null; total: number; semPartes?: boolean }) {
  const [aberto, setAberto] = useState(!escolhaVazia(valor))
  const daCategoria = useClasseDaCategoria(categoriaId)
  if (daCategoria.fora) return null
  return (
    <div data-passo="orcamento" className="grid gap-2.5 rounded-lg border p-3">
      <div className="flex min-w-0 items-center gap-2">
        <GaugeIcon className="size-4 shrink-0 text-violet-300" />
        <span className="min-w-0 flex-1 text-sm">
          No orçamento
          <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            <EtiquetasOrc tipo={valor.tipo ?? daCategoria.tipo} nivel={valor.nivel ?? daCategoria.nivel} daCategoria={!valor.tipo && !valor.nivel} />
            {valor.partes.length > 0 && <span>{valor.partes.map((p) => `${formatarMoeda(p.valor)} ${p.nivel}`).join(", ")} à parte</span>}
          </span>
        </span>
        <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => setAberto((a) => !a)}>
          {aberto ? "Fechar" : "Mudar"}
        </Button>
      </div>
      {aberto && <EditorOrcamento valor={valor} onChange={onChange} categoriaId={categoriaId} total={total} semPartes={semPartes} />}
    </div>
  )
}


/** Etiquetas coloridas do tipo e do nível: dá para saber só pela cor, sem ler */
export function EtiquetasOrc({ tipo, nivel, daCategoria }: { tipo: TipoGasto; nivel: NivelGasto; daCategoria?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 align-middle">
      <span className={cn("rounded-full border px-1.5 py-px text-[10px] leading-4 font-medium", COR_TIPO[tipo])}>{TIPOS[tipo].nome}</span>
      <span className={cn("rounded-full border px-1.5 py-px text-[10px] leading-4 font-medium", COR_NIVEL[nivel].chip)}>
        {nivel} · {NIVEIS[nivel].nome}
      </span>
      {daCategoria && <span className="text-[10px] text-muted-foreground">da categoria</span>}
    </span>
  )
}

/** Texto curto: "Comum · A Essencial (da categoria)" */
function resumo(t: ComOrc, daCategoria: { tipo: TipoGasto; nivel: NivelGasto }) {
  const tipo = t.orc_tipo ?? daCategoria.tipo
  const nivel = t.orc_nivel ?? daCategoria.nivel
  const deonde = t.orc_tipo || t.orc_nivel ? "" : " (da categoria)"
  const partes = t.orc_partes?.length ? ` · ${t.orc_partes.map((p) => `${formatarMoeda(p.valor)} ${p.nivel}`).join(", ")} à parte` : ""
  return { tipo, nivel, texto: `${TIPOS[tipo].nome} · ${nivel} ${NIVEIS[nivel].nome}${deonde}${partes}` }
}

/** Seção nos detalhes do registro e na Classificar */
export function OrcamentoDoGasto({ item, compacto }: { item: Transacao; compacto?: boolean }) {
  // A tela de detalhe guarda uma cópia do registro: mostra já o que acabou de ser salvo
  const [salvo, setSalvo] = useState<Partial<ComOrc> | null>(null)
  const t = { ...(item as ComOrc), ...salvo }
  const daCategoria = useClasseDaCategoria(t.categoria_id)
  const [aberto, setAberto] = useState(false)
  if (!entraNoOrcamento(t) || daCategoria.fora) return null
  const r = resumo(t, daCategoria)
  return (
    <div className={cn("flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs", compacto && "border-dashed")}>
      <GaugeIcon className="size-4 shrink-0 text-violet-300" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="text-muted-foreground">No orçamento:</span>
          <EtiquetasOrc tipo={r.tipo} nivel={r.nivel} daCategoria={!t.orc_tipo && !t.orc_nivel} />
          {!!t.orc_partes?.length && (
            <span className="text-muted-foreground">{t.orc_partes.map((p) => `${formatarMoeda(p.valor)} ${p.nivel}`).join(", ")} à parte</span>
          )}
        </span>
      </span>
      <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => setAberto(true)}>
        Mudar
      </Button>
      <ReclassificarDialog item={aberto ? t : null} onFechar={() => setAberto(false)} onSalvo={setSalvo} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Janela: trocar o tipo, o nível e as partes (e, no Orçamento, a categoria) de um gasto

export function ReclassificarDialog({ item, onFechar, comCategoria, onSalvo }: { item: ComOrc | null; onFechar: () => void; comCategoria?: boolean; onSalvo?: (campos: Partial<ComOrc>) => void }) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-md">
        {item && <FormReclassificar item={item} onFechar={onFechar} comCategoria={comCategoria} onSalvo={onSalvo} />}
      </DialogContent>
    </Dialog>
  )
}

function FormReclassificar({ item, onFechar, comCategoria, onSalvo }: { item: ComOrc; onFechar: () => void; comCategoria?: boolean; onSalvo?: (campos: Partial<ComOrc>) => void }) {
  const [categoriaId, setCategoriaId] = useState<string | null>(item.categoria_id)
  const [escolha, setEscolha] = useState<EscolhaOrc>({ tipo: item.orc_tipo ?? null, nivel: item.orc_nivel ?? null, partes: item.orc_partes ?? [] })
  const [salvando, setSalvando] = useState(false)
  const total = minhaParte(item)
  const ok = partesValidas(escolha, total)

  async function salvar() {
    if (!supabase) return
    setSalvando(true)
    try {
      const campos = { orc_tipo: escolha.tipo, orc_nivel: escolha.nivel, orc_partes: escolha.partes.length ? escolha.partes : null, ...(comCategoria ? { categoria_id: categoriaId } : {}) }
      const marco = await marcoSeguro()
      const { error } = await supabase.from("transacoes").update(campos).eq("id", item.id)
      if (error) throw new Error(error.message)
      onSalvo?.(campos)
      await recarregarTudo()
      onFechar()
      avisarComDesfazer("Nível e tipo atualizados", marco)
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader className="min-w-0">
        <DialogTitle className="truncate">{nomeDe(item)}</DialogTitle>
        <DialogDescription className="text-xs">
          {formatarMoeda(total)} em {dataCurta(item.data)}. O tipo e o nível vêm da categoria; troque aqui só se este gasto for diferente.
        </DialogDescription>
      </DialogHeader>
      {comCategoria && (
        <div className="grid gap-1.5">
          <p className="text-xs font-medium">Categoria</p>
          <CampoCategoria tipo="despesa" valor={categoriaId} onChange={setCategoriaId} descricao={item.descricao} />
        </div>
      )}
      <EditorOrcamento grande valor={escolha} onChange={setEscolha} categoriaId={categoriaId} total={total} />
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando || !ok} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}
