// O código do app inteiro (como texto), para ir no backup. Este arquivo só é carregado quando
// você gera um backup (import dinâmico): não pesa na abertura do app.
// Nunca inclui .env (as chaves ficam fora do backup).
const arquivos = {
  ...import.meta.glob(["/src/**/*.{ts,tsx,css}", "/src/data/*.json"], { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob(["/api/**/*.ts", "/supabase/**/*.sql", "/scripts/**/*.mjs", "/docs/**/*.json"], { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob(["/public/sw.js", "/public/manifest.webmanifest", "/public/icone.svg"], { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob(["/index.html", "/package.json", "/vite.config.ts", "/vercel.json", "/tsconfig*.json", "/components.json", "/README.md"], {
    eager: true,
    query: "?raw",
    import: "default",
  }),
} as Record<string, string>

/** Caminho (sem a barra inicial) → conteúdo */
export const CODIGO: Record<string, string> = Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k.replace(/^\//, ""), v]))
