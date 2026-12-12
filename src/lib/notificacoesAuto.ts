// Avisos automáticos (Mais → Notificações). Guardados em configuracoes "notificacoes_auto" e
// lidos pela função /api/enviar-lembretes (que roda a cada minuto). Mesmo formato lá.
import { useConfiguracoes, useSalvarConfiguracao } from "@/lib/api-extrato"

export type RegraLembrete =
  | { tipo: "dias_antes"; dias: number; hora: string }
  | { tipo: "no_dia"; hora: string }
  /** Só para quem tem hora; sem hora, usa as regras por dia */
  | { tipo: "horas_antes"; horas: number }

/** Aviso de todo dia: um ou mais horários (`horas`); `hora` fica como o 1º (formato antigo) */
export type AvisoDiario = { ativo: boolean; hora: string; horas?: string[] }
export const horasDoAviso = (a: AvisoDiario) => (a.horas?.length ? a.horas : [a.hora])

export type NotificacoesAuto = {
  /** Fuso do aparelho (para os horários baterem com o seu relógio) */
  fuso: string
  resumoDia: AvisoDiario
  saldos: AvisoDiario
  atrasados: AvisoDiario
  previstos: { ativo: boolean; alcance: "recorrentes" | "todos"; regras: RegraLembrete[] }
  faturas: { ativo: boolean; regras: RegraLembrete[] }
  /** Alerta de banco do Pessoal × Empresa: dias antes e horário (lib/alertaBanco) */
  alertaBanco?: { ativo: boolean; dias: number; hora: string }
  /** Orçamento: avisa quando uma categoria passa de cada limite (% do orçado), uma vez por mês */
  orcamento?: { ativo: boolean; limites: number[] }
  /** Registros (transação, recorrência ou fatura) que não devem mais gerar avisos */
  silenciados: string[]
}

export const NOTIFICACOES_PADRAO: NotificacoesAuto = {
  fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo",
  resumoDia: { ativo: false, hora: "21:00" },
  saldos: { ativo: false, hora: "20:00" },
  atrasados: { ativo: false, hora: "09:00" },
  previstos: {
    ativo: false,
    alcance: "recorrentes",
    regras: [
      { tipo: "dias_antes", dias: 1, hora: "09:00" },
      { tipo: "horas_antes", horas: 1 },
    ],
  },
  faturas: {
    ativo: false,
    regras: [
      { tipo: "dias_antes", dias: 2, hora: "09:00" },
      { tipo: "no_dia", hora: "09:00" },
    ],
  },
  silenciados: [],
}

export function useNotificacoesAuto() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const salvo = (config.data as unknown as { notificacoesAuto?: Partial<NotificacoesAuto> } | undefined)?.notificacoesAuto
  const atual: NotificacoesAuto = { ...NOTIFICACOES_PADRAO, ...(salvo ?? {}) }
  const gravar = (novo: NotificacoesAuto) =>
    // O fuso sempre do aparelho que salvou
    salvar.mutateAsync({ chave: "notificacoes_auto", valor: { ...novo, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || novo.fuso } })
  return { atual, gravar, carregando: config.isLoading }
}

export function descreverRegra(r: RegraLembrete) {
  if (r.tipo === "dias_antes") return `${r.dias} dia${r.dias > 1 ? "s" : ""} antes, às ${r.hora}`
  if (r.tipo === "no_dia") return `No dia, às ${r.hora}`
  return `${r.horas}h antes (registros com hora)`
}
