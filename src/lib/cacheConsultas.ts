// Abrir rápido: as consultas ao servidor (saldos, lançamentos, estoque...) ficam guardadas no
// aparelho. Ao abrir, o app já mostra o que estava na tela da última vez e busca a versão nova
// por trás; quando ela chega, a tela se atualiza sozinha.
// Vale por versão do app (cada versão começa do zero, para um formato antigo não quebrar a tela).
import { dehydrate, hydrate, type DehydratedState, type QueryClient } from "@tanstack/react-query"

const BANCO = "mymoney-consultas"
const LOJA = "cache"
const CHAVE = "tudo"
const VALIDADE = 7 * 24 * 60 * 60 * 1000
type Guardado = { versao: string; em: number; estado: DehydratedState }

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const pedido = indexedDB.open(BANCO, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA)
    pedido.onsuccess = () => ok(pedido.result)
    pedido.onerror = () => erro(pedido.error)
  })
}
function pedir<T>(modo: IDBTransactionMode, acao: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return abrir().then(
    (banco) =>
      new Promise<T>((ok, erro) => {
        const pedido = acao(banco.transaction(LOJA, modo).objectStore(LOJA))
        pedido.onsuccess = () => ok(pedido.result)
        pedido.onerror = () => erro(pedido.error)
      }),
  )
}

/** Põe de volta no cache o que foi guardado da última vez (nunca passa por cima de dado mais novo) */
export async function restaurarConsultas(qc: QueryClient) {
  try {
    const g = await pedir<Guardado | undefined>("readonly", (l) => l.get(CHAVE))
    if (!g || g.versao !== __VERSAO__ || Date.now() - g.em > VALIDADE) return
    hydrate(qc, g.estado)
  } catch {
    /* sem armazenamento (aba anônima, por exemplo): abre do jeito normal */
  }
}

/** Guarda as consultas que deram certo: um pouco depois de cada resposta e ao sair do app */
export function guardarConsultas(qc: QueryClient) {
  let espera: ReturnType<typeof setTimeout> | undefined
  const salvar = () => {
    clearTimeout(espera)
    espera = undefined
    const estado = dehydrate(qc, { shouldDehydrateQuery: (q) => q.state.status === "success" })
    const gravar = (e: DehydratedState) => pedir("readwrite", (l) => l.put({ versao: __VERSAO__, em: Date.now(), estado: e } satisfies Guardado, CHAVE))
    gravar(estado)
      // Alguma consulta guarda algo que o aparelho não sabe copiar: fica só com as outras
      .catch(() =>
        gravar({
          ...estado,
          queries: estado.queries.filter((q) => {
            try {
              structuredClone(q.state.data)
              return true
            } catch {
              return false
            }
          }),
        }),
      )
      .catch(() => undefined)
  }
  qc.getQueryCache().subscribe((e) => {
    if (e.type === "updated" && e.action.type === "success" && !espera) espera = setTimeout(salvar, 3000)
  })
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && salvar())
  window.addEventListener("pagehide", salvar)
}
