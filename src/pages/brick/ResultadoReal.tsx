// Resultado real do período: lucro, prejuízos, uso pessoal do dinheiro da empresa e o lucro real (sem as saidinhas).
import { useMemo, useState, type ElementType } from "react"
import { AlertOctagonIcon, UserIcon, WalletCardsIcon } from "lucide-react"

import { PainelTransacoes } from "@/components/transacoes"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { NOMES_PREJUIZO, usePrejuizos } from "@/lib/api-prejuizos"
import { ehSaida, useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { noPeriodo, type Periodo } from "./FiltroPeriodo"

/** `embutido`: sem o cartão em volta, para entrar dentro de outro (a meta de lucro) */
export function ResultadoReal({ periodo, lucroBruto, prejuizo, embutido = false }: { periodo: Periodo; lucroBruto: number; prejuizo: number; embutido?: boolean }) {
  const Caixa: ElementType = embutido ? "div" : Card
  const transacoes = useTransacoesEmpresa()
  const prejuizos = usePrejuizos()
  const [aberto, setAberto] = useState<"pessoal" | "prejuizo" | null>(null)

  const uso = useMemo(() => {
    const doPeriodo = (transacoes.data ?? []).filter((t) => t.uso_pessoal && ehSaida(t) && noPeriodo(periodo, t.data))
    const soma = (f: (s: string) => boolean) => doPeriodo.filter((t) => f(t.uso_pessoal!)).reduce((a, t) => a + t.valor, 0)
    return { itens: doPeriodo, aRepor: soma((s) => s === "pendente"), ignorado: soma((s) => s === "ignorado"), corrigido: soma((s) => s === "corrigido"), permitido: soma((s) => s === "permitido") }
  }, [transacoes.data, periodo])
  const listaPrejuizos = (prejuizos.data ?? []).filter((p) => noPeriodo(periodo, p.data))
  // O que saiu da empresa para uso pessoal e não voltou: a repor, ignorado e permitido (só o corrigido já voltou)
  const saidinhas = uso.aRepor + uso.ignorado + uso.permitido
  const lucroReal = lucroBruto - prejuizo - saidinhas

  return (
    <>
      <Caixa className={embutido ? "grid min-w-0 gap-2 border-t pt-3" : "min-w-0 gap-2 px-4 py-3"}>
        <p className="flex items-center justify-between gap-2 text-sm font-medium">
          Lucro real <WalletCardsIcon className="size-4 text-muted-foreground" />
        </p>
        <p className={cn("font-semibold tracking-tight tabular-nums", embutido ? "text-lg" : "text-2xl", lucroReal < 0 ? "text-red-400" : "text-green-400")}>{formatarMoeda(lucroReal)}</p>
        <p className="text-[11px] text-muted-foreground">Lucro das vendas − prejuízos − uso pessoal do dinheiro da empresa que ainda não voltou.</p>
        <dl className="grid gap-1 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Lucro das vendas</dt>
            <dd className="tabular-nums">{formatarMoeda(lucroBruto)}</dd>
          </div>
          <button type="button" onClick={() => setAberto("prejuizo")} className="flex items-center justify-between gap-2 rounded-md text-left hover:bg-muted/40">
            <dt className="flex items-center gap-1 text-muted-foreground">
              <AlertOctagonIcon className="size-3.5" /> Prejuízos ({listaPrejuizos.length})
            </dt>
            <dd className={cn("tabular-nums", prejuizo > 0 && "text-red-300")}>− {formatarMoeda(prejuizo)}</dd>
          </button>
          <button type="button" onClick={() => setAberto("pessoal")} className="flex items-center justify-between gap-2 rounded-md text-left hover:bg-muted/40">
            <dt className="flex items-center gap-1 text-muted-foreground">
              <UserIcon className="size-3.5" /> Uso pessoal da empresa (a repor + ignorado + permitido)
            </dt>
            <dd className={cn("tabular-nums", saidinhas > 0 && "text-amber-300")}>− {formatarMoeda(saidinhas)}</dd>
          </button>
        </dl>
        <p className="text-[11px] text-muted-foreground">
          Já corrigido (voltou para a empresa): {formatarMoeda(uso.corrigido)}, fora da conta. Toque numa linha para ver a lista.
        </p>
      </Caixa>

      <PainelTransacoes
        conteudo={
          aberto === "pessoal"
            ? {
                titulo: "Uso pessoal da empresa",
                subtitulo: "Saídas da empresa usadas para uso pessoal, por data",
                explicacao: <>A repor, ignorado, permitido e corrigido. Só o “corrigido” (que já voltou) não abate do lucro real.</>,
                linhas: [
                  { rotulo: "A repor", valor: uso.aRepor },
                  { rotulo: "Ignorado", valor: uso.ignorado },
                  { rotulo: "Corrigido (já voltou)", valor: uso.corrigido },
                  { rotulo: "Permitido", valor: uso.permitido },
                  { rotulo: "Abate do lucro real", valor: saidinhas, destaque: true },
                ],
                itens: uso.itens,
                vazio: "Nenhum uso pessoal neste período.",
              }
            : null
        }
        onFechar={() => setAberto(null)}
      />
      <Dialog open={aberto === "prejuizo"} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Prejuízos · {formatarMoeda(prejuizo)}</DialogTitle>
            <DialogDescription>Defeitos não cobertos pelo fornecedor, ressarcimentos a clientes e outras perdas do período. Registre pelo pedido ou pelo aparelho.</DialogDescription>
          </DialogHeader>
          {listaPrejuizos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum prejuízo registrado neste período (R$ 0,00).</p>
          ) : (
            <ul className="grid gap-1.5">
              {listaPrejuizos.map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-lg bg-red-600/10 px-2.5 py-2 text-xs">
                  <span className="min-w-0 flex-1">
                    <span className="block">{NOMES_PREJUIZO[p.tipo].rotulo}</span>
                    <span className="text-muted-foreground">
                      {dataCurta(p.data)}
                      {p.pedido_id ? ` · pedido #${p.pedido_id}` : ""}
                      {p.motivo ? ` · ${p.motivo}` : ""}
                    </span>
                  </span>
                  <span className="tabular-nums text-red-300">− {formatarMoeda(p.valor)}</span>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
