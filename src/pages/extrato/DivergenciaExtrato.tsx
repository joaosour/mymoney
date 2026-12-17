// "Onde está a diferença?": saldo de fim de dia do banco x do app (já com o que vai ser importado),
// para achar o dia em que começou a diferença e o valor que falta ou sobra. O 0 a 0 desmarcado
// não conta (ver lib/extrato/divergencia).
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2Icon, ChevronDownIcon, SearchIcon } from "lucide-react"

import { buscarExistentesDaConta } from "@/lib/api-extrato"
import { dataCurta } from "@/lib/datas"
import { analisarDivergencia, type DiaDivergencia } from "@/lib/extrato/divergencia"
import type { MovimentoImportado } from "@/lib/extrato/tipos"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

const sinal = (v: number) => `${v > 0 ? "+" : "−"} ${formatarMoeda(Math.abs(v))}`

export function DivergenciaExtrato({
  contaId,
  movimentos,
  saldoInicioBanco,
  base,
  fim,
  onIrPara,
}: {
  contaId: string
  movimentos: MovimentoImportado[]
  saldoInicioBanco: number | null
  base: { valor: number; data: string }
  fim: string | null
  /** Abre a linha do extrato na lista */
  onIrPara: (chave: string) => void
}) {
  const [aberta, setAberta] = useState(false)
  const [todosDias, setTodosDias] = useState(false)
  const ate = fim ?? movimentos.at(-1)?.data ?? base.data
  const registros = useQuery({
    queryKey: ["extrato", "divergencia", contaId, base.data, ate],
    enabled: saldoInicioBanco != null && base.data <= ate,
    queryFn: async () =>
      (await buscarExistentesDaConta(contaId, base.data, ate)).filter((e) => e.status === "pago" && e.data >= base.data && e.data <= ate),
  })
  const d = useMemo(
    () => (saldoInicioBanco == null || !registros.data ? null : analisarDivergencia({ movimentos, saldoInicioBanco, base, app: registros.data, fim: ate })),
    [movimentos, saldoInicioBanco, base, registros.data, ate],
  )
  if (saldoInicioBanco == null) return null
  if (!d) return <div className="mb-4 h-14 animate-pulse rounded-xl bg-muted/40" />

  const bate = Math.abs(d.final) < 0.005
  const mudaram = d.dias.filter((x) => Math.abs(x.variacao) >= 0.005)
  const lista = todosDias ? d.dias : mudaram

  return (
    <section className={cn("mb-4 rounded-xl border", bate ? "border-emerald-500/30" : "border-amber-500/40 bg-amber-500/[0.04]")}>
      <button type="button" onClick={() => setAberta((v) => !v)} className="flex w-full items-start gap-3 p-4 text-left">
        {bate ? <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-emerald-400" /> : <SearchIcon className="mt-0.5 size-5 shrink-0 text-amber-300" />}
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-medium">{bate ? "Banco e app batem até o fim do extrato" : `Onde está a diferença de ${formatarMoeda(Math.abs(d.final))}?`}</span>
          <span className="block text-xs text-muted-foreground">
            Em {dataCurta(d.ate)}: banco {formatarMoeda(d.dias.at(-1)?.banco ?? saldoInicioBanco)} · app depois de importar {formatarMoeda(d.dias.at(-1)?.app ?? base.valor)}
            {!bate && (d.final > 0 ? " (o banco tem a mais: falta entrada no app ou sobra saída)" : " (o app tem a mais: sobra entrada no app ou falta saída)")}
            {!bate && d.comecou && (
              <>
                {" "}
                · <strong className="text-amber-200">começou em {dataCurta(d.comecou)}</strong>
              </>
            )}
          </span>
        </span>
        <ChevronDownIcon className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", aberta && "rotate-180")} />
      </button>

      {aberta && (
        <div className="grid gap-2 border-t px-4 py-3 text-xs">
          <p className="text-muted-foreground">
            Saldo de fim de dia dos dois lados, desde {dataCurta(d.de)}. Os dias abaixo são onde a diferença mudou; nos valores sem par está o que falta ou sobra. O
            que entrou e saiu (0 a 0) e ficou de fora não conta.
          </p>
          {Math.abs(d.diferencaInicial) >= 0.005 && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-amber-200">
              Já começa com {sinal(d.diferencaInicial)} em {dataCurta(d.de)}: o saldo do app no começo desse dia não é o do banco (antes do extrato). Escolha também o
              extrato do mês anterior para achar onde.
            </p>
          )}
          {lista.length === 0 && <p className="text-muted-foreground">Nenhum dia mudou a diferença.</p>}
          <ul className="grid gap-2">
            {lista.map((x) => (
              <Dia key={x.data} x={x} onIrPara={onIrPara} destaque={x.data === d.comecou} />
            ))}
          </ul>
          <button type="button" onClick={() => setTodosDias((v) => !v)} className="justify-self-start text-muted-foreground underline-offset-2 hover:underline">
            {todosDias ? "Só os dias em que a diferença mudou" : `Ver todos os ${d.dias.length} dias`}
          </button>
        </div>
      )}
    </section>
  )
}

function Dia({ x, onIrPara, destaque }: { x: DiaDivergencia; onIrPara: (chave: string) => void; destaque: boolean }) {
  const mudou = Math.abs(x.variacao) >= 0.005
  return (
    <li className={cn("grid gap-1 rounded-lg border px-3 py-2", destaque && "border-amber-400/60 bg-amber-500/10", !mudou && "opacity-70")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium">
          {dataCurta(x.data)}
          {destaque && <span className="ml-1.5 text-amber-300">começou aqui</span>}
        </span>
        <span className="text-muted-foreground tabular-nums">
          banco {formatarMoeda(x.banco)} · app {formatarMoeda(x.app)} ·{" "}
          <span className={cn(Math.abs(x.diferenca) < 0.005 ? "text-emerald-300" : "text-amber-200")}>dif. {sinal(x.diferenca)}</span>
          {mudou && <span className="text-foreground"> ({sinal(x.variacao)} no dia)</span>}
        </span>
      </div>
      {x.suspeitos.map((s) => (
        <p key={`${s.lado}${s.lado === "extrato" ? s.chave : s.id}`} className="flex flex-wrap items-baseline gap-x-1.5">
          <span className={cn("rounded px-1 text-[10px] font-medium", s.lado === "extrato" ? "bg-sky-500/15 text-sky-300" : "bg-fuchsia-500/15 text-fuchsia-300")}>
            {s.lado === "extrato" ? "no extrato, não no app" : "no app, não no extrato"}
          </span>
          {s.lado === "extrato" ? (
            <button type="button" onClick={() => onIrPara(s.chave)} className="min-w-0 break-words underline-offset-2 hover:underline">
              {s.titulo}
            </button>
          ) : (
            <span className="min-w-0 break-words">{s.titulo}</span>
          )}
          <span className={cn("font-medium tabular-nums", s.valor > 0 ? "text-emerald-400" : "text-rose-400")}>{sinal(s.valor)}</span>
          {s.outroDia && <span className="text-muted-foreground">· mesmo valor em {dataCurta(s.outroDia)} (data diferente)</span>}
        </p>
      ))}
    </li>
  )
}
