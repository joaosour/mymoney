import { lazy, Suspense, useMemo, useState } from "react"

import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { lembrarDepoisAte, usePendencias } from "@/lib/api-pendencias"

// O formulário só é baixado quando a opção está ligada
const AdicaoRapida = lazy(() => import("@/components/AdicaoRapida").then((m) => ({ default: m.AdicaoRapida })))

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
    if (config.data!.adicaoRapida.abrir !== "nao" && !avisoPendencias) setAberto(true)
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
  const modo = config.data!.adicaoRapida.abrir === "cartao" ? "cartao" : "conta"
  return (
    <Suspense fallback={null}>
      <AdicaoRapida aberto={aberto} onFechar={() => setAberto(false)} modoInicial={modo} categoriaPadrao={modo === "conta" ? alimentacao : null} />
    </Suspense>
  )
}
