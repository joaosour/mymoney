// Espera os dados chegarem (a pergunta pode vir logo ao abrir a tela) e faz a pergunta.
import { perguntar, type Fala } from "@/lib/assistente/conversa"
import type { Base } from "@/lib/assistente/consultas"

type Dados = { base: Base | null; atualizando: boolean; erro: Error | null }
const ESPERA_DADOS = 20_000
/** Com dados já na tela, quanto esperar pela versão nova antes de responder com a que tem */
const ESPERA_NOVOS = 5_000

async function esperarDados(dados: () => Dados, sinal: AbortSignal): Promise<Base> {
  const inicio = Date.now()
  for (;;) {
    sinal.throwIfAborted()
    const { base, atualizando, erro } = dados()
    const passou = Date.now() - inicio
    if (base && (!atualizando || passou > ESPERA_NOVOS)) return base
    if ((erro && !atualizando) || passou > ESPERA_DADOS) throw new Error("Não consegui carregar seus dados. Confira a internet e tente de novo.")
    await new Promise((ok) => setTimeout(ok, 100))
  }
}

export async function perguntarPara(p: { pergunta: string; anteriores: Fala[]; dados: () => Dados; aoConsultar: (c: string) => void; sinal: AbortSignal }) {
  const base = await esperarDados(p.dados, p.sinal)
  return perguntar({ base, anteriores: p.anteriores, pergunta: p.pergunta, aoConsultar: p.aoConsultar, sinal: p.sinal })
}
