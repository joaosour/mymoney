import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/**
 * Assinatura do formato dos dados guardados no aparelho: muda quando muda algum arquivo que faz
 * consulta (ou os tipos). Assim uma publicação só de telas não joga fora os dados guardados.
 */
function assinaturaDosDados() {
  const src = path.resolve(import.meta.dirname, './src')
  const soma = createHash('sha256')
  for (const nome of (readdirSync(src, { recursive: true }) as string[]).map((n) => n.replaceAll('\\', '/')).sort()) {
    if (!/\.tsx?$/.test(nome) || nome.includes('__testes__')) continue
    const texto = readFileSync(path.join(src, nome), 'utf8').replaceAll('\r\n', '\n')
    if (nome === 'lib/tipos.ts' || nome.startsWith('lib/api') || texto.includes('queryFn')) soma.update(nome).update(texto)
  }
  return soma.digest('hex').slice(0, 16)
}

/** Maiores que isto (mapa, leitor de código, PDF) só são baixados quando usados */
const LIMITE_GUARDAR = 400_000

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
      {
        // Lista do que o service worker guarda no aparelho para abrir sem esperar a rede
        name: 'lista-de-arquivos',
        generateBundle(_, pacote) {
          const todos = Object.values(pacote)
          const versao = todos.filter((f) => f.type === 'chunk' && f.isEntry).map((f) => f.fileName.match(/^assets\/index-([\w-]+)\.js$/)).find(Boolean)?.[1]
          const arquivos = todos
            .filter((f) => /^assets\/.*\.(js|css|woff2)$/.test(f.fileName))
            .filter((f) => Buffer.byteLength(f.type === 'chunk' ? f.code : f.source) <= LIMITE_GUARDAR)
            .map((f) => `/${f.fileName}`)
          this.emitFile({ type: 'asset', fileName: 'arquivos.json', source: JSON.stringify({ versao, arquivos }) })
        },
      },
    ],
    define: {
      // Muda a cada publicação
      __VERSAO__: JSON.stringify(Date.now().toString(36)),
      // O cache de dados no aparelho vale enquanto o formato deles for o mesmo
      __FORMATO_DADOS__: JSON.stringify(assinaturaDosDados()),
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
