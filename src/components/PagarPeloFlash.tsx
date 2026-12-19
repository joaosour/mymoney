// Pagar uma conta (ex.: Energia) pelo Flash Home office, num fluxo só:
//  1. valor da conta (nem sempre é o previsto);
//  2. quanto tem no Home office e quanto da Premiação vai junto (a Premiação não paga direto:
//     vai Premiação → banco → Home office);
//  3. o que ainda falta sai do banco para o Home office;
//  4. resumo das transações que vão ser lançadas e, ao confirmar, lança tudo de uma vez:
//     transferências (Premiação → banco, banco → Home office) e a conta passa para o Home office, paga.
// Abre ao confirmar uma conta que você paga pelo Flash (lembrado por recorrência/nome) ou uma conta
// de consumo (energia, água, internet...) quando o Flash Home office está configurado.
import { useMemo, useState, useSyncExternalStore } from "react"
import { ArrowRightIcon, CheckCircle2Icon, ZapIcon } from "lucide-react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm, horaMenosDe } from "@/components/CampoHora"
import { BancoLogo } from "@/components/BancoLogo"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { FLASH_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigFlash } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO } from "@/lib/datas"
import { avisarComDesfazer, marcoSeguro, recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { chaveDaConta, fecharPagarPeloFlash, ouvirPedidoFlash, pedidoFlash } from "@/lib/pagarPeloFlash"
import { comHora } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import { useSaldos } from "@/pages/carteiras/comum"

const r2 = (v: number) => Math.round(v * 100) / 100
const fechar = fecharPagarPeloFlash

export default function PagarPeloFlashGlobal() {
  const atual = useSyncExternalStore(ouvirPedidoFlash, pedidoFlash)
  return (
    <Dialog open={!!atual} onOpenChange={(o) => !o && fechar("cancelado")}>
      <DialogContent data-folha-baixa className="overflow-x-hidden overflow-y-auto sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        {atual && <Fluxo key={atual.item.id} item={atual.item} aoConfirmar={atual.aoConfirmar} />}
      </DialogContent>
    </Dialog>
  )
}

function Fluxo({ item, aoConfirmar }: { item: Transacao; aoConfirmar: boolean }) {
  const contas = useContas()
  const config = useConfiguracoes()
  const salvarCfg = useSalvarConfiguracao()
  const cfg: ConfigFlash = { ...FLASH_PADRAO, ...(config.data?.flash ?? {}) }
  const lista = contas.data ?? []
  const ho = lista.find((c) => c.id === cfg.contas.homeoffice) ?? null
  const pr = lista.find((c) => c.id === cfg.contas.premiacao) ?? null
  const ehFlash = (c: Conta) => c.banco === "flash" || /flash/i.test(c.nome)
  const bancos = lista.filter((c) => !ehFlash(c))
  const saldos = useSaldos([ho, pr].filter((c): c is Conta => !!c))
  const saldoHo = ho ? r2(saldos.data?.[ho.id] ?? 0) : 0
  const saldoPr = pr ? r2(saldos.data?.[pr.id] ?? 0) : 0

  const [passo, setPasso] = useState<"dados" | "resumo">("dados")
  const [valor, setValor] = useState<number | null>(item.valor)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  // Saldos que você vê no app do Flash (começam com os do MyMoney; ajustáveis)
  const [hoTexto, setHo] = useState<number | null>(null)
  const [prTexto, setPr] = useState<number | null>(null)
  const temHo = hoTexto ?? Math.max(0, saldoHo)
  const falta1 = r2(Math.max(0, (valor ?? 0) - temHo))
  // Premiação: por padrão vai o que precisar (até o saldo dela)
  const premiacao = prTexto ?? r2(Math.min(Math.max(0, saldoPr), falta1))
  const falta = r2(Math.max(0, (valor ?? 0) - temHo - premiacao))
  const contaOrigem = lista.find((c) => c.id === item.conta_id)
  const [bancoId, setBancoId] = useState<string | null>(
    contaOrigem && !ehFlash(contaOrigem) ? contaOrigem.id : (bancos.find((c) => c.banco === "nubank")?.id ?? bancos[0]?.id ?? null),
  )
  const banco = lista.find((c) => c.id === bancoId) ?? null
  const [juntar, setJuntar] = useState(false)
  const [lembrar, setLembrar] = useState(true)
  const [salvando, setSalvando] = useState(false)

  // As transações que vão ser lançadas
  // Na ordem em que acontece. Separado: primeiro a diferença (banco → Home office), depois a
  // Premiação vai ao banco e volta ao Home office; junto: Premiação → banco e um Pix só de volta.
  // Por último, a conta paga.
  type Passo = { titulo: string; de: Conta; para: Conta | null; valor: number; descricao: string }
  const plano = useMemo(() => {
    const p: Passo[] = []
    if (!ho) return p
    if (banco) {
      if (juntar) {
        if (premiacao > 0 && pr) p.push({ titulo: "Premiação para o banco", de: pr, para: banco, valor: premiacao, descricao: "Pix da premiação Flash" })
        if (premiacao + falta > 0) p.push({ titulo: "Banco para o Home office", de: banco, para: ho, valor: r2(premiacao + falta), descricao: `Recarga Flash Home office (${nomeDe(item)})` })
      } else {
        if (falta > 0) p.push({ titulo: "O que faltava", de: banco, para: ho, valor: falta, descricao: `Recarga Flash Home office (${nomeDe(item)})` })
        if (premiacao > 0 && pr) {
          p.push({ titulo: "Premiação para o banco", de: pr, para: banco, valor: premiacao, descricao: "Pix da premiação Flash" })
          p.push({ titulo: "Premiação de volta ao Flash", de: banco, para: ho, valor: premiacao, descricao: "Recarga Flash Home office (premiação)" })
        }
      }
    }
    if (valor) p.push({ titulo: `${nomeDe(item)} paga`, de: ho, para: null, valor, descricao: nomeDe(item) })
    return p
  }, [ho, pr, banco, premiacao, falta, juntar, valor, item])
  // Hora de cada passo: a conta na hora informada (vazio: agora) e cada passo anterior 1 minuto antes (ordem certa no extrato)
  const horasDoPlano = (n: number) => {
    const daConta = horaDoForm(hora, data)
    return Array.from({ length: n }, (_, i) => (daConta ? horaMenosDe(daConta, n - 1 - i) : null))
  }

  const motivo = !ho
    ? "Configure a conta do Flash Home office (tela Flash)"
    : !(valor && valor > 0)
      ? "Informe o valor da conta"
      : premiacao + falta > 0 && !banco
        ? "Escolha o banco"
        : !horaAceita(hora)
          ? "Confira a hora"
          : null

  async function lembrarEscolha(pagar: boolean) {
    const chave = chaveDaConta(item)
    const sem = (l?: string[]) => (l ?? []).filter((x) => x !== chave)
    const novo: ConfigFlash = pagar
      ? { ...cfg, pagarPeloFlash: [...sem(cfg.pagarPeloFlash), chave], naoPerguntar: sem(cfg.naoPerguntar) }
      : { ...cfg, pagarPeloFlash: sem(cfg.pagarPeloFlash), naoPerguntar: [...sem(cfg.naoPerguntar), chave] }
    await salvarCfg.mutateAsync({ chave: "flash", valor: novo }).catch(() => undefined)
  }

  async function lancar() {
    if (!supabase || !ho || !valor || motivo) return
    setSalvando(true)
    try {
      const marco = await marcoSeguro()
      const status = data > hojeISO() ? "pendente" : "pago"
      const horas = horasDoPlano(plano.length)
      const novas: Record<string, unknown>[] = []
      plano.forEach((p, i) => {
        if (!p.para) return
        const vinculo = crypto.randomUUID()
        const base = { descricao: p.descricao, valor: p.valor, data, status, entidade: "pessoal", etiquetas: [], vinculo_id: vinculo }
        novas.push(comHora({ ...base, natureza: "transferencia_saida", conta_id: p.de.id }, horas[i]))
        novas.push(comHora({ ...base, natureza: "transferencia_entrada", conta_id: p.para.id }, horas[i]))
      })
      if (novas.length) {
        const r = await supabase.from("transacoes").insert(novas)
        if (r.error) throw new Error(r.error.message)
      }
      // A conta prevista passa para o Home office, paga, com o valor de verdade
      const u = await supabase.from("transacoes").update(comHora({ conta_id: ho.id, valor, data, status }, horas[horas.length - 1])).eq("id", item.id)
      if (u.error) throw new Error(u.error.message)
      if (lembrar) await lembrarEscolha(true)
      await recarregarTudo()
      avisarComDesfazer(`${nomeDe(item)} paga pelo Flash`, marco, `${plano.length} transaç${plano.length > 1 ? "ões" : "ão"} · ${formatarMoeda(valor)}`)
      fechar("pago")
    } catch (e) {
      toast.error("Não foi possível lançar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  if (passo === "resumo")
    return (
      <>
        <DialogHeader>
          <DialogTitle>Confira o que vai ser lançado</DialogTitle>
          <DialogDescription>
            {nomeDe(item)} · {formatarMoeda(valor ?? 0)} · {dataCurta(data)}
          </DialogDescription>
        </DialogHeader>
        <ol className="grid gap-2">
          {plano.map((p, i, l) => (
            <li key={i} className="flex items-center gap-3 rounded-xl border bg-muted/20 px-3 py-2.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.titulo}</p>
                <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                  {horasDoPlano(l.length)[i] && <span className="tabular-nums">{horasDoPlano(l.length)[i]} ·</span>}
                  {p.de.nome} <ArrowRightIcon className="size-3 shrink-0" /> {p.para?.nome ?? "conta paga"}
                </p>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{formatarMoeda(p.valor)}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">
          Home office depois: <strong className="tabular-nums">{formatarMoeda(r2(temHo + premiacao + falta - (valor ?? 0)))}</strong>
          {premiacao > 0 && <> · Premiação depois: <strong className="tabular-nums">{formatarMoeda(r2(Math.max(0, saldoPr - premiacao)))}</strong></>}
        </p>
        <label className="flex items-center justify-between gap-3 rounded-lg border p-2.5 text-sm">
          <span className="min-w-0">
            Abrir este fluxo ao confirmar “{nomeDe(item)}”
            <span className="block text-xs text-muted-foreground">Nos próximos meses, confirmar esta conta já abre o Pagar pelo Flash.</span>
          </span>
          <Switch checked={lembrar} onCheckedChange={setLembrar} />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPasso("dados")}>
            Voltar
          </Button>
          <Button disabled={salvando} onClick={() => void lancar()}>
            <CheckCircle2Icon /> {salvando ? "Lançando..." : `Lançar ${plano.length} transaç${plano.length > 1 ? "ões" : "ão"}`}
          </Button>
        </DialogFooter>
      </>
    )

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ZapIcon className="size-5 text-sky-300" /> Pagar pelo Flash
        </DialogTitle>
        <DialogDescription>
          {nomeDe(item)} · previsto {formatarMoeda(item.valor)} em {dataCurta(item.data)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="pf-valor">Valor da conta</Label>
            <MoneyInput id="pf-valor" value={valor} onValueChange={(v) => (setValor(v), setPr(null))} />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="pf-data">Data</Label>
            <Input id="pf-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
          </div>
        </div>
        <LinhaHora id="pf-hora" value={hora} onChange={setHora} data={data} />

        <div className="grid gap-3 rounded-xl border bg-muted/20 p-3">
          <div className="grid grid-cols-[1fr_8.5rem] items-center gap-2">
            <Label htmlFor="pf-ho" className="text-sm font-normal">
              Saldo no Home office
              <span className="block text-[11px] text-muted-foreground">No app: {formatarMoeda(saldoHo)}</span>
            </Label>
            <MoneyInput id="pf-ho" value={temHo} onValueChange={(v) => (setHo(v ?? 0), setPr(null))} />
          </div>
          {pr && (
            <div className="grid grid-cols-[1fr_8.5rem] items-center gap-2">
              <Label htmlFor="pf-pr" className="text-sm font-normal">
                Da Premiação (vai pelo banco)
                <span className="block text-[11px] text-muted-foreground">Saldo: {formatarMoeda(saldoPr)}</span>
              </Label>
              <MoneyInput id="pf-pr" value={premiacao} onValueChange={(v) => setPr(v ?? 0)} />
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm">
            <span>Falta mandar do banco</span>
            <strong className={cn("tabular-nums", falta > 0 ? "text-amber-300" : "text-emerald-400")}>{formatarMoeda(falta)}</strong>
          </div>
        </div>

        {premiacao + falta > 0 && (
          <div className="grid gap-2">
            <Label>Banco do meio</Label>
            <div className="grid grid-cols-2 gap-2">
              {bancos.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBancoId(c.id)}
                  className={cn("flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm", bancoId === c.id && "border-primary bg-primary/10")}
                >
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5 shrink-0" />
                  <span className="min-w-0 truncate">{c.nome}</span>
                </button>
              ))}
            </div>
            {premiacao > 0 && falta > 0 && (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  Mandar tudo de uma vez para o Flash
                  <span className="block text-xs text-muted-foreground">
                    {juntar ? `Um Pix de ${formatarMoeda(r2(premiacao + falta))}` : `Separado: primeiro ${formatarMoeda(falta)} e depois a premiação (${formatarMoeda(premiacao)})`}
                  </span>
                </span>
                <Switch checked={juntar} onCheckedChange={setJuntar} />
              </label>
            )}
          </div>
        )}
        {motivo && <p className="text-xs text-amber-300">{motivo}</p>}
      </div>
      <DialogFooter className="gap-2">
        {aoConfirmar ? (
          <Button
            variant="outline"
            onClick={() => {
              // Era só a sugestão (conta de consumo): não pergunta mais. Se você tinha pedido, continua.
              if (!cfg.pagarPeloFlash?.includes(chaveDaConta(item))) void lembrarEscolha(false)
              fechar("normal")
            }}
          >
            Paguei de outro jeito
          </Button>
        ) : (
          <Button variant="outline" onClick={() => fechar("cancelado")}>
            Cancelar
          </Button>
        )}
        <Button disabled={!!motivo || saldos.isLoading} onClick={() => setPasso("resumo")}>
          Ver resumo <ArrowRightIcon />
        </Button>
      </DialogFooter>
    </>
  )
}
