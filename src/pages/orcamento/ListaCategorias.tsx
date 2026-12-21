// Lista do Orçamento: cada categoria abre as subcategorias, e cada sub abre os gastos dela.
// - O limite da categoria se edita ali mesmo (lápis), para todo mês ou só este mês.
// - Na simulação, cada gasto tem um botão para tirá-lo da conta (fica riscado).
import { useState } from "react"
import { ArrowUpDownIcon, ChevronDownIcon, EyeIcon, EyeOffIcon, PencilIcon } from "lucide-react"

import { BotaoOpcao, COR_NIVEL, COR_TIPO } from "@/components/OrcamentoDoGasto"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { NIVEIS, NOMES_ORDEM, TIPOS, subDireta, type ItemOrcamento, type LinhaOrcamento, type OrdemCategorias, type OrdemLista, type OrdemOrcamento, type SubOrcamento } from "@/lib/orcamento"
import { nomeDe } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import type { Gasto, Linha } from "./dados"

type L = LinhaOrcamento<Gasto>
type I = ItemOrcamento<Gasto>

export function ListaCategorias({
  linhas,
  nomeConta,
  onMexer,
  simulando,
  onAlternarGasto,
  onSalvarLimite,
  nomeMes,
}: {
  linhas: L[]
  nomeConta: (t: Linha) => string
  onMexer: (t: Linha) => void
  simulando: boolean
  onAlternarGasto: (id: string) => void
  onSalvarLimite: (categoriaId: string, valor: number, soEsteMes: boolean) => void
  nomeMes: string
}) {
  const [aberta, setAberta] = useState<string | null>(null)
  const [subsAbertas, setSubsAbertas] = useState<Set<string>>(new Set())
  const [editando, setEditando] = useState<string | null>(null)
  const alternarSub = (id: string) =>
    setSubsAbertas((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      {linhas.map((l) => {
        const abre = aberta === l.id
        // Só "Sem subcategoria": mostra os gastos direto, sem um nível a mais
        const soDireto = l.subs.length === 1 && l.subs[0].id === subDireta(l.id)
        const contados = l.itens.filter((g) => !g.retirado).length
        return (
          <li key={l.id} className="min-w-0 rounded-xl border bg-card">
            <div className="flex min-w-0 items-start gap-1 pr-1.5">
              <button type="button" onClick={() => setAberta(abre ? null : l.id)} className="grid min-w-0 flex-1 gap-1.5 py-3 pl-3.5 text-left">
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-medium">{l.nome}</span>
                  <span className="shrink-0 text-sm tabular-nums">
                    {formatarMoeda(l.previsivel)}
                    {l.orcado > 0 && <span className="text-xs text-muted-foreground"> / {formatarMoeda(l.orcado)}</span>}
                  </span>
                </div>
                {l.orcado > 0 && <BarraSimples valor={l.previsivel} limite={l.orcado} pendente={l.previstoPendente} />}
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    {contados} gasto{contados === 1 ? "" : "s"}
                    {!soDireto && l.subs.length > 0 && ` · ${l.subs.length} sub${l.subs.length === 1 ? "" : "s"}`}
                  </span>
                  {l.eventual !== 0 && <span className="text-orange-300">+ {formatarMoeda(l.eventual)} eventual</span>}
                  {l.previstoPendente > 0 && <span className="text-amber-300">{formatarMoeda(l.previstoPendente)} previsto</span>}
                  {l.orcado > 0 ? <Falta orcado={l.orcado} usado={l.previsivel} /> : l.id !== "__sem__" && <span>sem limite</span>}
                  <ChevronDownIcon className={cn("ml-auto size-3.5 transition-transform", abre && "rotate-180")} />
                </div>
              </button>
              {l.id !== "__sem__" && (
                <button
                  type="button"
                  aria-label={`Editar o limite de ${l.nome}`}
                  onClick={() => setEditando(editando === l.id ? null : l.id)}
                  className="mt-2 shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                >
                  <PencilIcon className="size-3.5" />
                </button>
              )}
            </div>

            {editando === l.id && (
              <EditarLimite
                nome={l.nome}
                atual={l.orcado}
                nomeMes={nomeMes}
                onCancelar={() => setEditando(null)}
                onSalvar={(v, soMes) => {
                  onSalvarLimite(l.id, v, soMes)
                  setEditando(null)
                }}
              />
            )}

            {abre && (
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] border-t">
                {l.itens.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs text-muted-foreground">Nenhum gasto nesta categoria ainda.</p>
                ) : soDireto ? (
                  <ListaGastos itens={l.subs[0].itens} nomeConta={nomeConta} onMexer={onMexer} simulando={simulando} onAlternar={onAlternarGasto} />
                ) : (
                  <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] divide-y">
                    {l.subs.map((s) => (
                      <LinhaSub
                        key={s.id}
                        s={s}
                        aberta={subsAbertas.has(s.id)}
                        onAbrir={() => alternarSub(s.id)}
                       
                        nomeConta={nomeConta}
                        onMexer={onMexer}
                        simulando={simulando}
                        onAlternar={onAlternarGasto}
                      />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function LinhaSub({
  s,
  aberta,
  onAbrir,
  nomeConta,
  onMexer,
  simulando,
  onAlternar,
}: {
  s: SubOrcamento<Gasto>
  aberta: boolean
  onAbrir: () => void
  nomeConta: (t: Linha) => string
  onMexer: (t: Linha) => void
  simulando: boolean
  onAlternar: (id: string) => void
}) {
  const contados = s.itens.filter((g) => !g.retirado).length
  return (
    <li className="min-w-0">
      <button type="button" onClick={onAbrir} className="flex w-full min-w-0 items-center gap-2 bg-muted/20 px-3.5 py-2 text-left hover:bg-muted/40">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{s.nome}</span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {contados} gasto{contados === 1 ? "" : "s"}
            {s.eventual !== 0 && <span className="text-orange-300"> · {formatarMoeda(s.eventual)} eventual</span>}
          </span>
        </span>
        <span className="shrink-0 text-sm tabular-nums">{formatarMoeda(s.total)}</span>
        <ChevronDownIcon className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", aberta && "rotate-180")} />
      </button>
      {aberta && <ListaGastos itens={s.itens} nomeConta={nomeConta} onMexer={onMexer} simulando={simulando} onAlternar={onAlternar} recuo />}
    </li>
  )
}

function ListaGastos({
  itens,
  nomeConta,
  onMexer,
  simulando,
  onAlternar,
  recuo,
}: {
  itens: I[]
  nomeConta: (t: Linha) => string
  onMexer: (t: Linha) => void
  simulando: boolean
  onAlternar: (id: string) => void
  recuo?: boolean
}) {
  return (
    <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] divide-y border-t">
      {itens.map((g) => (
        <li key={g.id} className={cn("flex min-w-0 items-center", g.retirado && "opacity-50")}>
          {simulando && (
            <button
              type="button"
              aria-label={g.retirado ? `Voltar ${nomeDe(g.t)} para a conta` : `Tirar ${nomeDe(g.t)} da conta`}
              aria-pressed={!!g.retirado}
              onClick={() => onAlternar(g.id)}
              className={cn("shrink-0 self-stretch px-2.5", g.retirado ? "text-rose-300" : "text-muted-foreground hover:text-foreground", recuo && "pl-5")}
            >
              {g.retirado ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => (simulando ? onAlternar(g.id) : onMexer(g.t))}
            className={cn("flex min-w-0 flex-1 items-center gap-2 py-2 pr-3.5 text-left text-xs hover:bg-muted/30", simulando ? "pl-0.5" : recuo ? "pl-6" : "pl-3.5")}
          >
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate text-sm", g.retirado && "line-through")}>{nomeDe(g.t)}</span>
              <span className="block truncate text-muted-foreground">
                {dataCurta(g.t.data)} · {nomeConta(g.t)}
                {g.pendente ? " · previsto" : ""}
                {(g.t.parcela_total ?? 0) > 1 ? ` · parcela ${g.t.parcela_numero}/${g.t.parcela_total}` : ""}
                {g.id.includes(":") ? " · parte separada" : g.t.orc_partes?.length ? " · resto da compra" : ""}
              </span>
              <span className="mt-1 flex min-w-0 flex-wrap gap-1">
                <Chip className={COR_TIPO[g.tipo]} marcado={!!g.orc_tipo}>
                  {TIPOS[g.tipo].nome}
                </Chip>
                <Chip className={COR_NIVEL[g.nivel].chip} marcado={!!g.orc_nivel}>
                  {g.nivel} · {NIVEIS[g.nivel].nome}
                </Chip>
              </span>
            </span>
            <span className={cn("shrink-0 text-right tabular-nums", g.retirado ? "line-through" : g.estorno ? "text-emerald-400" : g.pendente && "text-amber-300")}>
              {g.estorno ? "+" : "−"}
              {formatarMoeda(g.valor)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function EditarLimite({ nome, atual, nomeMes, onSalvar, onCancelar }: { nome: string; atual: number; nomeMes: string; onSalvar: (v: number, soEsteMes: boolean) => void; onCancelar: () => void }) {
  const [valor, setValor] = useState<number | null>(atual || null)
  const [soMes, setSoMes] = useState(false)
  return (
    <div className="grid gap-2 border-t bg-muted/20 px-3.5 py-3">
      <p className="text-xs font-medium">Limite de {nome} (fixo + comum)</p>
      <MoneyInput value={valor} onValueChange={setValor} aria-label={`Limite de ${nome}`} className="h-9" autoFocus />
      <div className="flex flex-wrap gap-1">
        <BotaoOpcao pequeno ativo={!soMes} onClick={() => setSoMes(false)}>
          Todo mês
        </BotaoOpcao>
        <BotaoOpcao pequeno ativo={soMes} onClick={() => setSoMes(true)}>
          Só {nomeMes.toLowerCase()}
        </BotaoOpcao>
      </div>
      <p className="text-[11px] text-muted-foreground">Vazio ou zero = sem limite.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="button" size="sm" onClick={() => onSalvar(valor ?? 0, soMes)}>
          Salvar
        </Button>
      </div>
    </div>
  )
}

/** Como ordenar: categorias, subcategorias e gastos (fica salvo) */
export function OrdenarLista({ ordem, onMudar }: { ordem: OrdemOrcamento; onMudar: (o: OrdemOrcamento) => void }) {
  const [aberto, setAberto] = useState(false)
  const nomeLista: Record<OrdemLista, string> = { valor: "Valor", nome: "Nome", data: "Mais recente" }
  return (
    <div className="grid gap-2">
      <button type="button" onClick={() => setAberto((a) => !a)} className="flex min-w-0 items-center gap-1.5 px-1 text-left text-xs text-muted-foreground">
        <ArrowUpDownIcon className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">
          Categorias por {NOMES_ORDEM[ordem.categorias].toLowerCase()} · subs por {nomeLista[ordem.subs].toLowerCase()} · gastos por {nomeLista[ordem.itens].toLowerCase()}
        </span>
        <ChevronDownIcon className={cn("ml-auto size-3.5 shrink-0 transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="grid gap-2 rounded-xl border px-3 py-2.5">
          <Escolha titulo="Categorias" valor={ordem.categorias} opcoes={Object.keys(NOMES_ORDEM) as OrdemCategorias[]} nome={(o) => NOMES_ORDEM[o]} onMudar={(categorias) => onMudar({ ...ordem, categorias })} />
          <Escolha titulo="Subcategorias" valor={ordem.subs} opcoes={["valor", "nome", "data"]} nome={(o) => nomeLista[o]} onMudar={(subs) => onMudar({ ...ordem, subs })} />
          <Escolha titulo="Gastos" valor={ordem.itens} opcoes={["valor", "nome", "data"]} nome={(o) => nomeLista[o]} onMudar={(itens) => onMudar({ ...ordem, itens })} />
          <p className="text-[11px] text-muted-foreground">Valor, data, limite e % do limite: do maior para o menor. Nome: de A a Z.</p>
        </div>
      )}
    </div>
  )
}

function Escolha<T extends string>({ titulo, valor, opcoes, nome, onMudar }: { titulo: string; valor: T; opcoes: T[]; nome: (o: T) => string; onMudar: (o: T) => void }) {
  return (
    <div className="grid gap-1">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{titulo}</p>
      <div className="flex flex-wrap gap-1">
        {opcoes.map((o) => (
          <BotaoOpcao key={o} pequeno ativo={valor === o} onClick={() => onMudar(o)}>
            {nome(o)}
          </BotaoOpcao>
        ))}
      </div>
    </div>
  )
}

export function Chip({ className, marcado, children }: { className: string; marcado?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("shrink-0 rounded-full border px-1.5 py-px text-[10px] font-medium", className, marcado && "ring-1 ring-white/60")} title={marcado ? "Trocado só neste gasto" : undefined}>
      {children}
    </span>
  )
}

export function BarraSimples({ valor, limite, pendente = 0 }: { valor: number; limite: number; pendente?: number }) {
  const pago = valor - pendente
  const p = Math.min(1, Math.max(0, pago / limite))
  const q = Math.min(1 - p, Math.max(0, pendente / limite))
  const passou = valor > limite + 0.005
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full", passou ? "bg-rose-500" : p > 0.85 ? "bg-amber-400" : "bg-emerald-500")} style={{ width: `${p * 100}%` }} />
      <div className="h-full bg-amber-400/40" style={{ width: `${q * 100}%` }} />
    </div>
  )
}

export function Falta({ orcado, usado }: { orcado: number; usado: number }) {
  const resto = Math.round((orcado - usado) * 100) / 100
  return resto >= 0 ? <span className="text-emerald-300">faltam {formatarMoeda(resto)}</span> : <span className="font-medium text-rose-300">passou {formatarMoeda(-resto)}</span>
}
