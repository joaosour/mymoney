// Aviso rápido, a cada abertura, de quanto tempo o app levou para abrir: até a tela aparecer
// e, se ainda havia busca em andamento, até os dados do servidor chegarem.
import type { QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

const segundos = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`
const ID = "tempo-abertura"

/** Chamar logo depois de mandar desenhar o app. O tempo conta desde o início do carregamento da página. */
export function avisarTempoDeAbertura(qc: QueryClient) {
  // Dois quadros: o primeiro desenha a tela, o segundo confirma que ela já está à vista
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const tela = performance.now()
      const texto = `Abriu em ${segundos(tela)}`
      if (qc.isFetching() === 0) {
        toast(texto, { id: ID, duration: 1800 })
        return
      }
      toast(texto, { id: ID, description: "Atualizando os dados…", duration: 8000 })
      // Quando a última busca termina, completa o aviso e deixa ele sumir
      const parar = qc.getQueryCache().subscribe(() => {
        if (qc.isFetching() > 0) return
        parar()
        clearTimeout(limite)
        toast(texto, { id: ID, description: `Dados atualizados em ${segundos(performance.now())}`, duration: 1800 })
      })
      const limite = setTimeout(parar, 8000)
    }),
  )
}
