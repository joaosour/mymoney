import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { aplicarModoTelaIos, aplicarPosicaoAcoes } from './lib/rolagem'
import { registrarServiceWorker } from './lib/notificacoes'
import { vigiarVersaoNova } from './lib/versaoNova'
import { centralizarTrilhos } from './lib/trilho'

// iPhone instalado: correção escolhida para a faixa embaixo da barra (Configurações)
aplicarModoTelaIos()
// Formulários: barra Cancelar/Salvar flutuante ou no fim (Configurações → Preferências)
aplicarPosicaoAcoes()
// Notificações no celular (o service worker só cuida delas)
registrarServiceWorker()
// Versão nova saiu com o app aberto: recarrega em vez de quebrar ao abrir uma parte nova
vigiarVersaoNova()
// Filtros que deslizam para o lado: o item tocado vem para o centro
centralizarTrilhos()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
