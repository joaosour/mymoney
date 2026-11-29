// Adição rápida: um campo por vez, Enter avança, revisão e salvar em segundo plano.
// Serve para lançamento na conta e para compra no cartão; os passos são configuráveis
// (Configurações → Preferências) e o resto fica em "Mais campos", recolhido.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CreditCardIcon,
  Loader2Icon,
  PencilIcon,
  RotateCcwIcon,
  Settings2Icon,
  Trash2Icon,
  WalletIcon,
  XIcon,
} from "lucide-react"
import { useNavigate } from "react-router"

import { BancoLogo } from "@/components/BancoLogo"
import { ChipsCategoria } from "@/components/ChipsCategoria"
import { MoneyInput } from "@/components/MoneyInput"
import { contaSalva } from "@/components/SeletorConta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCartoes, useCriarCompra } from "@/lib/api"
import { ADICAO_RAPIDA_PADRAO, useConfiguracoes, type PassoCartao, type PassoConta } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { competenciaDaData, dataCurta, ehDataValida, hojeISO, nomeCompetencia } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import type { Cartao, Conta, Entidade } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { dividirEmParcelas } from "@/pages/faturas/CompraDialog"

export type ModoRapido = "conta" | "cartao"
type Passo = PassoConta | PassoCartao

type Form = {
  descricao: string
  tipo: "despesa" | "receita"
  valor: number | null
  data: string
  categoria_id: string | null
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade | null
  observacao: string
  parcelas: number
}

type NaFila = { id: string; modo: ModoRapido; dados: Form; estado: "salvando" | "erro" | "rascunho"; erro?: string }

const NOMES_PASSO: Record<Passo, string> = {
  descricao: "Descrição",
  tipo: "Despesa ou receita",
  valor: "Valor",
  data: "Data",
  categoria: "Categoria",
  conta: "Conta",
  cartao: "Cartão",
  entidade: "Pessoal ou empresa",
  observacao: "Observação",
  parcelas: "Parcelas",
  revisao: "Revisão",
}

/** "mercado extra" → "Mercado extra" */
const capitalizar = (s: string) => (s ? s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1) : s)

/** Mantém a folha acima do teclado do iPhone (o teclado não empurra elementos fixos). */
function useAlturaTeclado() {
  const [altura, setAltura] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const medir = () => setAltura(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    medir()
    vv.addEventListener("resize", medir)
    vv.addEventListener("scroll", medir)
    return () => {
      vv.removeEventListener("resize", medir)
      vv.removeEventListener("scroll", medir)
    }
  }, [])
  return altura
}

const ULTIMO_CARTAO = "mymoney:rapido-cartao"

export function AdicaoRapida({
  aberto,
  onFechar,
  modoInicial = "conta",
  categoriaPadrao,
}: {
  aberto: boolean
  onFechar: () => void
  modoInicial?: ModoRapido
  categoriaPadrao?: string | null
}) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const config = useConfiguracoes()
  const contas = useContas()
  const cartoes = useCartoes()
  const criarCompra = useCriarCompra()
  const teclado = useAlturaTeclado()

  const [modo, setModo] = useState<ModoRapido>(modoInicial)
  const passos: Passo[] = useMemo(() => {
    const cfg = config.data?.adicaoRapida ?? ADICAO_RAPIDA_PADRAO
    const l = (modo === "conta" ? cfg.conta : cfg.cartao) as Passo[]
    return l.length ? l : ["descricao", "valor"]
  }, [config.data, modo])

  const contaPadrao = useMemo(() => {
    const salva = contaSalva()
    const lista = contas.data ?? []
    return (lista.find((c) => c.id === salva) ?? lista.find((c) => c.entidade_padrao === "pessoal") ?? lista[0])?.id ?? null
  }, [contas.data])
  const cartaoPadrao = useMemo(() => {
    let ultimo: string | null = null
    try {
      ultimo = localStorage.getItem(ULTIMO_CARTAO)
    } catch {
      /* sem armazenamento local */
    }
    const lista = cartoes.data ?? []
    return (lista.find((c) => c.id === ultimo) ?? lista[0])?.id ?? null
  }, [cartoes.data])

  const vazio = (): Form => ({
    descricao: "",
    tipo: "despesa",
    valor: null,
    data: hojeISO(),
    categoria_id: categoriaPadrao ?? null,
    conta_id: contaPadrao,
    cartao_id: cartaoPadrao,
    entidade: null,
    observacao: "",
    parcelas: 1,
  })
  const [form, setForm] = useState<Form>(vazio)
  const [i, setI] = useState(0)
  const [maisCampos, setMaisCampos] = useState(false)
  const [fila, setFila] = useState<NaFila[]>([])
  const [ok, setOk] = useState(0) // conta os sucessos (dispara a animação ✓)

  // Preenche conta/cartão padrão quando carregam
  useEffect(() => {
    setForm((f) => ({ ...f, conta_id: f.conta_id ?? contaPadrao, cartao_id: f.cartao_id ?? cartaoPadrao }))
  }, [contaPadrao, cartaoPadrao])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const passo = passos[Math.min(i, passos.length - 1)]
  const conta = contas.data?.find((c) => c.id === form.conta_id)
  const cartao = cartoes.data?.find((c) => c.id === form.cartao_id)
  const entidade: Entidade = form.entidade ?? (modo === "conta" ? (conta?.entidade_padrao ?? "pessoal") : "pessoal")

  // Foco no campo do passo atual (mantém o teclado aberto)
  const foco = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (!aberto) return
    const t = setTimeout(() => foco.current?.focus({ preventScroll: true }), 60)
    return () => clearTimeout(t)
  }, [aberto, i, passo, modo])

  function valido(p: Passo) {
    if (p === "descricao") return form.descricao.trim() !== ""
    if (p === "valor") return !!form.valor && form.valor > 0
    if (p === "data") return ehDataValida(form.data)
    if (p === "cartao") return !!form.cartao_id
    if (p === "conta") return !!form.conta_id
    if (p === "parcelas") return form.parcelas >= 1 && form.parcelas <= 72
    return true
  }
  const prontoParaSalvar =
    form.descricao.trim() !== "" && !!form.valor && form.valor > 0 && ehDataValida(form.data) && (modo === "conta" ? !!form.conta_id : !!form.cartao_id)

  function avancar() {
    if (!valido(passo)) return
    if (i < passos.length - 1) setI(i + 1)
    else if (prontoParaSalvar) salvar()
  }
  const voltar = () => setI((x) => Math.max(0, x - 1))
  const aoEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      avancar()
    }
  }

  // ---------- Salvar em segundo plano ----------
  async function gravar(m: ModoRapido, d: Form) {
    if (!supabase) throw new Error("Supabase não configurado")
    if (m === "conta") {
      const c = contas.data?.find((x) => x.id === d.conta_id)
      const r = await supabase.from("transacoes").insert({
        natureza: d.tipo,
        descricao: capitalizar(d.descricao.trim()),
        valor: d.valor,
        data: d.data,
        status: d.data > hojeISO() ? "pendente" : "pago",
        conta_id: d.conta_id,
        categoria_id: d.categoria_id,
        entidade: d.entidade ?? c?.entidade_padrao ?? "pessoal",
        observacao: d.observacao.trim() || null,
        etiquetas: [],
      })
      if (r.error) throw new Error(r.error.message)
      await qc.invalidateQueries({ queryKey: ["lancamentos"] })
    } else {
      const c = cartoes.data?.find((x) => x.id === d.cartao_id) as Cartao
      const n = Math.max(1, d.parcelas)
      await criarCompra.mutateAsync({
        cartao: c,
        descricao: capitalizar(d.descricao.trim()),
        valor: n > 1 ? dividirEmParcelas(d.valor!, n)[0] : d.valor!,
        data: d.data,
        data_processamento: null,
        categoria_id: d.categoria_id,
        entidade: d.entidade ?? "pessoal",
        etiquetas: [],
        parcelamento:
          n > 1
            ? { atual: 1, total: n, lancarSeguintes: true, competenciaParcelaAtual: null, valores: dividirEmParcelas(d.valor!, n) }
            : null,
      })
    }
  }

  function enviar(item: NaFila) {
    setFila((l) => [...l.filter((x) => x.id !== item.id), { ...item, estado: "salvando", erro: undefined }])
    gravar(item.modo, item.dados)
      .then(() => {
        setFila((l) => l.filter((x) => x.id !== item.id))
        setOk((n) => n + 1)
      })
      .catch((e: Error) => setFila((l) => l.map((x) => (x.id === item.id ? { ...x, estado: "erro", erro: e.message } : x))))
  }

  function salvar() {
    if (!prontoParaSalvar) return
    if (modo === "cartao" && form.cartao_id) {
      try {
        localStorage.setItem(ULTIMO_CARTAO, form.cartao_id)
      } catch {
        /* sem armazenamento local */
      }
    }
    enviar({ id: crypto.randomUUID(), modo, dados: form, estado: "salvando" })
    // Já volta para a descrição do próximo (mesma conta/cartão/data)
    setForm((f) => ({ ...vazio(), conta_id: f.conta_id, cartao_id: f.cartao_id, data: f.data, tipo: f.tipo }))
    setI(0)
    setMaisCampos(false)
  }

  /** Abre um item da fila no formulário (o que estava sendo digitado vai para a fila como rascunho). */
  function editarDaFila(item: NaFila) {
    const temAlgo = form.descricao.trim() !== "" || !!form.valor
    setFila((l) => [
      ...l.filter((x) => x.id !== item.id),
      ...(temAlgo ? [{ id: crypto.randomUUID(), modo, dados: form, estado: "rascunho" as const }] : []),
    ])
    setModo(item.modo)
    setForm(item.dados)
    setI(0)
  }

  const erros = fila.filter((x) => x.estado !== "salvando")
  const salvando = fila.filter((x) => x.estado === "salvando").length

  // ---------- Campos ----------
  function campo(p: Passo): ReactNode {
    switch (p) {
      case "descricao":
        return (
          <Input
            ref={foco}
            value={form.descricao}
            onChange={(e) => set("descricao", capitalizar(e.target.value))}
            onKeyDown={aoEnter}
            placeholder={modo === "conta" ? "Ex.: Mercado, Salário..." : "Ex.: Farmácia, Uber..."}
            autoCapitalize="sentences"
            autoComplete="off"
            enterKeyHint="next"
            className="h-14 text-xl"
          />
        )
      case "tipo":
        return (
          <Escolha
            foco={foco}
            aoEnter={avancar}
            opcoes={[
              { id: "despesa", rotulo: "Despesa", icone: <ArrowDownIcon />, classe: "border-rose-500/60 bg-rose-500/15 text-rose-300", tecla: "d" },
              { id: "receita", rotulo: "Receita", icone: <ArrowUpIcon />, classe: "border-emerald-500/60 bg-emerald-500/15 text-emerald-300", tecla: "r" },
            ]}
            valor={form.tipo}
            onChange={(v) => set("tipo", v as Form["tipo"])}
            dica="Toque ou digite D / R"
          />
        )
      case "valor":
        return (
          <div onKeyDown={aoEnter}>
            <MoneyInput
              ref={foco}
              value={form.valor}
              onValueChange={(v) => set("valor", v)}
              enterKeyHint="next"
              className={cn("h-16 text-3xl font-semibold", form.tipo === "receita" && modo === "conta" ? "text-emerald-400" : "text-rose-400")}
            />
          </div>
        )
      case "data":
        return (
          <Input ref={foco} type="date" value={form.data} onChange={(e) => set("data", e.target.value)} onKeyDown={aoEnter} enterKeyHint="next" className="h-14 text-lg" />
        )
      case "categoria":
        return <ChipsCategoria tipo={modo === "conta" ? form.tipo : "despesa"} valor={form.categoria_id} onChange={(v) => set("categoria_id", v)} />
      case "conta":
        return (
          <Escolha
            foco={foco}
            aoEnter={avancar}
            opcoes={(contas.data ?? []).map((c: Conta) => ({ id: c.id, rotulo: c.nome, icone: <BancoLogo banco={c.banco} tamanho="sm" />, tecla: c.nome[0]?.toLowerCase() }))}
            valor={form.conta_id}
            onChange={(v) => set("conta_id", v)}
            dica="Toque ou use as setas"
          />
        )
      case "cartao":
        return (
          <Escolha
            foco={foco}
            aoEnter={avancar}
            opcoes={(cartoes.data ?? []).map((c) => ({ id: c.id, rotulo: c.nome, icone: <BancoLogo banco={c.banco} tamanho="sm" />, tecla: c.nome[0]?.toLowerCase() }))}
            valor={form.cartao_id}
            onChange={(v) => set("cartao_id", v)}
            dica="Toque ou use as setas"
          />
        )
      case "entidade":
        return (
          <Escolha
            foco={foco}
            aoEnter={avancar}
            opcoes={[
              { id: "pessoal", rotulo: "Pessoal", tecla: "p" },
              { id: "empresa", rotulo: "Empresa", tecla: "e" },
            ]}
            valor={entidade}
            onChange={(v) => set("entidade", v as Entidade)}
            dica="Toque ou digite P / E"
          />
        )
      case "observacao":
        return (
          <Input
            ref={foco}
            value={form.observacao}
            onChange={(e) => set("observacao", capitalizar(e.target.value))}
            onKeyDown={aoEnter}
            placeholder="Opcional"
            autoCapitalize="sentences"
            enterKeyHint="next"
            className="h-14 text-lg"
          />
        )
      case "parcelas":
        return (
          <div className="grid gap-2">
            <Input
              ref={foco}
              type="number"
              inputMode="numeric"
              min={1}
              max={72}
              value={form.parcelas}
              onChange={(e) => set("parcelas", Math.max(1, Number(e.target.value) || 1))}
              onKeyDown={aoEnter}
              enterKeyHint="next"
              className="h-14 text-2xl"
            />
            {form.parcelas > 1 && form.valor ? (
              <p className="text-sm text-muted-foreground">
                {form.parcelas}x de {formatarMoeda(dividirEmParcelas(form.valor, form.parcelas)[0])} (total {formatarMoeda(form.valor)})
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">1 = à vista</p>
            )}
          </div>
        )
      case "revisao":
        return (
          <div className="grid gap-2">
            <input
              ref={foco}
              aria-label="Enter para salvar"
              onKeyDown={aoEnter}
              enterKeyHint="done"
              readOnly
              className="absolute size-px opacity-0"
            />
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">{modo === "conta" ? (form.tipo === "receita" ? "Receita" : "Despesa") : "Compra no cartão"}</p>
              <p className="truncate text-lg font-medium">{form.descricao || "—"}</p>
              <p className={cn("text-3xl font-semibold tabular-nums", modo === "conta" && form.tipo === "receita" ? "text-emerald-400" : "text-rose-400")}>
                {formatarMoeda(form.valor)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {modo === "conta" ? conta?.nome : cartao?.nome} · {dataCurta(form.data)} · {entidade === "empresa" ? "Empresa" : "Pessoal"}
                {modo === "cartao" && cartao && ` · fatura de ${nomeCompetencia(competenciaDaData(form.data, cartao.dia_fechamento))}`}
                {modo === "cartao" && form.parcelas > 1 && ` · ${form.parcelas}x`}
              </p>
            </div>
            <p className="text-center text-xs text-muted-foreground">Confira e toque em Salvar (ou Enter)</p>
          </div>
        )
    }
  }

  // Campos que não são passos ficam em "Mais campos"
  const todos: Passo[] =
    modo === "conta"
      ? ["tipo", "data", "categoria", "conta", "entidade", "observacao"]
      : ["cartao", "parcelas", "data", "categoria", "entidade", "observacao"]
  const extras = todos.filter((p) => !passos.includes(p))

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent
        showCloseButton={false}
        style={{ bottom: teclado }}
        className="max-h-[calc(100svh-env(safe-area-inset-top)-0.5rem)] gap-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:max-w-md"
      >
        {/* Topo: modo e ações */}
        <div className="flex items-center gap-2">
          <DialogTitle className="sr-only">Adição rápida</DialogTitle>
          <DialogDescription className="sr-only">Um campo por vez; Enter avança</DialogDescription>
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border p-1">
            {(["conta", "cartao"] as ModoRapido[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setModo(m)
                  setI(0)
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-medium text-muted-foreground",
                  modo === m && "bg-accent text-foreground",
                )}
              >
                {m === "conta" ? <WalletIcon className="size-4" /> : <CreditCardIcon className="size-4" />}
                {m === "conta" ? "Conta" : "Cartão"}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Configurar adição rápida"
            onClick={() => {
              onFechar()
              navigate("/configuracoes?secao=preferencias")
            }}
          >
            <Settings2Icon />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Fechar" onClick={onFechar}>
            <XIcon />
          </Button>
        </div>

        {/* Progresso */}
        <div className="flex items-center gap-1">
          {passos.map((p, k) => (
            <button
              key={p}
              type="button"
              aria-label={NOMES_PASSO[p]}
              onClick={() => setI(k)}
              className={cn("h-1.5 flex-1 rounded-full transition-colors", k < i ? "bg-primary/60" : k === i ? "bg-primary" : "bg-muted")}
            />
          ))}
        </div>

        {/* Passo atual */}
        <div className="relative grid min-h-36 content-end gap-2">
          <p className="text-sm font-medium text-muted-foreground">
            {NOMES_PASSO[passo]}
            <span className="ml-1 text-xs opacity-60">
              {i + 1}/{passos.length}
            </span>
          </p>
          {campo(passo)}
          {/* ✓ de sucesso */}
          {ok > 0 && (
            <span key={ok} aria-live="polite" className="pointer-events-none absolute top-0 right-0 flex items-center gap-1 text-xs text-emerald-400 animate-in zoom-in-50 fade-in-0 duration-300">
              <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                <CheckIcon className="size-4" strokeWidth={3} />
              </span>
              salvo
            </span>
          )}
        </div>

        {/* Mais campos (recolhido) */}
        {extras.length > 0 && passo !== "revisao" && (
          <div className="rounded-xl border">
            <button type="button" onClick={() => setMaisCampos((v) => !v)} className="flex w-full items-center justify-between px-3 py-2 text-sm text-muted-foreground">
              Mais campos ({extras.map((p) => NOMES_PASSO[p].toLowerCase()).join(", ")})
              <ChevronDownIcon className={cn("size-4 transition-transform", maisCampos && "rotate-180")} />
            </button>
            {maisCampos && (
              <div className="grid max-h-60 gap-3 overflow-y-auto border-t p-3">
                {extras.map((p) => (
                  <div key={p} className="grid gap-1.5">
                    <p className="text-xs text-muted-foreground">{NOMES_PASSO[p]}</p>
                    <CampoExtra p={p} form={form} set={set} contas={contas.data ?? []} cartoes={cartoes.data ?? []} modo={modo} entidade={entidade} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Fila: salvando / com erro / rascunhos */}
        {(erros.length > 0 || salvando > 0) && (
          <div className="grid gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
            {salvando > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2Icon className="size-3.5 animate-spin" /> Salvando {salvando} em segundo plano…
              </p>
            )}
            {erros.map((x) => (
              <div key={x.id} className="flex min-w-0 items-center gap-1.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {x.dados.descricao || "(sem descrição)"} · {formatarMoeda(x.dados.valor)}
                  </span>
                  <span className={cn("block truncate text-[11px]", x.estado === "erro" ? "text-rose-300" : "text-muted-foreground")}>
                    {x.estado === "erro" ? `Não salvou: ${x.erro}` : "Rascunho guardado"}
                  </span>
                </span>
                {x.estado === "erro" && (
                  <Button size="icon-sm" variant="outline" aria-label="Tentar de novo" onClick={() => enviar(x)}>
                    <RotateCcwIcon />
                  </Button>
                )}
                <Button size="icon-sm" variant="outline" aria-label="Continuar editando" onClick={() => editarDaFila(x)}>
                  <PencilIcon />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Descartar" onClick={() => setFila((l) => l.filter((y) => y.id !== x.id))}>
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Botões ao alcance do polegar */}
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button type="button" variant="outline" size="lg" className="h-12" aria-label="Voltar" disabled={i === 0} onClick={voltar}>
            <ChevronLeftIcon />
          </Button>
          {passo === "revisao" || i === passos.length - 1 ? (
            <Button type="button" size="lg" className="h-12 text-base" disabled={!prontoParaSalvar} onClick={salvar}>
              <CheckIcon /> Salvar
            </Button>
          ) : (
            <Button type="button" size="lg" className="h-12 text-base" disabled={!valido(passo)} onClick={avancar}>
              Próximo <ChevronRightIcon />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Escolha entre botões que mantém o teclado aberto: um campo de texto invisível fica com o
 * foco e recebe Enter (avança), setas (troca) e a primeira letra da opção.
 */
function Escolha({
  opcoes,
  valor,
  onChange,
  foco,
  aoEnter,
  dica,
}: {
  opcoes: { id: string; rotulo: string; icone?: ReactNode; classe?: string; tecla?: string }[]
  valor: string | null
  onChange: (id: string) => void
  foco: React.RefObject<HTMLInputElement | null>
  aoEnter: () => void
  dica: string
}) {
  const atual = Math.max(0, opcoes.findIndex((o) => o.id === valor))
  return (
    <div className="relative grid gap-2">
      <input
        ref={foco}
        aria-label={dica}
        value=""
        onChange={() => {}}
        enterKeyHint="next"
        autoCapitalize="off"
        autoComplete="off"
        className="absolute inset-0 -z-10 size-full opacity-0"
        onKeyDown={(e) => {
          const k = e.key.toLowerCase()
          if (e.key === "Enter") {
            e.preventDefault()
            aoEnter()
          } else if (e.key === "ArrowRight" || e.key === "ArrowDown" || k === " ") {
            e.preventDefault()
            onChange(opcoes[(atual + 1) % opcoes.length].id)
          } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            e.preventDefault()
            onChange(opcoes[(atual - 1 + opcoes.length) % opcoes.length].id)
          } else {
            const o = opcoes.find((x) => x.tecla === k || (k === "-" && x.id === "despesa") || (k === "+" && x.id === "receita"))
            if (o) {
              e.preventDefault()
              onChange(o.id)
            }
          }
        }}
      />
      <div className={cn("grid gap-2", opcoes.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
        {opcoes.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              onChange(o.id)
              foco.current?.focus({ preventScroll: true })
            }}
            className={cn(
              "flex h-14 items-center justify-center gap-2 rounded-xl border text-base font-medium transition-colors",
              valor === o.id ? (o.classe ?? "border-primary bg-primary/15 text-foreground") : "text-muted-foreground",
            )}
          >
            {o.icone}
            {o.rotulo}
          </button>
        ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">{dica} · Enter avança</p>
    </div>
  )
}

/** Campos opcionais (dentro de "Mais campos"). */
function CampoExtra({
  p,
  form,
  set,
  contas,
  cartoes,
  modo,
  entidade,
}: {
  p: Passo
  form: Form
  set: <K extends keyof Form>(k: K, v: Form[K]) => void
  contas: Conta[]
  cartoes: Cartao[]
  modo: ModoRapido
  entidade: Entidade
}) {
  const chip = (ativo: boolean) => cn("rounded-full border px-3 py-1.5 text-sm", ativo ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")
  switch (p) {
    case "tipo":
      return (
        <div className="flex gap-1.5">
          {(["despesa", "receita"] as const).map((t) => (
            <button key={t} type="button" className={chip(form.tipo === t)} onClick={() => set("tipo", t)}>
              {t === "despesa" ? "Despesa" : "Receita"}
            </button>
          ))}
        </div>
      )
    case "data":
      return <Input type="date" value={form.data} onChange={(e) => set("data", e.target.value)} />
    case "categoria":
      return <ChipsCategoria tipo={modo === "conta" ? form.tipo : "despesa"} valor={form.categoria_id} onChange={(v) => set("categoria_id", v)} />
    case "conta":
      return (
        <div className="flex flex-wrap gap-1.5">
          {contas.map((c) => (
            <button key={c.id} type="button" className={chip(form.conta_id === c.id)} onClick={() => set("conta_id", c.id)}>
              {c.nome}
            </button>
          ))}
        </div>
      )
    case "cartao":
      return (
        <div className="flex flex-wrap gap-1.5">
          {cartoes.map((c) => (
            <button key={c.id} type="button" className={chip(form.cartao_id === c.id)} onClick={() => set("cartao_id", c.id)}>
              {c.nome}
            </button>
          ))}
        </div>
      )
    case "entidade":
      return (
        <div className="flex gap-1.5">
          {(["pessoal", "empresa"] as const).map((t) => (
            <button key={t} type="button" className={chip(entidade === t)} onClick={() => set("entidade", t)}>
              {t === "pessoal" ? "Pessoal" : "Empresa"}
            </button>
          ))}
        </div>
      )
    case "observacao":
      return <Input value={form.observacao} onChange={(e) => set("observacao", capitalizar(e.target.value))} placeholder="Opcional" />
    case "parcelas":
      return (
        <Input type="number" inputMode="numeric" min={1} max={72} value={form.parcelas} onChange={(e) => set("parcelas", Math.max(1, Number(e.target.value) || 1))} />
      )
    default:
      return null
  }
}
