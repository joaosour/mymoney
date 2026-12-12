// Opções da Projeção (engrenagem do cabeçalho e Configurações → Preferências).
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { gravarAbaInicial, useAbaInicial, type AbaInicialProjecao } from "@/lib/prefProjecao"
import { cn } from "@/lib/utils"

const OPCOES: [AbaInicialProjecao, string][] = [
  ["banco", "Geral"],
  ["pessoal-empresa", "Pessoal × Empresa"],
  ["ultima", "A última usada"],
]

export function ConfigProjecao() {
  const atual = useAbaInicial()
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-sm font-medium">Projeção: aba ao abrir</CardTitle>
        <p className="text-xs text-muted-foreground">Qual aba aparece primeiro quando você entra na Projeção. Links de outras telas (ex.: avisos do Início) abrem na aba certa.</p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-0.5 rounded-lg border p-0.5">
          {OPCOES.map(([v, r]) => (
            <button key={v} type="button" onClick={() => gravarAbaInicial(v)} className={cn("rounded-md px-1 py-1.5 text-xs font-medium text-muted-foreground", atual === v && "bg-primary text-primary-foreground")}>
              {r}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
