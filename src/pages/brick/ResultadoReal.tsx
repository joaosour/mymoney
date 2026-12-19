// Resultado real do período: lucro, prejuízos, uso pessoal do dinheiro da empresa e o lucro real (sem as saidinhas).
import { useMemo, useState, type ElementType } from "react"
import { AlertOctagonIcon, UserIcon, WalletCardsIcon, WrenchIcon } from "lucide-react"

import { PainelTransacoes } from "@/components/transacoes"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ProdutoCompleto } from "@/lib/api-brick"
import { ehSaida, useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { formatarMoeda } from "@/lib/format"
import { somarPerdas, type Perda } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"

import { noPeriodo, type Periodo } from "./FiltroPeriodo"
import { ListaPerdas } from "./PerdasBrick"

/** `embutido`: sem o cartão em volta, para entrar dentro de outro (a meta de lucro) */
export function ResultadoReal({ periodo, lucroBruto, prejuizo, perdas, produtos, embutido = false }: { periodo: Periodo; lucroBruto: number; prejuizo: number; perdas: Perda[]; produtos: ProdutoCompleto[]; embutido?: boolean }) {
  const Caixa: ElementType = embutido ? "div" : Card
  const transacoes = useTransacoesEmpresa()
  const [aberto, setAberto] = useState<"pessoal" | "prejuizo" | "custos" | null>(null)

  const uso = useMemo(() => {
    const doPeriodo = (transacoes.data ?? []).filter((t) => t.uso_pessoal && ehSaida(t) && noPeriodo(periodo, t.data))
    const soma = (f: (s: string) => boolean) => doPeriodo.filter((t) => f(t.uso_pessoal!)).reduce((a, t) => a + t.valor, 0)
    return { itens: doPeriodo, aRepor: soma((s) => s === "pendente"), ignorado: soma((s) => s === "ignorado"), corrigido: soma((s) => s === "corrigido"), permitido: soma((s) => s === "permitido") }
  }, [transacoes.data, periodo])
  const listaPrejuizos = perdas.filter((x) => x.grupo === "prejuizo")
  const listaCustos = perdas.filter((x) => x.grupo !== "prejuizo")
  const custosExtras = somarPerdas(listaCustos).total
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
          {listaCustos.length > 0 && (
            <button type="button" onClick={() => setAberto("custos")} className="flex items-center justify-between gap-2 rounded-md pl-3 text-left text-[11px] hover:bg-muted/40">
              <dt className="flex items-center gap-1 text-muted-foreground">
                <WrenchIcon className="size-3" /> já sem os custos extras ({listaCustos.length})
              </dt>
              <dd className="text-orange-300 tabular-nums">{formatarMoeda(custosExtras)}</dd>
            </button>
          )}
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
      <Dialog open={aberto === "prejuizo" || aberto === "custos"} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{aberto === "custos" ? `Custos extras · ${formatarMoeda(custosExtras)}` : `Prejuízos · ${formatarMoeda(prejuizo)}`}</DialogTitle>
            <DialogDescription>
              {aberto === "custos"
                ? "Manutenção, peças, frete e outros custos dos aparelhos vendidos no período. O lucro das vendas já está sem eles."
                : "Defeitos não cobertos pelo fornecedor, ressarcimentos a clientes e outras perdas do período. Registre pelo pedido ou pelo aparelho."}
            </DialogDescription>
          </DialogHeader>
          {aberto !== "custos" && listaPrejuizos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum prejuízo registrado neste período (R$ 0,00).</p>
          ) : (
            <ListaPerdas perdas={aberto === "custos" ? listaCustos : listaPrejuizos} produtos={produtos} />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
