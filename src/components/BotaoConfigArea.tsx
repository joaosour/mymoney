// Engrenagem que abre as configurações de uma área ali mesmo (folha de baixo), sem sair da tela.
// Some se o atalho estiver desligado em Configurações.
import { lazy, Suspense, useState } from "react"
import { Settings2Icon } from "lucide-react"
import { Link } from "react-router"

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useAtalhoConfig, type AreaConfig } from "@/lib/configArea"
import { ITEM_DA_AREA, linkConfig } from "@/lib/linkConfig"
import { cn } from "@/lib/utils"

const ConfigDaArea = lazy(() => import("@/pages/configuracoes/ConfigAreas").then((m) => ({ default: m.ConfigDaArea })))
const TITULOS: Record<AreaConfig, string> = {
  inicio: "Configurações do Início",
  extrato: "Configurações do Extrato",
  lancamentos: "Configurações dos Lançamentos",
  faturas: "Configurações das Faturas",
  brick: "Configurações do Brick",
  classificar: "Configurações da classificação",
  navegacao: "Barra de baixo e “Mais”",
  formularios: "Formulários",
  importar: "Configurações da importação",
  recorrencias: "Configurações das Recorrências",
  projecao: "Configurações da Projeção",
}

export function BotaoConfigArea({ area, className, sempre }: { area: AreaConfig; className?: string; /** Mostra mesmo com o atalho desligado */ sempre?: boolean }) {
  const mostrar = useAtalhoConfig()
  const [aberto, setAberto] = useState(false)
  if (!mostrar && !sempre) return null
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={TITULOS[area]}
        title={TITULOS[area]}
        className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground active:scale-95 [&_svg]:size-[18px]", className)}
      >
        <Settings2Icon />
      </button>
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="bottom" className="max-h-[85svh] gap-2 rounded-t-2xl pb-0">
          <SheetHeader>
            <SheetTitle>{TITULOS[area]}</SheetTitle>
            <SheetDescription>
              Vale na hora.{" "}
              <Link to={linkConfig(ITEM_DA_AREA[area])} onClick={() => setAberto(false)} className="text-sky-300 underline decoration-dotted underline-offset-2">
                Ver na tela de Configurações
              </Link>
            </SheetDescription>
          </SheetHeader>
          <div className="grid min-h-0 auto-rows-max gap-3 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            {aberto && (
              <Suspense fallback={<p className="py-6 text-center text-sm text-muted-foreground">Carregando…</p>}>
                <ConfigDaArea area={area} />
              </Suspense>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
