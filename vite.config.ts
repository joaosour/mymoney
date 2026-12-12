import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const banco = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL?.replace(/\/$/, '')
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        // Abre a conexão com o banco enquanto o app ainda carrega: a primeira busca sai mais cedo
        name: 'conexao-antecipada',
        transformIndexHtml: () => (banco ? [{ tag: 'link', attrs: { rel: 'preconnect', href: banco, crossorigin: '' }, injectTo: 'head' }] : []),
      },
    ],
    define: {
      // Muda a cada publicação: o cache de dados no aparelho vale só para a versão que o gravou
      __VERSAO__: JSON.stringify(Date.now().toString(36)),
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          // Bibliotecas num arquivo à parte: elas quase nunca mudam, então depois de uma
          // publicação o celular baixa de novo só o código do app
          codeSplitting: {
            groups: [{ name: 'base', test: /node_modules[\\/](react|react-dom|react-router|scheduler|@tanstack)[\\/]/ }],
          },
        },
      },
    },
  }
})
