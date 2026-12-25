// Flash (benefício da empresa): três saldos, cada um é uma conta do app (não é cartão/fatura:
// o gasto desconta do saldo lá, como débito).
//  - Refeição/Alimentação (VR): mercado e restaurante. "Converter em Pix": quanto saiu do VR e quanto
//    caiu de verdade no banco; a diferença vira a taxa (despesa).
//  - Premiação: gastar lá ou mandar Pix para um banco (transferência).
//  - Home office: pagar contas de consumo (energia...). "Pagar conta": se o saldo não cobre, completa
//    com uma transferência do banco antes; pode ligar a um previsto já lançado (ex.: Energia no Nubank),
//    que passa a ser pago pelo Flash.
// Gastos do Flash são despesas normais: entram no Orçamento e nas categorias.
// Configurações "flash": contas de cada saldo, créditos do mês (874 / 150 / premiação) e o texto do extrato.
import { useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDownToLineIcon, ArrowUpFromLineIcon, CalendarPlusIcon, PlusIcon, ReceiptIcon, RepeatIcon, SettingsIcon, ShoppingCartIcon, ZapIcon } from "lucide-react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { BancoLogo } from "@/components/BancoLogo"
import { CampoCategoria } from "@/components/campos"
import { PageHeader } from "@/components/layout/PageHeader"
import { MoneyInput } from "@/components/MoneyInput"
import { oferecerBaixa } from "@/components/JaLancado"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useCategorias } from "@/lib/api"
import { FLASH_PADRAO, useConfiguracoes, useSalvarConfiguracao, type CarteiraFlash, type ConfigFlash } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { comHora, compararRecentes } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Conta, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { ListaCandidatos, ListaMovimentos, MovimentoDialog, useCandidatos, useInvalidarCarteira, useMovimentos, useSaldos, type TipoMovimento } from "./comum"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

const CARTEIRAS: { id: CarteiraFlash; nome: string; conta: string; cor: string; regra: RegExp }[] = [
  { id: "refeicao", nome: "Refeição / Alimentação", conta: "Flash Refeição", cor: "text-emerald-300", regra: /refei|aliment|\bvr\b|\bva\b/i },
  { id: "premiacao", nome: "Premiação", conta: "Flash Premiação", cor: "text-amber-300", regra: /premia/i },
  { id: "homeoffice", nome: "Home office", conta: "Flash Home Office", cor: "text-sky-300", regra: /home\s*office|\bho\b/i },
]
const r2 = (v: number) => Math.round(v * 100) / 100

export function FlashPage() {
  const contas = useContas()
  const config = useConfiguracoes()
  const salvarCfg = useSalvarConfiguracao()
  const qc = useQueryClient()
  const categorias = useCategorias("despesa")
  const cfg: ConfigFlash = { ...FLASH_PADRAO, ...(config.data?.flash ?? {}) }
  const lista = contas.data ?? []
  const ehFlash = (c: Conta) => c.banco === "flash" || /flash/i.test(c.nome)

  // Conta de cada saldo: a escolhida; senão pelo nome; a conta Flash antiga (única) vira a de Refeição
  const contaDe = useMemo(() => {
    const m = {} as Record<CarteiraFlash, Conta | null>
    for (const w of CARTEIRAS) {
      m[w.id] = lista.find((c) => c.id === cfg.contas[w.id]) ?? lista.find((c) => ehFlash(c) && w.regra.test(c.nome)) ?? null
    }
    if (!m.refeicao && cfg.contaId) m.refeicao = lista.find((c) => c.id === cfg.contaId) ?? null
    return m
  }, [lista, cfg.contas, cfg.contaId])
  const contasFlash = CARTEIRAS.map((w) => contaDe[w.id]).filter((c): c is Conta => !!c)
  const idsFlash = contasFlash.map((c) => c.id)
  const bancos = lista.filter((c) => !idsFlash.includes(c.id) && !ehFlash(c))
  const faltando = CARTEIRAS.filter((w) => !contaDe[w.id])

  const saldos = useSaldos(contasFlash)
  const movimentos = useMovimentos(idsFlash)
  const termos = contasFlash.length ? cfg.reconhecer.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : []
  const candidatos = useCandidatos(termos, idsFlash)

  const [mov, setMov] = useState<{ tipo: TipoMovimento; conta: Conta } | null>(null)
  const [credito, setCredito] = useState(false)
  const [converter, setConverter] = useState(false)
  const [pagar, setPagar] = useState(false)
  const [ajustes, setAjustes] = useState(false)
  const [texto, setTexto] = useState(cfg.reconhecer)
  const [criando, setCriando] = useState(false)
  const gravar = (m: Partial<ConfigFlash>) => salvarCfg.mutate({ chave: "flash", valor: { ...cfg, ...m } })

  const cat = (...regras: RegExp[]) => {
    for (const r of regras) {
      const c = (categorias.data ?? []).find((x) => r.test(x.nome))
      if (c) return c.id
    }
    return null
  }
  const catMercado = cat(/supermerc|mercado/i, /aliment/i)
  const catEnergia = cat(/energia|\bluz\b/i, /moradia|casa/i)

  async function criarContas() {
    if (!supabase || !faltando.length) return
    setCriando(true)
    const r = await supabase
      .from("contas")
      .insert(faltando.map((w) => ({ nome: w.conta, tipo: "corrente", banco: "flash", entidade_padrao: "pessoal", saldo_inicial: 0, data_saldo_inicial: hojeISO() })))
      .select("id, nome")
    setCriando(false)
    if (r.error) return void toast.error("Não foi possível criar as contas", { description: r.error.message })
    const criadas = r.data as { id: string; nome: string }[]
    const novas = { ...cfg.contas }
    for (const w of faltando) novas[w.id] = criadas.find((c) => c.nome === w.conta)?.id ?? null
    gravar({ contas: novas })
    await qc.invalidateQueries({ queryKey: ["contas"] })
    toast.success("Contas do Flash criadas", { description: "Se já tem saldo lá, use “Crédito do mês” ou ajuste o saldo inicial em Configurações → Contas." })
  }

  const acoes: Record<CarteiraFlash, { rotulo: string; icone: typeof ZapIcon; onClick: () => void }[]> = {
    refeicao: [
      { rotulo: "Gasto", icone: ShoppingCartIcon, onClick: () => abrirMov("refeicao", { id: "gasto-vr", rotulo: "Gasto no VR", de: "especial", para: null, descricao: "Supermercado", categoria: "despesa", categoriaPadrao: catMercado, outraPessoa: true }) },
      { rotulo: "Converter em Pix", icone: RepeatIcon, onClick: () => setConverter(true) },
    ],
    premiacao: [
      { rotulo: "Gasto", icone: ShoppingCartIcon, onClick: () => abrirMov("premiacao", { id: "gasto-pr", rotulo: "Gasto da premiação", de: "especial", para: null, descricao: "", categoria: "despesa", outraPessoa: true }) },
      { rotulo: "Pix para banco", icone: ArrowUpFromLineIcon, onClick: () => abrirMov("premiacao", { id: "pix-pr", rotulo: "Premiação → banco (Pix)", de: "especial", para: "banco", descricao: "Pix da premiação Flash" }) },
    ],
    homeoffice: [
      { rotulo: "Pagar conta", icone: ReceiptIcon, onClick: () => setPagar(true) },
      { rotulo: "Adicionar saldo", icone: ArrowDownToLineIcon, onClick: () => abrirMov("homeoffice", { id: "add-ho", rotulo: "Adicionar saldo (Home office)", de: "banco", para: "especial", descricao: "Recarga Flash Home office" }) },
    ],
  }
  function abrirMov(w: CarteiraFlash, tipo: TipoMovimento) {
    const c = contaDe[w]
    if (c) setMov({ tipo, conta: c })
  }

  if (contas.isLoading) return <Skeleton className="h-64 rounded-xl" />
  const total = contasFlash.reduce((s, c) => s + (saldos.data?.[c.id] ?? 0), 0)

  return (
    <>
      <PageHeader
        titulo="Flash"
        descricao="Benefício da empresa: saldos de Refeição, Premiação e Home office. Gastos descontam do saldo (não viram fatura) e entram no Orçamento."
        acoes={
          <Button variant="outline" size="sm" onClick={() => setAjustes((v) => !v)}>
            <SettingsIcon /> Ajustes
          </Button>
        }
      />
      <div className="grid min-w-0 gap-4">
        {ajustes && <Ajustes cfg={cfg} contas={lista} contaDe={contaDe} gravar={gravar} texto={texto} setTexto={setTexto} />}
        {faltando.length > 0 && (
          <Card className="items-center gap-3 border-dashed px-4 py-6 text-center">
            <ZapIcon className="size-7 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Falta a conta de: {faltando.map((w) => w.nome).join(", ")}. Crie agora ou escolha uma existente em Ajustes.
            </p>
            <Button onClick={() => void criarContas()} disabled={criando}>
              <PlusIcon /> Criar {faltando.length === 1 ? "a conta" : `as ${faltando.length} contas`}
            </Button>
          </Card>
        )}
        {contasFlash.length > 0 && (
          <>
            <Card className="gap-1 px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Saldo total no Flash</p>
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setCredito(true)}>
                  <CalendarPlusIcon /> Crédito do mês
                </Button>
              </div>
              {saldos.isLoading ? <Skeleton className="h-8 w-40" /> : <p className="text-2xl font-semibold tabular-nums">{formatarMoeda(total)}</p>}
            </Card>
            {CARTEIRAS.map((w) => {
              const c = contaDe[w.id]
              if (!c) return null
              return (
                <Card key={w.id} className="min-w-0 gap-2 px-4 py-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={cn("text-sm font-medium", w.cor)}>{w.nome}</p>
                    <p className="text-lg font-semibold tabular-nums">{formatarMoeda(saldos.data?.[c.id] ?? 0)}</p>
                  </div>
                  <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2">
                    {acoes[w.id].map((a) => (
                      <Button key={a.rotulo} variant="outline" size="sm" className="h-9 min-w-0 overflow-hidden text-xs" onClick={a.onClick}>
                        <a.icone /> {a.rotulo}
                      </Button>
                    ))}
                  </div>
                </Card>
              )
            })}
            <ListaCandidatos
              itens={candidatos.data}
              contas={lista}
              destino={null}
              destinoPara={(t) => (t.natureza === "despesa" ? contaDe.homeoffice : contaDe.premiacao)}
              descricaoEspelho={(t) => (t.natureza === "despesa" ? "Recarga Flash Home office" : "Pix da premiação Flash")}
              titulo="Pix para/da Flash no extrato dos bancos: ligar?"
            />
            <section className="grid gap-2">
              <p className="text-sm font-medium">Histórico</p>
              <ListaMovimentos itens={movimentos.data} contas={contasFlash} carregando={movimentos.isLoading} vazio="Nenhum movimento ainda." />
            </section>
          </>
        )}
      </div>
      <MovimentoDialog tipo={mov?.tipo ?? null} especial={mov?.conta ?? null} contasBanco={bancos} entidade="pessoal" onFechar={() => setMov(null)} />
      <CreditoDialog aberto={credito} cfg={cfg} contaDe={contaDe} onFechar={() => setCredito(false)} onGuardarPremiacao={(v) => gravar({ creditos: { ...cfg.creditos, premiacao: v } })} />
      {contaDe.refeicao && <ConverterDialog aberto={converter} vr={contaDe.refeicao} saldo={saldos.data?.[contaDe.refeicao.id] ?? 0} bancos={bancos} onFechar={() => setConverter(false)} />}
      {contaDe.homeoffice && (
        <PagarContaDialog aberto={pagar} ho={contaDe.homeoffice} saldo={saldos.data?.[contaDe.homeoffice.id] ?? 0} bancos={bancos} categoriaPadrao={catEnergia} onFechar={() => setPagar(false)} />
      )}
    </>
  )
}

function Ajustes({
  cfg,
  contas,
  contaDe,
  gravar,
  texto,
  setTexto,
}: {
  cfg: ConfigFlash
  contas: Conta[]
  contaDe: Record<CarteiraFlash, Conta | null>
  gravar: (m: Partial<ConfigFlash>) => void
  texto: string
  setTexto: (v: string) => void
}) {
  return (
    <Card className="gap-4 px-4 py-4">
      {CARTEIRAS.map((w) => (
        <div key={w.id} className="grid gap-1.5">
          <p className="text-xs font-medium">Conta de {w.nome}</p>
          <div className="flex flex-wrap gap-1">
            {contas.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => gravar({ contas: { ...cfg.contas, [w.id]: c.id } })}
                className={cn("rounded-lg border px-2.5 py-1.5 text-xs text-muted-foreground", contaDe[w.id]?.id === c.id && "border-primary bg-primary/10 text-foreground")}
              >
                {c.nome}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Crédito de cada mês (sugestão do “Crédito do mês”)</p>
        <div className="grid grid-cols-3 gap-2">
          {CARTEIRAS.map((w) => (
            <div key={w.id} className="grid min-w-0 gap-1">
              <span className="truncate text-[11px] text-muted-foreground">{w.nome}</span>
              <MoneyInput value={cfg.creditos[w.id] || null} onValueChange={(v) => gravar({ creditos: { ...cfg.creditos, [w.id]: v ?? 0 } })} />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Texto do extrato que indica a Flash</p>
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => texto.trim() && texto !== cfg.reconhecer && gravar({ reconhecer: texto.trim() })} />
        <p className="text-[11px] text-muted-foreground">Separe vários por vírgula. Pix que saiu do banco liga ao Home office; Pix que entrou liga à Premiação.</p>
      </div>
    </Card>
  )
}

/** Crédito do mês: VR, Home office e premiação caem juntos (uma única gravação) */
function CreditoDialog({
  aberto,
  cfg,
  contaDe,
  onFechar,
  onGuardarPremiacao,
}: {
  aberto: boolean
  cfg: ConfigFlash
  contaDe: Record<CarteiraFlash, Conta | null>
  onFechar: () => void
  onGuardarPremiacao: (v: number) => void
}) {
  const invalidar = useInvalidarCarteira()
  const [valores, setValores] = useState<Record<CarteiraFlash, number>>(cfg.creditos)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [salvando, setSalvando] = useState(false)
  const linhas = CARTEIRAS.filter((w) => contaDe[w.id] && (valores[w.id] ?? 0) > 0)

  async function salvar() {
    if (!supabase || !linhas.length) return
    setSalvando(true)
    const status = data > hojeISO() ? "pendente" : "pago"
    const r = await supabase
      .from("transacoes")
      .insert(
        linhas.map((w) =>
          comHora({ natureza: "receita", descricao: `Crédito Flash ${w.nome}`, valor: valores[w.id], data, status, conta_id: contaDe[w.id]!.id, entidade: "pessoal", etiquetas: [] }, horaDoForm(hora, data)),
        ),
      )
      .select("id")
    setSalvando(false)
    if (r.error) return void toast.error("Não foi possível lançar", { description: r.error.message })
    if (valores.premiacao && valores.premiacao !== cfg.creditos.premiacao) onGuardarPremiacao(valores.premiacao)
    const ids = (r.data as { id: string }[]).map((x) => x.id)
    await invalidar()
    const aviso = toast.success("Crédito do Flash lançado", {
      description: linhas.map((w) => `${w.nome} ${formatarMoeda(valores[w.id])}`).join(" · "),
      action: botaoDesfazer("Crédito do Flash lançado", () => void supabase!.from("transacoes").delete().in("id", ids).then(() => invalidar()), "O crédito lançado será apagado."),
    })
    onFechar()
    void oferecerBaixa(ids, aviso)
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Crédito do mês</DialogTitle>
          <DialogDescription>O que a empresa depositou em cada saldo. Deixe vazio o que não caiu.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {CARTEIRAS.map((w) => (
            <div key={w.id} className="grid grid-cols-[1fr_9rem] items-center gap-2">
              <Label className={cn("min-w-0", w.cor)}>{w.nome}</Label>
              <MoneyInput value={valores[w.id] || null} onValueChange={(v) => setValores((x) => ({ ...x, [w.id]: v ?? 0 }))} disabled={!contaDe[w.id]} />
            </div>
          ))}
          <div className="grid gap-1.5">
            <Label htmlFor="cred-data">Data</Label>
            <Input id="cred-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          <LinhaHora id="cred-hora" value={hora} onChange={setHora} data={data} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!linhas.length || !horaAceita(hora) || salvando} onClick={() => void salvar()}>
            {salvando ? "Salvando..." : `Lançar ${formatarMoeda(linhas.reduce((s, w) => s + valores[w.id], 0))}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Escolha de banco em botões */
function EscolherBanco({ bancos, valor, onChange, rotulo }: { bancos: Conta[]; valor: string | null; onChange: (id: string) => void; rotulo: string }) {
  return (
    <div className="grid gap-1.5">
      <Label>{rotulo}</Label>
      <div className="flex flex-wrap gap-1.5">
        {bancos.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm text-muted-foreground", valor === c.id && "border-primary bg-primary/10 text-foreground")}
          >
            <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
          </button>
        ))}
      </div>
    </div>
  )
}

const bancoPadrao = (bancos: Conta[]) => (bancos.find((c) => c.banco === "nubank" || /nubank/i.test(c.nome)) ?? bancos.find((c) => c.entidade_padrao === "pessoal") ?? bancos[0])?.id ?? null

/**
 * Converter o VR em Pix (maquininha de mercado): sai do VR o valor passado, cai no banco o valor
 * recebido; a diferença é a taxa (despesa no VR). Se o Pix já veio no extrato do banco, liga a ele.
 */
function ConverterDialog({ aberto, vr, saldo, bancos, onFechar }: { aberto: boolean; vr: Conta; saldo: number; bancos: Conta[]; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-md">{aberto && <FormConverter vr={vr} saldo={saldo} bancos={bancos} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormConverter({ vr, saldo, bancos, onFechar }: { vr: Conta; saldo: number; bancos: Conta[]; onFechar: () => void }) {
  const invalidar = useInvalidarCarteira()
  const [passado, setPassado] = useState<number | null>(saldo > 0 ? r2(saldo) : null)
  const [recebido, setRecebido] = useState<number | null>(null)
  const [bancoId, setBancoId] = useState<string | null>(bancoPadrao(bancos))
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [ligarId, setLigarId] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const taxa = passado && recebido ? r2(passado - recebido) : 0
  const ok = !!passado && !!recebido && recebido <= passado && !!bancoId && horaAceita(hora)

  // Pix que já caiu no banco (importado do extrato) para ligar em vez de lançar outro
  const recebidos = useQuery({
    queryKey: ["carteira-especial", "pix-recebidos", bancoId, data],
    enabled: !!bancoId && !!supabase,
    queryFn: async () => {
      const r = await supabase!
        .from("transacoes")
        .select("*")
        .eq("conta_id", bancoId!)
        .eq("natureza", "receita")
        .is("vinculo_id", null)
        .gte("data", somarDias(data, -5))
        .lte("data", somarDias(data, 2))
        .order("data", { ascending: false })
        .limit(30)
      if (r.error) throw new Error(r.error.message)
      return (r.data as Transacao[]).map((t) => ({ ...t, valor: Number(t.valor) })).sort(compararRecentes)
    },
  })
  const sugeridos = (recebidos.data ?? []).filter((t) => !recebido || Math.abs(t.valor - recebido) < Math.max(5, recebido * 0.15)).slice(0, 6)

  async function salvar() {
    if (!supabase || !ok) return
    setSalvando(true)
    try {
      const vinculo = crypto.randomUUID()
      const horaGravar = horaDoForm(hora, data)
      const status = data > hojeISO() ? "pendente" : "pago"
      const base = { valor: recebido!, data, status, entidade: "pessoal", etiquetas: [], vinculo_id: vinculo }
      const novas: Record<string, unknown>[] = [comHora({ ...base, natureza: "transferencia_saida", descricao: "Conversão do VR em Pix", conta_id: vr.id }, horaGravar)]
      if (!ligarId) novas.push(comHora({ ...base, natureza: "transferencia_entrada", descricao: "Pix da conversão do VR", conta_id: bancoId }, horaGravar))
      if (taxa > 0.004) novas.push(comHora({ natureza: "despesa", descricao: "Taxa da conversão do VR", valor: taxa, data, status, entidade: "pessoal", etiquetas: [], conta_id: vr.id }, horaGravar))
      // Tudo de uma vez: inserção das linhas novas + (se ligar) a alteração do Pix que já existia
      const [ins, upd] = await Promise.all([
        supabase.from("transacoes").insert(novas).select("id"),
        ligarId ? supabase.from("transacoes").update({ natureza: "transferencia_entrada", vinculo_id: vinculo }).eq("id", ligarId) : Promise.resolve({ error: null }),
      ])
      if (ins.error || upd.error) throw new Error((ins.error ?? upd.error)!.message)
      const ids = ((ins.data ?? []) as { id: string }[]).map((x) => x.id)
      await invalidar()
      toast.success("VR convertido", {
        description: `Saiu ${formatarMoeda(passado!)} do VR · caiu ${formatarMoeda(recebido!)}${taxa > 0 ? ` · taxa ${formatarMoeda(taxa)} (${((taxa / passado!) * 100).toFixed(1)}%)` : ""}`,
        action: botaoDesfazer(`VR convertido: ${formatarMoeda(passado!)}`, () =>
            void Promise.all([
              supabase!.from("transacoes").delete().in("id", ids),
              ligarId ? supabase!.from("transacoes").update({ natureza: "receita", vinculo_id: null }).eq("id", ligarId) : Promise.resolve(),
            ]).then(() => invalidar()), "Os lançamentos da conversão serão apagados."),
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Converter VR em Pix</DialogTitle>
        <DialogDescription>Saldo do VR agora: {formatarMoeda(saldo)}. Informe quanto passou na maquininha e quanto caiu no banco.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="cv-passado">Saiu do VR</Label>
            <MoneyInput id="cv-passado" value={passado} onValueChange={setPassado} />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="cv-recebido">Caiu no banco</Label>
            <MoneyInput id="cv-recebido" value={recebido} onValueChange={setRecebido} autoFocus />
          </div>
        </div>
        {passado && recebido ? (
          recebido > passado ? (
            <p className="text-xs text-rose-300">O valor recebido não pode ser maior que o que saiu do VR.</p>
          ) : (
            <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs">
              Taxa: <strong className="tabular-nums">{formatarMoeda(taxa)}</strong> ({((taxa / passado) * 100).toFixed(1)}%) — entra como despesa “Taxa da conversão do VR”.
            </p>
          )
        ) : null}
        <EscolherBanco rotulo="Caiu em qual banco?" bancos={bancos} valor={bancoId} onChange={(id) => (setBancoId(id), setLigarId(null))} />
        <div className="grid gap-1.5">
          <Label htmlFor="cv-data">Data</Label>
          <Input id="cv-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <LinhaHora id="cv-hora" value={hora} onChange={setHora} data={data} />
        {sugeridos.length > 0 && (
          <div className="grid gap-1.5">
            <Label>O Pix já está no extrato do banco? Ligue a ele</Label>
            <ul className="grid gap-1">
              {sugeridos.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setLigarId(ligarId === t.id ? null : t.id)
                      if (!recebido) setRecebido(t.valor)
                    }}
                    className={cn("flex w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs", ligarId === t.id && "border-sky-500/60 bg-sky-500/10")}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {nomeDe(t)} · {dataCurta(t.data)}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatarMoeda(t.valor)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-muted-foreground">{ligarId ? "Vai usar esse registro como a entrada (não cria outro)." : "Sem escolher, cria a entrada no banco."}</p>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!ok || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Converter"}
        </Button>
      </DialogFooter>
    </>
  )
}

/**
 * Pagar conta de consumo pelo Home office. Se o saldo não cobre, completa antes com uma
 * transferência do banco (como você faz: manda do Nubank para o Flash e paga lá).
 * Pode ligar a um previsto já lançado (ex.: Energia prevista no Nubank): ele passa para o Flash, pago.
 */
function PagarContaDialog(props: { aberto: boolean; ho: Conta; saldo: number; bancos: Conta[]; categoriaPadrao: string | null; onFechar: () => void }) {
  return (
    <Dialog open={props.aberto} onOpenChange={(o) => !o && props.onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-md">{props.aberto && <FormPagarConta {...props} />}</DialogContent>
    </Dialog>
  )
}

function FormPagarConta({ ho, saldo, bancos, categoriaPadrao, onFechar }: { ho: Conta; saldo: number; bancos: Conta[]; categoriaPadrao: string | null; onFechar: () => void }) {
  const invalidar = useInvalidarCarteira()
  const [descricao, setDescricao] = useState("Energia")
  const [valor, setValor] = useState<number | null>(null)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [categoriaId, setCategoriaId] = useState<string | null>(categoriaPadrao)
  const [bancoId, setBancoId] = useState<string | null>(bancoPadrao(bancos))
  const [complemento, setComplemento] = useState<number | null>(null)
  const [previstoId, setPrevistoId] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const falta = valor ? r2(Math.max(0, valor - Math.max(0, saldo))) : 0
  const comp = complemento ?? falta

  // Previstos (contas a pagar) perto de hoje, para ligar
  const previstos = useQuery({
    queryKey: ["carteira-especial", "previstos-conta", hojeISO()],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await supabase!
        .from("transacoes")
        .select("*")
        .eq("natureza", "despesa")
        .eq("status", "pendente")
        .not("conta_id", "is", null)
        .gte("data", somarDias(hojeISO(), -35))
        .lte("data", somarDias(hojeISO(), 35))
        .order("data")
        .limit(60)
      if (r.error) throw new Error(r.error.message)
      return (r.data as Transacao[]).map((t) => ({ ...t, valor: Number(t.valor) }))
    },
  })
  const listaPrevistos = useMemo(() => {
    const l = previstos.data ?? []
    const termo = descricao.trim().toLowerCase()
    return [...l]
      .sort((a, b) => {
        const pa = (termo && nomeDe(a).toLowerCase().includes(termo) ? 0 : 1) + (valor ? Math.abs(a.valor - valor) / Math.max(valor, 1) : 0)
        const pb = (termo && nomeDe(b).toLowerCase().includes(termo) ? 0 : 1) + (valor ? Math.abs(b.valor - valor) / Math.max(valor, 1) : 0)
        return pa - pb
      })
      .slice(0, 5)
  }, [previstos.data, descricao, valor])
  const previsto = listaPrevistos.find((t) => t.id === previstoId) ?? null

  const ok = !!valor && valor > 0 && !!descricao.trim() && horaAceita(hora) && (comp <= 0 || !!bancoId)

  async function salvar() {
    if (!supabase || !ok || !valor) return
    setSalvando(true)
    try {
      const horaGravar = horaDoForm(hora, data)
      const status = data > hojeISO() ? "pendente" : "pago"
      const novas: Record<string, unknown>[] = []
      if (comp > 0.004) {
        const vinculo = crypto.randomUUID()
        const base = { descricao: "Recarga Flash Home office", valor: comp, data, status, entidade: "pessoal", etiquetas: [], vinculo_id: vinculo }
        novas.push(comHora({ ...base, natureza: "transferencia_saida", conta_id: bancoId }, horaGravar))
        novas.push(comHora({ ...base, natureza: "transferencia_entrada", conta_id: ho.id }, horaGravar))
      }
      const conta = { natureza: "despesa", descricao: descricao.trim(), valor, data, status, entidade: "pessoal", etiquetas: [], conta_id: ho.id, categoria_id: categoriaId }
      if (!previsto) novas.push(comHora(conta, horaGravar))
      // Em paralelo: inserção (recarga e/ou conta) + o previsto que passa a ser pago pelo Flash
      const [ins, upd] = await Promise.all([
        novas.length ? supabase.from("transacoes").insert(novas).select("id") : Promise.resolve({ data: [], error: null }),
        previsto
          ? supabase.from("transacoes").update(comHora({ conta_id: ho.id, valor, data, status, categoria_id: categoriaId ?? previsto.categoria_id }, horaGravar)).eq("id", previsto.id)
          : Promise.resolve({ error: null }),
      ])
      if (ins.error || upd.error) throw new Error((ins.error ?? upd.error)!.message)
      const ids = ((ins.data ?? []) as { id: string }[]).map((x) => x.id)
      await invalidar()
      toast.success(`${descricao.trim()} paga pelo Flash`, {
        description: `${formatarMoeda(valor)}${comp > 0 ? ` · ${formatarMoeda(comp)} vieram do banco` : ""}${previsto ? " · previsto ligado" : ""}`,
        action: botaoDesfazer(`${descricao.trim()} paga pelo Flash: ${formatarMoeda(valor)}`, () =>
            void Promise.all([
              ids.length ? supabase!.from("transacoes").delete().in("id", ids) : Promise.resolve(),
              previsto
                ? supabase!.from("transacoes").update({ conta_id: previsto.conta_id, valor: previsto.valor, data: previsto.data, status: "pendente", categoria_id: previsto.categoria_id, hora: previsto.hora ?? null }).eq("id", previsto.id)
                : Promise.resolve(),
            ]).then(() => invalidar())),
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pagar conta pelo Home office</DialogTitle>
        <DialogDescription>Saldo do Home office agora: {formatarMoeda(saldo)}.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="pc-desc">Conta</Label>
          <Input id="pc-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} autoComplete="off" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="pc-valor">Valor</Label>
            <MoneyInput id="pc-valor" value={valor} onValueChange={(v) => (setValor(v), setComplemento(null))} autoFocus />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="pc-data">Data</Label>
            <Input id="pc-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
          </div>
        </div>
        <LinhaHora id="pc-hora" value={hora} onChange={setHora} data={data} />
        {valor ? (
          <div className="grid gap-2 rounded-xl border bg-muted/30 p-3">
            <p className="text-xs">
              Do Home office: <strong className="tabular-nums">{formatarMoeda(r2(valor - Math.max(0, comp)))}</strong>
              {comp > 0 && (
                <>
                  {" "}
                  · do banco: <strong className="tabular-nums">{formatarMoeda(comp)}</strong> (recarga antes de pagar)
                </>
              )}
            </p>
            <div className="grid grid-cols-[1fr_9rem] items-center gap-2">
              <Label className="text-xs font-normal text-muted-foreground">Mandar do banco para o Flash</Label>
              <MoneyInput value={comp || null} onValueChange={(v) => setComplemento(v ?? 0)} />
            </div>
            {comp > 0 && <EscolherBanco rotulo="De qual banco?" bancos={bancos} valor={bancoId} onChange={setBancoId} />}
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <Label>Categoria</Label>
          <CampoCategoria tipo="despesa" valor={categoriaId} onChange={setCategoriaId} />
        </div>
        {listaPrevistos.length > 0 && (
          <div className="grid gap-1.5">
            <Label>Já estava prevista? Ligue (ela passa a ser paga pelo Flash)</Label>
            <ul className="grid gap-1">
              {listaPrevistos.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPrevistoId(previstoId === t.id ? null : t.id)
                      if (!valor) setValor(t.valor)
                    }}
                    className={cn("flex w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs", previstoId === t.id && "border-sky-500/60 bg-sky-500/10")}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {nomeDe(t)} · {dataCurta(t.data)}
                    </span>
                    <span className="shrink-0 tabular-nums text-amber-300">{formatarMoeda(t.valor)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!ok || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Pagar"}
        </Button>
      </DialogFooter>
    </>
  )
}
