import { lazy, Suspense, useMemo, useState } from "react"

import { contaSalva } from "@/components/SeletorConta"
import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { lembrarDepoisAte, usePendencias } from "@/lib/api-pendencias"

// O formulário só é baixado quando a opção está ligada
const LancamentoDialog = lazy(() => import("@/pages/lancamentos/LancamentoDialog").then((m) => ({ default: m.LancamentoDialog })))

// Só uma vez por abertura do app (trocar de tela não reabre)
let jaAbriu = false

/**
 * Se ligado em Configurações → Preferências, abre o formulário de novo lançamento junto
 * com o app: despesa, data de hoje e categoria Alimentação.
 */
export function AberturaRapida() {
  const config = useConfiguracoes()
  const contas = useContas()
  const categorias = useCategorias("despesa")
  const [aberto, setAberto] = useState(false)

  const pendencias = usePendencias()
  const pronto = !!config.data && !!contas.data?.length && !!categorias.data && !pendencias.carregando
  if (pronto && !jaAbriu) {
    jaAbriu = true
    // Se o aviso de pendências for aparecer, ele tem prioridade
    const avisoPendencias = pendencias.lista.length > 0 && Date.now() > lembrarDepoisAte()
    if (config.data!.abrirLancamento && !avisoPendencias) setAberto(true)
  }

  const alimentacao = useMemo(
    () =>
      (
        categorias.data?.find((c) => /^alimenta[çc][ãa]o$/i.test(c.nome.trim())) ??
        categorias.data?.find((c) => c.nivel === 0 && /^alimenta/i.test(c.nome))
      )?.id ?? null,
    [categorias.data],
  )
  if (!pronto || !aberto) return null
  const salva = contaSalva()
  const conta = contas.data!.find((c) => c.id === salva) ?? contas.data!.find((c) => c.entidade_padrao === "pessoal") ?? contas.data![0]
  return (
    <Suspense fallback={null}>
      <LancamentoDialog open={aberto} onOpenChange={setAberto} conta={conta} contas={contas.data!} categoriaInicial={alimentacao} />
    </Suspense>
  )
}
