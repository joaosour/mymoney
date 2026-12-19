// Barra acima do teclado nos formulários: voltar, ir para o próximo campo e fechar o teclado.
// O teclado de números do celular não tem a tecla "seguinte"; sem isto era preciso fechar o teclado
// e tocar no campo de baixo. Fica dentro da barra Cancelar/Salvar (que já flutua acima do teclado)
// ou, se ela estiver escondida ou no fim do formulário, presa na base da folha.
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { botaoDeConcluir, campoVizinho, ehDigitavel, EVENTO_ETAPA, formComFluxo, grupoAtual, irParaCampo, tecladoAberto } from "@/lib/rolagem"
import { cn } from "@/lib/utils"

type Estado = { el: HTMLElement; host: HTMLElement; solta: boolean; anterior: HTMLElement | null; proximo: HTMLElement | null; fluxo: boolean; concluir: HTMLButtonElement | null }

/** Nome do campo para o botão: o rótulo dele, ou o que houver */
function nomeDoCampo(el: HTMLElement) {
  const rotulo =
    el.dataset.nome ||
    (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) ||
    el.getAttribute("aria-label") ||
    el.closest("label")?.textContent ||
    el.getAttribute("placeholder") ||
    ""
  // "Hora (opcional)" → "Hora"; "+ etiqueta" → "Etiqueta"
  const limpo = rotulo.replace(/\(.*?\)/g, "").replace(/^\W+/, "").replace(/\s+/g, " ").trim()
  return limpo && limpo.length <= 28 ? limpo.charAt(0).toLocaleUpperCase("pt-BR") + limpo.slice(1) : null
}

function medir(): Estado | null {
  const foco = document.activeElement as HTMLElement | null
  // Digitando, ou na etapa de opções de um formulário com fluxo (sem teclado)
  const el = foco && ehDigitavel(foco) && tecladoAberto() ? foco : grupoAtual()
  if (!el) return null
  const folha = el.closest<HTMLElement>("[data-slot=dialog-content]")
  // A adição rápida tem os próprios botões
  if (!folha || folha.hasAttribute("data-folha-baixa")) return null
  const anterior = campoVizinho(el, -1)
  const proximo = campoVizinho(el, 1)
  const fluxo = !!formComFluxo(el)
  if (!anterior && !proximo && !fluxo) return null
  const rodape = [...folha.querySelectorAll<HTMLElement>('[data-slot="dialog-footer"], footer[data-acoes]')].find(
    (r) => r.closest("[data-slot=dialog-content]") === folha && r.getBoundingClientRect().height > 0 && (folha.hasAttribute("data-tela-cheia") || getComputedStyle(r).position === "sticky" || r.parentElement === folha),
  )
  const serve = rodape && !document.documentElement.classList.contains("acoes-no-fim")
  return { el, host: serve ? rodape : folha, solta: !serve, anterior, proximo, fluxo, concluir: botaoDeConcluir(el) }
}
const igual = (a: Estado | null, b: Estado | null) =>
  a === b || (!!a && !!b && a.el === b.el && a.host === b.host && a.solta === b.solta && a.anterior === b.anterior && a.proximo === b.proximo && a.concluir === b.concluir && a.fluxo === b.fluxo)

export function BarraCampos() {
  const [estado, setEstado] = useState<Estado | null>(null)
  useEffect(() => {
    let quadro = 0
    const conferir = () => {
      quadro = 0
      const novo = medir()
      setEstado((e) => (igual(e, novo) ? e : novo))
    }
    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(conferir)
    }
    const vv = window.visualViewport
    document.addEventListener("focusin", agendar)
    document.addEventListener("focusout", agendar)
    // Opções que abrem/fecham campos (parcelas, empréstimo...)
    document.addEventListener("click", agendar)
    document.addEventListener("input", agendar)
    document.addEventListener(EVENTO_ETAPA, agendar)
    vv?.addEventListener("resize", agendar)
    return () => {
      cancelAnimationFrame(quadro)
      document.removeEventListener("focusin", agendar)
      document.removeEventListener("focusout", agendar)
      document.removeEventListener("click", agendar)
      document.removeEventListener("input", agendar)
      document.removeEventListener(EVENTO_ETAPA, agendar)
      vv?.removeEventListener("resize", agendar)
    }
  }, [])

  if (!estado?.host.isConnected) return null
  const { el, host, solta, anterior, proximo, fluxo, concluir } = estado
  const nome = proximo && nomeDoCampo(proximo)
  return createPortal(
    <div
      data-barra-campos=""
      // Com fluxo, a barra já tem como revisar: Cancelar/Revisar somem e sobra espaço para o campo
      data-com-fluxo={fluxo || undefined}
      // Tocar aqui não tira o foco: o teclado continua aberto de um campo para o outro
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      className={cn(
        "flex min-w-0 items-center gap-2",
        solta ? "sticky bottom-[calc(-1*(var(--seguro-baixo)+1rem))] z-10 -mx-4 mt-auto -mb-[calc(var(--seguro-baixo)+1rem)] border-t bg-popover px-4 py-2" : "order-first -mt-1 mb-1 basis-full",
      )}
    >
      <button type="button" aria-label="Campo anterior" disabled={!anterior} onClick={() => anterior && irParaCampo(anterior)} className="flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border active:bg-muted disabled:opacity-35 [&_svg]:size-5">
        <ChevronLeftIcon />
      </button>
      <button
        type="button"
        onClick={() => (proximo ? irParaCampo(proximo) : concluir ? (el.blur(), concluir.click()) : el.blur())}
        className="flex h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 text-sm font-medium text-sky-100 active:bg-sky-500/30 [&_svg]:size-4 [&_svg]:shrink-0"
      >
        <span className="truncate">{proximo ? (nome ? `Próximo: ${nome}` : "Próximo campo") : (concluir?.dataset.concluir ?? "Fechar teclado")}</span>
        {proximo && <ChevronRightIcon />}
      </button>
      {proximo && concluir && (
        <button
          type="button"
          onClick={() => {
            el.blur()
            concluir.click()
          }}
          className="h-10 shrink-0 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground active:opacity-80"
        >
          {concluir.dataset.concluir}
        </button>
      )}
      {proximo && !concluir && (
        <button type="button" aria-label="Fechar o teclado" onClick={() => el.blur()} className="flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border text-muted-foreground active:bg-muted [&_svg]:size-5">
          <ChevronDownIcon />
        </button>
      )}
    </div>,
    host,
  )
}
