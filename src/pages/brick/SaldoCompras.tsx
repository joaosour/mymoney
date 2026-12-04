// "Saldo para compras": o saldo de hoje das contas de uso da empresa (as que não são marcadas
// como empresa só entram se nenhuma conta estiver marcada).
import { useQuery } from "@tanstack/react-query"
import { WalletIcon } from "lucide-react"
import { Link } from "react-router"

import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO } from "@/lib/datas"
import { saldoDaConta } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export function SaldoCompras() {
  const contas = useContas()
  const todas = contas.data ?? []
  const daEmpresa = todas.filter((c) => c.entidade_padrao === "empresa")
  const usadas = daEmpresa.length ? daEmpresa : todas
  const hoje = hojeISO()
  const saldos = useQuery({
    queryKey: ["brick", "saldo-compras", hoje, usadas.map((c) => `${c.id}:${c.saldo_inicial}:${c.data_saldo_inicial}`).join(",")],
    enabled: usadas.length > 0,
    queryFn: async () => Promise.all(usadas.map(async (c) => ({ conta: c, saldo: await saldoDaConta(c, hoje) }))),
  })
  const total = (saldos.data ?? []).reduce((a, x) => a + x.saldo, 0)

  return (
    <Card className="gap-1 px-4 py-3">
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        Saldo para compras <WalletIcon className="size-4 shrink-0" />
      </p>
      {contas.isLoading || saldos.isLoading ? (
        <Skeleton className="h-7 w-32" />
      ) : usadas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma conta cadastrada.</p>
      ) : (
        <>
          <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", total < 0 && "text-rose-400")}>{formatarMoeda(total)}</p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {(saldos.data ?? []).map((x) => `${x.conta.nome} ${formatarMoeda(x.saldo)}`).join(" · ")}
          </p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {daEmpresa.length ? "Contas de uso da empresa, saldo de hoje." : "Nenhuma conta está marcada como empresa: somando todas."}{" "}
            <Link to="/extrato" className="underline underline-offset-2">
              Ver extrato
            </Link>
          </p>
        </>
      )}
    </Card>
  )
}
