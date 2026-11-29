import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter, Route, Routes } from "react-router"

import { AppLayout } from "@/components/layout/AppLayout"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { FaturasPage } from "@/pages/faturas/FaturasPage"
import { InicioPage } from "@/pages/InicioPage"
import {
  AssistentePage,
  LancamentosPage,
  ProjecaoPage,
} from "@/pages/OutrasPages"

// Os dados ficam em cache por 5 min: trocar de aba não refaz a busca.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false } },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<InicioPage />} />
              <Route path="lancamentos" element={<LancamentosPage />} />
              <Route path="faturas" element={<FaturasPage />} />
              <Route path="projecao" element={<ProjecaoPage />} />
              <Route path="assistente" element={<AssistentePage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  )
}
