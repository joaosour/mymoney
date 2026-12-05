// Flash (benefício): saldo do cartão Flash como uma conta do app.
// - Conta: a escolhida em Configurações ("flash".contaId) ou a que tem "flash" no nome/banco; senão, cria.
// - Recarga = Pix do banco para a Flash (transferência). Crédito = benefício que cai (receita).
//   Gasto = compra no Flash (despesa). Resgate = Flash → banco (transferência).
// - Os Pix "FLASH TECNOLOGIA" do extrato dos bancos aparecem para ligar: viram transferência com
//   espelho na conta Flash (o texto reconhecido é ajustável aqui em Ajustes).
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowDownToLineIcon, ArrowUpFromLineIcon, GiftIcon, PlusIcon, SettingsIcon, ShoppingCartIcon, ZapIcon } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { FLASH_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigFlash } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { hojeISO } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

import { CartaoSaldo, ListaCandidatos, ListaMovimentos, MovimentoDialog, useCandidatos, useMovimentos, useSaldos, type TipoMovimento } from "./comum"

const TIPOS: TipoMovimento[] = [
  { id: "recarga", rotulo: "Recarga", de: "banco", para: "especial", descricao: "Recarga Flash" },
  { id: "credito", rotulo: "Crédito", de: null, para: "especial", descricao: "Crédito do benefício Flash", categoria: "receita" },
  { id: "gasto", rotulo: "Gasto", de: "especial", para: null, descricao: "", categoria: "despesa" },
  { id: "resgate", rotulo: "Resgate", de: "especial", para: "banco", descricao: "Resgate Flash" },
]
const ICONES = { recarga: ArrowDownToLineIcon, credito: GiftIcon, gasto: ShoppingCartIcon, resgate: ArrowUpFromLineIcon } as const

export function FlashPage() {
  const contas = useContas()
  const config = useConfiguracoes()
  const salvarCfg = useSalvarConfiguracao()
  const qc = useQueryClient()
  const cfg: ConfigFlash = { ...FLASH_PADRAO, ...(config.data?.flash ?? {}) }
  const lista = contas.data ?? []
  const flash = lista.find((c) => c.id === cfg.contaId) ?? lista.find((c) => c.banco === "flash" || /flash/i.test(c.nome)) ?? null
  const bancos = lista.filter((c) => c.id !== flash?.id)
  const [tipo, setTipo] = useState<TipoMovimento | null>(null)
  const [ajustes, setAjustes] = useState(false)
  const [texto, setTexto] = useState(cfg.reconhecer)
  const [criando, setCriando] = useState(false)

  const contasFlash = flash ? [flash] : []
  const saldos = useSaldos(contasFlash)
  const movimentos = useMovimentos(contasFlash.map((c) => c.id))
  const termos = flash ? cfg.reconhecer.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : []
  const candidatos = useCandidatos(termos, flash ? [flash.id] : [])
  const gravar = (m: Partial<ConfigFlash>) => salvarCfg.mutate({ chave: "flash", valor: { ...cfg, ...m } })

  async function criarConta() {
    if (!supabase) return
    setCriando(true)
    const r = await supabase.from("contas").insert({ nome: "Flash", tipo: "corrente", banco: "flash", entidade_padrao: "pessoal", saldo_inicial: 0, data_saldo_inicial: hojeISO() }).select("*").single()
    setCriando(false)
    if (r.error) return void toast.error("Não foi possível criar a conta", { description: r.error.message })
    await qc.invalidateQueries({ queryKey: ["contas"] })
    gravar({ contaId: (r.data as { id: string }).id })
    toast.success("Conta “Flash” criada", { description: "Se já tem saldo, ajuste o saldo inicial em Configurações → Contas." })
  }

  if (contas.isLoading) return <Skeleton className="h-64 rounded-xl" />

  return (
    <>
      <PageHeader
        titulo="Flash"
        descricao="Saldo do benefício Flash: recargas, créditos, gastos e resgates. Ligue os Pix para a Flash que vieram no extrato."
        acoes={
          <Button variant="outline" size="sm" onClick={() => setAjustes((v) => !v)}>
            <SettingsIcon /> Ajustes
          </Button>
        }
      />
      <div className="grid gap-4">
        {ajustes && (
          <Card className="gap-3 px-4 py-4">
            <div className="grid gap-1.5">
              <p className="text-xs font-medium">Conta do Flash</p>
              <div className="flex flex-wrap gap-1">
                {lista.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => gravar({ contaId: c.id })}
                    className={cn("rounded-lg border px-2.5 py-1.5 text-xs text-muted-foreground", flash?.id === c.id && "border-primary bg-primary/10 text-foreground")}
                  >
                    {c.nome}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              <p className="text-xs font-medium">Texto do extrato que indica a Flash</p>
              <Input value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => texto.trim() && texto !== cfg.reconhecer && gravar({ reconhecer: texto.trim() })} />
              <p className="text-[11px] text-muted-foreground">Separe vários por vírgula. Ex.: flash tecnologia, flash app</p>
            </div>
          </Card>
        )}
        {!flash ? (
          <Card className="items-center gap-3 border-dashed px-4 py-8 text-center">
            <ZapIcon className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Ainda não há uma conta para o Flash. Crie uma ou escolha uma em Ajustes.</p>
            <Button onClick={() => void criarConta()} disabled={criando}>
              <PlusIcon /> Criar conta “Flash”
            </Button>
          </Card>
        ) : (
          <>
            <CartaoSaldo titulo="Saldo Flash hoje" contas={contasFlash} saldos={saldos.data} carregando={saldos.isLoading} />
            <div className="grid grid-cols-4 gap-2">
              {TIPOS.map((t) => {
                const Icone = ICONES[t.id as keyof typeof ICONES]
                return (
                  <Button key={t.id} variant="outline" className="h-auto flex-col gap-1 px-1 py-3 text-xs" onClick={() => setTipo(t)}>
                    <Icone /> {t.rotulo}
                  </Button>
                )
              })}
            </div>
            <ListaCandidatos itens={candidatos.data} contas={lista} destino={flash} descricaoEspelho={(t) => (t.natureza === "despesa" ? "Recarga Flash" : "Resgate Flash")} titulo="Pix para/da Flash no extrato: ligar?" />
            <section className="grid gap-2">
              <p className="text-sm font-medium">Histórico</p>
              <ListaMovimentos itens={movimentos.data} contas={contasFlash} carregando={movimentos.isLoading} vazio="Nenhum movimento ainda." />
            </section>
          </>
        )}
      </div>
      <MovimentoDialog tipo={tipo} especial={flash} contasBanco={bancos} entidade={flash?.entidade_padrao ?? "pessoal"} onFechar={() => setTipo(null)} />
    </>
  )
}
