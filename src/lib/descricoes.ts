// "Ocultar descrições": ao tocar no título de qualquer tela, as descrições embaixo dos
// títulos somem (ou voltam) em todas as telas. Fica salvo no aparelho (abre instantâneo)
// e nas configurações do app (vale nos outros aparelhos).
import { useEffect, useSyncExternalStore } from "react"

import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"

const CHAVE = "mymoney:ocultar-descricoes"
const ouvintes = new Set<() => void>()

function ler() {
  try {
    return localStorage.getItem(CHAVE) === "1"
  } catch {
    return false
  }
}

function gravar(v: boolean) {
  try {
    localStorage.setItem(CHAVE, v ? "1" : "0")
  } catch {
    /* sem armazenamento local */
  }
  ouvintes.forEach((f) => f())
}

let sincronizado = false

export function useOcultarDescricoes(): [boolean, (v: boolean) => void] {
  const ocultas = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    ler,
    () => false,
  )
  const config = useConfiguracoes()
  const { mutate } = useSalvarConfiguracao()

  // Ao abrir o app, o que está nas configurações vale (uma vez só)
  useEffect(() => {
    if (sincronizado || !config.data || config.isPlaceholderData) return
    sincronizado = true
    if (config.data.ocultarDescricoes !== ler()) gravar(config.data.ocultarDescricoes)
  }, [config.data])

  return [
    ocultas,
    (v: boolean) => {
      gravar(v)
      mutate({ chave: "ocultar_descricoes", valor: v })
    },
  ]
}
