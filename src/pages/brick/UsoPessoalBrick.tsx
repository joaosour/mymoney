// Uso pessoal via empresa: saídas do dinheiro da empresa que foram gasto seu (a repor, corrigidas,
// ignoradas ou permitidas). Daqui também se marcam as saídas. Abate do lucro real do Brick.
import { useMemo, useState } from "react"
import { BanknoteIcon, SearchIcon, Undo2Icon, UserIcon } from "lucide-react"
import { toast } from "sonner"

import { NomeTransacao, combinaTransacao } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useInvalidarTudo } from "@/lib/api-brick"
import { agruparCompras, ehSaida, lancarCorrecaoUsoPessoal, marcarUsoPessoal, useTransacoesEmpresa, type Compra } from "@/lib/brick-investimentos"
import { chaveNome } from "@/lib/categorias"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { desfazerResolucao, resolverSemLancamento } from "@/lib/resolucao"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { CabecalhoGrupo, agrupar, chaveData } from "./Agrupamento"
import { CorrecaoDialog } from "./CorrecaoDialog"
import { EscolherTransacao } from "./EscolherTransacao"

/** Gastos pessoais feitos com o dinheiro da empresa: totais, lista por data e como foram resolvidos */
export function UsoPessoalBrick() {
  const transacoes = useTransacoesEmpresa()
  const todasMarcadas = useMemo(() => agruparCompras((transacoes.data ?? []).filter((t) => t.uso_pessoal && ehSaida(t))), [transacoes.data])
  const [busca, setBusca] = useState("")
  /** Escolhendo as saídas que foram gasto pessoal: a repor ou permitido */
  const [marcando, setMarcando] = useState<"pendente" | "permitido" | null>(null)
  const invalidarTudo = useInvalidarTudo()
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [correcao, setCorrecao] = useState<Compra[] | null>(null)
  const pessoais = todasMarcadas.filter((c) => c.principal.uso_pessoal !== "permitido")
  const permitidas = todasMarcadas.filter((c) => c.principal.uso_pessoal === "permitido").filter((c) => combinaTransacao(busca, c.principal, c.total, chaveNome))
  const totalPermitido = todasMarcadas.filter((c) => c.principal.uso_pessoal === "permitido").reduce((a, c) => a + c.total, 0)
  const gruposPermitidas = agrupar(permitidas, (c) => chaveData(c.principal.data), (c) => c.total, true)
  const lista = pessoais.filter((c) => combinaTransacao(busca, c.principal, c.total, chaveNome))
  const status = (c: Compra) => c.principal.uso_pessoal ?? "pendente"
  const soma = (s: string) => pessoais.filter((c) => status(c) === s).reduce((a, c) => a + c.total, 0)
  const pendente = soma("pendente")
  const corrigido = soma("corrigido")
  const ignorado = soma("ignorado")
  const grupos = agrupar(lista, (c) => chaveData(c.principal.data), (c) => c.total, true)

  async function resolvido(c: Compra) {
    try {
      for (const t of c.parcelas) await resolverSemLancamento(t)
      await invalidarTudo()
      toast.success("Marcado como já resolvido", { description: `${nomeDe(c.principal)} · ${formatarMoeda(c.total)} · não abate mais do lucro real` })
    } catch (e) {
      toast.error("Não foi possível atualizar", { description: (e as Error).message })
    }
  }
  const rotulo = (c: Compra, s: string) => (s === "pendente" ? "A repor" : s === "corrigido" ? (c.principal.uso_pessoal_correcao_id ? "Corrigido" : "Resolvido") : "Ignorado")

  async function acao(c: Compra, s: Transacao["uso_pessoal"], ok: string) {
    try {
      // Resolvido/corrigido voltando: desfaz também o "fora dos gastos" e a ligação com a volta
      if (s === "pendente" && c.principal.uso_pessoal === "corrigido") for (const t of c.parcelas) await desfazerResolucao(t)
      else await marcarUsoPessoal(c.parcelas.map((x) => x.id), s)
      await invalidarTudo()
      toast.success(ok, { description: `${nomeDe(c.principal)} · ${formatarMoeda(c.total)}` })
    } catch (e) {
      toast.error("Não foi possível atualizar", { description: (e as Error).message })
    }
  }
  async function marcarSaidas(cs: Compra[]) {
    const s = marcando
    if (!s) return
    try {
      await marcarUsoPessoal(cs.flatMap((c) => c.parcelas.map((x) => x.id)), s)
      await invalidarTudo()
      setMarcando(null)
      toast.success(s === "pendente" ? "Marcado como uso pessoal a repor" : "Marcado como uso pessoal permitido", { description: `${cs.length} saída(s) · ${formatarMoeda(cs.reduce((a, c) => a + c.total, 0))}` })
    } catch (e) {
      toast.error("Não foi possível marcar", { description: (e as Error).message })
    }
  }
  const pendentes = lista.filter((c) => status(c) === "pendente")
  const selecionadas = pendentes.filter((c) => marcadas.includes(c.chave))

  if (transacoes.isPending)
    return (
      <div className="grid gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  if (transacoes.error)
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-6 text-sm text-destructive">Não foi possível carregar o uso pessoal: {transacoes.error.message}</CardContent>
      </Card>
    )

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={() => setMarcando("pendente")}>
          <UserIcon /> Marcar a repor
        </Button>
        <Button variant="outline" className="h-auto min-h-9 whitespace-normal text-blue-300" onClick={() => setMarcando("permitido")}>
          <UserIcon /> Marcar permitido
        </Button>
      </div>
      <Card className="min-w-0 gap-2 px-3.5 py-3 sm:px-4">
        <p className="text-sm font-medium">Uso pessoal via empresa</p>
        <p className="text-xs text-muted-foreground">Saídas da empresa que na verdade foram gasto seu. Corrija mandando o valor de volta, marque “já resolvido” se já acertou por fora (sem lançamento) ou ignore, mas fica o controle.</p>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">A repor</span>
            <span className={cn("block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold tabular-nums", pendente > 0 && "text-amber-300")}>{formatarMoeda(pendente)}</span>
          </div>
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">Corrigido</span>
            <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold text-green-400 tabular-nums">{formatarMoeda(corrigido)}</span>
          </div>
          <div className="min-w-0">
            <span className="block truncate text-muted-foreground">Ignorado</span>
            <span className="block truncate text-[clamp(0.8125rem,3.6vw,1rem)] font-semibold tabular-nums">{formatarMoeda(ignorado)}</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Total usado: <strong className="text-foreground tabular-nums">{formatarMoeda(pendente + corrigido + ignorado)}</strong> em {pessoais.length} saída(s)
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" disabled={!pendentes.length} onClick={() => setMarcadas(pendentes.length === selecionadas.length ? [] : pendentes.map((c) => c.chave))}>
            {pendentes.length && pendentes.length === selecionadas.length ? "Desmarcar" : "Marcar"} pendentes ({pendentes.length})
          </Button>
          <Button size="sm" variant="outline" disabled={!selecionadas.length} onClick={() => setCorrecao(selecionadas)}>
            <BanknoteIcon /> Lançar correção {selecionadas.length ? `(${formatarMoeda(selecionadas.reduce((a, c) => a + c.total, 0))})` : ""}
          </Button>
        </div>
        {!selecionadas.length && pendentes.length > 0 && <p className="text-[11px] text-amber-300">Marque as saídas pendentes para lançar a correção.</p>}
      </Card>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, descrição original ou valor..." className="pl-9" />
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{busca ? "Nenhuma saída a repor nesta busca." : "Nenhuma saída a repor. Use “Marcar a repor” para escolher as que foram gasto seu."}</p>
      ) : (
        grupos.map((g) => (
          <section key={g.id} className="grid min-w-0 grid-cols-1 gap-1.5">
            <CabecalhoGrupo rotulo={g.rotulo} total={g.total} qtd={g.itens.length} />
            {g.itens.map((c) => {
              const s = status(c)
              const marcado = marcadas.includes(c.chave)
              return (
                <Card key={c.chave} className="gap-1.5 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {s === "pendente" && (
                      <input type="checkbox" className="size-4 shrink-0" checked={marcado} onChange={() => setMarcadas((l) => (marcado ? l.filter((x) => x !== c.chave) : [...l, c.chave]))} aria-label="Marcar" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <NomeTransacao t={c.principal} />
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {dataCurta(c.principal.data)}
                        {c.principal.categoria ? ` · ${c.principal.categoria.nome}` : " · sem categoria"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums">{formatarMoeda(c.total)}</p>
                      <span className={cn("rounded-full border px-1.5 py-px text-[10px]", s === "pendente" ? "border-amber-500/40 text-amber-300" : s === "corrigido" ? "border-green-500/40 text-green-300" : "border-border text-muted-foreground")}>
                        {rotulo(c, s)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {s === "pendente" && (
                      <>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setCorrecao([c])}>
                          <BanknoteIcon /> Corrigir
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-emerald-300" onClick={() => void resolvido(c)}>
                          Já resolvido
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void acao(c, "ignorado", "Ignorado (continua no controle)")}>
                          Ignorar
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-blue-300" onClick={() => void acao(c, "permitido", "Marcado como uso pessoal permitido")}>
                          Permitido
                        </Button>
                      </>
                    )}
                    {s !== "pendente" && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void acao(c, "pendente", "Voltou para a repor")}>
                        <Undo2Icon /> Voltar para a repor
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => void acao(c, null, "Não é mais uso pessoal")}>
                      Não é uso pessoal
                    </Button>
                  </div>
                </Card>
              )
            })}
          </section>
        ))
      )}

      <Card className="gap-2 border-blue-500/30 px-4 py-3">
        <p className="text-sm font-medium">Uso pessoal permitido</p>
        <p className="text-xs text-muted-foreground">Valores pequenos que você tira da empresa de propósito (ex.: oferta, uma bênção por causa das vendas). Ficam à parte, sem precisar repor.</p>
        <p className="text-xs text-muted-foreground">
          Total permitido: <strong className="text-base text-foreground tabular-nums">{formatarMoeda(totalPermitido)}</strong> em {todasMarcadas.length - pessoais.length} saída(s)
        </p>
      </Card>
      {gruposPermitidas.map((g) => (
        <section key={g.id} className="grid min-w-0 grid-cols-1 gap-1.5">
          <CabecalhoGrupo rotulo={g.rotulo} total={g.total} qtd={g.itens.length} />
          {g.itens.map((c) => (
            <Card key={c.chave} className="gap-1.5 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <NomeTransacao t={c.principal} />
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {dataCurta(c.principal.data)}
                    {c.principal.categoria ? ` · ${c.principal.categoria.nome}` : " · sem categoria"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums">{formatarMoeda(c.total)}</p>
                  <span className="rounded-full border border-blue-500/40 px-1.5 py-px text-[10px] text-blue-300">Permitido</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" className="h-7 text-xs text-emerald-300" onClick={() => void resolvido(c)}>
                  Já resolvido
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void acao(c, "pendente", "Voltou para a repor")}>
                  <Undo2Icon /> Tratar como a repor
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => void acao(c, null, "Não é mais uso pessoal")}>
                  Não é uso pessoal
                </Button>
              </div>
            </Card>
          ))}
        </section>
      ))}

      <CorrecaoDialog
        compras={correcao}
        onFechar={() => setCorrecao(null)}
        onFeito={() => {
          setMarcadas([])
          setCorrecao(null)
        }}
        lancar={lancarCorrecaoUsoPessoal}
      />
      <EscolherTransacao
        aberto={!!marcando}
        titulo={marcando === "permitido" ? "Uso pessoal permitido" : "Uso pessoal a repor"}
        descricao={marcando === "permitido" ? "Marque as saídas da empresa que você tirou de propósito, sem precisar repor." : "Marque as saídas da empresa que foram gasto seu e precisam voltar."}
        sentido="saida"
        multiplo
        soEmpresa
        acao="Marcar"
        marcas={new Map(todasMarcadas.map((c) => [c.chave, "uso pessoal"]))}
        onEscolherVarios={marcarSaidas}
        onFechar={() => setMarcando(null)}
      />
    </div>
  )
}
