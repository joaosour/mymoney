// Importação de arquivo (Configurações → Lançar e confirmar → Importar arquivo; e a engrenagem da
// própria tela de importação). Fica no aparelho e é sincronizado com os outros.
// - desmarcarParecidos: o movimento do arquivo com o mesmo valor e a mesma data de um registro já
//   lançado (com outro nome) vem desmarcado, para não duplicar.
// - mostrarProximos: mostra também, em letra pequena, o registro de mesmo valor com 1 dia de diferença.
import { useSyncExternalStore } from "react"

import { gravarPreferencia } from "@/lib/preferencias"

export type ConfigImportar = { desmarcarParecidos: boolean; mostrarProximos: boolean }
const PADRAO: ConfigImportar = { desmarcarParecidos: true, mostrarProximos: true }
const CHAVE = "mymoney:importar"
const EVENTO = "mymoney:importar"

let cache: { bruto: string | null; valor: ConfigImportar } = { bruto: "\u0000", valor: PADRAO }
export function lerConfigImportar(): ConfigImportar {
  let bruto: string | null = null
  try {
    bruto = localStorage.getItem(CHAVE)
  } catch {
    /* sem armazenamento */
  }
  if (bruto === cache.bruto) return cache.valor
  let valor = PADRAO
  try {
    valor = { ...PADRAO, ...(bruto ? (JSON.parse(bruto) as Partial<ConfigImportar>) : {}) }
  } catch {
    /* valor inválido: padrão */
  }
  cache = { bruto, valor }
  return valor
}

export function gravarConfigImportar(c: ConfigImportar) {
  const igual = c.desmarcarParecidos === PADRAO.desmarcarParecidos && c.mostrarProximos === PADRAO.mostrarProximos
  gravarPreferencia(CHAVE, igual ? null : JSON.stringify(c))
  window.dispatchEvent(new Event(EVENTO))
}

export function useConfigImportar() {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO, f)
      window.addEventListener("storage", f)
      return () => {
        window.removeEventListener(EVENTO, f)
        window.removeEventListener("storage", f)
      }
    },
    lerConfigImportar,
    () => PADRAO,
  )
}
