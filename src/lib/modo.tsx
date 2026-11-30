// Modo geral do app: Tudo, só Pessoal ou só Empresa (empresa = marcado como Empresa ou iPhone).
// Fica salvo nas configurações (tabela configuracoes, chave "modo") e, para abrir instantâneo,
// também no aparelho. Os hooks de dados aplicam o filtro, então todas as telas seguem o modo.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"
import type { Conta, Transacao } from "@/lib/tipos"

export type Modo = "tudo" | "pessoal" | "empresa"

export const NOMES_MODO: Record<Modo, string> = { tudo: "Tudo", pessoal: "Pessoal", empresa: "Empresa" }

const CHAVE_LOCAL = "mymoney:modo"

/** É iPhone: tem a etiqueta iPhone ou está na categoria iPhone. */
export function ehIphone(t: Pick<Transacao, "etiquetas" | "categoria">) {
  return t.etiquetas.includes("iPhone") || /iphone/i.test(t.categoria?.nome ?? "")
}

/** É da empresa: marcado como Empresa ou é iPhone. */
export function ehEmpresa(t: Pick<Transacao, "entidade" | "etiquetas" | "categoria">) {
  return t.entidade === "empresa" || ehIphone(t)
}

/** A transação aparece no modo? */
export function noModo(modo: Modo, t: Pick<Transacao, "entidade" | "etiquetas" | "categoria">) {
  if (modo === "tudo") return true
  return (modo === "empresa") === ehEmpresa(t)
}

/**
 * Contas vistas no modo: o saldo informado (âncora) pertence ao uso padrão da conta
 * (ex.: Mercado Pago = empresa). No modo oposto a conta parte de zero e só soma
 * os movimentos do modo — assim Pessoal + Empresa = saldo real.
 */
export function contasNoModo(contas: Conta[], modo: Modo): Conta[] {
  if (modo === "tudo") return contas
  return contas.map((c) => (c.entidade_padrao === modo ? c : { ...c, saldo_inicial: 0 }))
}

function lerLocal(): Modo | null {
  try {
    const v = localStorage.getItem(CHAVE_LOCAL)
    return v === "tudo" || v === "pessoal" || v === "empresa" ? v : null
  } catch {
    return null
  }
}

type Ctx = { modo: Modo; setModo: (m: Modo) => void }
const ModoCtx = createContext<Ctx>({ modo: "tudo", setModo: () => {} })

export function ModoProvider({ children }: { children: ReactNode }) {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const [modo, setEstado] = useState<Modo>(() => lerLocal() ?? "tudo")

  // Ao abrir o app, o que está salvo nas configurações vale (ex.: mudou em outro aparelho).
  // Só uma vez: depois, quem manda é a chave (evita uma resposta atrasada desfazer a troca).
  const salvo = config.data?.modo
  const sincronizado = useRef(false)
  useEffect(() => {
    // Espera a versão do servidor (não a cópia guardada no aparelho)
    if (config.data === undefined || config.isPlaceholderData || sincronizado.current) return
    sincronizado.current = true
    if (salvo && salvo !== lerLocal()) {
      setEstado(salvo)
      try {
        localStorage.setItem(CHAVE_LOCAL, salvo)
      } catch {
        /* sem armazenamento local */
      }
    }
  }, [salvo, config.data])

  const { mutate } = salvar
  const setModo = useCallback(
    (m: Modo) => {
      setEstado(m)
      try {
        localStorage.setItem(CHAVE_LOCAL, m)
      } catch {
        /* sem armazenamento local */
      }
      mutate({ chave: "modo", valor: m })
    },
    [mutate],
  )

  const valor = useMemo(() => ({ modo, setModo }), [modo, setModo])
  return <ModoCtx.Provider value={valor}>{children}</ModoCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useModo() {
  return useContext(ModoCtx)
}

/** Filtro estável (para o `select` das consultas) que deixa só as transações do modo. */
// eslint-disable-next-line react-refresh/only-export-components
export function useFiltroDoModo<T extends Pick<Transacao, "entidade" | "etiquetas" | "categoria">>() {
  const { modo } = useModo()
  return useCallback((l: T[]) => (modo === "tudo" ? l : l.filter((t) => noModo(modo, t))), [modo])
}
