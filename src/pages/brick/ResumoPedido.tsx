// Resumo financeiro de um pedido de fornecedor: quanto foi pago, o que já voltou (reembolsos e
// vendas) e se o pedido dá lucro ou prejuízo. O fornecedor devolve só o valor bruto dos aparelhos:
// juros do cartão e frete pagos ficam como prejuízo.
import { AlertTriangleIcon, CheckCircle2Icon } from "lucide-react"

import type { ResumoPedido } from "@/lib/api-pedidos"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

export function Linha({ rotulo, valor, classe, nota }: { rotulo: string; valor: number; classe?: string; nota?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 text-muted-foreground">
        {rotulo}
        {nota && <span className="block text-[10px] leading-tight opacity-80">{nota}</span>}
      </span>
      <span className={cn("shrink-0 tabular-nums", classe)}>{formatarMoeda(valor)}</span>
    </div>
  )
}

/** Resultado do pedido: o final, se tudo já foi vendido ou devolvido; senão o previsto com o estoque vendido */
export function resultadoDoPedido(r: ResumoPedido) {
  const valor = r.encerrado ? r.resultadoSemEstoque : r.resultadoPrevisto
  return { valor, final: r.encerrado }
}

export function ResumoFinanceiro({ r }: { r: ResumoPedido }) {
  const { valor, final } = resultadoDoPedido(r)
  const recuperado = r.reembolso + r.aReceber + r.vendas + (final ? 0 : r.previstoRestante)
  const semPagamento = r.pago === 0
  return (
    <div className="grid gap-2 text-xs">
      <div className="grid gap-1 rounded-lg border p-2.5">
        <Linha rotulo="Pago na compra" valor={r.pagoCompra} nota={r.juros > 0 ? `inclui ${formatarMoeda(r.juros)} acima do valor dos aparelhos (juros do cartão, taxa ou frete junto)` : undefined} />
        {r.pagoFrete > 0 && <Linha rotulo="Frete" valor={r.pagoFrete} />}
        {r.pagoOutros > 0 && <Linha rotulo="Outros custos" valor={r.pagoOutros} />}
        <Linha rotulo="Total pago" valor={r.pago} classe="font-medium text-foreground" />
        <hr className="my-0.5" />
        {r.reembolso > 0 && <Linha rotulo="Reembolso recebido" valor={r.reembolso} classe="text-emerald-400" />}
        {r.aReceber > 0 && (
          <Linha rotulo="A receber do fornecedor" valor={r.aReceber} classe="text-sky-300" nota={`valor bruto dos ${r.devolvidos} aparelho(s) devolvido(s) (sem juros nem frete)`} />
        )}
        {r.vendas > 0 && <Linha rotulo={`Vendido (${r.vendidos})`} valor={r.vendas} classe="text-green-400" />}
        {!final && r.previstoRestante > 0 && <Linha rotulo={`Ainda por vender/trocar (${r.restantes}, previsto)`} valor={r.previstoRestante} classe="text-blue-300" />}
      </div>
      {semPagamento ? (
        <p className="rounded-lg bg-muted/40 px-3 py-2 text-muted-foreground">Ligue as transações pagas (compra, frete) a este pedido para ver o resultado.</p>
      ) : valor < -0.5 ? (
        <div className="grid gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-200">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <AlertTriangleIcon className="size-4 shrink-0" /> {final ? "Prejuízo neste pedido" : "Prejuízo previsto"}: {formatarMoeda(-valor)}
          </p>
          <p>
            Você pagou {formatarMoeda(r.pago)} e {final ? "vai recuperar" : "deve recuperar"} {formatarMoeda(recuperado)}.
            {r.custosExtras > 0.5 && (
              <>
                {" "}
                O fornecedor não devolve {formatarMoeda(r.custosExtras)} (
                {[r.juros > 0.5 && `juros/taxas pagos a mais na compra ${formatarMoeda(r.juros)}`, r.pagoFrete > 0 && `frete ${formatarMoeda(r.pagoFrete)}`, r.pagoOutros > 0 && `outros custos ${formatarMoeda(r.pagoOutros)}`].filter(Boolean).join(" + ")}).
              </>
            )}
          </p>
        </div>
      ) : (
        <p className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          <CheckCircle2Icon className="size-4 shrink-0" /> {final ? "Resultado do pedido" : "Resultado previsto"}: {valor > 0.5 ? `lucro de ${formatarMoeda(valor)}` : "empate"}
        </p>
      )}
      {/* Prejuízo registrado: perda à parte (não mexe no que ainda se espera receber) */}
      {r.prejuizo > 0 && (
        <div className="flex items-baseline justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2">
          <span className="text-red-200">
            Perda registrada (à parte)
            <span className="block text-[10px] leading-tight opacity-80">Não abate do resultado nem do que falta receber; conta no lucro real do painel.</span>
          </span>
          <span className="shrink-0 font-medium text-red-300 tabular-nums">− {formatarMoeda(r.prejuizo)}</span>
        </div>
      )}
    </div>
  )
}
