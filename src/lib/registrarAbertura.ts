// A cada abertura, grava em app_aberturas quanto o app levou para abrir e onde o tempo foi gasto
// (migração 20261218000100). Não mostra nada na tela nem atrapalha: grava depois que tudo terminou,
// e se falhar (sem internet, por exemplo) só perde aquela medida.
import type { QueryClient } from "@tanstack/react-query"

import { aparelhoDe, etapasDe, motivoDe, nomeDaBusca, telaDe, type Busca } from "@/lib/diagnosticoAbertura"
import { supabase } from "@/lib/supabase"

/** Depois disto, desiste de esperar os dados */
const LIMITE = 30_000
/** Sem nenhuma busca por este tempo = terminou (uma busca pode puxar outra) */
const SOSSEGO = 600

const r = Math.round

/**
 * Chamar logo antes de mandar desenhar o app. `codigo`: quando o main começou a rodar;
 * `comCache`: havia dados guardados no aparelho. Os tempos contam desde o início da página.
 */
export function registrarAbertura(qc: QueryClient, { codigo, comCache }: { codigo: number; comCache: () => boolean }) {
  const desenho = performance.now()
  const caminho = location.pathname
  let segundoPlano = document.hidden
  // Com a tela escondida o navegador não desenha: sem medida confiável, não grava
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const tela = performance.now()
      const cacheNaTela = comCache()
      let ultima: number | null = null
      let espera: ReturnType<typeof setTimeout> | undefined
      let feito = false

      const terminar = (completo: boolean) => {
        if (feito) return
        feito = true
        clearTimeout(espera)
        clearTimeout(limite)
        parar()
        document.removeEventListener("visibilitychange", aoEsconder)
        void gravar(completo, completo ? (ultima ?? tela) : null)
      }
      const conferir = () => {
        clearTimeout(espera)
        if (qc.isFetching() > 0) return
        espera = setTimeout(() => terminar(true), SOSSEGO)
      }
      const aoEsconder = () => {
        if (!document.hidden) return
        segundoPlano = true
        terminar(false)
      }
      const parar = qc.getQueryCache().subscribe((e) => {
        if (e.type !== "updated" || (e.action.type !== "success" && e.action.type !== "error" && e.action.type !== "fetch")) return
        if (e.action.type !== "fetch") ultima = performance.now()
        conferir()
      })
      const limite = setTimeout(() => terminar(false), LIMITE)
      document.addEventListener("visibilitychange", aoEsconder)
      conferir()

      async function gravar(completo: boolean, dados: number | null) {
        try {
          const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
          const recursos = performance.getEntriesByType("resource") as PerformanceResourceTiming[]
          const arquivos = recursos.filter((x) => /\/assets\/.*\.(js|css)/.test(x.name))
          const buscas: Busca[] = recursos.flatMap((x) => {
            const nome = nomeDaBusca(x.name)
            return nome ? [{ nome, inicio: r(x.startTime), ms: r(x.duration) }] : []
          })
          const etapas = etapasDe({ html: nav?.responseEnd ?? 0, codigo, desenho, tela, dados })
          const rede = (navigator as Navigator & { connection?: { effectiveType?: string; rtt?: number } }).connection
          const linha = {
            versao: __VERSAO__,
            tela: telaDe(caminho),
            aparelho: aparelhoDe(navigator.userAgent),
            instalado: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
            tela_ms: r(tela),
            dados_ms: dados === null ? null : r(dados),
            completo,
            // Saiu antes do fim: a abertura até a tela ainda vale
            motivo: completo || !segundoPlano ? motivoDe(etapas, buscas, segundoPlano) : `${motivoDe(etapas, [], false)}; saiu antes de terminar`,
            detalhe: {
              etapas,
              tipo: nav?.type ?? null,
              com_dados_guardados: cacheNaTela,
              servidor_ms: nav ? r(nav.responseStart - nav.requestStart) : null,
              arquivos: arquivos.length,
              arquivos_baixados: arquivos.filter((x) => x.transferSize > 0).length,
              kb_baixados: r(arquivos.reduce((a, x) => a + x.transferSize, 0) / 1024),
              buscas: buscas.length,
              lentas: [...buscas].sort((a, b) => b.ms - a.ms).slice(0, 8),
              rede: rede?.effectiveType ?? null,
              rtt: rede?.rtt ?? null,
            },
          }
          // No computador de desenvolvimento só mostra no console: não mistura com as aberturas de verdade
          if (import.meta.env.DEV || location.hostname === "localhost") console.info("[abertura]", JSON.stringify(linha))
          else await supabase?.from("app_aberturas").insert(linha)
        } catch {
          /* diagnóstico nunca atrapalha o app */
        }
      }
    }),
  )
}
