// Registros confirmados com data anterior ao "saldo inicial" da conta não entram no saldo
// (o saldo inicial já diz quanto havia naquele dia). Quando existem, avisa e oferece levar o
// saldo inicial para antes deles, para que passem a contar.
import { useQuery } from "@tanstack/react-query"
import { TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"

import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { useSalvarConta } from "@/lib/api-config"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { ehEntrada, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export function AvisoAntesDoSaldoInicial({ conta, className }: { conta: Conta; className?: string }) {
  const salvar = useSalvarConta()
  const antes = useQuery({
    queryKey: ["lancamentos", "antes-do-saldo-inicial", conta.id, conta.data_saldo_inicial],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await supabase!
        .from("transacoes")
        .select("data, valor, natureza")
        .eq("conta_id", conta.id)
        .eq("status", "pago")
        .lt("data", conta.data_saldo_inicial)
        .order("data")
      if (r.error) throw new Error(r.error.message)
      const itens = r.data as Pick<Transacao, "data" | "valor" | "natureza">[]
      const soma = itens.reduce((a, t) => a + (ehEntrada(t.natureza) ? 1 : -1) * Number(t.valor), 0)
      return { n: itens.length, primeira: itens[0]?.data ?? null, soma: Math.round(soma * 100) / 100 }
    },
  })
  const d = antes.data
  if (!d || d.n === 0 || !d.primeira) return null
  const ancora = dataCurta(conta.data_saldo_inicial)

  async function contar() {
    if (!d?.primeira) return
    const sim = await perguntar({
      titulo: `Contar a partir de ${dataCurta(d.primeira)}?`,
      descricao:
        `O saldo inicial da conta (${formatarMoeda(conta.saldo_inicial)}) passa a valer em ${dataCurta(d.primeira)} em vez de ${ancora}. ` +
        `Com isso ${d.n > 1 ? `os ${d.n} registros anteriores entram` : "o registro anterior entra"} no saldo, que muda em ${formatarMoeda(d.soma)}. ` +
        `Só faça isso se a conta realmente tinha ${formatarMoeda(conta.saldo_inicial)} antes ${d.n > 1 ? "desses registros" : "desse registro"}.`,
      sim: "Contar",
      nao: "Deixar como está",
    })
    if (!sim) return
    try {
      await salvar.mutateAsync({
        id: conta.id,
        nome: conta.nome,
        banco: conta.banco,
        saldo_inicial: conta.saldo_inicial,
        data_saldo_inicial: d.primeira,
        entidade_padrao: conta.entidade_padrao,
      })
      toast.success("Saldo inicial movido", { description: `Agora vale a partir de ${dataCurta(d.primeira)}. Dá para mudar em Configurações.` })
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1.5 bg-amber-500/5 px-4 py-2 text-xs", className)}>
      <TriangleAlertIcon className="size-3.5 shrink-0 text-amber-300" />
      <p className="min-w-0 flex-1 basis-48">
        {d.n > 1 ? `${d.n} registros confirmados` : "1 registro confirmado"} antes de {ancora} (data do saldo inicial desta conta){" "}
        {d.n > 1 ? "não entram" : "não entra"} no saldo: <strong className="tabular-nums">{d.soma > 0 ? "+" : "−"}{formatarMoeda(Math.abs(d.soma))}</strong>.
      </p>
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={salvar.isPending} onClick={() => void contar()}>
        Contar a partir de {dataCurta(d.primeira)}
      </Button>
    </div>
  )
}
