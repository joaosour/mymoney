import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { guardarRascunhoRapida, ouvirReabrirRapida, type RascunhoRapida } from "@/lib/rascunhoRapida"
import { formParaRetomar, pegarFormParaRetomar } from "@/lib/sessaoApp"

import { useCategorias } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { definirAbertura } from "@/lib/abertura"
import { lerCache } from "@/lib/cacheLocal"

// O formulário só é baixado quando a opção está ligada — e já no início, se a última
// configuração conhecida (guardada no aparelho) diz que ele abre com o app
type Formulario = typeof import("@/components/AdicaoRapida").AdicaoRapida
let baixado: Formulario | null = null
const carregarFormulario = () =>
  import("@/components/AdicaoRapida").then((m) => {
    baixado = m.AdicaoRapida
    return m
  })
if (lerCache<{ adicaoRapida?: { abrir?: string } }>("configuracoes")?.adicaoRapida?.abrir !== "nao") void carregarFormulario()
const AdicaoRapida = lazy(() => carregarFormulario().then((m) => ({ default: m.AdicaoRapida })))

/** O formulário vai abrir junto com o app? Resolve quando ele já pode ser desenhado (main.tsx espera
 *  um instante por isto, para a tela e o formulário entrarem juntos e não um depois do outro) */
export const formularioDaAbertura = () =>
  pedidoUrl || retomarRapida || (!retomarOutro && lerCache<{ adicaoRapida?: { abrir?: string } }>("configuracoes")?.adicaoRapida?.abrir !== "nao")
    ? carregarFormulario().catch(() => undefined)
    : Promise.resolve()

// Só uma vez por abertura do app (trocar de tela não reabre)
let jaAbriu = false

// O app foi fechado pelo sistema com um formulário aberto (lib/sessaoApp): se era a adição rápida,
// ela reabre como estava; se era outro, ele é quem reabre (RetomarGlobal) e esta não abre por cima
const retomarRapida = formParaRetomar()?.tipo === "rapida"
const retomarOutro = !!formParaRetomar() && !retomarRapida
if (retomarRapida) void carregarFormulario()

// Atalho do iPhone/Android: abrir o app em "/?rapido=conta" (ou cartao) abre o formulário na hora,
// mesmo com a abertura automática desligada. O parâmetro some do endereço logo em seguida.
const pedidoUrl = (() => {
  try {
    const p = new URLSearchParams(window.location.search).get("rapido")
    if (p !== "conta" && p !== "cartao") return null
    const url = new URL(window.location.href)
    url.searchParams.delete("rapido")
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    return p
  } catch {
    return null
  }
})()
if (pedidoUrl) void carregarFormulario()

/**
 * Se ligado em Configurações → Preferências, abre o formulário de novo lançamento junto
 * com o app: despesa, data de hoje e categoria Alimentação.
 */
export function AberturaRapida() {
  const config = useConfiguracoes()
  const contas = useContas()
  const categorias = useCategorias("despesa")
  const [aberto, setAberto] = useState(false)
  // Voltando de Configurações com um rascunho da adição rápida: reabre o formulário
  useEffect(() => ouvirReabrirRapida(() => setAberto(true)), [])

  // Não espera as categorias (a padrão entra quando chegarem): abre assim que há config e contas
  const pronto = !!config.data && !!contas.data?.length
  if (!jaAbriu) {
    // A adição rápida tem prioridade: o aviso de pendências espera ela fechar
    if (retomarOutro) {
      jaAbriu = true
    } else if (retomarRapida && pronto) {
      jaAbriu = true
      const r = pegarFormParaRetomar(["rapida"])
      if (r?.dados) guardarRascunhoRapida(r.dados as RascunhoRapida)
      queueMicrotask(() => definirAbertura("rapida-aberta"))
      setAberto(true)
    } else if (retomarRapida && !config.isError && !(contas.data && contas.data.length === 0)) {
      // espera config e contas chegarem
    } else if (pedidoUrl && pronto) {
      jaAbriu = true
      queueMicrotask(() => definirAbertura("rapida-aberta"))
      setAberto(true)
    } else if (pedidoUrl && !config.isError && !(contas.data && contas.data.length === 0)) {
      // espera config e contas chegarem
    } else if (config.data?.adicaoRapida.abrir === "nao" || (contas.data && contas.data.length === 0) || config.isError) {
      jaAbriu = true
      // Avisa os outros fora da renderização (eles atualizam o próprio estado)
      queueMicrotask(() => definirAbertura("livre"))
    } else if (pronto) {
      jaAbriu = true
      queueMicrotask(() => definirAbertura("rapida-aberta"))
      setAberto(true)
    }
  }
  const fechar = () => {
    setAberto(false)
    definirAbertura("livre")
  }

  const alimentacao = useMemo(
    () =>
      (
        categorias.data?.find((c) => /^alimenta[çc][ãa]o$/i.test(c.nome.trim())) ??
        categorias.data?.find((c) => c.nivel === 0 && /^alimenta/i.test(c.nome))
      )?.id ?? null,
    [categorias.data],
  )
  // Já baixado: desenha direto (o lazy faria o formulário entrar um tempo depois da tela)
  const [Formulario] = useState<{ C: Formulario | typeof AdicaoRapida }>(() => ({ C: baixado ?? AdicaoRapida }))
  if (!pronto || !aberto) return null
  const modo = pedidoUrl ?? (config.data!.adicaoRapida.abrir === "cartao" ? "cartao" : "conta")
  return (
    <Suspense fallback={null}>
      <Formulario.C aberto={aberto} onFechar={fechar} modoInicial={modo} categoriaPadrao={modo === "conta" ? alimentacao : null} />
    </Suspense>
  )
}
