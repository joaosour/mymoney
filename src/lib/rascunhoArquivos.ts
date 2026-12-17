// Fotos e PDFs escolhidos num cadastro que ainda não foi salvo (só são enviados ao salvar). Ficam
// guardados neste aparelho (IndexedDB), junto do rascunho do formulário: se o app fechar sozinho ou
// recarregar, o cadastro volta com eles. Somem quando o rascunho é apagado (salvou ou descartou).

const BANCO = "mymoney-rascunho-arquivos"
const LOJA = "arquivos"

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    if (typeof indexedDB === "undefined") return falha(new Error("sem IndexedDB"))
    const r = indexedDB.open(BANCO, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => falha(r.error)
  })
}

async function naLoja<T>(modo: IDBTransactionMode, fazer: (l: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  const db = await abrir()
  try {
    return await new Promise<T>((ok, falha) => {
      const tx = db.transaction(LOJA, modo)
      const r = fazer(tx.objectStore(LOJA))
      tx.oncomplete = () => ok(r.result as T)
      tx.onerror = () => falha(tx.error)
      tx.onabort = () => falha(tx.error)
    })
  } finally {
    db.close()
  }
}

/** Guarda a lista atual (vazia = apaga) */
export async function guardarArquivosRascunho(chave: string, arquivos: File[]) {
  try {
    if (!arquivos.length) await naLoja("readwrite", (l) => l.delete(chave))
    else await naLoja("readwrite", (l) => l.put(arquivos, chave))
  } catch {
    /* sem armazenamento: as fotos só não voltam */
  }
}

export async function lerArquivosRascunho(chave: string): Promise<File[]> {
  try {
    const v = await naLoja<unknown>("readonly", (l) => l.get(chave))
    return Array.isArray(v) ? v.filter((f): f is File => f instanceof Blob) : []
  } catch {
    return []
  }
}

export function apagarArquivosRascunho(chave: string) {
  void guardarArquivosRascunho(chave, [])
}
