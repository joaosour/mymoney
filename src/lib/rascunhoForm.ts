// Rascunho de formulário: ao sair de um cadastro/edição pela metade, "Salvar rascunho" guarda o
// que foi preenchido neste aparelho; ao abrir o mesmo formulário de novo, ele volta preenchido.
// Some ao salvar de verdade ou ao descartar.
import { toast } from "sonner"

import { perguntarComExtra } from "@/components/Pergunta"
import { apagarArquivosRascunho } from "@/lib/rascunhoArquivos"
import { dadosRetomados, esquecerRetomados } from "@/lib/sessaoApp"

const PREFIXO = "mymoney:rascunho:"
/** Rascunhos mais velhos que isto são esquecidos */
const VALIDADE = 30 * 24 * 60 * 60 * 1000

type Guardado<T> = { em: number; valor: T }

export function lerRascunho<T>(chave: string): T | null {
  // O app foi fechado com este formulário aberto: volta como estava (vem antes do rascunho salvo)
  const retomado = dadosRetomados<T>(chave)
  if (retomado != null) return retomado
  try {
    const bruto = localStorage.getItem(PREFIXO + chave)
    if (!bruto) return null
    const g = JSON.parse(bruto) as Guardado<T>
    if (!g || Date.now() - g.em > VALIDADE) {
      localStorage.removeItem(PREFIXO + chave)
      return null
    }
    return g.valor
  } catch {
    return null
  }
}

export function gravarRascunho<T>(chave: string, valor: T) {
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify({ em: Date.now(), valor } satisfies Guardado<T>))
    toast.success("Rascunho salvo", { description: "Ao abrir este formulário de novo, ele volta preenchido." })
  } catch {
    toast.error("Não deu para salvar o rascunho neste aparelho")
  }
}

export function apagarRascunho(chave: string) {
  esquecerRetomados(chave)
  apagarArquivosRascunho(chave)
  try {
    localStorage.removeItem(PREFIXO + chave)
  } catch {
    /* sem armazenamento */
  }
}

/** Aviso ao abrir um formulário que voltou de um rascunho (com opção de começar do zero) */
export function avisarRascunhoRecuperado(descartar: () => void) {
  toast("Rascunho recuperado", {
    description: "O formulário voltou como você deixou.",
    action: { label: "Descartar", onClick: descartar },
  })
}

/**
 * Pergunta ao sair de um formulário preenchido: "descartar", "rascunho" ou "continuar" editando.
 * (Os formulários do Brick usam esta; os de lançamento têm a confirmação própria.)
 */
export async function perguntarAoSair(titulo = "Sair sem salvar?"): Promise<"descartar" | "rascunho" | "continuar"> {
  const r = await perguntarComExtra({
    titulo,
    descricao: "O que você preencheu ainda não foi salvo. Guarde como rascunho para continuar depois.",
    sim: "Descartar",
    nao: "Continuar editando",
    extra: "Salvar rascunho",
    destaque: "nao",
  })
  return r === "extra" ? "rascunho" : r ? "descartar" : "continuar"
}
