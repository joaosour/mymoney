// Avisos do Início num cartão só: cada banco cumprindo a sua parte (mesma conta da Projeção →
// Pessoal × Empresa), acerto de contas e previstos atrasados. Cada linha: ícone, título curto,
// detalhe em uma ou duas linhas e seta.
import type { ReactNode } from "react"
import { useNavigate } from "react-router"
import { AlertTriangleIcon, ChevronRightIcon, HandCoinsIcon, LandmarkIcon, ShieldCheckIcon, TrendingDownIcon, type LucideIcon } from "lucide-react"

import { BancoLogo } from "@/components/BancoLogo"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Modo } from "@/lib/modo"
import { useResumoPessoalEmpresa, type Uso } from "@/lib/pessoalEmpresa"
import { useAvisosBanco } from "@/lib/avisosBanco"
import { useAgendarAlertasDeBanco } from "@/lib/alertaBanco"
import { useSimulacoesSalvas } from "@/lib/simulacoesSalvas"
import { cn } from "@/lib/utils"

type Tom = "rose" | "amber" | "sky" | "emerald"
const TONS: Record<Tom, { icone: string; borda: string }> = {
  rose: { icone: "bg-rose-500/15 text-rose-300", borda: "before:bg-rose-500" },
  amber: { icone: "bg-amber-500/15 text-amber-300", borda: "before:bg-amber-500" },
  sky: { icone: "bg-sky-500/15 text-sky-300", borda: "before:bg-sky-500" },
  emerald: { icone: "bg-emerald-500/15 text-emerald-300", borda: "before:bg-emerald-500" },
}

function Linha({ tom, icone: Icone, logo, titulo, children, onClick }: { tom: Tom; icone?: LucideIcon; logo?: ReactNode; titulo: ReactNode; children?: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative flex w-full min-w-0 items-center gap-3 py-2.5 pr-2 pl-3.5 text-left transition-colors hover:bg-muted/30 active:bg-muted/50",
        // filete colorido à esquerda
        "before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full",
        TONS[tom].borda,
      )}
    >
      <span className={cn("relative flex size-9 shrink-0 items-center justify-center rounded-full", TONS[tom].icone)}>
        {logo ?? (Icone && <Icone className="size-4" />)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-tight font-medium break-words">{titulo}</span>
        {children && <span className="mt-0.5 block text-xs leading-snug break-words text-muted-foreground">{children}</span>}
      </span>
      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

const NOME_USO: Record<Uso, string> = { pessoal: "pessoal", empresa: "da empresa" }

export function AvisosInicio({
  hoje,
  fim,
  modo,
  acerto,
  atrasados,
  onAtrasados,
}: {
  hoje: string
  fim: string
  modo: Modo
  acerto: { n: number; falta: number }
  atrasados: { n: number; valor: number }
  onAtrasados: () => void
}) {
  const navigate = useNavigate()
  const resumo = useResumoPessoalEmpresa(hoje, fim, useSimulacoesSalvas())
  // Notificação dias antes do dia em que um banco não dá conta (Mais → Notificações)
  useAgendarAlertasDeBanco(resumo, hoje)
  const avisosBanco = useAvisosBanco()
  const usos: Uso[] = modo === "tudo" ? ["pessoal", "empresa"] : [modo]
  const irPara = (dia?: string) => navigate(`/projecao?aba=pessoal-empresa${dia ? `&dia=${dia}` : ""}`)

  const linhas: ReactNode[] = []
  if (resumo) {
    const comAlerta = usos.filter((u) => resumo[u].alerta)
    for (const u of comAlerta) {
      const r = resumo[u]
      const a = r.alerta!
      const outro: Uso = u === "pessoal" ? "empresa" : "pessoal"
      const sobra = resumo[outro]
      linhas.push(
        <Linha
          key={u}
          tom="rose"
          logo={<BancoLogo banco={r.banco.banco} de={r.banco.id} tamanho="sm" className="size-9 rounded-full" />}
          titulo={
            <>
              {r.banco.nome} não dá conta em {dataCurta(a.data)}
            </>
          }
          onClick={() => irPara(a.data)}
        >
          Faltam <strong className="text-rose-300 tabular-nums">{formatarMoeda(a.falta)}</strong> da parte {NOME_USO[u]}
          .{" "}
          {/* Dá para o outro banco cobrir? (só vale com os dois bancos à vista) */}
          {modo === "tudo" &&
            (sobra.menor.saldo > 0.005 ? (
              <>
                O {sobra.banco.nome} tem sobra de até <span className="tabular-nums">{formatarMoeda(sobra.menor.saldo)}</span>
                {sobra.menor.saldo >= a.falta ? ` e cobre o dia ${dataCurta(a.data)}.` : ", mas não cobre tudo."}
              </>
            ) : (
              <>O {sobra.banco.nome} também não tem sobra.</>
            ))}
          {r.menor.saldo < -a.falta - 0.005 && (
            <span className="mt-0.5 block">
              Pior dia: {dataCurta(r.menor.data)}, faltam <span className="text-rose-300 tabular-nums">{formatarMoeda(-r.menor.saldo)}</span>.
            </span>
          )}
          {r.comVendas && (
            <span className={cn("mt-0.5 block", r.comVendas.cobre ? "text-emerald-300" : "text-amber-300")}>
              {r.comVendas.cobre ? "Com as vendas previstas, cobre." : "Mesmo com as vendas previstas, ainda falta."}
            </span>
          )}
        </Linha>,
      )
    }
    if (comAlerta.length === 0) {
      linhas.push(
        <Linha key="ok" tom="emerald" icone={ShieldCheckIcon} titulo={usos.length > 1 ? "Os dois bancos dão conta" : `${resumo[usos[0]].banco.nome} dá conta`} onClick={() => irPara()}>
          Até {dataCurta(fim)}, menor saldo:{" "}
          {usos.map((u, i) => (
            <span key={u}>
              {i > 0 && " · "}
              {resumo[u].banco.nome} <span className={cn("tabular-nums", resumo[u].menor.saldo < 0 && "text-rose-300")}>{formatarMoeda(resumo[u].menor.saldo)}</span>
            </span>
          ))}
        </Linha>,
      )
    }
  }
  const doBanco = avisosBanco.data?.length ?? 0
  if (doBanco > 0)
    linhas.push(
      <Linha key="avisos-banco" tom="sky" icone={LandmarkIcon} titulo={`${doBanco} aviso${doBanco > 1 ? "s" : ""} do banco para lançar`} onClick={() => navigate("/pendencias")}>
        Pix e compras que chegaram por notificação · toque para ver
      </Linha>,
    )
  if (atrasados.n > 0)
    linhas.push(
      <Linha key="atrasados" tom="amber" icone={AlertTriangleIcon} titulo={`${atrasados.n} previsto${atrasados.n > 1 ? "s" : ""} com data passada`} onClick={onAtrasados}>
        {formatarMoeda(atrasados.valor)} · toque para revisar
      </Linha>,
    )
  if (acerto.n > 0)
    linhas.push(
      <Linha key="acerto" tom="sky" icone={HandCoinsIcon} titulo="Acerto de contas" onClick={() => navigate("/acerto")}>
        {acerto.n} pendente{acerto.n > 1 ? "s" : ""} · falta voltar <span className="tabular-nums">{formatarMoeda(acerto.falta)}</span>
      </Linha>,
    )

  if (!linhas.length) return null
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex items-center gap-1.5 border-b px-3.5 py-2 text-xs font-medium text-muted-foreground">
        <TrendingDownIcon className="size-3.5" /> Avisos
        <span className="ml-auto text-[11px] font-normal">projeção até {dataCurta(fim)}</span>
      </header>
      <div className="divide-y">{linhas}</div>
    </section>
  )
}
