import { useMemo, useState } from "react"
import { ChevronDownIcon, CornerDownRightIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Input } from "@/components/ui/input"
import { useCategorias } from "@/lib/api"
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
  tipo = "despesa",
  valor,
  onChange,
  ordem,
}: {
  tipo?: "despesa" | "receita"
  valor: string | null
  onChange: (id: string | null) => void
  ordem?: (a: Categoria, b: Categoria) => number
}) {
  const categorias = useCategorias(tipo)
  const criar = useCriarCategoria()
  const lista = useMemo(() => categorias.data ?? [], [categorias.data])
  const atual = lista.find((c) => c.id === valor)
  const maeAtual = atual?.categoria_pai_id ?? atual?.id ?? null
  // Qual categoria está com as subcategorias abertas (independe da escolhida)
  const [aberta, setAberta] = useState<string | null>(maeAtual)
  const [busca, setBusca] = useState("")

  const maes = useMemo(() => {
    const m = lista.filter((c) => c.nivel === 0)
    return ordem ? [...m].sort(ordem) : m
  }, [lista, ordem])
  const filhasDe = (id: string) => lista.filter((c) => c.categoria_pai_id === id)

  // Busca: categorias e subcategorias que contêm o texto
  const q = chaveNome(busca)
  const achadas = q ? lista.filter((c) => chaveNome(c.rotulo).includes(q)) : []
  const exata = q ? lista.find((c) => chaveNome(c.nome) === q) : undefined
  const nomeNovo = arrumarNome(busca)
  const maeAberta = lista.find((c) => c.id === aberta && c.nivel === 0)

  async function criarNova(pai: string | null) {
    try {
      const r = await criar.mutateAsync({ nome: busca, tipo, pai })
      onChange(r.id)
      if (pai) setAberta(pai)
      setBusca("")
      toast.success(r.jaExistia ? `“${r.nome}” já existia: selecionada` : `Categoria “${r.nome}” criada`)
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
    <div className="grid min-w-0 gap-2">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar ou criar categoria"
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
                onChange(c.id)
                setAberta(c.categoria_pai_id ?? c.id)
                setBusca("")
              }}
              className={c.nivel ? chipSub(valor === c.id) : cn(chip(valor === c.id), "px-3 py-1.5")}
            >
              {c.nivel ? c.rotulo : c.nome}
            </button>
          ))}
          {!exata && nomeNovo && (
            <>
              <button
                type="button"
                disabled={criar.isPending}
                onClick={() => void criarNova(null)}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-emerald-500/50 px-3 py-1.5 text-sm text-emerald-300 hover:bg-emerald-500/10"
              >
                <PlusIcon className="size-3.5" /> Criar “{nomeNovo}”
              </button>
              {maeAberta && (
                <button
                  type="button"
                  disabled={criar.isPending}
                  onClick={() => void criarNova(maeAberta.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-dashed border-violet-500/50 px-2.5 py-1 text-[13px] text-violet-200 hover:bg-violet-500/10"
                >
                  <PlusIcon className="size-3.5" /> Criar em {maeAberta.nome}
                </button>
              )}
            </>
          )}
          {achadas.length === 0 && !nomeNovo && <span className="text-xs text-muted-foreground">Nada encontrado.</span>}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {maes.map((c) => {
              const qtdFilhas = filhasDe(c.id).length
              const ativa = maeAtual === c.id
              const expandida = aberta === c.id
              return (
                <span key={c.id} className={chip(ativa)}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(ativa && valor === c.id ? null : c.id)
                      if (qtdFilhas) setAberta(c.id)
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
              )
            })}
          </div>

          {maeAberta && filhasDe(maeAberta.id).length > 0 && (
            // Subcategorias num painel próprio (fundo roxo) para não confundir com as categorias
            <div className="grid gap-2 rounded-xl border border-violet-500/30 bg-violet-500/5 p-2.5 animate-in fade-in-0 slide-in-from-top-1">
              <p className="flex items-center gap-1.5 text-xs font-medium text-violet-300">
                <CornerDownRightIcon className="size-3.5" /> Subcategorias de {maeAberta.nome}
                <span className="font-normal text-muted-foreground">· opcional</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {filhasDe(maeAberta.id).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChange(valor === c.id ? maeAberta.id : c.id)}
                    className={chipSub(valor === c.id)}
                  >
                    {c.nome}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
