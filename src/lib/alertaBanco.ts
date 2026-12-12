// Notificação do alerta de banco (Pessoal × Empresa): quando um banco não vai dar conta da sua
// parte num dia, agenda um lembrete para alguns dias antes (padrão 3, às 09:00). Quem calcula é o
// app (ao abrir o Início, só no aparelho com notificações ativadas); quem entrega é o servidor
// (/api/enviar-lembretes manda os lembretes que chegaram na hora). Se o problema sumir, o lembrete
// pendente é apagado; se mudar o valor, é atualizado.
import { useEffect } from "react"

import { dataCurta, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { temLembretes } from "@/lib/hora"
import { inscricaoAtual } from "@/lib/notificacoes"
import { useNotificacoesAuto } from "@/lib/notificacoesAuto"
import type { ResumoUso, Uso } from "@/lib/pessoalEmpresa"
import { supabase } from "@/lib/supabase"

export const PREFIXO_ALERTA = "alerta-banco:"
export type ConfigAlertaBanco = { ativo: boolean; dias: number; hora: string }
export const ALERTA_BANCO_PADRAO: ConfigAlertaBanco = { ativo: true, dias: 3, hora: "09:00" }

export type LembretePlanejado = { chave: string; titulo: string; corpo: string; url: string; quando: string }

/** Data e hora locais → ISO (instante) */
const instante = (data: string, hora: string) => {
  const [y, m, d] = data.split("-").map(Number)
  const [h, mi] = hora.split(":").map(Number)
  return new Date(y, m - 1, d, h, mi).toISOString()
}

/** Lembretes que deveriam existir agora, um por banco com alerta (função pura, testada) */
export function planejarAlertas(resumo: Record<Uso, ResumoUso>, cfg: ConfigAlertaBanco, hoje: string, agoraISO: string): LembretePlanejado[] {
  if (!cfg.ativo) return []
  const lista: LembretePlanejado[] = []
  for (const u of ["pessoal", "empresa"] as Uso[]) {
    const r = resumo[u]
    const a = r.alerta
    if (!a || a.data < hoje) continue
    const outro = resumo[u === "pessoal" ? "empresa" : "pessoal"]
    // Alguns dias antes, no horário escolhido; se esse momento já passou, avisa agora
    let quando = instante(somarDias(a.data, -cfg.dias), cfg.hora)
    if (quando < agoraISO) quando = agoraISO
    const sobra = outro.menor.saldo > 0.005 ? ` O ${outro.banco.nome} tem sobra de até ${formatarMoeda(outro.menor.saldo)}.` : ""
    lista.push({
      chave: `${PREFIXO_ALERTA}${u}:${a.data}`,
      titulo: `${r.banco.nome} não dá conta em ${dataCurta(a.data)}`,
      corpo: `Faltam ${formatarMoeda(a.falta)} da parte ${u === "empresa" ? "da empresa" : "pessoal"}.${sobra} Toque para ver.`,
      url: `/projecao?aba=pessoal-empresa&dia=${a.data}`,
      quando,
    })
  }
  return lista
}

type Existente = { id: string; chave: string; titulo: string; corpo: string | null; quando: string; enviado_em: string | null }

/** Deixa os lembretes de alerta pendentes iguais ao planejado (cria, atualiza ou apaga) */
async function sincronizar(planejados: LembretePlanejado[]) {
  if (!supabase) return
  const { data, error } = await supabase.from("lembretes").select("id, chave, titulo, corpo, quando, enviado_em").like("chave", `${PREFIXO_ALERTA}%`)
  if (error) return
  const existentes = (data ?? []) as Existente[]
  const porChave = new Map(existentes.map((e) => [e.chave, e]))
  for (const p of planejados) {
    const e = porChave.get(p.chave)
    if (!e) {
      await supabase.from("lembretes").insert({ ...p, origem: "auto" })
    } else if (!e.enviado_em && (e.titulo !== p.titulo || e.corpo !== p.corpo || Math.abs(Date.parse(e.quando) - Date.parse(p.quando)) > 60_000)) {
      await supabase.from("lembretes").update({ titulo: p.titulo, corpo: p.corpo, quando: p.quando, url: p.url }).eq("id", e.id)
    }
  }
  // Problema resolvido (ou alerta mudou de dia): apaga o pendente que sobrou
  const validas = new Set(planejados.map((p) => p.chave))
  const sobrando = existentes.filter((e) => !e.enviado_em && !validas.has(e.chave)).map((e) => e.id)
  if (sobrando.length) await supabase.from("lembretes").delete().in("id", sobrando)
}

/** No Início: mantém os lembretes do alerta de banco em dia (só no aparelho que recebe notificações) */
export function useAgendarAlertasDeBanco(resumo: Record<Uso, ResumoUso> | null, hoje: string) {
  const { atual, carregando } = useNotificacoesAuto()
  const cfg = { ...ALERTA_BANCO_PADRAO, ...(atual.alertaBanco ?? {}) }
  const planejados = resumo ? planejarAlertas(resumo, cfg, hoje, new Date().toISOString()) : null
  // Assinatura do que mudaria (sem o "agora", que muda sempre)
  const assinatura = planejados ? planejados.map((p) => p.chave + p.corpo + p.titulo).join("|") + `|${cfg.ativo}${cfg.dias}${cfg.hora}` : null
  useEffect(() => {
    if (!planejados || carregando || !temLembretes()) return
    let cancelado = false
    void (async () => {
      // Só o aparelho inscrito nas notificações agenda (evita gravar a partir de qualquer navegador)
      if (!(await inscricaoAtual()) || cancelado) return
      await sincronizar(planejados).catch(() => undefined)
    })()
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assinatura, carregando])
}
