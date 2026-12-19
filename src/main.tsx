import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { aplicarModoTelaIos, aplicarPosicaoAcoes } from './lib/rolagem'
import { registrarServiceWorker } from './lib/notificacoes'
import { vigiarVersaoNova } from './lib/versaoNova'
import { centralizarTrilhos } from './lib/trilho'
import { queryClient } from './lib/queryClient'
import { guardarConsultas, restaurarConsultas } from './lib/cacheConsultas'
import { registrarAbertura } from './lib/registrarAbertura'
import { formularioDaAbertura } from './components/AberturaRapida'
import { restaurarRota, vigiarSessao } from './lib/sessaoApp'
import { logado, tokenValido } from './lib/login'

// Diagnóstico de abertura: daqui para trás foi rede e arquivos; daqui para frente, o app
const inicioDoCodigo = performance.now()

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

// Token vencido desde a última vez: renova já, enquanto o app ainda está sendo montado
const comLogin = logado()
if (comLogin) void tokenValido().catch(() => undefined)

// O app foi fechado pelo sistema numa tela: volta para ela (e o formulário aberto, se havia)
restaurarRota()
vigiarSessao()

// Abre já com os dados da última vez (guardados no aparelho); a versão nova chega por trás.
// Espera no máximo 300 ms por eles: se demorar, abre do jeito normal e eles entram depois.
const restaurando = comLogin ? restaurarConsultas(queryClient) : Promise.resolve(false)
let comDadosGuardados = false
void restaurando.then((ok) => (comDadosGuardados = ok))
guardarConsultas(queryClient)
void Promise.race([Promise.all([restaurando, comLogin ? formularioDaAbertura() : null]), new Promise((ok) => setTimeout(ok, 300))]).then(() => {
  // Entrada suave: tudo surge junto (ver html[data-abrindo] no index.css)
  document.documentElement.dataset.abrindo = ''
  setTimeout(() => delete document.documentElement.dataset.abrindo, 2000)
  if (comLogin) registrarAbertura(queryClient, { codigo: inicioDoCodigo, comCache: () => comDadosGuardados })
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
