import {
  BotMessageSquareIcon,
  CreditCardIcon,
  LayoutDashboardIcon,
  ListIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react"

export type ItemNavegacao = {
  to: string
  label: string
  icon: LucideIcon
}

export const navegacao: ItemNavegacao[] = [
  { to: "/", label: "Início", icon: LayoutDashboardIcon },
  { to: "/lancamentos", label: "Lançamentos", icon: ListIcon },
  { to: "/faturas", label: "Faturas", icon: CreditCardIcon },
  { to: "/projecao", label: "Projeção", icon: TrendingUpIcon },
  { to: "/assistente", label: "Assistente", icon: BotMessageSquareIcon },
]
