import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { aplicarModoTelaIos, aplicarPosicaoAcoes } from './lib/rolagem'
import { registrarServiceWorker } from './lib/notificacoes'

// iPhone instalado: correção escolhida para a faixa embaixo da barra (Configurações)
aplicarModoTelaIos()
// Formulários: barra Cancelar/Salvar flutuante ou no fim (Configurações → Preferências)
aplicarPosicaoAcoes()
// Notificações no celular (o service worker só cuida delas)
registrarServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
