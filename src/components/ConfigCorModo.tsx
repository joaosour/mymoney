// Cor do app por modo (Configurações → Preferências e engrenagem do Início).
import { CheckIcon } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { CORES_MODO, gravarCorModo, NOMES_INTENSIDADE, useCorModo, type CorModo, type IntensidadeCor } from "@/lib/corModo"
import { cn } from "@/lib/utils"

function Paleta({ valor, onChange, rotulo }: { valor: CorModo; onChange: (c: CorModo) => void; rotulo: string }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(CORES_MODO) as CorModo[]).map((c) => (
          <button
            key={c}
            type="button"
            aria-label={CORES_MODO[c].nome}
            title={CORES_MODO[c].nome}
            onClick={() => onChange(c)}
            className={cn("flex size-8 items-center justify-center rounded-full border-2 border-transparent transition-transform", valor === c && "scale-110 border-foreground/80")}
            style={{ background: `oklch(0.72 0.14 ${CORES_MODO[c].matiz})` }}
          >
            {valor === c && <CheckIcon className="size-4 text-black/70" />}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ConfigCorModo() {
  const cfg = useCorModo()
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-sm font-medium">Cor do app por modo</CardTitle>
        <p className="text-xs text-muted-foreground">
          Em “Só pessoal” e “Só empresa” o fundo do app ganha um tom leve da cor, com uma linha fina no topo. Em “Tudo” e nas telas sem a faixa do modo fica o preto padrão.
        </p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <label className="flex items-center justify-between gap-3 text-sm">
          Colorir o app conforme o modo
          <Switch checked={cfg.ativo} onCheckedChange={(ativo) => gravarCorModo({ ativo })} />
        </label>
        {cfg.ativo && (
          <>
            <Paleta rotulo="Só pessoal" valor={cfg.pessoal} onChange={(pessoal) => gravarCorModo({ pessoal })} />
            <Paleta rotulo="Só empresa" valor={cfg.empresa} onChange={(empresa) => gravarCorModo({ empresa })} />
            <div className="grid gap-1.5">
              <span className="text-xs text-muted-foreground">Intensidade</span>
              <div className="grid grid-cols-3 gap-0.5 rounded-lg border p-0.5">
                {(Object.keys(NOMES_INTENSIDADE) as IntensidadeCor[]).map((i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => gravarCorModo({ intensidade: i })}
                    className={cn("rounded-md py-1 text-xs font-medium text-muted-foreground", cfg.intensidade === i && "bg-primary text-primary-foreground")}
                  >
                    {NOMES_INTENSIDADE[i]}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
