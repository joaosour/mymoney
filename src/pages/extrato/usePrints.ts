// Importação por prints do extrato: guarda os prints já lidos, as correções feitas na revisão e a
// conta escolhida. Fica salvo neste aparelho até importar ou descartar, porque entre um print e
// outro você sai do app (e o celular pode fechá-lo). As imagens não são guardadas, só o que foi lido.
import { useCallback, useEffect, useMemo, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { buscarExistentesDaConta } from "@/lib/api-extrato"
import { hojeISO } from "@/lib/datas"
import { analisarExtrato, type MovimentoImportado } from "@/lib/extrato"
import { juntarPrints, leituraDosPrints, type AjustesPrint, type Print } from "@/lib/extrato/imagem"
import { lerImagemExtrato } from "@/lib/extrato/lerImagem"
import { useConfigImportar } from "@/lib/importarConfig"
import type { Cartao, Conta } from "@/lib/tipos"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

const CHAVE = "mymoney:rascunho:prints"
type Edicoes = Record<string, Partial<MovimentoImportado>>
type Estado = { prints: Print[]; edicoes: Edicoes; contaId: string | null }
const VAZIO: Estado = { prints: [], edicoes: {}, contaId: null }

function lerGuardado(): Estado {
  try {
    const e = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Estado | null
    return e && Array.isArray(e.prints) ? { ...VAZIO, ...e } : VAZIO
  } catch {
    return VAZIO
  }
}

/** Nubank por padrão */
export const contaPadraoPrints = (contas: Conta[]) => contas.find((c) => c.banco === "nubank") ?? contas[0]

export function usePrints({ contas, cartoes, titular, dataInicio }: { contas: Conta[]; cartoes: Cartao[]; titular: string | null; dataInicio: string }) {
  const [estado, setEstado] = useState<Estado>(lerGuardado)
  const [lendo, setLendo] = useState(0)
  const cfg = useConfigImportar()
  const { prints, edicoes } = estado
  const conta = contas.find((c) => c.id === estado.contaId) ?? contaPadraoPrints(contas)

  useEffect(() => {
    try {
      if (prints.length) localStorage.setItem(CHAVE, JSON.stringify(estado))
      else localStorage.removeItem(CHAVE)
    } catch {
      /* sem armazenamento: só não volta se o app fechar */
    }
  }, [estado, prints.length])

  const lido = useMemo(() => {
    if (!prints.length || !conta) return null
    const ajustes: AjustesPrint = Object.fromEntries(
      Object.entries(edicoes).map(([k, e]) => [k, { ...("data" in e ? { data: e.data } : {}), ...("hora" in e ? { hora: e.hora } : {}), ...("valor" in e ? { valor: e.valor } : {}) }]),
    )
    return leituraDosPrints(prints, ajustes, conta.banco ?? "")
  }, [prints, edicoes, conta])
  const periodo = lido?.leitura.meta.periodo ?? null

  // O que já está na conta perto desses dias, para não duplicar
  const existentes = useQuery({
    queryKey: ["extrato", "prints", conta?.id, periodo?.inicio, periodo?.fim],
    queryFn: () => buscarExistentesDaConta(conta!.id, periodo!.inicio, periodo!.fim),
    enabled: !!conta && !!periodo,
    staleTime: 0,
    placeholderData: keepPreviousData,
  })

  const analise = useMemo(() => {
    if (!lido || !conta || !existentes.data) return null
    const a = analisarExtrato(lido.leitura, {
      conta, contas, cartoes, titular, dataInicio, existentes: existentes.data,
      desmarcarParecidos: cfg.desmarcarParecidos, diasZeroAZero: cfg.zeroAZero ? cfg.diasZeroAZero : null,
    })
    const chaves = new Map(a.movimentos.map((m) => [m.chave, m.origem]))
    const movimentos = a.movimentos.map((m) => {
      const { data: _d, hora: _h, valor: _v, ...edicao } = edicoes[m.origem] ?? {}
      return {
        ...m,
        // A linha guarda a mesma chave quando chegam mais prints
        chave: m.origem,
        zeroAZero: m.zeroAZero ? { ...m.zeroAZero, chave: chaves.get(m.zeroAZero.chave) ?? "" } : m.zeroAZero,
        avisos: lido.deduzidos.has(m.origem) ? [lido.deduzidos.get(m.origem)!, ...m.avisos] : m.avisos,
        ...edicao,
      }
    })
    const conferencias = [
      ...a.conferencias,
      ...(lido.deduzidos.size ? [{ ok: false, texto: `${lido.deduzidos.size} linha(s) sem o dia no print: confira a data (filtro Avisos)` }] : []),
    ]
    return { ...a, movimentos, conferencias }
  }, [lido, conta, contas, cartoes, titular, dataInicio, existentes.data, cfg, edicoes])

  /** Lê as imagens e soma na lista, na ordem em que vieram */
  const adicionar = useCallback(async (imagens: File[]) => {
    if (!imagens.length) return
    setLendo((n) => n + imagens.length)
    const em = hojeISO()
    const colado = `${em}T${new Date().toTimeString().slice(0, 5)}`
    const lidos = await Promise.allSettled(imagens.map(lerImagemExtrato))
    setLendo((n) => n - imagens.length)
    const novos: Print[] = []
    for (const r of lidos) {
      if (r.status === "rejected") toast.error("Não consegui ler o print", { description: (r.reason as Error).message })
      else if (!r.value.length) toast.error("Não achei movimentações nesta imagem", { description: "Use um print da lista do extrato ou de uma notificação do banco." })
      else {
        const p: Print = { id: crypto.randomUUID().slice(0, 8), em, colado, itens: r.value }
        const { movimentos, erros } = juntarPrints([p])
        // Nada para importar (ex.: só uma compra no crédito): diz o motivo em vez de abrir a revisão vazia
        if (movimentos.length) novos.push(p)
        else toast.error("Nada para importar neste print", { description: erros.map((e) => `${e.conteudo}: ${e.motivo}`).join(" · ") })
      }
    }
    if (novos.length) setEstado((e) => ({ ...e, prints: [...e.prints, ...novos] }))
  }, [])

  /** A revisão devolve a lista inteira: guarda só o que mudou em cada linha, para sobreviver ao próximo print */
  const editar = useCallback((antes: MovimentoImportado[], depois: MovimentoImportado[]) => {
    const velhos = new Map(antes.map((m) => [m.origem, m]))
    setEstado((e) => {
      const edicoes = { ...e.edicoes }
      for (const m of depois) {
        const v = velhos.get(m.origem)
        if (!v || v === m) continue
        const mudou = (Object.keys(m) as (keyof MovimentoImportado)[]).filter((k) => m[k] !== v[k])
        if (!mudou.length) continue
        const nova = { ...edicoes[m.origem], ...Object.fromEntries(mudou.map((k) => [k, m[k]])) }
        // Trocou entrou/saiu: tipo, categoria e fatura de antes não servem mais
        if (Math.sign(m.valor) !== Math.sign(v.valor) && m.valor && v.valor) for (const k of ["tipo", "categoriaNome", "categoriaId", "cartaoPagoId"] as const) delete nova[k]
        edicoes[m.origem] = nova
      }
      return { ...e, edicoes }
    })
  }, [])

  function descartar(avisar = true) {
    const antes = estado
    setEstado(VAZIO)
    // Já aqui: depois de importar a tela fecha antes de o efeito acima rodar
    try {
      localStorage.removeItem(CHAVE)
    } catch {
      /* sem armazenamento */
    }
    if (avisar) toast("Prints descartados", { action: botaoDesfazer("Prints descartados", () => setEstado(antes), "Os prints voltam para a lista.") })
  }

  return {
    prints: prints.map((p, n) => ({ id: p.id, itens: juntarPrints([p]).movimentos.length, novos: juntarPrints(prints.slice(0, n + 1)).movimentos.length - juntarPrints(prints.slice(0, n)).movimentos.length })),
    dia: prints.at(-1)?.em ?? hojeISO(),
    conta,
    leitura: lido?.leitura ?? null,
    analise,
    lendo,
    erro: existentes.error,
    /** Ainda conferindo o que já está na conta: não deixa salvar com a comparação antiga */
    conferindo: existentes.isPending || existentes.isPlaceholderData || existentes.isFetching,
    adicionar,
    editar,
    descartar,
    escolherConta: (contaId: string) => setEstado((e) => ({ ...e, contaId })),
    mudarDia: (em: string) => setEstado((e) => ({ ...e, prints: e.prints.map((p) => ({ ...p, em })) })),
    tirar: (id: string) => setEstado((e) => ({ ...e, prints: e.prints.filter((p) => p.id !== id) })),
  }
}
export type PrintsDoExtrato = ReturnType<typeof usePrints>
