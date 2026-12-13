// Sugestões de descrição: o que você mais lança (histórico) + comuns; filtra enquanto digita.
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { HistoryIcon } from "lucide-react"

import { chaveNome } from "@/lib/categorias"
import { somarDias, hojeISO } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

export type Sugestao = { texto: string; vezes: number; categoria_id: string | null; receita: boolean }

const COMUNS = ["Mercado", "Padaria", "Farmácia", "Combustível", "Almoço", "Lanche", "Uber", "iFood", "Feira", "Açougue", "Estacionamento", "Academia"]

/** Remove prefixos de banco ("Pix enviado ·", "Débito ·") para virar uma descrição limpa. */
export function limpar(t: { descricao: string; apelido: string | null }) {
  if (t.apelido) return t.apelido
  const partes = t.descricao.split(" · ")
  return partes.length > 1 && /^(pix|d[eé]bito|compra|boleto|transfer)/i.test(partes[0]) ? partes.slice(1).join(" · ") : t.descricao
}

function useHistorico(origem: "conta" | "cartao") {
  return useQuery({
    queryKey: ["lancamentos", "sugestoes", origem],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      if (!supabase) return [] as Sugestao[]
      const desde = somarDias(hojeISO(), -180)
      const { data, error } = await supabase
        .from("transacoes")
        .select("descricao, apelido, categoria_id, natureza, data")
        .not(origem === "conta" ? "conta_id" : "cartao_id", "is", null)
        .in("natureza", ["despesa", "receita"])
        .gte("data", desde)
        .order("data", { ascending: false })
        .limit(1500)
      if (error) throw new Error(error.message)
      const grupos = new Map<string, Sugestao>()
      for (const t of (data ?? []) as { descricao: string; apelido: string | null; categoria_id: string | null; natureza: string }[]) {
        const texto = limpar(t).trim()
        if (!texto) continue
        const k = chaveNome(texto)
        const g = grupos.get(k)
        // a primeira vista é a mais recente: guarda a categoria/tipo dela
        if (g) g.vezes++
        else grupos.set(k, { texto, vezes: 1, categoria_id: t.categoria_id, receita: t.natureza === "receita" })
      }
      return [...grupos.values()].sort((a, b) => b.vezes - a.vezes)
    },
  })
}

/** Chips de sugestão abaixo do campo de descrição (rolagem para o lado). */
export function SugestoesDescricao({
  texto,
  origem,
  onEscolher,
  className,
}: {
  texto: string
  origem: "conta" | "cartao"
  onEscolher: (s: Sugestao) => void
  className?: string
}) {
  const historico = useHistorico(origem)
  const lista = useMemo(() => {
    const q = chaveNome(texto)
    const doHistorico = historico.data ?? []
    const comuns = COMUNS.filter((c) => !doHistorico.some((h) => chaveNome(h.texto) === chaveNome(c))).map(
      (c): Sugestao => ({ texto: c, vezes: 0, categoria_id: null, receita: false }),
    )
    const todas = [...doHistorico, ...comuns]
    if (!q) return todas.slice(0, 15)
    // Começa com o texto primeiro, depois contém
    const comeca = todas.filter((s) => chaveNome(s.texto).startsWith(q))
    const contem = todas.filter((s) => !chaveNome(s.texto).startsWith(q) && chaveNome(s.texto).includes(q))
    return [...comeca, ...contem].filter((s) => chaveNome(s.texto) !== q).slice(0, 15)
  }, [historico.data, texto])

  // Sem sugestões: guarda o mesmo espaço (o campo não pula)
  if (lista.length === 0)
    return (
      <div className={cn("flex h-[34px] items-center pb-0.5 text-xs text-muted-foreground/70", className)}>
        {historico.isLoading ? "Carregando sugestões..." : "Sem sugestões para o que foi digitado"}
      </div>
    )
  return (
    <div className={cn("trilho -mx-4 px-4", className)}>
      <ul className="flex w-max gap-1.5 pb-0.5">
        {lista.map((s) => (
          <li key={s.texto}>
            <button
              type="button"
              // não tira o foco do campo (o teclado continua aberto)
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onEscolher(s)}
              className="flex h-8 max-w-48 items-center gap-1 rounded-full border px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/50 active:bg-muted"
            >
              {s.vezes > 1 && <HistoryIcon className="size-3 shrink-0 opacity-60" />}
              <span className="truncate">{s.texto}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
