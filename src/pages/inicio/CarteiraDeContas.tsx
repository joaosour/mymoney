// Saldos do Início como cartões empilhados (estilo carteira): cada conta é um cartão na cor do
// banco; dos de cima aparece só a faixa (logo, nome, saldo e selo da conferência) e o último
// aparece inteiro. Tocar abre o extrato da conta.
import { Link, useNavigate } from "react-router"
import { BadgeCheckIcon, BanknoteIcon, CircleAlertIcon } from "lucide-react"
import type { CSSProperties, ReactNode } from "react"

import { BancoLogo, infoBanco, useBancos } from "@/components/BancoLogo"
import { salvarConta } from "@/components/SeletorConta"
import { diferenca, useConferencia } from "@/lib/conferencia"
import { formatarMoeda } from "@/lib/format"
import type { Conta } from "@/lib/tipos"
import { cn } from "@/lib/utils"

/** Altura do cartão inteiro e da faixa que aparece de cada um empilhado */
const ALTURA = 128
const FAIXA = 50

/** Selo da conferência com o banco: ícone de verificado, ou a diferença numa pílula */
function Selo({ contaId }: { contaId: string }) {
  const navigate = useNavigate()
  const { contas } = useConferencia()
  const item = contas?.find((i) => i.conta.id === contaId)
  const dif = item ? diferenca(item) : null
  if (dif === null) return null
  const bate = Math.abs(dif) < 0.005
  const abrir = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    navigate("/conferencia")
  }
  return bate ? (
    <span role="link" tabIndex={0} onClick={abrir} title="Confere com o saldo do banco" aria-label="Confere com o banco" className="inline-flex">
      <BadgeCheckIcon className="size-4 text-emerald-400" />
    </span>
  ) : (
    <span
      role="link"
      tabIndex={0}
      onClick={abrir}
      title="Diferença com o saldo do banco"
      className="inline-flex items-center gap-0.5 rounded-full bg-black/35 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-amber-200 tabular-nums backdrop-blur"
    >
      <CircleAlertIcon className="size-3" />
      {dif > 0 ? "+" : "−"}
      {formatarMoeda(Math.abs(dif))}
    </span>
  )
}

function Cartao({
  cor,
  logo,
  nome,
  subtitulo,
  saldo,
  selo,
  primeiro,
  ultimo,
  indice,
}: {
  cor: string
  logo: ReactNode
  nome: string
  subtitulo: string
  saldo: number
  selo?: ReactNode
  primeiro: boolean
  ultimo: boolean
  indice: number
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl p-3.5 text-white shadow-[0_-8px_18px_-8px_rgb(0_0_0/0.9)] transition-transform duration-200 group-hover:-translate-y-0.5 group-active:scale-[0.99]",
      )}
      style={
        {
          height: ALTURA,
          marginTop: primeiro ? 0 : FAIXA - ALTURA,
          zIndex: indice,
          // Cartão escuro; a cor do banco só num brilho no canto, num filete no topo e na borda
          background: `radial-gradient(90% 140% at 100% 0%, color-mix(in oklab, ${cor} 32%, transparent), transparent 60%), radial-gradient(60% 80% at 0% 100%, color-mix(in oklab, ${cor} 10%, transparent), transparent 70%), linear-gradient(160deg, oklch(0.22 0.005 265), oklch(0.15 0.004 265))`,
          boxShadow: `inset 0 1px 0 color-mix(in oklab, ${cor} 55%, transparent), inset 0 0 0 1px color-mix(in oklab, ${cor} 22%, rgb(255 255 255 / 0.06)), 0 -8px 18px -8px rgb(0 0 0 / 0.9)`,
        } as CSSProperties
      }
    >
      {/* Faixa (o que aparece empilhado) */}
      <div className="flex h-[22px] min-w-0 items-center gap-2">
        <span className="flex size-[22px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/95 ring-1 ring-black/10">{logo}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight">{nome}</span>
        {selo}
        <span className={cn("shrink-0 text-[15px] font-semibold tracking-tight tabular-nums", saldo < -0.005 && "text-rose-400")}>
          {Number.isNaN(saldo) ? "—" : formatarMoeda(saldo)}
        </span>
      </div>
      {/* Resto do cartão (aparece no último) */}
      <div className={cn("absolute inset-x-3.5 bottom-3 flex items-end justify-between", !ultimo && "opacity-0")}>
        <span className="grid gap-1">
          {/* chip */}
          <span className="h-5 w-7 rounded-[5px] bg-gradient-to-br from-zinc-200/80 to-zinc-500/70 ring-1 ring-black/20" />
          <span className="text-[11px] text-white/60">{subtitulo}</span>
        </span>
        <span className="text-[10px] tracking-[0.2em] text-white/45 uppercase">saldo hoje</span>
      </div>
    </div>
  )
}

export function CarteiraDeContas({ itens, semCarteira, onCarteira }: { itens: { conta: Conta; saldo: number }[]; semCarteira: boolean; onCarteira: () => void }) {
  const bancos = useBancos()
  const total = itens.reduce((s, i) => s + (Number.isNaN(i.saldo) ? 0 : i.saldo), 0)
  const n = itens.length + (semCarteira ? 1 : 0)
  return (
    <section className="grid gap-2">
      <div className="flex items-baseline justify-between px-1 text-xs text-muted-foreground">
        <span>Saldo nas contas</span>
        <span className={cn("font-semibold tabular-nums", total < 0 ? "text-rose-400" : "text-foreground")}>{formatarMoeda(total)}</span>
      </div>
      <div className="isolate grid">
        {itens.map(({ conta: c, saldo }, i) => {
          const info = infoBanco(c.banco, bancos.data)
          const dinheiro = !c.banco
          return (
            <Link key={c.id} to="/extrato" onClick={() => salvarConta(c.id)} className="group relative block" style={{ zIndex: i + 1 }}>
              <Cartao
                indice={i + 1}
                primeiro={i === 0}
                ultimo={i === n - 1}
                cor={dinheiro ? "#059669" : info.cor}
                logo={dinheiro ? <BanknoteIcon className="size-3.5 text-emerald-700" /> : <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-[22px] rounded-full" />}
                nome={c.nome}
                subtitulo={dinheiro ? "dinheiro em espécie" : c.entidade_padrao === "empresa" ? "uso profissional" : "uso pessoal"}
                saldo={saldo}
                selo={<Selo contaId={c.id} />}
              />
            </Link>
          )
        })}
        {/* Carteira (dinheiro em espécie): sempre aparece, mesmo antes de existir */}
        {semCarteira && (
          <button type="button" onClick={onCarteira} className="group relative block text-left" style={{ zIndex: n }}>
            <Cartao
              indice={n}
              primeiro={itens.length === 0}
              ultimo
              cor="#059669"
              logo={<BanknoteIcon className="size-3.5 text-emerald-700" />}
              nome="Carteira (dinheiro)"
              subtitulo="dinheiro em espécie"
              saldo={0}
            />
          </button>
        )}
      </div>
    </section>
  )
}
