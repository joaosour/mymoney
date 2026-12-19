import { lazy, useEffect, useSyncExternalStore } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { queryClient } from "@/lib/queryClient"
import { BrowserRouter, Navigate, Route, Routes } from "react-router"

import { AppLayout } from "@/components/layout/AppLayout"
import { ModoProvider } from "@/lib/modo"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { InicioPage } from "@/pages/InicioPage"
import { EntrarPage } from "@/pages/EntrarPage"
import { logado, ouvirLogin } from "@/lib/login"

// Cada aba é baixada só quando aberta (a Projeção traz a biblioteca de gráficos).
// Depois do primeiro carregamento, a troca de aba é instantânea.
const LancamentosPage = lazy(() =>
  import("@/pages/lancamentos/LancamentosPage").then((m) => ({ default: m.LancamentosPage })),
)
const FaturasPage = lazy(() => import("@/pages/faturas/FaturasPage").then((m) => ({ default: m.FaturasPage })))
const ProjecaoPage = lazy(() => import("@/pages/projecao/ProjecaoPage").then((m) => ({ default: m.ProjecaoPage })))
const ExtratoPage = lazy(() => import("@/pages/extrato/ExtratoPage").then((m) => ({ default: m.ExtratoPage })))
const RecorrenciasPage = lazy(() =>
  import("@/pages/recorrencias/RecorrenciasPage").then((m) => ({ default: m.RecorrenciasPage })),
)
const ConfiguracoesPage = lazy(() =>
  import("@/pages/configuracoes/ConfiguracoesPage").then((m) => ({ default: m.ConfiguracoesPage })),
)
const BrickPage = lazy(() => import("@/pages/brick/BrickPage").then((m) => ({ default: m.BrickPage })))
const ClassificarPage = lazy(() =>
  import("@/pages/classificar/ClassificarPage").then((m) => ({ default: m.ClassificarPage })),
)
const CalendarioPage = lazy(() =>
  import("@/pages/calendario/CalendarioPage").then((m) => ({ default: m.CalendarioPage })),
)
const FuncionalidadesPage = lazy(() => import("@/pages/sobre/SobrePages").then((m) => ({ default: m.FuncionalidadesPage })))
const NovidadesPage = lazy(() => import("@/pages/sobre/SobrePages").then((m) => ({ default: m.NovidadesPage })))
const AtividadePage = lazy(() => import("@/pages/atividade/AtividadePage").then((m) => ({ default: m.AtividadePage })))
const ConferenciaPage = lazy(() => import("@/pages/conferencia/ConferenciaPage").then((m) => ({ default: m.ConferenciaPage })))
const PendenciasPage = lazy(() => import("@/pages/pendencias/PendenciasPage").then((m) => ({ default: m.PendenciasPage })))
const NotificacoesPage = lazy(() => import("@/pages/notificacoes/NotificacoesPage").then((m) => ({ default: m.NotificacoesPage })))
const AcertoPage = lazy(() => import("@/pages/acerto/AcertoPage").then((m) => ({ default: m.AcertoPage })))
const ReservaPage = lazy(() => import("@/pages/carteiras/ReservaPage").then((m) => ({ default: m.ReservaPage })))
const OrcamentoPage = lazy(() => import("@/pages/orcamento/OrcamentoPage").then((m) => ({ default: m.OrcamentoPage })))
const FlashPage = lazy(() => import("@/pages/carteiras/FlashPage").then((m) => ({ default: m.FlashPage })))
const AssistentePage = lazy(() => import("@/pages/OutrasPages").then((m) => ({ default: m.AssistentePage })))

// Os dados ficam em cache por 5 min: trocar de aba não refaz a busca.

// As telas da barra de baixo, na ordem em que são adiantadas depois que o app abre
const ADIANTAR = [
  () => import("@/pages/lancamentos/LancamentosPage"),
  () => import("@/pages/extrato/ExtratoPage"),
  () => import("@/pages/brick/BrickPage"),
  () => import("@/pages/faturas/FaturasPage"),
]

/** Porta de entrada: sem login, nenhuma rota do app chega a existir */
export default function App() {
  return useSyncExternalStore(ouvirLogin, logado) ? <AppLogado /> : <EntrarPage />
}

function AppLogado() {
  // Com o app já aberto e parado, baixa as telas mais usadas uma a uma: o primeiro toque em cada
  // aba abre na hora (e elas ficam guardadas no aparelho para a próxima abertura)
  useEffect(() => {
    let cancelado = false
    const espera = setTimeout(async () => {
      for (const baixar of ADIANTAR) {
        if (cancelado) return
        await baixar().catch(() => undefined)
        await new Promise((ok) => setTimeout(ok, 400))
      }
    }, 2500)
    return () => {
      cancelado = true
      clearTimeout(espera)
    }
  }, [])
  return (
    <QueryClientProvider client={queryClient}>
      <ModoProvider>
      <TooltipProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<InicioPage />} />
              <Route path="lancamentos" element={<LancamentosPage />} />
              <Route path="extrato" element={<ExtratoPage />} />
              <Route path="faturas" element={<FaturasPage />} />
              <Route path="projecao" element={<ProjecaoPage />} />
              {/* A Cobertura do saldo virou a aba "Pessoal × Empresa" da Projeção */}
              <Route path="cobertura" element={<Navigate to="/projecao?aba=pessoal-empresa" replace />} />
              <Route path="recorrencias" element={<RecorrenciasPage />} />
              <Route path="configuracoes" element={<ConfiguracoesPage />} />
              {/* A antiga aba Empresa virou parte do Brick (estoque único) */}
              <Route path="empresa" element={<Navigate to="/brick?aba=investimentos" replace />} />
              <Route path="brick" element={<BrickPage />} />
              <Route path="classificar" element={<ClassificarPage />} />
              <Route path="calendario" element={<CalendarioPage />} />
              <Route path="funcionalidades" element={<FuncionalidadesPage />} />
              <Route path="novidades" element={<NovidadesPage />} />
              <Route path="atividade" element={<AtividadePage />} />
              <Route path="pendencias" element={<PendenciasPage />} />
              <Route path="conferencia" element={<ConferenciaPage />} />
              <Route path="acerto" element={<AcertoPage />} />
              <Route path="reserva" element={<ReservaPage />} />
              <Route path="flash" element={<FlashPage />} />
              <Route path="orcamento" element={<OrcamentoPage />} />
              <Route path="notificacoes" element={<NotificacoesPage />} />
              <Route path="assistente" element={<AssistentePage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <Toaster />
      </TooltipProvider>
      </ModoProvider>
    </QueryClientProvider>
  )
}
