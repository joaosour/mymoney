// Ajuste de uma compra parcelada já salva: valor de cada parcela e quantidade de parcelas
// (ex.: salvou 10x mas era 12x). Parcelas a mais entram nas faturas dos meses seguintes;
// parcelas a menos são excluídas.
import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MinusIcon, PlusIcon } from "lucide-react"
import { toast } from "sonner"

import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { normalizar, SELECT_COM_FATURA } from "@/lib/api-movimentos"
import { dataDentroDaFatura, nomeMes, somarMeses } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Cartao, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}
const r2 = (v: number) => Math.round(v * 100) / 100

function useParcelas(parcelamentoId: string | null, ativo: boolean) {
  return useQuery({
    queryKey: ["itens", "parcelas", parcelamentoId],
    enabled: ativo && !!parcelamentoId,
    queryFn: async () => {
      const { data, error } = await db()
        .from("transacoes")
        .select(SELECT_COM_FATURA)
        .eq("parcelamento_id", parcelamentoId!)
        .order("parcela_numero")
      if (error) throw new Error(error.message)
      return (data ?? []).map(normalizar)
    },
  })
}

type Linha = { numero: number; valor: number | null; existente: Transacao | null; competencia: string }

export function AjustarParcelasDialog({
  aberto,
  item,
  cartao,
  onFechar,
  onSalvo,
}: {
  aberto: boolean
  item: Transacao
  cartao: Cartao
  onFechar: () => void
  /** Depois de salvar (ex.: fechar o detalhe para recarregar a lista) */
  onSalvo?: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[94svh] overflow-x-hidden overflow-y-auto sm:max-w-md">
        {aberto && <Formulario item={item} cartao={cartao} onFechar={onFechar} onSalvo={onSalvo} />}
      </DialogContent>
    </Dialog>
  )
}

function Formulario({
  item,
  cartao,
  onFechar,
  onSalvo,
}: {
  item: Transacao
  cartao: Cartao
  onFechar: () => void
  onSalvo?: () => void
}) {
  const qc = useQueryClient()
  const parcelas = useParcelas(item.parcelamento_id, true)
  const existentes = useMemo(() => parcelas.data ?? [], [parcelas.data])
  const primeiro = existentes[0]?.parcela_numero ?? 1
  const ultimaExistente = existentes[existentes.length - 1]
  const totalAntes = item.parcela_total ?? existentes.length

  const [total, setTotal] = useState(totalAntes)
  const [valores, setValores] = useState<Record<number, number | null>>({})
  useEffect(() => {
    // Carrega os valores atuais quando as parcelas chegam
    setValores(Object.fromEntries(existentes.map((t) => [t.parcela_numero!, t.valor])))
  }, [existentes])

  // Competência de cada parcela: as existentes, a da fatura delas; as novas, mês a mês depois da última
  const compUltima = ultimaExistente?.fatura?.competencia ?? null
  const linhas: Linha[] = []
  const ate = Math.max(total, ultimaExistente?.parcela_numero ?? total)
  for (let n = primeiro; n <= ate; n++) {
    const ex = existentes.find((t) => t.parcela_numero === n) ?? null
    const competencia =
      ex?.fatura?.competencia ??
      (compUltima && ultimaExistente ? somarMeses(compUltima, n - ultimaExistente.parcela_numero!) : "")
    linhas.push({ numero: n, valor: valores[n] ?? (ex ? ex.valor : (valores[n - 1] ?? ultimaExistente?.valor ?? null)), existente: ex, competencia })
  }
  const mantidas = linhas.filter((l) => l.numero <= total)
  const removidas = linhas.filter((l) => l.numero > total && l.existente)
  const novas = mantidas.filter((l) => !l.existente)
  const soma = r2(mantidas.reduce((a, l) => a + (l.valor ?? 0), 0))
  const somaAntes = r2(existentes.reduce((a, t) => a + t.valor, 0))
  const valido = total >= 2 && total <= 72 && total >= primeiro && mantidas.every((l) => (l.valor ?? 0) > 0)
  const mudou =
    total !== totalAntes || mantidas.some((l) => !l.existente || Math.abs((l.valor ?? 0) - l.existente.valor) > 0.004)

  function dividirIgual() {
    // Mantém a soma atual das parcelas visíveis, dividida igualmente (centavos que sobram na 1ª)
    const n = mantidas.length
    const centavos = Math.round(soma * 100)
    const base = Math.floor(centavos / n)
    const resto = centavos - base * n
    setValores(Object.fromEntries(mantidas.map((l, i) => [l.numero, (i === 0 ? base + resto : base) / 100])))
  }
  function mesmoValor() {
    const v = mantidas[0]?.valor ?? null
    setValores(Object.fromEntries(mantidas.map((l) => [l.numero, v])))
  }

  const salvar = useMutation({
    mutationFn: async () => {
      const fech = cartao.dia_fechamento
      // 1) Exclui as parcelas que passaram do novo total
      if (removidas.length) {
        const r = await db().from("transacoes").delete().in("id", removidas.map((l) => l.existente!.id))
        if (r.error) throw new Error(r.error.message)
      }
      // 2) Atualiza valor e total das que ficam
      for (const l of mantidas.filter((x) => x.existente)) {
        const r = await db().from("transacoes").update({ valor: l.valor, parcela_total: total }).eq("id", l.existente!.id)
        if (r.error) throw new Error(r.error.message)
      }
      // 3) Cria as novas parcelas, cada uma na fatura do mês seguinte (todas com as mesmas colunas)
      if (novas.length) {
        const modelo = ultimaExistente!
        const linhasNovas = novas.map((l) => ({
          natureza: modelo.natureza,
          descricao: modelo.descricao,
          apelido: modelo.apelido,
          valor: l.valor,
          data: modelo.data,
          data_processamento: dataDentroDaFatura(l.competencia, fech),
          status: modelo.status,
          cartao_id: modelo.cartao_id,
          categoria_id: modelo.categoria_id,
          entidade: modelo.entidade,
          etiquetas: modelo.etiquetas,
          observacao: modelo.observacao,
          final_cartao: modelo.final_cartao,
          parcelamento_id: modelo.parcelamento_id,
          parcela_numero: l.numero,
          parcela_total: total,
        }))
        const r = await db().from("transacoes").insert(linhasNovas)
        if (r.error) throw new Error(r.error.message)
      }
      // 4) Resumo do parcelamento
      const r = await db().from("parcelamentos").update({ qtd_parcelas: total, valor_total: soma }).eq("id", item.parcelamento_id!)
      if (r.error) throw new Error(r.error.message)
    },
    onSuccess: () =>
      Promise.all(["itens", "fatura", "faturas-a-pagar", "lancamentos", "historico"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Ajustar parcelas</DialogTitle>
        <DialogDescription>
          {nomeDe(item)} · {cartao.nome}. Mude a quantidade ou o valor de cada parcela.
        </DialogDescription>
      </DialogHeader>

      {parcelas.isLoading ? (
        <Skeleton className="h-48" />
      ) : (
        <div className="grid gap-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <Label className="font-normal">Quantidade de parcelas</Label>
            <div className="flex items-center gap-1.5">
              <Button type="button" variant="outline" size="icon-sm" aria-label="Menos uma parcela" disabled={total <= Math.max(2, primeiro)} onClick={() => setTotal((t) => t - 1)}>
                <MinusIcon />
              </Button>
              <span className="w-10 text-center text-lg font-semibold tabular-nums">{total}</span>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Mais uma parcela" disabled={total >= 72} onClick={() => setTotal((t) => t + 1)}>
                <PlusIcon />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={dividirIgual}>
              Dividir o total igualmente
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={mesmoValor}>
              Mesmo valor da {primeiro}ª em todas
            </Button>
          </div>

          <ul className="grid max-h-80 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
            {linhas.map((l) => {
              const sai = l.numero > total
              return (
                <li
                  key={l.numero}
                  className={cn(
                    "grid grid-cols-[3.5rem_1fr_8.5rem] items-center gap-2 rounded-lg px-2 py-1",
                    sai && "opacity-50",
                    !l.existente && !sai && "bg-emerald-500/10",
                  )}
                >
                  <span className="text-sm font-medium tabular-nums">
                    {l.numero}/{total}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {l.competencia ? `fatura ${nomeMes(l.competencia).slice(0, 3)}/${l.competencia.slice(2, 4)}` : ""}
                    {sai ? " · será excluída" : !l.existente ? " · nova" : l.existente.fatura?.status === "paga" ? " · fatura paga" : ""}
                  </span>
                  {sai ? (
                    <span className="text-right text-sm tabular-nums line-through">{formatarMoeda(l.valor)}</span>
                  ) : (
                    <MoneyInput
                      aria-label={`Valor da parcela ${l.numero}`}
                      value={l.valor}
                      onValueChange={(v) => setValores((x) => ({ ...x, [l.numero]: v }))}
                      className="h-8"
                    />
                  )}
                </li>
              )
            })}
          </ul>

          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            Total das parcelas: <strong className="tabular-nums">{formatarMoeda(soma)}</strong>
            {Math.abs(soma - somaAntes) > 0.004 && (
              <span className="text-muted-foreground"> (antes {formatarMoeda(somaAntes)})</span>
            )}
            {(removidas.length > 0 || novas.length > 0) && (
              <span className="block text-xs text-muted-foreground">
                {novas.length > 0 && `${novas.length} parcela(s) nova(s) nas próximas faturas. `}
                {removidas.length > 0 && `${removidas.length} parcela(s) será(ão) excluída(s).`}
              </span>
            )}
          </p>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={!valido || !mudou || salvar.isPending || parcelas.isLoading}
          onClick={() =>
            salvar
              .mutateAsync()
              .then(() => {
                toast.success("Parcelas ajustadas")
                onFechar()
                onSalvo?.()
              })
              .catch((e: Error) => toast.error("Não foi possível ajustar", { description: e.message }))
          }
        >
          {salvar.isPending ? "Salvando..." : "Salvar parcelas"}
        </Button>
      </DialogFooter>
    </>
  )
}
