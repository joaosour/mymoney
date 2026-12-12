// Efeito no botão do modo (Configurações → Preferências e engrenagem do Início).
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { gravarBordaModo, useBordaModo } from "@/lib/corModo"

export function ConfigCorModo() {
  const ligado = useBordaModo()
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-sm font-medium">Botão do modo</CardTitle>
      </CardHeader>
      <CardContent>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Luz correndo na borda
            <span className="block text-[11px] text-muted-foreground">Com “Só pessoal” (azul) ou “Só empresa” (amarelo) ativo, uma luz corre pela borda do botão, para lembrar que o app está filtrado.</span>
          </span>
          <Switch checked={ligado} onCheckedChange={gravarBordaModo} />
        </label>
      </CardContent>
    </Card>
  )
}
