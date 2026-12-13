import { Fragment, useEffect, useMemo, useRef, useState, type Ref } from "react"
import { ChevronDownIcon, CornerDownRightIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Input } from "@/components/ui/input"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useCategoriasTodas } from "@/lib/api-config"
import { arrumarNome, chaveNome, useCriarCategoria } from "@/lib/categorias"
import type { Categoria } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/**
 * Escolha de categoria por toque:
 * - busca (sem diferenciar maiúsculas/acentos) e, se não achar, criar ali mesmo;
 * - categorias principais em chips; a setinha abre/fecha as subcategorias sem precisar
 *   escolher a categoria (ex.: Alimentação ▸ Feira, Padaria...).
 * `ordem` permite trazer as mais usadas para a frente.
 */
export function ChipsCategoria({
  tipo: tipoInicial = "despesa",
  valor,
  onChange,
  focarBusca,
  abrir,
  refBusca,
  onConcluir,
}: {
  /**
   * Escolha "final" (subcategoria, "Sem subcategoria" ou uma sub criada): quem usa pode seguir
   * sozinho (a adição rápida vai para a próxima etapa). Categoria com subs só abre a lista.
   */
  onConcluir?: (id: string) => void
  /** Ref do campo de busca (ex.: a adição rápida põe o cursor nele ao chegar na etapa) */
  refBusca?: Ref<HTMLInputElement>
  /** Abre a lista de subcategorias (e o Criar) desta categoria; muda o `vez` para abrir de novo */
  abrir?: { id: string; vez: number } | null
  tipo?: "despesa" | "receita"
  /** Abre já com o cursor na busca (teclado aberto) */
  focarBusca?: boolean
  valor: string | null
  onChange: (id: string | null) => void
  /** (não usado: as categorias ficam em ordem alfabética, com as mais usadas num atalho) */
  ordem?: (a: Categoria, b: Categoria) => number
}) {
  // Categorias de despesa e de receita: começa no tipo do registro, mas dá para trocar
  const despesas = useCategorias("despesa")
  const receitas = useCategorias("receita")
  const [tipoEscolhido, setTipo] = useState<"despesa" | "receita" | null>(null)
  const doOutro = (tipoInicial === "despesa" ? receitas.data : despesas.data)?.some((c) => c.id === valor)
  const tipo = tipoEscolhido ?? (doOutro ? (tipoInicial === "despesa" ? "receita" : "despesa") : tipoInicial)
  const categorias = tipo === "despesa" ? despesas : receitas
  const criar = useCriarCategoria()
  const todasCats = useMemo(() => [...(despesas.data ?? []), ...(receitas.data ?? [])], [despesas.data, receitas.data])
  const nomeDoTipo = tipoInicial === "receita" ? "receitas" : "despesas"

  /**
   * Escolhe a categoria. Se ela for do outro tipo (ex.: categoria de despesa num registro de
   * receita), cria a mesma (mãe e sub, com os mesmos nomes) no tipo do registro e usa essa.
   */
  function escolher(id: string | null, info?: { nome: string; paiNome: string | null; tipo: "despesa" | "receita" }) {
    if (!id) return onChange(null)
    const c =
      info ??
      (() => {
        const x = todasCats.find((y) => y.id === id)
        if (!x) return undefined
        const pai = x.categoria_pai_id ? todasCats.find((y) => y.id === x.categoria_pai_id) : undefined
        return { nome: x.nome, paiNome: pai?.nome ?? null, tipo: x.tipo }
      })()
    if (!c || c.tipo === tipoInicial) return onChange(id)
    onChange(id)
    void (async () => {
      try {
        const pai = c.paiNome ? await criar.mutateAsync({ nome: c.paiNome, tipo: tipoInicial, pai: null }) : null
        const r = await criar.mutateAsync({ nome: c.nome, tipo: tipoInicial, pai: pai?.id ?? null })
        onChange(r.id)
        setTipo(tipoInicial)
        setAberta(pai?.id ?? r.id)
        setVerTodas(true)
        const rotulo = c.paiNome ? `${c.paiNome} › ${c.nome}` : c.nome
        toast.success(r.jaExistia ? `Usando “${rotulo}” de ${nomeDoTipo}` : `“${rotulo}” criada também em ${nomeDoTipo}`)
      } catch (e) {
        toast.error("Não foi possível criar a categoria no outro tipo", { description: (e as Error).message })
      }
    })()
  }
  const lista = useMemo(() => categorias.data ?? [], [categorias.data])
  const atual = lista.find((c) => c.id === valor)
  const maeAtual = atual?.categoria_pai_id ?? atual?.id ?? null
  // Qual categoria está com as subcategorias abertas (independe da escolhida)
  const [aberta, setAberta] = useState<string | null>(maeAtual)
  const [busca, setBusca] = useState("")
  // "Todas (A–Z)" começa recolhida, sem escolha: à vista só as mais usadas (a busca procura em todas)
  // Já com uma escolha (ex.: voltou para a etapa): abre mostrando a categoria e as subs dela
  const [verTodas, setVerTodas] = useState(!!valor)
  // Pedido de fora (ex.: tocou numa categoria sugerida): abre a lista e as subcategorias dela
  useEffect(() => {
    if (!abrir) return
    setVerTodas(true)
    setAberta(abrir.id)
  }, [abrir])
  // Criar: como categoria ou como subcategoria de qual mãe
  const [comoSub, setComoSub] = useState(false)
  const [paiNovo, setPaiNovo] = useState<string | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const painelSub = useRef<HTMLDivElement>(null)
  const fecharTeclado = useConfiguracoes().data?.fecharTecladoCategoria ?? true

  /** Rola a janela (ou a tela) até o fim, para ver os botões */
  const rolarAteOFim = () =>
    requestAnimationFrame(() => {
      const caixa = raiz.current?.closest<HTMLElement>("[data-slot=dialog-content]") ?? document.getElementById("rolagem")
      caixa?.scrollTo({ top: caixa.scrollHeight, behavior: "smooth" })
    })
  /** Depois de escolher/criar pela busca: fecha o teclado e mostra os botões (se ligado) */
  const depoisDaBusca = () => {
    if (!fecharTeclado) return
    ;(document.activeElement as HTMLElement | null)?.blur()
    setTimeout(rolarAteOFim, 250)
  }

  // Ordem alfabética (categorias e subcategorias)
  const alfa = (a: Categoria, b: Categoria) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })
  const maes = useMemo(() => lista.filter((c) => c.nivel === 0).sort(alfa), [lista])
  const filhasDe = (id: string) => lista.filter((c) => c.categoria_pai_id === id).sort(alfa)
  // Mais usadas (todas as transações): um atalho no topo
  const todas = useCategoriasTodas()
  const maisUsadas = useMemo(() => {
    // As escolhidas por último vêm primeiro; completa com as mais usadas de todos os tempos
    let recentes: string[] = []
    try {
      recentes = JSON.parse(localStorage.getItem("mymoney:categorias-recentes") ?? "[]") as string[]
    } catch {
      /* sem armazenamento local */
    }
    const usos = new Map((todas.data ?? []).map((c) => [c.id, c.usos]))
    const porUso = lista.filter((c) => (usos.get(c.id) ?? 0) > 0).sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0))
    const doRecente = recentes.map((id) => lista.find((c) => c.id === id)).filter((c): c is Categoria => !!c)
    return [...doRecente, ...porUso.filter((c) => !doRecente.includes(c))].slice(0, 6)
  }, [lista, todas.data])
  // Criar subcategoria dentro do painel
  const [criandoEm, setCriandoEm] = useState<string | null>(null)
  const [nomeSub, setNomeSub] = useState("")
  async function criarSub(pai: string) {
    if (!arrumarNome(nomeSub)) return
    try {
      const r = await criar.mutateAsync({ nome: nomeSub, tipo, pai })
      escolher(r.id, { nome: r.nome, paiNome: todasCats.find((c) => c.id === pai)?.nome ?? null, tipo })
      setCriandoEm(null)
      setNomeSub("")
      toast.success(r.jaExistia ? `“${r.nome}” já existia: selecionada` : `Subcategoria “${r.nome}” criada`)
      if (onConcluir) return onConcluir(r.id)
      depoisDaBusca()
    } catch (e) {
      toast.error("Não foi possível criar", { description: (e as Error).message })
    }
  }

  // Busca: categorias e subcategorias que contêm o texto
  const q = chaveNome(busca)
  const achadas = q ? lista.filter((c) => chaveNome(c.rotulo).includes(q)).sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR")) : []
  const exata = q ? lista.find((c) => chaveNome(c.nome) === q) : undefined
  const nomeNovo = arrumarNome(busca)
  const maeAberta = lista.find((c) => c.id === aberta && c.nivel === 0)
  const primeiraVez = useRef(true)
  useEffect(() => {
    // Na abertura da tela não rola; só quando você abre uma lista de subcategorias
    if (primeiraVez.current) {
      primeiraVez.current = false
      return
    }
    if (aberta) setTimeout(() => painelSub.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 60)
  }, [aberta])

  async function criarNova(pai: string | null) {
    try {
      const r = await criar.mutateAsync({ nome: busca, tipo, pai })
      escolher(r.id, { nome: r.nome, paiNome: pai ? (todasCats.find((c) => c.id === pai)?.nome ?? null) : null, tipo })
      // Abre as subcategorias (e o Criar) logo abaixo: da mãe, ou da própria categoria nova
      setAberta(pai ?? r.id)
      setVerTodas(true)
      setBusca("")
      setComoSub(false)
      toast.success(r.jaExistia ? `“${r.nome}” já existia: selecionada` : `Categoria “${r.nome}” criada`)
      if (pai && onConcluir) return onConcluir(r.id)
      depoisDaBusca()
    } catch (e) {
      toast.error("Não foi possível criar", { description: (e as Error).message })
    }
  }

  const chip = (ativo: boolean) =>
    cn(
      "inline-flex items-center gap-1 rounded-full border text-sm transition-colors",
      ativo ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/50",
    )
  const chipSub = (ativo: boolean) =>
    cn(
      "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[13px] transition-colors",
      ativo ? "border-violet-400 bg-violet-500 text-white" : "border-violet-500/30 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20",
    )

  return (
    <div ref={raiz} className="grid min-w-0 gap-2">
      <div className="grid grid-cols-2 gap-0.5 rounded-lg border p-0.5">
        {(
          [
            ["despesa", "Categorias de despesa"],
            ["receita", "Categorias de receita"],
          ] as const
        ).map(([t, r]) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTipo(t)
              setAberta(null)
            }}
            className={cn("rounded-md py-1 text-xs font-medium text-muted-foreground", tipo === t && "bg-primary text-primary-foreground")}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar ou criar categoria"
          ref={refBusca}
          autoFocus={focarBusca}
          className="h-9 pr-8 pl-9"
          aria-label="Buscar categoria"
        />
        {busca && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => setBusca("")}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>

      {q ? (
        // Resultado da busca: tudo numa lista, subcategorias com o nome da mãe
        <div className="flex flex-wrap gap-1.5">
          {achadas.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                escolher(c.id)
                setAberta(c.categoria_pai_id ?? c.id)
                setVerTodas(true)
                setBusca("")
                if (c.nivel && onConcluir) return onConcluir(c.id)
                depoisDaBusca()
              }}
              className={c.nivel ? chipSub(valor === c.id) : cn(chip(valor === c.id), "px-3 py-1.5")}
            >
              {c.nivel ? c.rotulo : c.nome}
            </button>
          ))}
          {!exata && nomeNovo && (
            <div className="grid w-full gap-2 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 p-2.5">
              <p className="text-xs text-muted-foreground">
                Não achou? Criar <strong className="text-foreground">“{nomeNovo}”</strong> como:
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-lg border p-0.5">
                {[false, true].map((sub) => (
                  <button
                    key={String(sub)}
                    type="button"
                    onClick={() => {
                      setComoSub(sub)
                      if (sub && !paiNovo) setPaiNovo(maeAberta?.id ?? maeAtual ?? null)
                    }}
                    className={cn("rounded-md py-1.5 text-xs font-medium text-muted-foreground", comoSub === sub && "bg-primary text-primary-foreground")}
                  >
                    {sub ? "Subcategoria" : "Categoria"}
                  </button>
                ))}
              </div>
              {comoSub && (
                <div className="grid gap-1.5">
                  <p className="text-xs text-violet-300">Dentro de qual categoria?</p>
                  <div className="flex flex-wrap gap-1">
                    {maes.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaiNovo(m.id)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-xs text-muted-foreground",
                          paiNovo === m.id && "border-violet-400 bg-violet-500 text-white",
                        )}
                      >
                        {m.nome}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={criar.isPending || (comoSub && !paiNovo)}
                onClick={() => void criarNova(comoSub ? paiNovo : null)}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                <PlusIcon className="size-4" />
                {comoSub
                  ? paiNovo
                    ? `Criar “${nomeNovo}” em ${maes.find((m) => m.id === paiNovo)?.nome ?? ""}`
                    : "Escolha a categoria de cima"
                  : `Criar categoria “${nomeNovo}”`}
              </button>
            </div>
          )}
          {achadas.length === 0 && !nomeNovo && <span className="text-xs text-muted-foreground">Nada encontrado.</span>}
        </div>
      ) : (
        <>
          {/* Mais usadas (atalho), depois todas em ordem alfabética */}
          {maisUsadas.length > 0 && (
            <div className="grid gap-1.5">
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Mais usadas</p>
              <div className="flex flex-wrap gap-1.5">
                {maisUsadas.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      // Subcategoria com quem segue sozinho: escolhe (sem desmarcar) e segue
                      if (c.nivel && onConcluir) {
                        escolher(c.id)
                        return onConcluir(c.id)
                      }
                      escolher(valor === c.id ? null : c.id)
                      setAberta(c.categoria_pai_id ?? c.id)
                      // Abre a lista com as subcategorias da categoria (ou as irmãs da sub) e o Criar
                      setVerTodas(true)
                    }}
                    className={c.nivel ? chipSub(valor === c.id) : cn(chip(valor === c.id), "px-3 py-1.5")}
                  >
                    {c.rotulo}
                  </button>
                ))}
              </div>
            </div>
          )}
          {maisUsadas.length > 0 && (
            <button
              type="button"
              aria-expanded={verTodas}
              onClick={() => setVerTodas((v) => !v)}
              className="flex w-full items-center gap-1 rounded-lg border px-3 py-2 text-left text-[11px] font-medium tracking-wide text-muted-foreground uppercase hover:bg-muted/40"
            >
              <span className="flex-1">Todas (A–Z) · {lista.length}</span>
              <ChevronDownIcon className={cn("size-4 transition-transform duration-150", verTodas && "rotate-180")} />
            </button>
          )}
          {(verTodas || maisUsadas.length === 0) && (
          <div className="flex flex-wrap gap-1.5 animate-in fade-in-0 slide-in-from-top-1">
            {maes.map((c) => {
              const qtdFilhas = filhasDe(c.id).length
              const ativa = maeAtual === c.id
              const expandida = aberta === c.id
              return (
                <Fragment key={c.id}>
                  <span className={chip(ativa)}>
                    <button
                      type="button"
                      onClick={() => {
                        const desmarcar = ativa && valor === c.id
                        escolher(desmarcar ? null : c.id)
                        // Escolheu a categoria: as subcategorias (ou criar uma) aparecem logo abaixo
                        setAberta(desmarcar ? null : c.id)
                      }}
                      className={cn("py-1.5 pl-3", qtdFilhas ? "pr-1" : "pr-3")}
                    >
                      {c.nome}
                    </button>
                    {qtdFilhas > 0 && (
                      // A seta abre/fecha as subcategorias sem mudar a escolha
                      <button
                        type="button"
                        aria-label={expandida ? `Fechar subcategorias de ${c.nome}` : `Ver ${qtdFilhas} subcategorias de ${c.nome}`}
                        aria-expanded={expandida}
                        onClick={() => setAberta(expandida ? null : c.id)}
                        className={cn(
                          "flex items-center gap-0.5 rounded-full py-1.5 pr-2 pl-1 text-[10px] font-semibold tabular-nums",
                          ativa ? "text-primary-foreground/80" : "text-violet-300",
                        )}
                      >
                        {qtdFilhas}
                        <ChevronDownIcon className={cn("size-3.5 transition-transform duration-150", expandida && "rotate-180")} />
                      </button>
                    )}
                  </span>

                  {expandida && (
                    // Subcategorias logo abaixo da categoria (ocupa a linha inteira): escolha em sequência
                    <div
                      ref={painelSub}
                      className="grid basis-full gap-2 rounded-xl border border-violet-500/30 bg-violet-500/5 p-2.5 animate-in fade-in-0 slide-in-from-top-1"
                    >
                      <p className="flex items-center gap-1.5 text-xs font-medium text-violet-300">
                        <CornerDownRightIcon className="size-3.5" /> Subcategoria de {c.nome}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            escolher(c.id)
                            onConcluir?.(c.id)
                          }}
                          className={chipSub(valor === c.id)}
                        >
                          Sem subcategoria
                        </button>
                        {filhasDe(c.id).map((f) => (
                          <button key={f.id} type="button" onClick={() => {
                              if (!onConcluir) return escolher(valor === f.id ? c.id : f.id)
                              escolher(f.id)
                              onConcluir(f.id)
                            }} className={chipSub(valor === f.id)}>
                            {f.nome}
                          </button>
                        ))}
                        {criandoEm === c.id ? (
                          <span className="flex basis-full gap-1.5">
                            <Input
                              autoFocus
                              value={nomeSub}
                              onChange={(e) => setNomeSub(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault()
                                  void criarSub(c.id)
                                }
                                if (e.key === "Escape") setCriandoEm(null)
                              }}
                              placeholder={`Nova subcategoria de ${c.nome}`}
                              autoCapitalize="sentences"
                              className="h-8 min-w-0 flex-1 text-sm"
                            />
                            <button
                              type="button"
                              disabled={!arrumarNome(nomeSub) || criar.isPending}
                              onClick={() => void criarSub(c.id)}
                              className="rounded-md bg-violet-600 px-3 text-xs font-medium text-white disabled:opacity-50"
                            >
                              Criar
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setCriandoEm(c.id)
                              setNomeSub("")
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-dashed border-violet-500/50 px-2.5 py-1 text-[13px] text-violet-200 hover:bg-violet-500/10"
                          >
                            <PlusIcon className="size-3.5" /> Criar
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </Fragment>
              )
            })}
          </div>
          )}
        </>
      )}
    </div>
  )
}
