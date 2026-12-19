// Sair do app: encerra a sessão e apaga deste aparelho o que é dado (o que é só preferência fica).
import { queryClient } from "@/lib/queryClient"
import { encerrarSessao } from "@/lib/login"
import { desativarNotificacoes } from "@/lib/notificacoes"

/** Guardados no aparelho que têm valores, nomes ou registros (os demais são preferências) */
const COM_DADOS = [
  "mymoney:cache:",
  "mymoney:rascunho:",
  "mymoney:sessao",
  "mymoney:simulacoes",
  "mymoney:projecao-simulacoes",
  "mymoney:calculadora-brick",
  "mymoney:transacao-da-venda-pendente",
  "mymoney:lancado",
  "mymoney:desconfirmado",
  "mymoney:ultimo-local",
  "mymoney:ultima-tela",
  "mymoney:assistente",
  "mymoney:rapida-fila",
]
export const temDados = (chave: string) => COM_DADOS.some((c) => (c.endsWith(":") ? chave.startsWith(c) : chave === c))

const apagarBanco = (nome: string) =>
  new Promise<void>((ok) => {
    const r = indexedDB.deleteDatabase(nome)
    // Bloqueado por outra aba: o navegador apaga assim que ela fechar
    r.onsuccess = r.onerror = r.onblocked = () => ok()
  })

export async function sair() {
  // Os avisos mostram valores: sem login, este aparelho deixa de recebê-los
  await Promise.race([desativarNotificacoes().catch(() => undefined), new Promise((ok) => setTimeout(ok, 4000))])
  await encerrarSessao()
  queryClient.clear()
  try {
    for (const k of Object.keys(localStorage)) if (temDados(k)) localStorage.removeItem(k)
    sessionStorage.clear()
  } catch {
    /* sem armazenamento */
  }
  await Promise.all([apagarBanco("mymoney-consultas"), apagarBanco("mymoney-rascunho-arquivos")]).catch(() => undefined)
  // Recarrega: nada do que estava na memória continua
  window.location.replace("/")
}
