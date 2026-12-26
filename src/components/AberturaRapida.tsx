import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { guardarRascunhoRapida, ouvirReabrirRapida, type RascunhoRapida } from "@/lib/rascunhoRapida"
import { formAtual, formParaRetomar, pegarFormParaRetomar } from "@/lib/sessaoApp"

import { useLocation, useNavigate } from "react-router"
import { toast } from "sonner"
import { useCartoes, useCategorias } from "@/lib/api"
import { abrirAviso, buscarAviso, pareceMinhaConta } from "@/lib/avisosBanco"
import { abrirTransferencia, lerTransferencia, ouvirTransferencia } from "@/lib/transferenciaAviso"
import { useConfiguracoes, type ConfigAdicaoRapida } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { definirAbertura } from "@/lib/abertura"
import { lerCache } from "@/lib/cacheLocal"
import { abrePorLocal, deveAbrir } from "@/lib/locais"
import { logado } from "@/lib/login"

// O formulário só é baixado quando a opção está ligada — e já no início, se a última
// configuração conhecida (guardada no aparelho) diz que ele abre com o app
type Formulario = typeof import("@/components/AdicaoRapida").AdicaoRapida
let baixado: Formulario | null = null
const carregarFormulario = () =>
  import("@/components/AdicaoRapida").then((m) => {
    baixado = m.AdicaoRapida
    return m
  })
const cfgGuardada = lerCache<{ adicaoRapida?: ConfigAdicaoRapida }>("configuracoes")?.adicaoRapida
/** Abre com o app sem depender de nada (no automático, quem decide é a localização) */
const abreSempre = cfgGuardada?.quando !== "local" && cfgGuardada?.abrir !== "nao"
if (abreSempre) void carregarFormulario()
const AdicaoRapida = lazy(() => carregarFormulario().then((m) => ({ default: m.AdicaoRapida })))

const TransferenciaAviso = lazy(() => import("@/components/TransferenciaAviso").then((m) => ({ default: m.TransferenciaAviso })))

/** O formulário vai abrir junto com o app? Resolve quando ele já pode ser desenhado (main.tsx espera
 *  um instante por isto, para a tela e o formulário entrarem juntos e não um depois do outro) */
export const formularioDaAbertura = () =>
  pedidoUrl || retomarRapida || (!retomarOutro && abreSempre)
    ? carregarFormulario().catch(() => undefined)
    : Promise.resolve()

// Só uma vez por abertura do app (trocar de tela não reabre)
let jaAbriu = false

// O app foi fechado pelo sistema com um formulário aberto (lib/sessaoApp): se era a adição rápida,
// ela reabre como estava; se era outro, ele é quem reabre (RetomarGlobal) e esta não abre por cima
/** Adição rápida aberta, mas sem nada digitado */
const rapidaVazia = (f: ReturnType<typeof formAtual>) => {
  if (f?.tipo !== "rapida") return false
  const d = (f.dados as { form?: { descricao?: string; valor?: number | null } } | null)?.form
  return !d?.descricao?.trim() && !d?.valor
}
// No automático, um formulário vazio não é retomado: ele abriu sozinho na rua e não deve voltar em casa
if (cfgGuardada && abrePorLocal(cfgGuardada) && rapidaVazia(formParaRetomar())) pegarFormParaRetomar(["rapida"])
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

// Notificação de um aviso do banco ("/?aviso=<id>"): abre o formulário já preenchido com ele
const pedidoAviso = (() => {
  try {
    const url = new URL(window.location.href)
    const id = url.searchParams.get("aviso")
    if (!id) return null
    url.searchParams.delete("aviso")
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    return id
  } catch {
    return null
  }
})()
export const chegouPorAviso = !!pedidoAviso
if (pedidoAviso) void carregarFormulario()
let avisoDaAbertura = pedidoAviso

/** Pergunta à localização e, se for abrir, já vai baixando o formulário */
const decidirPorLocal = (c: ConfigAdicaoRapida) =>
  deveAbrir(c).then(async (abre) => {
    if (abre) await carregarFormulario().catch(() => undefined)
    return abre
  })
// Automático: a localização é pedida já, em paralelo com o resto da abertura (nada espera por ela)
let decisao = cfgGuardada && abrePorLocal(cfgGuardada) && logado() && !pedidoUrl && !pedidoAviso && !formParaRetomar() ? decidirPorLocal(cfgGuardada) : null

/** Passou disso, você já está usando o app: o formulário não aparece mais por cima */
const ESPERA_LOCAL = 15_000
/** Voltar ao app depois deste tempo em segundo plano conta como abrir de novo */
const VOLTA = 5 * 60_000
/** Com uma janela aberta ou digitando, o formulário não interrompe */
const ocupado = () => !!document.querySelector("[role=dialog], [role=alertdialog]") || !!document.activeElement?.matches("input, textarea, select, [contenteditable=true]")

/**
 * Conforme Configurações → Preferências, abre o formulário de novo lançamento junto com o app:
 * sempre, nunca, ou (automático) só quando você está fora dos locais cadastrados.
 */
export function AberturaRapida() {
  const config = useConfiguracoes()
  const contas = useContas()
  const categorias = useCategorias("despesa")
  const [aberto, setAberto] = useState(false)
  // Voltando de Configurações com um rascunho da adição rápida: reabre o formulário
  useEffect(() => ouvirReabrirRapida(() => setAberto(true)), [])

  // Tocou na notificação de um aviso do banco: busca o aviso e abre com ele
  const cartoes = useCartoes()
  // Com o app já aberto (pelo histórico de notificações), o aviso vem no endereço da tela
  const { search } = useLocation()
  const navigate = useNavigate()
  const avisoNaTela = new URLSearchParams(search).get("aviso")
  useEffect(() => {
    const id = avisoNaTela ?? avisoDaAbertura
    if (!id || !config.data || !contas.data?.length || !cartoes.data) return
    avisoDaAbertura = null
    if (avisoNaTela) navigate("/", { replace: true })
    void buscarAviso(id)
      .then((a) => {
        if (a?.situacao === "novo") {
          definirAbertura("rapida-aberta")
          if (pareceMinhaConta(a, config.data.titular)) return abrirTransferencia(a)
          return abrirAviso(a, contas.data, cartoes.data, config.data.adicaoRapida)
        }
        definirAbertura("livre")
        toast.info(a?.situacao === "lancado" ? "Este aviso já foi lançado" : a ? "Este aviso foi descartado" : "Este aviso não existe mais")
      })
      .catch((e: Error) => {
        definirAbertura("livre")
        toast.error("Não foi possível abrir o aviso", { description: `${e.message}. Ele continua em Pendências.` })
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisoNaTela, config.data, contas.data, cartoes.data])

  // Pix entre as suas contas (daqui, da lista de avisos ou da adição rápida)
  const transferencia = useSyncExternalStore(ouvirTransferencia, lerTransferencia)

  const cfg = config.data?.adicaoRapida
  const porLocal = abrePorLocal(cfg)

  // Não espera as categorias (a padrão entra quando chegarem): abre assim que há config e contas
  const pronto = !!config.data && !!contas.data?.length
  if (!jaAbriu) {
    // A adição rápida tem prioridade: o aviso de pendências espera ela fechar
    if (pedidoAviso || retomarOutro) {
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
    } else if (porLocal && !config.isError && !(contas.data && contas.data.length === 0)) {
      // automático: quem decide é a localização (efeito abaixo)
    } else if ((cfg && (cfg.quando === "local" || cfg.abrir === "nao")) || (contas.data && contas.data.length === 0) || config.isError) {
      jaAbriu = true
      // Avisa os outros fora da renderização (eles atualizam o próprio estado)
      queueMicrotask(() => definirAbertura("livre"))
    } else if (pronto) {
      jaAbriu = true
      queueMicrotask(() => definirAbertura("rapida-aberta"))
      setAberto(true)
    }
  }
  /** Abre se a localização disser que está fora, e só se você ainda não começou a fazer outra coisa */
  async function abrirSeFora(resposta: Promise<boolean>) {
    const rota = window.location.pathname
    const inicio = Date.now()
    const abre = await resposta
    if (abre && Date.now() - inicio < ESPERA_LOCAL && window.location.pathname === rota && !ocupado()) {
      definirAbertura("rapida-aberta")
      setAberto(true)
    } else definirAbertura("livre")
  }
  useEffect(() => {
    if (jaAbriu || !porLocal || !pronto || !cfg || pedidoUrl || retomarRapida) return
    jaAbriu = true
    void abrirSeFora(decisao ?? decidirPorLocal(cfg))
    decisao = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [porLocal, pronto])
  // O celular costuma deixar o app parado em segundo plano: voltar a ele depois de um tempo também é abrir
  useEffect(() => {
    if (!porLocal || !pronto || !cfg) return
    let saiu: number | null = document.hidden ? Date.now() : null
    const aoMudar = () => {
      if (document.hidden) {
        saiu = Date.now()
        return
      }
      const fora = saiu === null ? 0 : Date.now() - saiu
      saiu = null
      if (!jaAbriu || fora < VOLTA) return
      if (!ocupado()) void abrirSeFora(decidirPorLocal(cfg))
      // Ficou aberto e vazio na rua e você voltou para um dos locais: fecha
      else if (rapidaVazia(formAtual()))
        void decidirPorLocal(cfg).then((abre) => {
          if (!abre && rapidaVazia(formAtual())) fechar()
        })
    }
    document.addEventListener("visibilitychange", aoMudar)
    return () => document.removeEventListener("visibilitychange", aoMudar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [porLocal, pronto, cfg])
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
  if (transferencia)
    return (
      <Suspense fallback={null}>
        <TransferenciaAviso
          key={transferencia.id}
          aviso={transferencia}
          onFechar={() => {
            abrirTransferencia(null)
            definirAbertura("livre")
          }}
        />
      </Suspense>
    )
  if (!pronto || !aberto) return null
  const modo = pedidoUrl ?? (porLocal ? (cfg!.modoLocal ?? "conta") : cfg!.abrir === "cartao" ? "cartao" : "conta")
  return (
    <Suspense fallback={null}>
      <Formulario.C aberto={aberto} onFechar={fechar} modoInicial={modo} categoriaPadrao={modo === "conta" ? alimentacao : null} />
    </Suspense>
  )
}
