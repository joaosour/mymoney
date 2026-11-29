import { useMemo, useState } from "react"
import { GlobeIcon, Loader2Icon, SearchIcon } from "lucide-react"

import { Input } from "@/components/ui/input"
import { MARCAS } from "@/data/marcas"
import { chaveNome } from "@/lib/categorias"
import { LogoMarca, useBuscaLogos } from "@/lib/logos"
import { cn } from "@/lib/utils"

/**
 * Busca de logo: marcas do catálogo e, da internet, empresas com o nome digitado.
 * Tocar escolhe (devolve o site e o nome).
 */
export function BuscaLogo({
  termoInicial = "",
  escolhido,
  onEscolher,
  formato = "rounded-lg",
}: {
  termoInicial?: string
  escolhido?: string | null
  onEscolher: (dominio: string, nome: string) => void
  /** Formato do logo (o mesmo de onde ele vai aparecer) */
  formato?: string
}) {
  const [busca, setBusca] = useState(termoInicial)
  const q = chaveNome(busca)
  const doCatalogo = useMemo(
    () => MARCAS.filter((m) => !q || chaveNome(m.nome).includes(q) || m.dominio.includes(q)).slice(0, q ? 12 : 24),
    [q],
  )
  const internet = useBuscaLogos(busca)
  const daInternet = (internet.data ?? []).filter((x) => !doCatalogo.some((m) => m.dominio === x.dominio))

  const item = (dominio: string, nome: string, sub?: string) => (
    <li key={dominio}>
      <button
        type="button"
        onClick={() => onEscolher(dominio, nome)}
        className={cn(
          "flex w-full flex-col items-center gap-1 rounded-lg border p-2 text-center text-[11px] transition-colors hover:bg-muted/50",
          escolhido === dominio && "border-primary bg-primary/10",
        )}
      >
        <LogoMarca dominio={dominio} nome={nome} className={cn("size-10", formato)} reserva={<span className={cn("size-10 bg-muted", formato)} />} />
        <span className="w-full truncate">{nome}</span>
        {sub && <span className="w-full truncate text-[10px] text-muted-foreground">{sub}</span>}
      </button>
    </li>
  )

  return (
    <div className="grid min-w-0 gap-2">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar logo (ex.: Santander, iFood)" className="pl-9" />
      </div>
      <div className="grid max-h-80 gap-3 overflow-y-auto pr-1">
        {doCatalogo.length > 0 && <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{doCatalogo.map((m) => item(m.dominio, m.nome))}</ul>}
        {q.length >= 2 && (
          <div className="grid gap-2">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <GlobeIcon className="size-3.5" /> Da internet
              {internet.isFetching && <Loader2Icon className="size-3 animate-spin" />}
            </p>
            {daInternet.length > 0 ? (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{daInternet.map((x) => item(x.dominio, x.nome, x.dominio))}</ul>
            ) : (
              !internet.isFetching && <p className="text-xs text-muted-foreground">Nada encontrado com esse nome.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
