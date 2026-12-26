// Backup completo do MyMoney num .zip: os dados de todas as tabelas (JSON e um dados.sql que
// restaura tudo), a estrutura do banco (migrações), o código do app e um guia de como recriar.
// Só LÊ o banco: nada é gravado nem apagado.
import { FUNCIONALIDADES } from "@/data/funcionalidades"
import { supabase } from "@/lib/supabase"

import { sqlDosDados } from "./sql"
import { criarZip, type ArquivoZip } from "./zip"

/**
 * Tabelas do app (as que o código usa). Fica de fora: push_inscricoes (inscrições dos aparelhos,
 * não valem em outro servidor), app_aberturas (medidas de
 * velocidade), tabelas antigas que o app não usa (lookup_*, phones, pedido_transacoes) e as views (vw_*), que as migrações recriam.
 */
export const TABELAS = [
  "configuracoes",
  "bancos",
  "categorias",
  "contas",
  "cartoes",
  "faturas",
  "parcelamentos",
  "importacoes",
  "transacoes",
  "emprestimos",
  "lembretes",
  "avisos_banco",
  "produtos",
  "iphone_fotos",
  "pedidos",
  "pedido_itens",
  "estoque_adicionais",
  "venda_adicionais",
  "metas",
  "brick_pagamentos",
  "brick_carteira",
  "brick_prejuizos",
  "brick_custos_adicionais",
  "brick_devolucoes_cliente",
  "brick_interessados",
  "brick_interessado_fotos",
  "brick_modelos",
  "brick_decrementadores",
  "brick_simulacoes",
  "aparelhos",
  "historico_alteracoes",
] as const

export type Progresso = { etapa: string; feito: number; total: number }
export type ResultadoBackup = { blob: Blob; nome: string; resumo: { tabela: string; linhas: number; erro?: string }[]; bytes: number }

/** Lê uma tabela inteira, de 1000 em 1000 */
async function lerTabela(nome: string): Promise<unknown[]> {
  if (!supabase) throw new Error("Supabase não configurado")
  const linhas: unknown[] = []
  for (let de = 0; ; de += 1000) {
    const r = await supabase.from(nome).select("*").range(de, de + 999)
    if (r.error) throw new Error(r.error.message)
    linhas.push(...(r.data ?? []))
    if ((r.data ?? []).length < 1000) break
  }
  return linhas
}

const doisDigitos = (n: number) => String(n).padStart(2, "0")
function carimbo(d: Date) {
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}_${doisDigitos(d.getHours())}${doisDigitos(d.getMinutes())}`
}

function leiaMe(agora: Date, resumo: ResultadoBackup["resumo"], versao: string) {
  return `# Backup do MyMoney

Gerado em ${agora.toLocaleString("pt-BR")} · versão do app ${versao}
Código: https://github.com/joaosour/mymoney (este backup também traz uma cópia em \`codigo/\`)

## O que tem aqui

| Pasta | Conteúdo |
|---|---|
| \`dados/*.json\` | Cada tabela do banco, completa (uma lista de registros por arquivo) |
| \`banco/dados.sql\` | Os mesmos dados prontos para restaurar num banco novo |
| \`banco/migrations/\` | A estrutura do banco (tabelas, views, funções), em ordem |
| \`codigo/\` | O código do app (telas, regras, função de notificações) |
| \`logica/\` | O que o app faz (funcionalidades) e as regras principais |

Fica de fora: chaves e senhas (.env), inscrições de notificação dos aparelhos e as fotos
(os registros guardam só o link de cada foto, que continua no armazenamento do Supabase).

## Registros por tabela

${resumo.map((r) => `- ${r.tabela}: ${r.erro ? `não lida (${r.erro})` : `${r.linhas}`}`).join("\n")}

## Como recriar o app do zero

1. **Banco**: crie um projeto no Supabase. No SQL Editor rode, em ordem de nome, cada arquivo de
   \`banco/migrations/\`. Depois rode \`banco/dados.sql\` (restaura todos os registros; os gatilhos
   ficam desligados durante a carga). Se as tabelas antigas do Brick (produtos, pedidos, metas…)
   não estiverem nas migrações, crie-as a partir dos campos em \`dados/<tabela>.json\` antes do
   dados.sql (ele avisa e pula a tabela que não existir).
   **Login**: o banco só responde ao dono logado. Crie um usuário em Authentication → Users (e-mail
   \`nome@mymoney.local\`, marcado como confirmado) e, no SQL Editor, marque-o como dono:
   \`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"dono": true}';\`
   No app, o usuário é a parte antes do @.
2. **App**: \`cd codigo && npm install\`. Crie \`.env.local\` com:
   - \`VITE_SUPABASE_URL\` (URL do projeto novo)
   - \`VITE_SUPABASE_PUBLISHABLE_KEY\` (chave pública do projeto novo)
   - \`VAPID_PRIVATE_KEY\` (gere um par novo com \`npx web-push generate-vapid-keys\` e troque a
     pública em \`src/lib/vapid.ts\` e em \`api/enviar-lembretes.ts\`)
   Rode \`npm run dev\` para testar e \`npm test\` para conferir as contas principais.
3. **Publicar**: suba o código num repositório e importe na Vercel com as mesmas variáveis.
4. **Notificações**: rode \`codigo/supabase/agendar_lembretes.sql\` no Supabase (troque o endereço
   pelo da sua publicação na Vercel). Ative as notificações de novo em cada aparelho.
`
}

function regras() {
  return `# Regras principais (resumo para quem for recriar)

- **Datas**: sempre texto AAAA-MM-DD (sem fuso). Compras no cartão entram na fatura pela regra de
  fechamento: antes do dia de fechamento, fatura do mês; no dia ou depois, a do mês seguinte.
- **Fatura quitada**: marcada como paga, ou paga com diferença de até R$ 1 (centavos que o banco
  compensa depois). Mesma regra no app e nas notificações (src/lib/regrasFatura.ts).
- **Saldo / projeção**: o saldo inicial da conta é uma âncora no começo do dia informado. Depois
  dela o saldo anda com os movimentos; antes dela é calculado para trás, só com confirmados.
  Faturas em aberto saem da conta que paga o cartão no vencimento (src/lib/projecao.ts).
- **Pessoal × Empresa**: cada fatura é dividida pelos itens (pessoal, empresa, iPhone). Cada banco
  paga a sua parte; o que é do outro uso vira repasse no dia. Alerta quando um banco não dá conta.
  Repasse registrado tem a etiqueta "repasse" e não conta duas vezes (src/lib/pessoalEmpresa.ts).
- **Modos**: empresa = registro marcado como Empresa ou com etiqueta iPhone; o resto é pessoal.
- **Brick**: lucro do aparelho = valor gravado (ou venda − custo) + adicionais; a meta compara com
  o lucro menos prejuízos; lucro real também desconta o uso pessoal do dinheiro da empresa.
- **Orçamento**: despesas − estornos do mês por categoria mãe (subcategorias somam), trocas fora.
- **Notificações**: a função api/enviar-lembretes.ts roda a cada minuto (agendada no Supabase) e
  envia os lembretes pendentes e os avisos automáticos (resumo, saldos, atrasados, previstos,
  faturas, orçamento). O alerta de banco é agendado pelo app ao abrir o Início.

Os testes em src/lib/__testes__ descrevem essas regras com exemplos (rode \`npm test\`).
`
}

function funcionalidadesMd() {
  return `# O que o app faz\n\n${FUNCIONALIDADES.map((a) => `## ${a.area}${a.rota ? ` (${a.rota})` : ""}\n\n${a.itens.map((i) => `- ${i}`).join("\n")}`).join("\n\n")}\n`
}

export async function gerarBackup(onProgresso: (p: Progresso) => void): Promise<ResultadoBackup> {
  const agora = new Date()
  const total = TABELAS.length + 2
  const dados: Record<string, unknown[]> = {}
  const resumo: ResultadoBackup["resumo"] = []
  for (const [i, t] of TABELAS.entries()) {
    onProgresso({ etapa: `Lendo ${t}`, feito: i, total })
    try {
      dados[t] = await lerTabela(t)
      resumo.push({ tabela: t, linhas: dados[t].length })
    } catch (e) {
      // Tabela que não existe neste banco (migração não rodada): segue sem ela
      resumo.push({ tabela: t, linhas: 0, erro: (e as Error).message })
    }
  }
  onProgresso({ etapa: "Juntando o código do app", feito: TABELAS.length, total })
  const { CODIGO } = await import("./codigo")
  onProgresso({ etapa: "Montando o arquivo", feito: TABELAS.length + 1, total })

  const versao = typeof __VERSAO__ === "string" ? __VERSAO__ : "?"
  const arquivos: ArquivoZip[] = [
    { nome: "LEIA-ME.md", conteudo: leiaMe(agora, resumo, versao) },
    ...Object.entries(dados).map(([t, linhas]) => ({ nome: `dados/${t}.json`, conteudo: JSON.stringify(linhas, null, 1) })),
    { nome: "banco/dados.sql", conteudo: sqlDosDados(dados) },
    ...Object.entries(CODIGO)
      .filter(([k]) => k.startsWith("supabase/migrations/"))
      .map(([k, v]) => ({ nome: `banco/migrations/${k.slice("supabase/migrations/".length)}`, conteudo: v })),
    { nome: "logica/funcionalidades.md", conteudo: funcionalidadesMd() },
    { nome: "logica/regras.md", conteudo: regras() },
    ...Object.entries(CODIGO).map(([k, v]) => ({ nome: `codigo/${k}`, conteudo: v })),
  ]
  const zip = criarZip(arquivos, agora)
  const blob = new Blob([zip as BlobPart], { type: "application/zip" })
  onProgresso({ etapa: "Pronto", feito: total, total })
  return { blob, nome: `mymoney-backup_${carimbo(agora)}.zip`, resumo, bytes: zip.length }
}
