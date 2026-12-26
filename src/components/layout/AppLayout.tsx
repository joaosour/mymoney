import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react"
import { NavLink, useLocation, useOutlet, useNavigate } from "react-router"
import { EllipsisIcon, LogOutIcon, WalletIcon } from "lucide-react"

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ProtecaoErro } from "@/components/ProtecaoErro"
import { BotaoConfigArea } from "@/components/BotaoConfigArea"
import { BarraCampos } from "@/components/BarraCampos"
import { BotoesColar } from "@/components/BotoesColar"
import { AberturaRapida, chegouPorAviso } from "@/components/AberturaRapida"
import { IndicadorCarregamento } from "@/components/IndicadorCarregamento"
import { EmbacadoAoCarregar } from "@/components/EmbacadoAoCarregar"
import { AvisoPendencias } from "@/components/AvisoPendencias"
import { OfertaSaldoReal } from "@/components/OfertaSaldoReal"
import { Perguntas } from "@/components/Pergunta"
import { pedirParaSair } from "@/pages/configuracoes/AcessoConta"
import { ConfirmarPrevisto } from "@/components/ConfirmarPrevisto"
import { JaEstavaPrevisto } from "@/components/JaLancado"
import { cn } from "@/lib/utils"
import { useConfiguracoes } from "@/lib/api-extrato"
import { verificarColunaHora } from "@/lib/hora"
import { supabaseConfigurado } from "@/lib/supabase"
import { useNavegacao } from "@/lib/useNavegacao"
import { AlbumGlobal } from "@/components/Album"
import { VendaGlobal } from "@/components/VendaGlobal"
import { RetomarGlobal } from "@/components/RetomarGlobal"
import { ouvirPedidoFlash, pedidoFlash } from "@/lib/pagarPeloFlash"
const PagarPeloFlashGlobal = lazy(() => import("@/components/PagarPeloFlash"))
import type { ItemNavegacao } from "@/navigation"
import { pedirReabrirRapida } from "@/lib/rascunhoRapida"
import { lerCache } from "@/lib/cacheLocal"
import { PainelLembrete } from "@/components/PainelLembrete"
import { ajustarTextoDosBotoes } from "@/lib/botoesAcoes"
import { ajustarCamposDeData } from "@/lib/datasCabem"
import { acompanharTeclado, compensarFaixaDoIphone, destravarTeclado, enterVaiParaOProximo, ID_ROLAGEM, manterCampoVisivel, manterTecladoAoVoltar, rolarParaTopo } from "@/lib/rolagem"
import { DecisoesBrick } from "@/components/ExclusaoBrick"
import { ConteudoBotaoBarra, classeBotaoBarra } from "@/components/layout/BotaoBarra"
import { useModoLegenda } from "@/lib/legendaBarra"

/** Enquanto a tela carrega: esboço embaçado no lugar do conteúdo. */
function CarregandoTela() {
  return (
    <div aria-busy="true" className="grid animate-pulse gap-3 pt-[calc(env(safe-area-inset-top)+1.25rem)] blur-[2px]">
      <div className="h-8 rounded-lg bg-muted/60" />
      <div className="h-9 w-2/3 rounded-lg bg-muted/60" />
      <div className="h-28 rounded-xl bg-muted/50" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 rounded-xl bg-muted/40" />
        <div className="h-24 rounded-xl bg-muted/40" />
      </div>
      <div className="h-40 rounded-xl bg-muted/30" />
    </div>
  )
}

// Baixa as outras abas em segundo plano logo depois de abrir o app,
// para que a primeira troca de aba já seja instantânea.
function preCarregarAbas() {
  void import("@/pages/lancamentos/LancamentosPage")
  void import("@/pages/faturas/FaturasPage")
  void import("@/pages/extrato/ExtratoPage")
  void import("@/pages/projecao/ProjecaoPage")
  void import("@/pages/classificar/ClassificarPage")
  void import("@/pages/conferencia/ConferenciaPage")
  void import("@/pages/configuracoes/ConfiguracoesPage")
}

/** Já está na aba? Tocar de novo rola para o topo em vez de navegar. */
function aoTocarAba(to: string, atual: string) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (atual !== to) return
    e.preventDefault()
    // Lançamentos é a exceção: a própria tela rola até hoje (ou o dia mais perto)
    if (to !== "/lancamentos") rolarParaTopo(true)
    // Avisa a tela (ex.: Faturas volta todos os cartões para o mês atual)
    window.dispatchEvent(new CustomEvent("mymoney:aba-retocada", { detail: to }))
  }
}

function LinkLateral({ to, label, icon: Icon }: ItemNavegacao) {
  const { pathname } = useLocation()
  return (
    <NavLink
      to={to}
      end={to === "/"}
      onClick={aoTocarAba(to, pathname)}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
          isActive && "bg-sidebar-accent text-foreground",
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  )
}

export function AppLayout() {
  const location = useLocation()
  // "Pagar pelo Flash": a janela só é baixada na primeira vez que alguém pede, e fica montada depois
  const pedidoDoFlash = useSyncExternalStore(ouvirPedidoFlash, pedidoFlash)
  const [flashAberto, setFlashAberto] = useState(false)
  if (pedidoDoFlash && !flashAberto) setFlashAberto(true)
  // A tela em que o app abriu entra sem animação (aparece na hora); as seguintes entram com o fade
  const [telaDeAbertura] = useState(location.key)
  // A página como elemento (não <Outlet/>): durante a animação de saída a tela antiga continua
  // mostrando a página dela, em vez de já montar a nova (que montaria duas vezes).
  const pagina = useOutlet()
  const [maisAberto, setMaisAberto] = useState(false)
  const { principal: navegacao, mais: navegacaoMais } = useNavegacao()
  const modoLegenda = useModoLegenda()
  const emMais = navegacaoMais.some((n) => location.pathname.startsWith(n.to))

  // Tela nova sempre abre no topo
  useEffect(() => {
    rolarParaTopo()
  }, [location.pathname])
  // Qualquer link fecha o "Mais", mesmo para a tela em que já está
  useEffect(() => setMaisAberto(false), [location.key])
  // Ao abrir o app: tela escolhida em Configurações (ou a última usada). Só na primeira vez.
  const navegar = useNavigate()
  useEffect(() => {
    if (location.pathname !== "/" || /lembrete=|aviso=/.test(location.search) || chegouPorAviso) return
    const escolha = lerCache<{ telaInicial?: string }>("configuracoes")?.telaInicial ?? "/"
    let destino = escolha
    if (escolha === "ultima") {
      try {
        destino = localStorage.getItem("mymoney:ultima-tela") ?? "/"
      } catch {
        destino = "/"
      }
    }
    if (destino && destino !== "/" && destino.startsWith("/")) navegar(destino, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Guarda a tela atual (para "abrir na última que usei")
  useEffect(() => {
    try {
      localStorage.setItem("mymoney:ultima-tela", location.pathname)
    } catch {
      /* sem armazenamento */
    }
  }, [location.pathname])

  // Saiu de Configurações e havia uma adição rápida em andamento: reabre com o que foi preenchido
  const caminhoAnterior = useRef(location.pathname)
  useEffect(() => {
    if (caminhoAnterior.current.startsWith("/configuracoes") && !location.pathname.startsWith("/configuracoes")) pedirReabrirRapida()
    caminhoAnterior.current = location.pathname
  }, [location.pathname])

  // Altura do teclado para os modais subirem junto
  useEffect(() => acompanharTeclado(), [])
  useEffect(() => manterCampoVisivel(), [])
  // Barras de ações: texto longo quebra e diminui dentro do botão (sem vazar)
  useEffect(() => ajustarTextoDosBotoes(), [])
  useEffect(() => ajustarCamposDeData(), [])
  // iPhone: tocar num campo que já tem o foco (sem teclado) abre o teclado
  useEffect(() => destravarTeclado(), [])
  // Enter num campo vai para o próximo campo do formulário
  useEffect(() => enterVaiParaOProximo(), [])
  // Sair do app com o teclado aberto e voltar: devolve o foco ao campo
  useEffect(() => manterTecladoAoVoltar(), [])
  // iPhone instalado: mede sozinho a faixa que o sistema deixa embaixo e estende a tela até a borda
  useEffect(() => compensarFaixaDoIphone(), [])
  // Ajuste fino manual (Configurações → Preferências), somado à medição automática
  const ajusteBarra = useConfiguracoes().data?.ajusteBarra ?? 0
  useEffect(() => {
    document.documentElement.style.setProperty("--ajuste-barra", `${ajusteBarra}px`)
  }, [ajusteBarra])
  // Horário das transações: só usa se a coluna já existir no banco
  // Depois de conferir, desenha de novo (a tela aberta direto no link já pode usar o que existe)
  const [, setColunasConferidas] = useState(false)
  useEffect(() => void verificarColunaHora().then(() => setColunasConferidas(true)), [])

  useEffect(() => {
    const id = setTimeout(preCarregarAbas, 600)
    return () => clearTimeout(id)
  }, [])

  return (
    // A tela inteira tem altura fixa; só a área de conteúdo rola. A barra de baixo faz parte
    // do layout (não fica "solta" por cima), então nunca sobe nem pula no iPhone.
    <div id="raiz-app" className="fixed inset-x-0 top-0 bottom-[calc(-1*var(--ajuste-barra,0px))] flex flex-col overflow-hidden bg-background text-foreground md:flex-row">
      {/* Barra lateral (desktop) */}
      <aside className="hidden h-full w-60 shrink-0 flex-col border-r bg-sidebar px-3 py-5 md:flex">
        <div className="mb-8 flex items-center gap-2 px-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <WalletIcon className="size-4" />
          </div>
          <span className="text-lg font-semibold tracking-tight">MyMoney</span>
        </div>
        <nav className="flex flex-col gap-1">
          {navegacao.map((n) => (
            <LinkLateral key={n.to} {...n} />
          ))}
          <div className="my-2 border-t" />
          {navegacaoMais.map((n) => (
            <LinkLateral key={n.to} {...n} />
          ))}
        </nav>
        <div className="mt-auto px-2 text-xs text-muted-foreground">
          <span className={cn("mr-2 inline-block size-2 rounded-full", supabaseConfigurado ? "bg-emerald-500" : "bg-amber-500")} />
          {supabaseConfigurado ? "Supabase conectado" : "Supabase não configurado"}
        </div>
      </aside>

      {/* Conteúdo */}
      <main
        id={ID_ROLAGEM}
        className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-6 md:px-8 md:pb-10"
      >
        {/* Entrada suave ao trocar de tela, em CSS (a biblioteca de animação pesava na abertura do app) */}
        <div key={location.pathname} className={cn("mx-auto w-full max-w-6xl min-w-0", location.key !== telaDeAbertura && "entrada-tela")}>
            {/* Trocar de tela limpa o erro (key) */}
            <ProtecaoErro key={location.pathname}>
              <Suspense fallback={<CarregandoTela />}>{pagina}</Suspense>
            </ProtecaoErro>
        </div>
      </main>

      {/* Barra inferior (celular): 4 abas + "Mais" */}
      {/* Encostada na borda de baixo: usa o espaço da barra do iPhone (home indicator) */}
      <nav className={cn("z-40 flex shrink-0 justify-around border-t bg-card pt-1.5 pb-[max(calc(env(safe-area-inset-bottom)-12px),6px)] md:hidden", navegacao.length > 4 ? "gap-0.5 px-1" : "gap-1 px-2")}>
        {navegacao.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            title={label}
            aria-label={label}
            onClick={aoTocarAba(to, location.pathname)}
            className={({ isActive }) => classeBotaoBarra(navegacao.length + 1, isActive, modoLegenda)}
          >
            <ConteudoBotaoBarra icon={icon} label={label} modo={modoLegenda} total={navegacao.length + 1} />
          </NavLink>
        ))}
        <button type="button" aria-label="Mais" onClick={() => setMaisAberto(true)} className={classeBotaoBarra(navegacao.length + 1, emMais, modoLegenda)}>
          <ConteudoBotaoBarra icon={EllipsisIcon} label="Mais" modo={modoLegenda} total={navegacao.length + 1} />
        </button>
      </nav>

      {/* Montados por cima de tudo: um erro aqui não derruba o app (era a tela preta) */}
      <ProtecaoErro discreto reiniciarCom={location.pathname}><AberturaRapida /></ProtecaoErro>
      <IndicadorCarregamento />
      <EmbacadoAoCarregar />
      <ProtecaoErro discreto reiniciarCom={location.pathname}><AvisoPendencias /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><OfertaSaldoReal /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><Perguntas /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><ConfirmarPrevisto /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><JaEstavaPrevisto /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><DecisoesBrick /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><AlbumGlobal /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><VendaGlobal /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><RetomarGlobal /></ProtecaoErro>
      {flashAberto && (
        <ProtecaoErro discreto reiniciarCom={location.pathname}>
          <Suspense fallback={null}>
            <PagarPeloFlashGlobal />
          </Suspense>
        </ProtecaoErro>
      )}
      <ProtecaoErro discreto reiniciarCom={location.pathname}><PainelLembrete /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><BotoesColar /></ProtecaoErro>
      <ProtecaoErro discreto reiniciarCom={location.pathname}><BarraCampos /></ProtecaoErro>

      <Sheet open={maisAberto} onOpenChange={setMaisAberto}>
        {/* A grade rola até a borda de baixo (o espaço da barrinha do iPhone fica dentro dela, sem faixa vazia) */}
        <SheetContent side="bottom" className="max-h-[85svh] gap-2 rounded-t-2xl pb-0">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-1">
              Mais <BotaoConfigArea area="navegacao" className="-my-1" />
            </SheetTitle>
            <SheetDescription className="sr-only">Outras áreas do app</SheetDescription>
          </SheetHeader>
          {/* Grade de botões quadrados (ícone em cima, nome embaixo) */}
          <nav className="grid min-h-0 grid-cols-3 gap-2 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:grid-cols-4">
            {navegacaoMais.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={(e) => {
                  setMaisAberto(false)
                  aoTocarAba(to, location.pathname)(e)
                }}
                className={({ isActive }) =>
                  cn(
                    "flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border bg-muted/60 p-2 text-center text-xs leading-tight font-medium text-muted-foreground transition-colors hover:bg-accent active:scale-[0.97]",
                    isActive && "border-primary/50 bg-accent text-foreground",
                  )
                }
              >
                <Icon className="size-6" />
                <span className="line-clamp-2 break-words">{label}</span>
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => {
                setMaisAberto(false)
                void pedirParaSair()
              }}
              className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border bg-muted/60 p-2 text-center text-xs leading-tight font-medium text-muted-foreground transition-colors hover:bg-accent active:scale-[0.97]"
            >
              <LogOutIcon className="size-6" />
              Sair
            </button>
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  )
}
