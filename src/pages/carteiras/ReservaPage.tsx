// Reserva financeira: o dinheiro guardado (caixinhas, poupança, investimento), meta e progresso,
// guardar/resgatar/rendimento e ligar "dinheiro reservado/resgatado" do extrato dos bancos.
//
// - Contas da reserva: as escolhidas em Configurações ("reserva".contas) ou, se nenhuma, as do tipo
//   poupança/investimento. Sem nenhuma, oferece criar a conta "Reserva".
// - Meta: valor fixo, ou N meses do gasto médio (despesas dos últimos 3 meses fechados, sem trocas).
// - Guardar/Resgatar = transferência (banco ↔ reserva, mesmo vinculo_id). Rendimento = receita na reserva.
import { minhaParte } from "@/lib/divisao"
import { useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDownToLineIcon, ArrowUpFromLineIcon, PiggyBankIcon, PlusIcon, SettingsIcon, TrendingUpIcon } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/PageHeader"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { RESERVA_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigReserva } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import type { Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { CartaoSaldo, ListaCandidatos, ListaMovimentos, MovimentoDialog, useCandidatos, useMovimentos, useSaldos, type TipoMovimento } from "./comum"

/** Trechos que aparecem no extrato quando o banco guarda/tira dinheiro de caixinha/aplicação */
const TERMOS_RESERVA = ["dinheiro reservado", "dinheiro retirado", "dinheiro resgatado", "caixinha", "aplicação", "aplicacao", "resgate", "porquinho", "cofrinho", "reserva"]

const TIPOS: TipoMovimento[] = [
  { id: "guardar", rotulo: "Guardar", de: "banco", para: "especial", descricao: "Guardado na reserva" },
  { id: "resgatar", rotulo: "Resgatar", de: "especial", para: "banco", descricao: "Resgate da reserva" },
  { id: "rendimento", rotulo: "Rendimento", de: null, para: "especial", descricao: "Rendimento da reserva", categoria: "receita" },
]

function mesesAtras(n: number) {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`
}

/** Gasto médio mensal dos últimos 3 meses fechados (despesas de contas e cartões, sem trocas) */
function useGastoMedio(ligado: boolean) {
  return useQuery({
    queryKey: ["carteira-especial", "gasto-medio", mesesAtras(0)],
    enabled: ligado && !!supabase,
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const r = await supabase!.from("transacoes").select("valor, troca, parte_outros").eq("natureza", "despesa").gte("data", mesesAtras(3)).lt("data", mesesAtras(0))
      if (r.error) throw new Error(r.error.message)
      const total = (r.data as { valor: number; troca?: boolean; parte_outros?: number | null }[])
        .filter((x) => !x.troca)
        // Despesa dividida com outras pessoas: só a minha parte
        .reduce((s, x) => s + minhaParte({ ...x, natureza: "despesa" }), 0)
      return total / 3
    },
  })
}

export function ReservaPage() {
  const contas = useContas()
  const config = useConfiguracoes()
  const salvarCfg = useSalvarConfiguracao()
  const qc = useQueryClient()
  const cfg: ConfigReserva = { ...RESERVA_PADRAO, ...(config.data?.reserva ?? {}) }
  const lista = contas.data ?? []
  const reserva = useMemo(
    () => (cfg.contas.length ? lista.filter((c) => cfg.contas.includes(c.id)) : lista.filter((c) => c.tipo === "poupanca" || c.tipo === "investimento")),
    [lista, cfg.contas],
  )
  const idsReserva = reserva.map((c) => c.id)
  const bancos = lista.filter((c) => !idsReserva.includes(c.id))
  const [destinoId, setDestinoId] = useState<string | null>(null)
  const destino = reserva.find((c) => c.id === destinoId) ?? reserva[0] ?? null
  const [tipo, setTipo] = useState<TipoMovimento | null>(null)
  const [ajustes, setAjustes] = useState(false)
  const [criando, setCriando] = useState(false)

  const saldos = useSaldos(reserva)
  const movimentos = useMovimentos(idsReserva)
  const candidatos = useCandidatos(reserva.length ? TERMOS_RESERVA : [], idsReserva)
  const gastoMedio = useGastoMedio(cfg.metaModo === "meses")
  const total = reserva.reduce((s, c) => s + (saldos.data?.[c.id] ?? 0), 0)
  const meta = cfg.metaModo === "valor" ? cfg.metaValor : (gastoMedio.data ?? 0) * cfg.metaMeses
  const progresso = meta > 0 ? Math.min(1, Math.max(0, total / meta)) : 0
  const gravar = (m: Partial<ConfigReserva>) => salvarCfg.mutate({ chave: "reserva", valor: { ...cfg, ...m } })

  async function criarConta() {
    if (!supabase) return
    setCriando(true)
    const r = await supabase.from("contas").insert({ nome: "Reserva", tipo: "poupanca", banco: null, entidade_padrao: "pessoal", saldo_inicial: 0, data_saldo_inicial: hojeISO() }).select("*").single()
    setCriando(false)
    if (r.error) return void toast.error("Não foi possível criar a conta", { description: r.error.message })
    await qc.invalidateQueries({ queryKey: ["contas"] })
    toast.success("Conta “Reserva” criada", { description: "Mude o nome ou o banco em Configurações → Contas, se quiser." })
  }

  if (contas.isLoading) return <Skeleton className="h-64 rounded-xl" />

  return (
    <>
      <PageHeader
        titulo="Reserva financeira"
        descricao="Quanto você tem guardado, a meta e o progresso. Guarde, resgate e ligue os “dinheiro reservado” do extrato."
        acoes={
          <Button variant="outline" size="sm" onClick={() => setAjustes((v) => !v)}>
            <SettingsIcon /> Ajustes
          </Button>
        }
      />
      <div className="grid gap-4">
        {ajustes && <Ajustes cfg={cfg} contas={lista} gravar={gravar} />}
        {!reserva.length ? (
          <Card className="items-center gap-3 border-dashed px-4 py-8 text-center">
            <PiggyBankIcon className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Nenhuma conta de reserva. Crie uma ou, em Ajustes, escolha quais contas são a sua reserva.</p>
            <Button onClick={() => void criarConta()} disabled={criando}>
              <PlusIcon /> Criar conta “Reserva”
            </Button>
          </Card>
        ) : (
          <>
            <CartaoSaldo
              titulo="Guardado hoje"
              contas={reserva}
              saldos={saldos.data}
              carregando={saldos.isLoading}
              extra={
                meta > 0 && (
                  <div className="grid gap-1 pt-1">
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className={cn("h-full rounded-full", progresso >= 1 ? "bg-emerald-500" : "bg-sky-500")} style={{ width: `${progresso * 100}%` }} />
                    </div>
                    <p className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>{Math.round(progresso * 100)}% da meta</span>
                      <span>
                        Meta {formatarMoeda(meta)}
                        {cfg.metaModo === "meses" ? ` (${cfg.metaMeses} meses de gastos)` : ""}
                      </span>
                    </p>
                    {total < meta && <p className="text-[11px] text-muted-foreground">Faltam {formatarMoeda(meta - total)}</p>}
                  </div>
                )
              }
            />
            <div className="grid grid-cols-3 gap-2">
              {TIPOS.map((t) => (
                <Button key={t.id} variant="outline" className="h-auto flex-col gap-1 py-3 text-xs" onClick={() => setTipo(t)}>
                  {t.id === "guardar" ? <ArrowDownToLineIcon /> : t.id === "resgatar" ? <ArrowUpFromLineIcon /> : <TrendingUpIcon />}
                  {t.rotulo}
                </Button>
              ))}
            </div>
            {reserva.length > 1 && (
              <div className="flex flex-wrap items-center gap-1 text-xs">
                <span className="text-muted-foreground">Movimentar em:</span>
                {reserva.map((c) => (
                  <button key={c.id} type="button" onClick={() => setDestinoId(c.id)} className={cn("rounded-lg border px-2 py-1 text-muted-foreground", destino?.id === c.id && "border-primary bg-primary/10 text-foreground")}>
                    {c.nome}
                  </button>
                ))}
              </div>
            )}
            <ListaCandidatos itens={candidatos.data} contas={lista} destino={destino} titulo={`Do extrato dos bancos: ligar à ${destino?.nome ?? "reserva"}?`} />
            <section className="grid gap-2">
              <p className="text-sm font-medium">Histórico</p>
              <ListaMovimentos itens={movimentos.data} contas={reserva} carregando={movimentos.isLoading} vazio="Nenhum movimento ainda." />
            </section>
          </>
        )}
      </div>
      <MovimentoDialog tipo={tipo} especial={destino} contasBanco={bancos} entidade={destino?.entidade_padrao ?? "pessoal"} onFechar={() => setTipo(null)} />
    </>
  )
}

function Ajustes({ cfg, contas, gravar }: { cfg: ConfigReserva; contas: Conta[]; gravar: (m: Partial<ConfigReserva>) => void }) {
  const chip = (ativo: boolean) => cn("rounded-lg border px-2.5 py-1.5 text-xs text-muted-foreground", ativo && "border-primary bg-primary/10 text-foreground")
  return (
    <Card className="gap-3 px-4 py-4">
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Contas que são a reserva</p>
        <div className="flex flex-wrap gap-1">
          {contas.map((c) => {
            const ativo = cfg.contas.includes(c.id)
            return (
              <button key={c.id} type="button" className={chip(ativo)} onClick={() => gravar({ contas: ativo ? cfg.contas.filter((x) => x !== c.id) : [...cfg.contas, c.id] })}>
                {c.nome}
              </button>
            )
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">Nenhuma marcada = contas do tipo poupança ou investimento.</p>
      </div>
      <div className="grid gap-1.5">
        <p className="text-xs font-medium">Meta</p>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={chip(cfg.metaModo === "meses")} onClick={() => gravar({ metaModo: "meses" })}>
            Meses de gastos
          </button>
          <button type="button" className={chip(cfg.metaModo === "valor")} onClick={() => gravar({ metaModo: "valor" })}>
            Valor fixo
          </button>
        </div>
        {cfg.metaModo === "meses" ? (
          <div className="flex flex-wrap gap-1">
            {[3, 6, 9, 12].map((m) => (
              <button key={m} type="button" className={chip(cfg.metaMeses === m)} onClick={() => gravar({ metaMeses: m })}>
                {m} meses
              </button>
            ))}
          </div>
        ) : (
          <MoneyInput value={cfg.metaValor || null} onValueChange={(v) => gravar({ metaValor: v ?? 0 })} />
        )}
      </div>
    </Card>
  )
}
