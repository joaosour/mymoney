// Cópia no aparelho de dados pequenos (configurações, contas, categorias): o app abre já com
// eles na tela, sem esperar o servidor; a versão do servidor chega logo depois e substitui.
const PREFIXO = "mymoney:cache:"

export function lerCache<T>(chave: string): T | undefined {
  try {
    const v = localStorage.getItem(PREFIXO + chave)
    return v ? (JSON.parse(v) as T) : undefined
  } catch {
    return undefined
  }
}

export function gravarCache<T>(chave: string, valor: T): T {
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify(valor))
  } catch {
    /* sem armazenamento local (ou cheio) */
  }
  return valor
}
