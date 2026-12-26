// Retomar de onde parou: ao sair do app (trocar de app, bloquear a tela), guarda a tela aberta e o
// formulário que estava sendo preenchido. Se o celular fechar o app nesse meio tempo, ao abrir de
// novo ele volta para a mesma tela, com o formulário aberto e preenchido como estava.
//
// Cada formulário que pode ser retomado se registra enquanto está aberto (useRetomavel), dizendo
// o tipo, o que é preciso para reabrir (args) e como pegar o que já foi preenchido. Quem reabre é o
// <RetomarGlobal /> (ou a adição rápida, que tem o próprio caminho); o formulário lê os dados com
// lerRascunho(chave), como já fazia com o "Salvar rascunho".
import { useEffect, useRef } from "react"

import { logado } from "@/lib/login"

const CHAVE = "mymoney:sessao"
/** Depois disso, abre do jeito normal (início) */
const VALIDADE = 3 * 24 * 60 * 60 * 1000

export type FormRetomavel = {
  /** Qual formulário (ex.: "venda", "produto", "lancamento-novo") */
  tipo: string
  /** O que é preciso para reabrir (ids, o registro editado…); precisa caber em JSON */
  args?: unknown
  /** Chave do rascunho que o formulário lê ao abrir (lerRascunho) */
  chave?: string
}
type FormGuardado = FormRetomavel & { dados: unknown }
type Sessao = { em: number; rota: string; form: FormGuardado | null }

function lerSessao(): Sessao | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Sessao | null
    if (!s || typeof s.rota !== "string" || Date.now() - s.em > VALIDADE) return null
    return s
  } catch {
    return null
  }
}

// Aberto por um atalho (ex.: "/?rapido=conta"): o pedido do atalho vale, não a sessão anterior
const pedidoPorAtalho = (() => {
  try {
    const p = new URLSearchParams(window.location.search)
    return p.has("rapido") || p.has("aviso")
  } catch {
    return false
  }
})()
// A sessão da última vez é lida uma vez, ao carregar o app
const inicial = pedidoPorAtalho ? null : lerSessao()
let paraRetomar: FormGuardado | null = inicial?.form ?? null
/** Dados retomados por chave de rascunho (valem enquanto o formulário retomado está aberto) */
const dadosPorChave = new Map<string, unknown>()
if (paraRetomar?.chave) dadosPorChave.set(paraRetomar.chave, paraRetomar.dados)

/**
 * Ao abrir o app: se ele foi fechado pelo sistema numa tela, volta para ela (só quando abriu no
 * início, sem um endereço pedido, como o atalho de adição rápida).
 */
export function restaurarRota() {
  try {
    const { pathname, search } = window.location
    if (!inicial || pathname !== "/" || search) return
    if (inicial.rota && inicial.rota !== "/") window.history.replaceState(window.history.state, "", inicial.rota)
  } catch {
    /* segue do jeito normal */
  }
}

/** Há um formulário da última vez para reabrir (consultar sem consumir) */
export const formParaRetomar = () => paraRetomar

/** Pega (e consome) o formulário a reabrir, se for de um dos tipos pedidos */
export function pegarFormParaRetomar(tipos?: string[]): FormGuardado | null {
  const f = paraRetomar
  if (!f || (tipos && !tipos.includes(f.tipo))) return null
  paraRetomar = null
  return f
}

/** Os dados que estavam no formulário quando o app foi fechado (null: não há) */
export function dadosRetomados<T>(chave: string): T | null {
  return dadosPorChave.has(chave) ? (dadosPorChave.get(chave) as T) : null
}
/** Esquece os dados retomados (ex.: descartou ou salvou) */
export function esquecerRetomados(chave: string) {
  dadosPorChave.delete(chave)
}

// Formulários abertos agora (o último aberto fica por cima)
type Registro = { id: number; pegar: () => FormGuardado | null }
let abertos: Registro[] = []
let proximoId = 1

export function registrarForm(pegar: () => FormGuardado | null) {
  const r: Registro = { id: proximoId++, pegar }
  abertos = [...abertos, r]
  return () => {
    abertos = abertos.filter((x) => x.id !== r.id)
  }
}

/** O formulário aberto agora (o de cima), com o que já foi preenchido */
export function formAtual(): FormGuardado | null {
  for (let i = abertos.length - 1; i >= 0; i--) {
    try {
      const f = abertos[i].pegar()
      if (f) return f
    } catch {
      /* esse formulário não conseguiu dizer o estado: tenta o de baixo */
    }
  }
  return null
}

export function guardarSessao() {
  // Na tela de login (ou saindo) não há o que guardar, e o que havia continua como estava
  if (!logado()) return
  try {
    const rota = window.location.pathname + window.location.search
    const s: Sessao = { em: Date.now(), rota, form: formAtual() }
    localStorage.setItem(CHAVE, JSON.stringify(s))
  } catch {
    /* sem armazenamento (ou dados que não cabem em JSON) */
  }
}

let ouvindo = false
/** Grava ao sair do app: trocar de app ou bloquear a tela é o último aviso antes de o sistema fechá-lo */
export function vigiarSessao() {
  if (ouvindo) return
  ouvindo = true
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") guardarSessao()
  })
  window.addEventListener("pagehide", guardarSessao)
}

/**
 * Registra o formulário enquanto `ativo`: ao sair do app, `pegar()` diz o que está preenchido.
 * Ao fechar o formulário, os dados retomados dele (se veio de uma retomada) são esquecidos.
 */
export function useRetomavel(ativo: boolean, descritor: () => FormRetomavel, pegar: () => unknown) {
  const ref = useRef({ descritor, pegar })
  ref.current = { descritor, pegar }
  useEffect(() => {
    if (!ativo) return
    let chave: string | undefined
    const sair = registrarForm(() => {
      const d = ref.current.descritor()
      chave = d.chave
      return { ...d, dados: ref.current.pegar() }
    })
    return () => {
      sair()
      if (chave) esquecerRetomados(chave)
      else {
        const c = ref.current.descritor().chave
        if (c) esquecerRetomados(c)
      }
    }
  }, [ativo])
}
