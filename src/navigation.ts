import {
  BellRingIcon,
  PiggyBankIcon,
  GaugeIcon,
  ZapIcon,
  BellIcon,
  ScaleIcon,
  BotMessageSquareIcon,
  HistoryIcon,
  ListChecksIcon,
  SparklesIcon,
  BoxesIcon,
  HandCoinsIcon,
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
  { to: "/classificar", label: "Classificar registros", icon: TagsIcon },
  { to: "/brick", label: "Brick (iPhones)", icon: BoxesIcon },
  { to: "/acerto", label: "Acerto de contas", icon: HandCoinsIcon },
  { to: "/orcamento", label: "Orçamento", icon: GaugeIcon },
  { to: "/reserva", label: "Reserva financeira", icon: PiggyBankIcon },
  { to: "/flash", label: "Flash (benefício)", icon: ZapIcon },
  { to: "/recorrencias", label: "Recorrências", icon: RepeatIcon },
  { to: "/configuracoes", label: "Configurações", icon: SettingsIcon },
  { to: "/pendencias", label: "Pendências", icon: BellRingIcon },
  { to: "/notificacoes", label: "Notificações", icon: BellIcon },
  { to: "/conferencia", label: "Conferir saldos", icon: ScaleIcon },
  { to: "/atividade", label: "Atividade recente", icon: HistoryIcon },
  { to: "/funcionalidades", label: "Funcionalidades", icon: ListChecksIcon },
  { to: "/novidades", label: "Novidades (changelog)", icon: SparklesIcon },
  { to: "/assistente", label: "Assistente", icon: BotMessageSquareIcon },
]

/** Descrição curta mostrada embaixo do título de cada tela. */
export const DESCRICOES = {
  inicio: "Resumo do mês: saldos, gastos, cartões, iPhone e últimos movimentos. Toque em qualquer número para ver de onde ele vem.",
  lancamentos: "Receitas e despesas das contas, previstas e confirmadas: lance, repita todo mês e pague faturas.",
  extrato: "O que já aconteceu nas contas: importe extratos, adicione entradas e saídas e veja o saldo dia a dia.",
  faturas: "Faturas de cada cartão: compras, parcelas, estornos, vencimento e pagamento. Importe faturas em PDF ou CSV.",
  projecao: "Saldo dia a dia daqui para frente. Por banco: o saldo real de cada banco. Pessoal × Empresa: cada banco pagando a sua parte, com repasses e alertas.",
  calendario: "Movimentos e vencimentos por dia: veja o mês inteiro, navegue dia a dia ou em lista.",
  classificar: "Revise despesas e receitas uma a uma ou várias de uma vez: nome, categoria e observação.",
  brick: "iPhones da empresa: painel por período, estoque, vendas, pedidos de fornecedor e uso pessoal do dinheiro da empresa.",
  recorrencias: "Assinaturas, contas fixas e receitas mensais: veja, ajuste ou cancele.",
  configuracoes: "Contas, cartões, categorias, bancos, modo do app e preferências.",
  assistente: "Pergunte do seu jeito, por texto ou áudio, ou conte um gasto (“mercado 45 ontem”). Nada é salvo sem você conferir.",
  funcionalidades: "Tudo o que o app já faz, organizado por área.",
  novidades: "O que mudou em cada atualização, da mais recente para a mais antiga.",
  atividade: "O que você adicionou, alterou ou excluiu por último, com opção de desfazer.",
  conferencia: "O saldo que você vê no banco ao lado do que o app calcula, para achar o que falta lançar. Toque no cartão para abrir o extrato ou a fatura.",
  acerto: "Quem está devendo para quem: empréstimos entre suas contas (empresa x pessoal) ou com outras pessoas. Separado por nível (A certeza, B talvez, C sem pressa, D ignorado), com previsão de pagamento e os registros ligados.",
  notificacoes: "Lembretes e avisos no celular: resumo do dia, saldo dos bancos, atrasados, previstos e faturas.",
  pendencias: "Contas e receitas previstas que já venceram ou vencem hoje: pague, ajuste o valor ou adie.",
} as const
