// "Recebi junto": une lançamentos que chegaram num Pix só, e mostra a união no detalhe do registro.
import { useState } from "react"
import { Link2Icon, UnlinkIcon } from "lucide-react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { juntarRecebimento, motivoParaNaoJuntar, separarRecebimento, useRecarregarLancamentos, useRecebimento } from "@/lib/recebimentoJunto"
import { ehEntrada, nomeDe, type Transacao } from "@/lib/tipos"

/** Confirma que os selecionados entraram (ou saíram) num movimento só. */
export function JuntarRecebimentoDialog({ itens, onFechar, onFeito }: { itens: Transacao[]; onFechar: () => void; onFeito: () => void }) {
  const recarregar = useRecarregarLancamentos()
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [salvando, setSalvando] = useState(false)
  const motivo = motivoParaNaoJuntar(itens)
  const entrada = itens.length > 0 && ehEntrada(itens[0].natureza)
  const total = itens.reduce((a, t) => a + t.valor, 0)
  const previstos = itens.filter((t) => t.status === "pendente").length

  async function confirmar() {
    setSalvando(true)
    try {
      const marco = await marcoSeguro()
      await juntarRecebimento(itens, data, horaDoForm(hora, data))
      await recarregar()
      avisarComDesfazer(`${itens.length} lançamentos unidos em ${formatarMoeda(total)}`, marco)
      onFeito()
    } catch (e) {
      toast.error("Não foi possível unir", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{entrada ? "Recebi junto" : "Paguei junto"}</DialogTitle>
          <DialogDescription>
            Para quando o banco mostra um movimento só (um Pix) que vale por vários lançamentos. Cada lançamento continua separado, com o seu
            valor e a sua categoria; eles só ficam ligados.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-1">
          {itens.map((t) => (
            <li key={t.id} className="flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs">
              <span className="shrink-0 text-muted-foreground tabular-nums">{dataCurta(t.data)}</span>
              <span className="min-w-0 flex-1 truncate">{nomeDe(t)}</span>
              {t.status === "pendente" && <span className="shrink-0 text-[10px] text-amber-400">previsto</span>}
              <span className="shrink-0 whitespace-nowrap tabular-nums">{formatarMoeda(t.valor)}</span>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between rounded-lg bg-emerald-500/10 px-3 py-2 text-sm">
          <span>{entrada ? "Um recebimento de" : "Um pagamento de"}</span>
          <strong className="tabular-nums">{formatarMoeda(total)}</strong>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="rj-data">{entrada ? "Caiu na conta em" : "Saiu da conta em"}</Label>
          <Input id="rj-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          <p className="text-xs text-muted-foreground">
            Todos ficam confirmados nessa data{previstos > 0 ? ` (${previstos} ${previstos === 1 ? "ainda está previsto" : "ainda estão previstos"})` : ""}.
            Ao importar o extrato, o movimento de {formatarMoeda(total)} é reconhecido como já lançado.
          </p>
        </div>
        <LinhaHora id="rj-hora" value={hora} onChange={setHora} data={data} />
        {motivo && <p className="text-xs text-rose-400">{motivo}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!!motivo || !ehDataValida(data) || !horaAceita(hora) || salvando} onClick={() => void confirmar()}>
            <Link2Icon /> Unir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** No detalhe do registro: com quais outros ele chegou e de quanto foi o movimento único. */
export function RecebimentoDoRegistro({ item, onAbrir }: { item: Transacao; onAbrir?: () => void }) {
  const grupo = useRecebimento(item.recebimento_id)
  const recarregar = useRecarregarLancamentos()
  const partes = grupo.data ?? []
  if (!item.recebimento_id || partes.length < 2) return null
  const entrada = ehEntrada(item.natureza)
  const total = partes.reduce((a, t) => a + t.valor, 0)

  async function separar(soEste: boolean) {
    const ok = await perguntar({
      titulo: soEste ? "Tirar este lançamento da união?" : "Separar os lançamentos?",
      descricao: "Nada é apagado e todos continuam confirmados; eles só deixam de estar ligados ao mesmo movimento.",
      sim: "Separar",
    })
    if (!ok) return
    try {
      const marco = await marcoSeguro()
      await separarRecebimento(item.recebimento_id!, soEste ? item.id : undefined)
      await recarregar()
      avisarComDesfazer("Lançamentos separados", marco)
      onAbrir?.()
    } catch (e) {
      toast.error("Não foi possível separar", { description: (e as Error).message })
    }
  }

  return (
    <section className="grid gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
      <div className="flex items-center gap-2">
        <Link2Icon className="size-4 shrink-0 text-emerald-400" />
        <p className="min-w-0 flex-1">
          {entrada ? "Recebido junto" : "Pago junto"}: um movimento de <strong className="tabular-nums">{formatarMoeda(total)}</strong>
        </p>
      </div>
      <ul className="grid gap-1">
        {partes.map((t) => (
          <li key={t.id} className="flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs">
            <span className="min-w-0 flex-1 truncate">
              {t.apelido || t.descricao}
              {t.id === item.id && <span className="text-muted-foreground"> (este)</span>}
            </span>
            <span className="shrink-0 whitespace-nowrap tabular-nums">{formatarMoeda(t.valor)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {partes.length > 2 && (
          <Button size="sm" variant="outline" onClick={() => void separar(true)}>
            <UnlinkIcon /> Tirar só este
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => void separar(false)}>
          <UnlinkIcon /> Separar todos
        </Button>
      </div>
    </section>
  )
}
