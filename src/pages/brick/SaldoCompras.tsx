// "Saldo para compras" (contas da empresa) e a carteira (dinheiro vivo): entrada, depósito na conta e movimentos.
// O saldo atualiza sozinho quando qualquer lançamento muda (a chave começa com "lancamentos").
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BanknoteIcon, LandmarkIcon, PlusIcon, Trash2Icon, WalletIcon } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useInvalidarTudo } from "@/lib/api-brick"
import { NOMES_TIPO_CARTEIRA, depositarNaConta, excluirMovCarteira, lancarCarteira, useCarteira } from "@/lib/api-carteira"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { saldoDaConta } from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Saldo de hoje das contas da empresa (se nenhuma estiver marcada, de todas) */
export function useSaldoCompras() {
  const contas = useContas()
  const todas = contas.data ?? []
  const daEmpresa = todas.filter((c) => c.entidade_padrao === "empresa")
  const usadas = daEmpresa.length ? daEmpresa : todas
  const hoje = hojeISO()
  const saldos = useQuery({
    queryKey: ["lancamentos", "brick-saldo", hoje, usadas.map((c) => `${c.id}:${c.saldo_inicial}:${c.data_saldo_inicial}`).join(",")],
    enabled: usadas.length > 0,
    staleTime: 0,
    queryFn: async () => Promise.all(usadas.map(async (c) => ({ conta: c, saldo: await saldoDaConta(c, hoje) }))),
  })
  const total = (saldos.data ?? []).reduce((a, x) => a + x.saldo, 0)
  return { carregando: contas.isLoading || saldos.isLoading, vazio: usadas.length === 0, contasDaEmpresa: daEmpresa.length > 0, saldos: saldos.data ?? [], total }
}

export function SaldoCompras() {
  const s = useSaldoCompras()
  const carteira = useCarteira()
  const [dialogo, setDialogo] = useState<"entrada" | "deposito" | "movimentos" | null>(null)
  const saldoCarteira = carteira.data?.saldo ?? 0

  return (
    <Card className="min-w-0 gap-1 px-4 py-3">
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        Saldo para compras <WalletIcon className="size-4 shrink-0" />
      </p>
      {s.carregando ? (
        <Skeleton className="h-7 w-32" />
      ) : s.vazio ? (
        <p className="text-sm text-muted-foreground">Nenhuma conta cadastrada.</p>
      ) : (
        <>
          <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", s.total < 0 && "text-rose-400")}>{formatarMoeda(s.total)}</p>
          <p className="text-[11px] leading-snug text-muted-foreground">{s.saldos.map((x) => `${x.conta.nome} ${formatarMoeda(x.saldo)}`).join(" · ")}</p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {s.contasDaEmpresa ? "Contas de uso da empresa, saldo de hoje." : "Nenhuma conta está marcada como empresa: somando todas."}{" "}
            <Link to="/extrato" className="underline underline-offset-2">
              Ver extrato
            </Link>
          </p>
        </>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <BanknoteIcon className="size-4" /> Carteira (dinheiro)
        </span>
        <span className="text-sm font-semibold tabular-nums">{formatarMoeda(saldoCarteira)}</span>
        <span className="ml-auto flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setDialogo("entrada")} disabled={carteira.data?.ausente}>
            <PlusIcon /> Entrada
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setDialogo("deposito")} disabled={saldoCarteira <= 0}>
            <LandmarkIcon /> Depositar
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setDialogo("movimentos")}>
            Extrato
          </Button>
        </span>
      </div>
      <Dialog open={!!dialogo} onOpenChange={(o) => !o && setDialogo(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-sm">
          {dialogo === "entrada" && <EntradaCarteira onFechar={() => setDialogo(null)} />}
          {dialogo === "deposito" && <DepositoCarteira saldo={saldoCarteira} onFechar={() => setDialogo(null)} />}
          {dialogo === "movimentos" && <MovimentosCarteira />}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function EntradaCarteira({ onFechar }: { onFechar: () => void }) {
  const qc = useQueryClient()
  const [valor, setValor] = useState<number | null>(null)
  const [data, setData] = useState(hojeISO())
  const [descricao, setDescricao] = useState("")
  const [salvando, setSalvando] = useState(false)
  const motivos = [!valor || valor <= 0 ? "informe o valor" : null, !ehDataValida(data) ? "data inválida" : null]
  return (
    <>
      <DialogHeader>
        <DialogTitle>Entrada na carteira</DialogTitle>
        <DialogDescription>Dinheiro que entrou e ficou em mãos (fora de qualquer conta).</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ce-valor">Valor</Label>
            <MoneyInput id="ce-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ce-data">Data</Label>
            <Input id="ce-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="De onde veio (opcional)" />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void lancarCarteira({ data, valor: valor!, tipo: "entrada", descricao: descricao.trim() || "Entrada de dinheiro" })
              .then(() => qc.invalidateQueries({ queryKey: ["brick"] }))
              .then(() => {
                toast.success("Dinheiro lançado na carteira", { description: formatarMoeda(valor!) })
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível lançar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Lançar
        </Button>
      </DialogFooter>
    </>
  )
}

function DepositoCarteira({ saldo, onFechar }: { saldo: number; onFechar: () => void }) {
  const invalidar = useInvalidarTudo()
  const contas = useContas()
  const lista = [...(contas.data ?? [])].sort((a, b) => Number(b.entidade_padrao === "empresa") - Number(a.entidade_padrao === "empresa"))
  const [valor, setValor] = useState<number | null>(saldo)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [contaId, setContaId] = useState("")
  const [salvando, setSalvando] = useState(false)
  const conta = contaId || lista[0]?.id || ""
  const motivos = [
    !valor || valor <= 0 ? "informe o valor" : null,
    valor != null && valor > saldo + 0.001 ? `a carteira só tem ${formatarMoeda(saldo)}` : null,
    !ehDataValida(data) ? "data inválida" : null,
    !horaAceita(hora) ? "hora inválida" : null,
    !conta ? "escolha a conta" : null,
  ]
  return (
    <>
      <DialogHeader>
        <DialogTitle>Depositar na conta</DialogTitle>
        <DialogDescription>Converte dinheiro da carteira em saldo (Pix/depósito): sai da carteira e entra na conta, sem contar como receita.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="dc-valor">Valor (máx. {formatarMoeda(saldo)})</Label>
            <MoneyInput id="dc-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dc-data">Data</Label>
            <Input id="dc-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <LinhaHora id="dc-hora" value={hora} onChange={setHora} data={data} />
        <div className="grid gap-1.5">
          <Label>Conta</Label>
          <Select value={conta} onValueChange={setContaId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Conta" />
            </SelectTrigger>
            <SelectContent>
              {lista.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                  {c.entidade_padrao === "empresa" ? " (empresa)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando} onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void depositarNaConta({ valor: valor!, data, hora: horaDoForm(hora, data), contaId: conta })
              .then(() => invalidar())
              .then(() => {
                toast.success("Depositado na conta", { description: formatarMoeda(valor!) })
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível depositar", { description: e.message }))
              .finally(() => setSalvando(false))
          }}
        >
          Depositar
        </Button>
      </DialogFooter>
    </>
  )
}

function MovimentosCarteira() {
  const carteira = useCarteira()
  const invalidar = useInvalidarTudo()
  const movs = carteira.data?.movs ?? []
  return (
    <>
      <DialogHeader>
        <DialogTitle>Carteira · {formatarMoeda(carteira.data?.saldo ?? 0)}</DialogTitle>
        <DialogDescription>Cada entrada e saída de dinheiro vivo. O saldo nunca fica negativo.</DialogDescription>
      </DialogHeader>
      {movs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada lançado ainda.</p>
      ) : (
        <ul className="grid gap-1.5">
          {movs.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{m.descricao || NOMES_TIPO_CARTEIRA[m.tipo]}</span>
                <span className="text-muted-foreground">
                  {NOMES_TIPO_CARTEIRA[m.tipo]} · {dataCurta(m.data)}
                </span>
              </span>
              <span className={cn("shrink-0 tabular-nums", m.valor > 0 ? "text-emerald-400" : "text-rose-400")}>
                {m.valor > 0 ? "+" : "−"} {formatarMoeda(Math.abs(m.valor))}
              </span>
              {m.tipo === "entrada" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Excluir"
                  onClick={async () => {
                    if (!(await perguntar({ titulo: "Excluir esta entrada?", descricao: `${formatarMoeda(m.valor)} sai da carteira.`, sim: "Excluir", nao: "Cancelar" }))) return
                    void excluirMovCarteira(m.id)
                      .then(() => invalidar())
                      .then(() => toast.success("Entrada excluída"))
                      .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
                  }}
                >
                  <Trash2Icon />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
