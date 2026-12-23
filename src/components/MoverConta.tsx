// Mover um registro do extrato de um banco para outro, já ajustando o saldo dos dois se preciso.
// Mostra o saldo de hoje de cada conta antes → depois da mudança; dá para corrigir o "depois"
// (ex.: com o valor que o app do banco mostra). Ao confirmar, tudo vai junto em paralelo:
// 1 alteração no registro + 1 no saldo inicial de cada conta que precisou de ajuste (0 a 2).
import { useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDownIcon, ArrowRightIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO } from "@/lib/datas"
import { saldoDaConta } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { ehEntrada, nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

const r2 = (v: number) => Math.round(v * 100) / 100

/** Quanto o registro mexe no saldo de HOJE da conta (respeita a âncora do saldo inicial) */
function efeitoHoje(t: Transacao, conta: Conta) {
  const hoje = hojeISO()
  if (t.status !== "pago" || t.data > hoje || t.data < conta.data_saldo_inicial) return 0
  return ehEntrada(t.natureza) ? t.valor : -t.valor
}

export function MoverContaDialog({ item, aberto, onFechar, onMovido }: { item: Transacao; aberto: boolean; onFechar: () => void; onMovido?: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md">{aberto && <Form item={item} onFechar={onFechar} onMovido={onMovido} />}</DialogContent>
    </Dialog>
  )
}

function Form({ item, onFechar, onMovido }: { item: Transacao; onFechar: () => void; onMovido?: () => void }) {
  const contas = useContas()
  const config = useConfiguracoes()
  const qc = useQueryClient()
  const lista = contas.data ?? []
  const origem = lista.find((c) => c.id === item.conta_id) ?? null
  const outras = lista.filter((c) => c.id !== item.conta_id)
  const [destinoId, setDestinoId] = useState<string | null>(outras.length === 1 ? outras[0].id : null)
  const destino = outras.find((c) => c.id === destinoId) ?? null
  // Saldo final escolhido à mão (null = o calculado)
  const [finalOrigem, setFinalOrigem] = useState<number | null>(null)
  const [finalDestino, setFinalDestino] = useState<number | null>(null)
  const [ajustarOrigem, setAjustarOrigem] = useState(false)
  const [ajustarDestino, setAjustarDestino] = useState(false)
  const [trocarDono, setTrocarDono] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const hoje = hojeISO()

  const saldos = useQuery({
    queryKey: ["lancamentos", "mover-saldos", item.id, origem?.id, destino?.id, origem?.saldo_inicial, destino?.saldo_inicial],
    enabled: !!origem && !!destino,
    staleTime: 0,
    queryFn: async () => ({ origem: await saldoDaConta(origem!, hoje), destino: await saldoDaConta(destino!, hoje) }),
  })
  const calc = useMemo(() => {
    if (!saldos.data || !origem || !destino) return null
    return {
      origemAntes: saldos.data.origem,
      origemDepois: r2(saldos.data.origem - efeitoHoje(item, origem)),
      destinoAntes: saldos.data.destino,
      destinoDepois: r2(saldos.data.destino + efeitoHoje({ ...item, conta_id: destino.id }, destino)),
    }
  }, [saldos.data, origem, destino, item])
  const real = config.data?.saldosReais?.contas ?? {}
  const donoDiferente = !!destino && destino.entidade_padrao !== item.entidade

  async function mover() {
    if (!supabase || !origem || !destino || !calc) return
    setSalvando(true)
    const alvoOrigem = ajustarOrigem && finalOrigem != null ? finalOrigem : calc.origemDepois
    const alvoDestino = ajustarDestino && finalDestino != null ? finalDestino : calc.destinoDepois
    const difOrigem = r2(alvoOrigem - calc.origemDepois)
    const difDestino = r2(alvoDestino - calc.destinoDepois)
    const novoDono = trocarDono && donoDiferente ? destino.entidade_padrao : item.entidade
    try {
      // Tudo de uma vez, em paralelo
      const pedidos = [
        supabase.from("transacoes").update({ conta_id: destino.id, entidade: novoDono }).eq("id", item.id),
        ...(Math.abs(difOrigem) >= 0.005 ? [supabase.from("contas").update({ saldo_inicial: r2(origem.saldo_inicial + difOrigem) }).eq("id", origem.id)] : []),
        ...(Math.abs(difDestino) >= 0.005 ? [supabase.from("contas").update({ saldo_inicial: r2(destino.saldo_inicial + difDestino) }).eq("id", destino.id)] : []),
      ]
      const res = await Promise.all(pedidos)
      const erro = res.find((r) => r.error)?.error
      if (erro) throw new Error(erro.message)
      const invalidar = () => Promise.all(["contas", "lancamentos", "extrato", "historico", "faturas-a-pagar", "brick"].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      await invalidar()
      toast.success("Registro movido", {
        description: `${origem.nome} → ${destino.nome}${Math.abs(difOrigem) >= 0.005 || Math.abs(difDestino) >= 0.005 ? " · saldo ajustado" : ""}`,
        action: botaoDesfazer(`Registro movido: ${origem.nome} → ${destino.nome}`, () =>
            void Promise.all([
              supabase!.from("transacoes").update({ conta_id: origem.id, entidade: item.entidade }).eq("id", item.id),
              supabase!.from("contas").update({ saldo_inicial: origem.saldo_inicial }).eq("id", origem.id),
              supabase!.from("contas").update({ saldo_inicial: destino.saldo_inicial }).eq("id", destino.id),
            ]).then(() => invalidar()), "O registro volta para a conta de antes."),
      })
      onFechar()
      onMovido?.()
    } catch (e) {
      toast.error("Não foi possível mover", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const bloco = (
    conta: Conta,
    antes: number,
    depois: number,
    ajustar: boolean,
    setAjustar: (v: boolean) => void,
    final: number | null,
    setFinal: (v: number | null) => void,
  ) => {
    const informado = real[conta.id]
    return (
      <div className="grid gap-2 rounded-xl border bg-muted/30 p-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <BancoLogo banco={conta.banco} de={conta.id} tamanho="sm" className="size-5" /> {conta.nome}
        </p>
        <p className="flex items-center gap-2 text-sm tabular-nums">
          <span className="text-muted-foreground">{formatarMoeda(antes)}</span>
          <ArrowRightIcon className="size-3.5 text-muted-foreground" />
          <span className={cn("font-semibold", ajustar && final != null && "text-muted-foreground line-through")}>{formatarMoeda(depois)}</span>
          {ajustar && final != null && <span className="font-semibold text-sky-300">{formatarMoeda(final)}</span>}
        </p>
        <label className="flex items-center justify-between gap-3 text-xs">
          <span>Ajustar o saldo desta conta</span>
          <Switch
            checked={ajustar}
            onCheckedChange={(v) => {
              setAjustar(v)
              if (v && final == null) setFinal(informado?.valor ?? depois)
            }}
          />
        </label>
        {ajustar && (
          <div className="grid gap-1.5">
            <Label className="text-xs font-normal text-muted-foreground">Saldo de hoje que deve ficar</Label>
            <div className="flex gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Trocar sinal"
                title="Saldo negativo / positivo"
                className={cn("shrink-0 tabular-nums", (final ?? 0) < 0 && "border-rose-500/50 text-rose-300")}
                onClick={() => setFinal(final == null ? null : -final)}
              >
                {(final ?? 0) < 0 ? "−" : "+"}
              </Button>
              <MoneyInput value={final == null ? null : Math.abs(final)} onValueChange={(v) => setFinal(v == null ? null : (final ?? 0) < 0 ? -v : v)} />
            </div>
            {informado && (
              <button type="button" className="justify-self-start text-[11px] text-sky-300 underline decoration-dotted underline-offset-2" onClick={() => setFinal(informado.valor)}>
                Usar o do banco ({formatarMoeda(informado.valor)}, informado em {dataCurta(informado.em.slice(0, 10))})
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Mover para outro banco</DialogTitle>
        <DialogDescription>
          {nomeDe(item)} · {formatarMoeda(item.valor)} · {dataCurta(item.data)}
          {origem ? ` · hoje em ${origem.nome}` : ""}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid gap-1.5">
          <Label>Para qual conta?</Label>
          <div className="flex flex-wrap gap-1.5">
            {outras.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setDestinoId(c.id)
                  setFinalDestino(null)
                  setAjustarDestino(false)
                }}
                className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm text-muted-foreground", destinoId === c.id && "border-primary bg-primary/10 text-foreground")}
              >
                <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
              </button>
            ))}
          </div>
        </div>
        {origem && destino && (
          <>
            {saldos.isLoading || !calc ? (
              <Skeleton className="h-40" />
            ) : (
              <>
                <p className="text-xs text-muted-foreground">Saldo de hoje no app, antes → depois de mover:</p>
                {bloco(origem, calc.origemAntes, calc.origemDepois, ajustarOrigem, setAjustarOrigem, finalOrigem, setFinalOrigem)}
                <ArrowDownIcon className="mx-auto size-4 text-muted-foreground" />
                {bloco(destino, calc.destinoAntes, calc.destinoDepois, ajustarDestino, setAjustarDestino, finalDestino, setFinalDestino)}
                {efeitoHoje(item, origem) === 0 && efeitoHoje({ ...item, conta_id: destino.id }, destino) === 0 && (
                  <p className="text-[11px] text-muted-foreground">Este registro {item.status === "pago" ? "é anterior ao saldo inicial informado" : "está previsto"}: não muda o saldo de hoje.</p>
                )}
              </>
            )}
            {donoDiferente && (
              <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs">
                <span>
                  Mudar “De quem” para {destino.entidade_padrao === "empresa" ? "Empresa" : "Pessoal"}
                  <span className="block text-[11px] text-muted-foreground">O padrão da conta {destino.nome}</span>
                </span>
                <Switch checked={trocarDono} onCheckedChange={setTrocarDono} />
              </label>
            )}
          </>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!destino || !calc || salvando} onClick={() => void mover()}>
          {salvando ? "Movendo..." : "Mover"}
        </Button>
      </DialogFooter>
    </>
  )
}
