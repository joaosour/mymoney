// Opções da tela de Recorrências (engrenagem do cabeçalho).
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { temLembretes } from "@/lib/hora"
import { gravarCalendarioFixo, useCalendarioFixo } from "@/lib/prefRecorrencias"
import { ConfigPrevistos } from "@/pages/notificacoes/NotificacoesPage"

export function ConfigRecorrencias() {
  const fixo = useCalendarioFixo()
  return (
    <>
      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-sm font-medium">Recorrências: calendário dos dias</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              Fixo no topo ao rolar
              <span className="block text-[11px] text-muted-foreground">
                O calendário fica preso embaixo do cabeçalho e só a lista dos dias rola. Dá para soltar na hora pelo alfinete do próprio calendário.
              </span>
            </span>
            <Switch checked={fixo} onCheckedChange={gravarCalendarioFixo} />
          </label>
        </CardContent>
      </Card>
      {temLembretes() && (
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Notificações das recorrências</CardTitle>
            <p className="text-xs text-muted-foreground">Avisos no celular antes de cada conta recorrente em aberto.</p>
          </CardHeader>
          <CardContent className="grid gap-3">
            <ConfigPrevistos />
          </CardContent>
        </Card>
      )}
    </>
  )
}
