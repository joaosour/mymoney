import {
  BotMessageSquareIcon,
  BriefcaseIcon,
  CalendarDaysIcon,
  TagsIcon,
  CreditCardIcon,
  LayoutDashboardIcon,
  ListIcon,
  ReceiptTextIcon,
  RepeatIcon,
  SettingsIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react"

export type ItemNavegacao = {
  to: string
  label: string
  icon: LucideIcon
}

/** Abas principais: aparecem na barra inferior do celular. */
export const navegacao: ItemNavegacao[] = [
  { to: "/", label: "Início", icon: LayoutDashboardIcon },
  { to: "/lancamentos", label: "Lançamentos", icon: ListIcon },
  { to: "/extrato", label: "Extrato", icon: ReceiptTextIcon },
  { to: "/faturas", label: "Faturas", icon: CreditCardIcon },
]

/** Demais áreas: no celular ficam no botão "Mais"; no desktop, na barra lateral. */
export const navegacaoMais: ItemNavegacao[] = [
  { to: "/projecao", label: "Projeção", icon: TrendingUpIcon },
  { to: "/calendario", label: "Calendário", icon: CalendarDaysIcon },
  { to: "/classificar", label: "Classificar despesas", icon: TagsIcon },
  { to: "/empresa", label: "Empresa (iPhones)", icon: BriefcaseIcon },
  { to: "/recorrencias", label: "Recorrências", icon: RepeatIcon },
  { to: "/configuracoes", label: "Configurações", icon: SettingsIcon },
  { to: "/assistente", label: "Assistente", icon: BotMessageSquareIcon },
]
