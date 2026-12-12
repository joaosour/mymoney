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
      <BadgeCheckIcon className="size-4 fill-white/90 text-emerald-600" />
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
  texto,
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
  texto: string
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
        "relative overflow-hidden rounded-2xl p-3.5 shadow-[0_-6px_16px_-6px_rgb(0_0_0/0.7)] ring-1 ring-white/10 transition-transform duration-200 group-hover:-translate-y-0.5 group-active:scale-[0.99]",
      )}
      style={
        {
          height: ALTURA,
          marginTop: primeiro ? 0 : FAIXA - ALTURA,
          zIndex: indice,
          color: texto,
          // Cor do banco com brilho no canto e um degradê para o escuro
          background: `radial-gradient(120% 90% at 100% 0%, rgb(255 255 255 / 0.22), transparent 55%), linear-gradient(135deg, ${cor}, color-mix(in oklab, ${cor} 55%, black))`,
        } as CSSProperties
      }
    >
      {/* Faixa (o que aparece empilhado) */}
      <div className="flex h-[22px] min-w-0 items-center gap-2">
        <span className="flex size-[22px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/95 ring-1 ring-black/10">{logo}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight">{nome}</span>
        {selo}
        <span className={cn("shrink-0 text-[15px] font-semibold tracking-tight tabular-nums", saldo < -0.005 && "rounded-md bg-black/35 px-1.5 text-rose-200")}>
          {Number.isNaN(saldo) ? "—" : formatarMoeda(saldo)}
        </span>
      </div>
      {/* Resto do cartão (aparece no último) */}
      <div className={cn("absolute inset-x-3.5 bottom-3 flex items-end justify-between", !ultimo && "opacity-0")}>
        <span className="grid gap-1">
          {/* chip */}
          <span className="h-5 w-7 rounded-[5px] bg-gradient-to-br from-amber-200/90 to-amber-500/80 ring-1 ring-black/15" />
          <span className="text-[11px] opacity-80">{subtitulo}</span>
        </span>
        <span className="text-[10px] tracking-[0.2em] uppercase opacity-70">saldo hoje</span>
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
                texto={dinheiro ? "#ffffff" : info.texto}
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
              texto="#ffffff"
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
