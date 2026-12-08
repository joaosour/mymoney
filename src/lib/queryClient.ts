import { QueryClient } from "@tanstack/react-query"

/** Cliente de cache das consultas (compartilhado: o "desfazer" usa para recarregar as telas). */
export const queryClient = new QueryClient({
  // gcTime longo: o que foi visto na sessão continua guardado para a próxima abertura (cacheConsultas)
  defaultOptions: { queries: { staleTime: 5 * 60 * 1000, gcTime: 60 * 60 * 1000, refetchOnWindowFocus: false } },
})
