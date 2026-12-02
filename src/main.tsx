import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { aplicarModoTelaIos } from './lib/rolagem'

// iPhone instalado: correção escolhida para a faixa embaixo da barra (Configurações)
aplicarModoTelaIos()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
