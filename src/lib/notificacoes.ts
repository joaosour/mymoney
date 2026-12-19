// Notificações no celular (push) e lembretes.
// No iPhone só funciona com o app instalado na tela de início (iOS 16.4+). O aparelho se inscreve
// aqui; quem envia é a função /api/enviar-lembretes (Vercel), chamada a cada minuto pelo Supabase.
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { buscarComLogin } from "@/lib/login"
import { temLembretes } from "@/lib/hora"
import { ehIosInstalado } from "@/lib/rolagem"
import { supabase } from "@/lib/supabase"
import { VAPID_PUBLICA } from "@/lib/vapid"

export type Lembrete = {
  id: string
  titulo: string
  corpo: string | null
  quando: string
  url: string | null
  transacao_id: string | null
  fatura_id: string | null
  emprestimo_id: string | null
  enviado_em: string | null
}

export type VinculoLembrete = { transacao_id?: string; fatura_id?: string; emprestimo_id?: string }

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

// ---------- Aparelho ----------

export const suportaNotificacoes = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window

/** iPhone fora do app instalado: precisa instalar (Compartilhar → Adicionar à Tela de Início) */
export function precisaInstalar() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  return ios && !ehIosInstalado()
}

export function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return
  void navigator.serviceWorker.register("/sw.js").catch(() => undefined)
  // Instalado: pede para o sistema não apagar o que está guardado quando faltar espaço
  if (matchMedia("(display-mode: standalone)").matches) void navigator.storage?.persist?.().catch(() => undefined)
}

function chaveEmBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4)
  const b = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}

/** Este aparelho já está inscrito? */
export async function inscricaoAtual() {
  if (!suportaNotificacoes()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Pede a permissão e inscreve este aparelho (precisa vir de um toque do usuário) */
export async function ativarNotificacoes() {
  if (!suportaNotificacoes()) throw new Error("Este navegador não recebe notificações")
  if (precisaInstalar()) throw new Error("No iPhone, instale o app na Tela de Início (Compartilhar → Adicionar à Tela de Início) e abra por lá")
  const permissao = await Notification.requestPermission()
  if (permissao !== "granted") throw new Error("Permissão negada. Libere em Ajustes → Notificações → MyMoney")
  registrarServiceWorker()
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(VAPID_PUBLICA) }))
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const aparelho = /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Android" : "Computador"
  const { error } = await db().from("push_inscricoes").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, aparelho }, { onConflict: "endpoint" })
  if (error) throw new Error(error.message)
}

export async function desativarNotificacoes() {
  const sub = await inscricaoAtual()
  if (!sub) return
  await db().from("push_inscricoes").delete().eq("endpoint", sub.endpoint)
  await sub.unsubscribe()
}

/** Manda uma notificação de teste agora para os aparelhos inscritos */
export async function enviarTeste() {
  const r = await buscarComLogin("/api/enviar-lembretes?teste=1", { method: "POST" })
  const dados = (await r.json().catch(() => ({}))) as { erro?: string; aparelhos?: number; ok?: number }
  if (!r.ok) throw new Error(dados.erro ?? `Erro ${r.status}`)
  return dados
}

// ---------- Lembretes ----------

export function useLembretes(vinculo: VinculoLembrete) {
  const [campo, id] = Object.entries(vinculo)[0] ?? []
  return useQuery({
    queryKey: ["lembretes", campo, id],
    enabled: !!supabase && temLembretes() && !!id,
    queryFn: async () => {
      const { data, error } = await db().from("lembretes").select("*").eq(campo!, id!).order("quando")
      if (error) throw new Error(error.message)
      return (data ?? []) as Lembrete[]
    },
  })
}

/** Próximos lembretes (ainda não enviados) */
export function useProximosLembretes() {
  return useQuery({
    queryKey: ["lembretes", "proximos"],
    enabled: !!supabase && temLembretes(),
    queryFn: async () => {
      const { data, error } = await db().from("lembretes").select("*").is("enviado_em", null).order("quando").limit(30)
      if (error) throw new Error(error.message)
      return (data ?? []) as Lembrete[]
    },
  })
}

export function useInvalidarLembretes() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ["lembretes"] })
}

export async function criarLembrete(l: { titulo: string; corpo?: string | null; quando: Date; url?: string | null } & VinculoLembrete) {
  const { data, error } = await db()
    .from("lembretes")
    .insert({ ...l, quando: l.quando.toISOString() })
    .select("*")
    .single()
  if (error) throw new Error(error.message)
  return data as Lembrete
}

/** Editar: volta a ser enviado (se a nova hora ainda não passou, chega de novo) */
export async function atualizarLembrete(id: string, campos: { titulo?: string; corpo?: string | null; quando?: Date }) {
  const { error } = await db()
    .from("lembretes")
    .update({ ...campos, ...(campos.quando ? { quando: campos.quando.toISOString() } : {}), enviado_em: null })
    .eq("id", id)
  if (error) throw new Error(error.message)
}

/** Para de lembrar: apaga os lembretes ainda não enviados deste registro */
export async function pararLembretes(vinculo: VinculoLembrete) {
  const [campo, id] = Object.entries(vinculo)[0] ?? []
  if (!campo || !id) return 0
  const { data, error } = await db().from("lembretes").delete().eq(campo, id).is("enviado_em", null).select("id")
  if (error) throw new Error(error.message)
  return data?.length ?? 0
}

export async function excluirLembrete(id: string) {
  const { error } = await db().from("lembretes").delete().eq("id", id)
  if (error) throw new Error(error.message)
}
