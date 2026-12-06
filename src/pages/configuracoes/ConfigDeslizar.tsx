// Configurações → Deslizar registros: por tela, quais ações ficam em cada lado (até 4), a ordem,
// trocar de lado e se o deslize longo faz a 1ª ação. Com prévia de como a linha fica.
import { useState } from "react"
import { toast } from "sonner"
import { ArrowDownIcon, ArrowLeftRightIcon, ArrowUpIcon, PlusIcon, RotateCcwIcon, XIcon } from "lucide-react"

import { visualDaAcao } from "@/components/AcoesDeslize"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useSalvarConfiguracao } from "@/lib/api-extrato"
import {
  ACOES_DESLIZE,
  DESLIZE_PADRAO,
  MAX_POR_LADO,
  PAGINAS_DESLIZE,
  useConfigDeslize,
  type AcaoDeslize,
  type ConfigDeslizePaginas,
  type LadosDeslize,
  type PaginaDeslize,
} from "@/lib/deslizar"
import { cn } from "@/lib/utils"

type Lado = "esquerda" | "direita"
const TITULO_LADO: Record<Lado, { titulo: string; sub: string }> = {
  esquerda: { titulo: "Deslizar para a esquerda ←", sub: "Os botões aparecem à direita da linha" },
  direita: { titulo: "Deslizar para a direita →", sub: "Os botões aparecem à esquerda da linha" },
}

export function DeslizarConfig({ paginaInicial = "extrato" }: { paginaInicial?: PaginaDeslize } = {}) {
  const cfg = useConfigDeslize()
  const salvar = useSalvarConfiguracao()
  const [pagina, setPagina] = useState<PaginaDeslize>(paginaInicial)
  const lados = cfg.paginas[pagina]
  const permitidas = PAGINAS_DESLIZE[pagina].acoes
  const livres = permitidas.filter((a) => !lados.esquerda.includes(a) && !lados.direita.includes(a))

  const gravar = (novo: Partial<ConfigDeslizePaginas>) => salvar.mutate({ chave: "deslizar_paginas", valor: { ...cfg, ...novo } }, { onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }) })
  const gravarLados = (l: LadosDeslize) => gravar({ paginas: { ...cfg.paginas, [pagina]: l } })
  const outro = (l: Lado): Lado => (l === "esquerda" ? "direita" : "esquerda")

  const subir = (lado: Lado, i: number, delta: -1 | 1) => {
    const lista = [...lados[lado]]
    const j = i + delta
    if (j < 0 || j >= lista.length) return
    ;[lista[i], lista[j]] = [lista[j], lista[i]]
    gravarLados({ ...lados, [lado]: lista })
  }
  const tirar = (lado: Lado, a: AcaoDeslize) => gravarLados({ ...lados, [lado]: lados[lado].filter((x) => x !== a) })
  const por = (lado: Lado, a: AcaoDeslize) => lados[lado].length < MAX_POR_LADO && gravarLados({ ...lados, [lado]: [...lados[lado], a] })
  const mudarDeLado = (lado: Lado, a: AcaoDeslize) => {
    const destino = outro(lado)
    if (lados[destino].length >= MAX_POR_LADO) return
    gravarLados({ ...lados, [lado]: lados[lado].filter((x) => x !== a), [destino]: [...lados[destino], a] })
  }

  return (
    <div className="grid min-w-0 gap-4">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Deslize longo faz a 1ª ação
          <span className="block text-[11px] text-muted-foreground">Deslize curto mostra os botões. Indo até o fim, o botão da 1ª ação acende e cresce: soltando, ela é feita.</span>
        </span>
        <Switch checked={cfg.longo} onCheckedChange={(v) => gravar({ longo: v })} />
      </label>

      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Tela</p>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(PAGINAS_DESLIZE) as PaginaDeslize[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPagina(p)}
              className={cn("rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground", pagina === p && "border-solid border-primary bg-primary text-primary-foreground")}
            >
              {PAGINAS_DESLIZE[p].rotulo}
            </button>
          ))}
        </div>
      </div>

      {(["esquerda", "direita"] as Lado[]).map((lado) => (
        <div key={lado} className="grid min-w-0 gap-2 rounded-xl border bg-muted/20 p-3">
          <div>
            <p className="text-sm font-medium">{TITULO_LADO[lado].titulo}</p>
            <p className="text-[11px] text-muted-foreground">
              {TITULO_LADO[lado].sub}. Até {MAX_POR_LADO}; a 1ª fica na ponta{cfg.longo ? " e é a do deslize longo" : ""}.
            </p>
          </div>
          <Previa lado={lado} acoes={lados[lado]} longo={cfg.longo} />
          {lados[lado].length === 0 ? (
            <p className="text-xs text-muted-foreground">Nada: este lado não desliza.</p>
          ) : (
            <ul className="grid min-w-0 gap-1">
              {lados[lado].map((a, i) => {
                const v = visualDaAcao(a)
                return (
                  <li key={a} className="flex min-w-0 items-center gap-1 rounded-lg border bg-background/50 py-1 pr-1 pl-1.5 text-sm">
                    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md text-white [&_svg]:size-4", v.classe)}>{v.icone}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{ACOES_DESLIZE[a].rotulo}</span>
                      {i === 0 && cfg.longo && <span className="block text-[10px] leading-tight text-primary">Deslize longo</span>}
                    </span>
                    <Button variant="ghost" size="icon-sm" aria-label="Para a ponta" disabled={i === 0} onClick={() => subir(lado, i, -1)}>
                      <ArrowUpIcon />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Para dentro" disabled={i === lados[lado].length - 1} onClick={() => subir(lado, i, 1)}>
                      <ArrowDownIcon />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 px-1.5 text-[11px]"
                      disabled={lados[outro(lado)].length >= MAX_POR_LADO}
                      title={lados[outro(lado)].length >= MAX_POR_LADO ? `O outro lado já tem ${MAX_POR_LADO}` : "Passar para o outro lado"}
                      onClick={() => mudarDeLado(lado, a)}
                    >
                      <ArrowLeftRightIcon /> {lado === "esquerda" ? "→" : "←"}
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Tirar" onClick={() => tirar(lado, a)}>
                      <XIcon />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
          {livres.length > 0 && lados[lado].length < MAX_POR_LADO && (
            <div className="flex flex-wrap gap-1">
              {livres.map((a) => (
                <button key={a} type="button" onClick={() => por(lado, a)} className="flex items-center gap-1 rounded-lg border border-dashed px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted/50" title={ACOES_DESLIZE[a].descricao}>
                  <PlusIcon className="size-3" /> {ACOES_DESLIZE[a].rotulo}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}

      <div className="flex flex-wrap gap-1">
        <Button variant="outline" size="sm" onClick={() => gravarLados({ esquerda: lados.direita, direita: lados.esquerda })}>
          <ArrowLeftRightIcon /> Trocar os lados
        </Button>
        <Button variant="ghost" size="sm" onClick={() => gravarLados(DESLIZE_PADRAO.paginas[pagina])}>
          <RotateCcwIcon /> Padrão desta tela
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Cada tela tem as ações que fazem sentido nela (ex.: mudar o banco não existe na fatura). Data, valor e banco de transferências e pagamentos de fatura abrem o formulário, para os dois lados ficarem certos.
      </p>
    </div>
  )
}

/** Linha de exemplo, aberta para o lado, com os botões na ordem em que aparecem */
function Previa({ lado, acoes, longo }: { lado: Lado; acoes: AcaoDeslize[]; longo: boolean }) {
  if (!acoes.length) return null
  const botoes = acoes.map((a, i) => {
    const v = visualDaAcao(a)
    return (
      <span key={a} className={cn("flex min-w-10 shrink-0 flex-col items-center justify-center gap-1 px-0.5 whitespace-nowrap text-white [&_svg]:size-4", v.classe, i === 0 && longo && "ring-2 ring-white/70 ring-inset")}>
        {v.icone}
        <span className="text-[10px] leading-none font-medium">{v.rotulo}</span>
      </span>
    )
  })
  return (
    <div className="flex h-12 min-w-0 overflow-hidden rounded-lg border text-xs">
      {lado === "direita" && <div className="flex shrink-0">{botoes}</div>}
      <div className="flex min-w-0 flex-1 items-center gap-2 bg-card px-3">
        <span className="size-6 shrink-0 rounded-full bg-muted" />
        <span className="min-w-0 truncate text-muted-foreground">Registro de exemplo</span>
      </div>
      {lado === "esquerda" && <div className="flex shrink-0 flex-row-reverse">{botoes}</div>}
    </div>
  )
}
