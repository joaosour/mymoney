import { Link } from "react-router"
import { CheckIcon, ChevronRightIcon, GitCommitHorizontalIcon } from "lucide-react"

import { PageHeader } from "@/components/layout/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import changelog from "@/data/changelog.json"
import { FUNCIONALIDADES } from "@/data/funcionalidades"
import { dataLonga } from "@/lib/datas"
import { DESCRICOES } from "@/navigation"

/** Tudo o que o app já faz, por área. */
export function FuncionalidadesPage() {
  return (
    <>
      <PageHeader titulo="Funcionalidades" descricao={DESCRICOES.funcionalidades} />
      <div className="grid gap-3 lg:grid-cols-2">
        {FUNCIONALIDADES.map((a) => (
          <Card key={a.area} className="gap-2 py-4">
            <CardHeader className="flex flex-row items-center justify-between px-4">
              <CardTitle className="text-sm font-semibold">{a.area}</CardTitle>
              {a.rota && (
                <Link to={a.rota} className="flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
                  Abrir <ChevronRightIcon className="size-3.5" />
                </Link>
              )}
            </CardHeader>
            <CardContent className="px-4">
              <ul className="grid gap-1.5">
                {a.itens.map((i) => (
                  <li key={i} className="flex gap-2 text-sm">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                    <span>{i}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  )
}

type Entrada = { hash: string; data: string; titulo: string; itens: string[] }

/** Changelog: o que entrou em cada atualização (commit), com data. */
export function NovidadesPage() {
  const entradas = changelog as Entrada[]
  // Agrupa por dia
  const porDia = new Map<string, Entrada[]>()
  for (const e of entradas) porDia.set(e.data, [...(porDia.get(e.data) ?? []), e])

  return (
    <>
      <PageHeader titulo="Novidades" descricao={DESCRICOES.novidades} />
      <div className="grid gap-5">
        {[...porDia.entries()].map(([dia, lista]) => (
          <section key={dia}>
            <h2 className="mb-2 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {dataLonga(dia)} de {dia.slice(0, 4)}
            </h2>
            <ol className="grid gap-3 border-l pl-4">
              {lista.map((e) => (
                <li key={e.hash} className="relative">
                  <GitCommitHorizontalIcon className="absolute top-0.5 -left-[1.6rem] size-4 rounded-full bg-background text-primary" />
                  <Card className="gap-2 py-3">
                    <CardContent className="grid gap-2 px-4">
                      <p className="text-sm font-semibold">{e.titulo}</p>
                      {e.itens.length > 0 && (
                        <ul className="grid gap-1 text-sm text-muted-foreground">
                          {e.itens.map((i) => (
                            <li key={i} className="flex gap-2">
                              <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                              <span>{i}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {e.hash && <p className="text-[11px] text-muted-foreground/70 tabular-nums">versão {e.hash}</p>}
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </>
  )
}
