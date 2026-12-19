// Resultado real do período: lucro, prejuízos, uso pessoal do dinheiro da empresa e o lucro real (sem as saidinhas).
import { useMemo, useState, type ElementType } from "react"
import { AlertOctagonIcon, TrendingUpIcon, UserIcon, WalletCardsIcon, WrenchIcon, type LucideIcon } from "lucide-react"

import { PainelTransacoes } from "@/components/transacoes"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ProdutoCompleto } from "@/lib/api-brick"
import { ehSaida, useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { formatarMoeda } from "@/lib/format"
import { somarPerdas, type Perda } from "@/lib/perdasBrick"
import { cn } from "@/lib/utils"

import { noPeriodo, type Periodo } from "./FiltroPeriodo"
import { ListaPerdas, menos } from "./PerdasBrick"

/** Todas as linhas da conta no mesmo molde: ícone, texto (quebra se precisar) e valor à direita, sempre inteiro */
function LinhaConta({ icone: Icone, rotulo, valor, classe, onClick }: { icone: LucideIcon; rotulo: string; valor: string; classe?: string; onClick?: () => void }) {
  const Linha: ElementType = onClick ? "button" : "div"
  return (
    <Linha {...(onClick ? { type: "button", onClick } : {})} className={cn("-mx-1 grid min-w-0 grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2 rounded-md px-1 py-1 text-left leading-4", onClick && "hover:bg-muted/40")}>
      <Icone className="mt-px size-3.5 text-muted-foreground" />
      <span className="text-muted-foreground">{rotulo}</span>
      <span className={cn("text-right whitespace-nowrap tabular-nums", classe)}>{valor}</span>
    </Linha>
  )
}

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
        <div className="grid min-w-0 text-xs">
          <LinhaConta icone={TrendingUpIcon} rotulo="Lucro das vendas" valor={formatarMoeda(lucroBruto)} />
          {listaCustos.length > 0 && (
            <LinhaConta icone={WrenchIcon} rotulo={`Custos extras (${listaCustos.length}), já descontados`} valor={formatarMoeda(custosExtras)} classe="text-orange-300" onClick={() => setAberto("custos")} />
          )}
          <LinhaConta icone={AlertOctagonIcon} rotulo={`Prejuízos (${listaPrejuizos.length})`} valor={menos(prejuizo)} classe={prejuizo > 0 ? "text-red-300" : undefined} onClick={() => setAberto("prejuizo")} />
          <LinhaConta icone={UserIcon} rotulo="Uso pessoal da empresa" valor={menos(saidinhas)} classe={saidinhas > 0 ? "text-amber-300" : undefined} onClick={() => setAberto("pessoal")} />
        </div>
        <p className="text-[11px] text-muted-foreground">
          Uso pessoal: a repor, ignorado e permitido. Já corrigido (voltou para a empresa): {formatarMoeda(uso.corrigido)}, fora da conta. Toque numa linha para ver a lista.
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
                ? "O que foi gasto a mais nos aparelhos vendidos no período. O lucro das vendas já está sem eles. Frete e juros do pedido não aparecem aqui: fazem parte do custo de compra."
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
