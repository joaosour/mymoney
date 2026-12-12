// Linha que dá para deslizar para os lados (como no app do banco).
// - Deslize curto: a linha fica aberta mostrando os botões das ações daquele lado (até 4).
//   Tocar num botão faz a ação; tocar na linha (ou rolar a tela) fecha.
// - Deslize longo (se ligado): passando do ponto, o botão da 1ª ação toma o espaço todo, o ícone
//   cresce e o fundo acende: soltando ali, essa ação é feita. Com uma ação só no lado, o ponto
//   fica perto (~1/3 da linha): um deslize um pouco mais longo já faz a ação.
// Rolar para cima/baixo continua normal. Só uma linha fica aberta por vez.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

export type LadoDeslize = "esquerda" | "direita"
export type VisualAcaoDeslize = { id: string; icone: ReactNode; rotulo: string; classe: string }

/** Largura de reserva de cada botão, até medir (cada botão tem a largura do conteúdo + 2px de cada lado) */
const BOTAO = 56
/** Classes do botão: largura do conteúdo, 2px de cada lado, texto numa linha só */
const CLASSE_BOTAO = "flex min-w-10 flex-col items-center justify-center gap-1 overflow-hidden px-0.5 whitespace-nowrap text-white"
/** Quanto precisa deslizar para a linha abrir (em vez de voltar) */
const ABRIR = 44

// Só uma linha aberta por vez
let fecharAberta: (() => void) | null = null

export function Deslizavel({
  children,
  esquerda,
  direita,
  onAcao,
  longo = true,
  className,
}: {
  children: ReactNode
  /** Ao deslizar para a esquerda (←): botões à direita; o 1º fica na ponta */
  esquerda?: VisualAcaoDeslize[] | null
  /** Ao deslizar para a direita (→): botões à esquerda; o 1º fica na ponta */
  direita?: VisualAcaoDeslize[] | null
  /** Ação escolhida: lado e posição na lista daquele lado */
  onAcao: (lado: LadoDeslize, indice: number) => void
  /** Deslize longo faz a 1ª ação do lado */
  longo?: boolean
  className?: string
}) {
  const [dx, setDx] = useState(0)
  const [solto, setSolto] = useState(true)
  const [armado, setArmado] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const inicio = useRef<{ x: number; y: number; base: number; eixo: "x" | "y" | null } | null>(null)
  const ignorarClique = useRef(false)
  const dxRef = useRef(0)
  dxRef.current = dx

  const nEsq = esquerda?.length ?? 0
  const nDir = direita?.length ?? 0
  const largura = () => caixa.current?.clientWidth ?? 360

  // Mede a largura natural dos botões (cópia invisível) para abrir só o necessário
  const medidor = useRef<HTMLDivElement>(null)
  const [medidas, setMedidas] = useState<Record<LadoDeslize, number[]>>({ esquerda: [], direita: [] })
  const chave = [...(esquerda ?? []), null, ...(direita ?? [])].map((a) => (a ? a.id + a.rotulo : "|")).join(",")
  useLayoutEffect(() => {
    const filhos = [...(medidor.current?.children ?? [])].map((el) => Math.ceil((el as HTMLElement).getBoundingClientRect().width))
    setMedidas({ esquerda: filhos.slice(0, nEsq), direita: filhos.slice(nEsq, nEsq + nDir) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])
  const revelarLado = (lado: LadoDeslize) => {
    const n = lado === "esquerda" ? nEsq : nDir
    const m = medidas[lado]
    return m.length === n && n ? m.reduce((a, b) => a + b, 0) : n * BOTAO
  }
  const revelar = (_n: number, lado: LadoDeslize) => revelarLado(lado)
  // Ponto do deslize longo: depois dos botões, mas sempre alcançável (até ~82% da linha).
  // Com uma ação só no lado (ex.: Classificar), basta um deslize um pouco maior que o botão (~1/3 da linha)
  const limiteLongo = (n: number, lado: LadoDeslize) => {
    const w = largura()
    const r = revelar(n, lado)
    if (n === 1) return Math.max(r + 24, Math.min(w * 0.32, w * 0.82))
    return Math.max(r + 16, Math.min(Math.max(r + 48, w * 0.6), w * 0.82))
  }

  const fechar = () => {
    setSolto(true)
    setArmado(false)
    setDx(0)
    if (fecharAberta === fechar) fecharAberta = null
  }

  // Aberta: rolar a tela fecha
  useEffect(() => {
    if (!dx || !solto) return
    const area = document.getElementById("rolagem")
    const aoRolar = () => fechar()
    area?.addEventListener("scroll", aoRolar, { passive: true, once: true })
    return () => area?.removeEventListener("scroll", aoRolar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dx, solto])

  const executar = (lado: LadoDeslize, indice: number) => {
    fechar()
    onAcao(lado, indice)
  }

  const botoes = (lado: LadoDeslize, lista: VisualAcaoDeslize[], visivel: number) => {
    return (
      <div
        className={cn("absolute inset-y-0 flex overflow-hidden", lado === "esquerda" ? "right-0 flex-row-reverse" : "left-0 flex-row")}
        style={{ width: visivel }}
        aria-hidden={visivel === 0}
      >
        {lista.map((a, i) => {
          const principal = i === 0
          return (
            <button
              key={a.id}
              type="button"
              tabIndex={visivel ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation()
                executar(lado, i)
              }}
              className={cn(
                CLASSE_BOTAO,
                "shrink transition-[flex-grow,filter] duration-150",
                a.classe,
                armado ? (principal ? "grow-[100] basis-auto brightness-125" : "grow-0 basis-0 px-0") : "grow basis-auto",
                // Armado: o conteúdo vai para perto da linha (como no iPhone)
                armado && principal && (lado === "esquerda" ? "items-start pl-5" : "items-end pr-5"),
              )}
              style={{ minWidth: armado && !principal ? 0 : visivel < revelarLado(lado) ? 0 : undefined }}
            >
              <span className={cn("transition-transform duration-150", armado && principal && "scale-[1.35]")}>{a.icone}</span>
              <span className="text-[10px] leading-none font-medium">{a.rotulo}</span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    // isolate + contain:paint: no iPhone, garante que nada do deslize passe da largura da linha
    <div ref={caixa} className={cn("relative isolate w-full max-w-full overflow-hidden [contain:paint]", className)} style={{ touchAction: "pan-y" }}>
      {/* Cópia invisível só para medir a largura de cada botão */}
      <div ref={medidor} aria-hidden className="pointer-events-none invisible absolute top-0 left-0 flex">
        {[...(esquerda ?? []), ...(direita ?? [])].map((a, i) => (
          <span key={i} className={CLASSE_BOTAO}>
            <span>{a.icone}</span>
            <span className="text-[10px] leading-none font-medium">{a.rotulo}</span>
          </span>
        ))}
      </div>
      {dx < 0 && nEsq > 0 && botoes("esquerda", esquerda!, -dx)}
      {dx > 0 && nDir > 0 && botoes("direita", direita!, dx)}
      <div
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: "pan-y" }}
        className={cn("relative w-full bg-card will-change-transform", solto && "transition-transform duration-200")}
        onTouchStart={(e) => {
          // Outra linha aberta: fecha ela
          if (fecharAberta && fecharAberta !== fechar) fecharAberta()
          inicio.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, base: dxRef.current, eixo: null }
          setSolto(false)
        }}
        onTouchMove={(e) => {
          const i = inicio.current
          if (!i) return
          const mx = e.touches[0].clientX - i.x
          const my = e.touches[0].clientY - i.y
          if (!i.eixo) {
            if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) i.eixo = "x"
            else if (Math.abs(my) > 8) i.eixo = "y"
          }
          if (i.eixo !== "x") return
          let novo = i.base + mx
          if (novo < 0 && !nEsq) novo = 0
          if (novo > 0 && !nDir) novo = 0
          const n = novo < 0 ? nEsq : nDir
          const ladoAtual: LadoDeslize = novo < 0 ? "esquerda" : "direita"
          // Sem deslize longo: para um pouco depois dos botões
          const max = longo ? largura() : revelar(n, ladoAtual) + 24
          novo = Math.max(-max, Math.min(max, novo))
          const passou = longo && n > 0 && Math.abs(novo) >= limiteLongo(n, ladoAtual)
          if (passou !== armado) {
            if (passou) navigator.vibrate?.(10)
            setArmado(passou)
          }
          setDx(novo)
        }}
        onTouchEnd={() => {
          const i = inicio.current
          inicio.current = null
          setSolto(true)
          if (i?.eixo !== "x") {
            // Toque simples numa linha aberta: só fecha
            if (dxRef.current !== 0 && i) {
              ignorarClique.current = true
              fechar()
            }
            return
          }
          ignorarClique.current = true
          const d = dxRef.current
          const lado: LadoDeslize = d < 0 ? "esquerda" : "direita"
          const n = d < 0 ? nEsq : nDir
          if (armado && n > 0) {
            setArmado(false)
            setDx(0)
            onAcao(lado, 0)
            return
          }
          if (n > 0 && Math.abs(d) >= ABRIR) {
            setDx(d < 0 ? -revelar(n, lado) : revelar(n, lado))
            fecharAberta = fechar
          } else fechar()
        }}
        onClickCapture={(e) => {
          // O toque que terminou um deslize (ou fechou a linha) não abre o registro
          if (ignorarClique.current) {
            ignorarClique.current = false
            e.stopPropagation()
            e.preventDefault()
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
