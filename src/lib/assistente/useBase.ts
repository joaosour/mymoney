// Carrega o que o Assistente pode consultar. Usa as mesmas consultas das telas (mesmo cache), sem o
// filtro Pessoal/Empresa do app: quem separa é a pergunta.
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { useCartoes } from "@/lib/api"
import { useMetas, useProdutosBrick, useVendasAvulsas } from "@/lib/api-brick"
import { useCustosAdicionais } from "@/lib/api-custos-adicionais"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useFaturasPeriodo } from "@/lib/api-inicio"
import { useInteressados } from "@/lib/api-interessados"
import { useContas, useFaturasAPagar } from "@/lib/api-lancamentos"
import { normalizar } from "@/lib/api-movimentos"
import { usePagamentosBrick, usePedidos } from "@/lib/api-pedidos"
import { usePrejuizos } from "@/lib/api-prejuizos"
import type { Base } from "@/lib/assistente/consultas"
import { hojeISO, primeiroDiaDoMes, somarMeses } from "@/lib/datas"
import { supabase } from "@/lib/supabase"
import type { Transacao } from "@/lib/tipos"

const POR_PAGINA = 1000

async function todasAsTransacoes(): Promise<Transacao[]> {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  const tudo: Transacao[] = []
  for (let de = 0; ; de += POR_PAGINA) {
    const r = await supabase.from("transacoes").select("*, categoria:categorias(id, nome)").order("data").order("id").range(de, de + POR_PAGINA - 1)
    if (r.error) throw new Error(r.error.message)
    tudo.push(...((r.data ?? []) as Record<string, unknown>[]).map(normalizar))
    if ((r.data ?? []).length < POR_PAGINA) return tudo
  }
}

export function useBase() {
  const hoje = hojeISO()
  const mes = primeiroDiaDoMes(hoje)
  const config = useConfiguracoes()
  // Só na memória: guardar no aparelho deixaria a abertura do app mais pesada
  const transacoes = useQuery({ queryKey: ["lancamentos", "assistente"], queryFn: todasAsTransacoes, meta: { soNaMemoria: true } })
  const categorias = useQuery({
    queryKey: ["categorias", "assistente"],
    queryFn: async () => {
      const r = await supabase!.from("categorias").select("id, nome, categoria_pai_id")
      if (r.error) throw new Error(r.error.message)
      return r.data as Base["categorias"]
    },
  })
  const consultas = {
    contas: useContas(),
    cartoes: useCartoes(),
    faturas: useFaturasPeriodo(somarMeses(mes, -12), somarMeses(mes, 12)),
    aPagar: useFaturasAPagar("2000-01-01", "2100-01-01", { semModo: true }),
    produtos: useProdutosBrick(),
    avulsas: useVendasAvulsas(),
    prejuizos: usePrejuizos(),
    custos: useCustosAdicionais(),
    metas: useMetas(),
    pedidos: usePedidos(),
    pagamentos: usePagamentosBrick(),
    interessados: useInteressados(),
  }
  const lista = [config, transacoes, categorias, ...Object.values(consultas)]
  const { contas, cartoes, faturas, aPagar, produtos, avulsas, prejuizos, custos, metas, pedidos, pagamentos, interessados } = consultas

  const base = useMemo((): Base | null => {
    const t = transacoes.data
    const c = categorias.data
    if (!config.data || !t || !c || !contas.data || !cartoes.data || !faturas.data || !aPagar.data || !produtos.data || !avulsas.data || !prejuizos.data || custos.data === undefined || !metas.data || !pedidos.data || !pagamentos.data || !interessados.data) return null
    return {
      hoje,
      inicio: config.data.dataInicio ?? "2026-10-01",
      transacoes: t,
      contas: contas.data,
      cartoes: cartoes.data,
      categorias: c,
      faturas: faturas.data,
      aPagar: aPagar.data,
      produtos: produtos.data,
      avulsas: avulsas.data,
      prejuizos: prejuizos.data,
      custos: custos.data,
      metas: metas.data,
      pedidos: pedidos.data,
      pagamentos: pagamentos.data,
      interessados: interessados.data.lista,
    }
  }, [hoje, config.data, transacoes.data, categorias.data, contas.data, cartoes.data, faturas.data, aPagar.data, produtos.data, avulsas.data, prejuizos.data, custos.data, metas.data, pedidos.data, pagamentos.data, interessados.data])

  return {
    base,
    /** Há uma versão nova chegando: responder agora seria com dado velho */
    atualizando: lista.some((q) => q.isFetching),
    erro: base ? null : (lista.find((q) => q.isError)?.error ?? null),
    recarregar: () => lista.filter((q) => q.isError).forEach((q) => void q.refetch()),
  }
}
