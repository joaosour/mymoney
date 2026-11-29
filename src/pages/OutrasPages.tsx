import { BotMessageSquareIcon, CreditCardIcon, ListIcon, TrendingUpIcon } from "lucide-react"

import { EmBreve } from "@/components/layout/EmBreve"
import { PageHeader } from "@/components/layout/PageHeader"

export function LancamentosPage() {
  return (
    <>
      <PageHeader titulo="Lançamentos" descricao="Receitas e despesas da conta" />
      <EmBreve
        icon={ListIcon}
        titulo="Herdado do app atual"
        itens={[
          "Filtros por mês, tipo, status e busca",
          "Pagar, adiar e editar em lote",
          "Copiar lançamentos para outros meses",
          "Histórico de alterações",
        ]}
      />
    </>
  )
}

export function FaturasPage() {
  return (
    <>
      <PageHeader titulo="Faturas" descricao="Cartões, itens e parcelamentos" />
      <EmBreve
        icon={CreditCardIcon}
        titulo="Novidades"
        itens={[
          "Itens de cada fatura, com categoria e pessoal/empresa",
          "Mover compra para outra fatura (ex.: compra do dia 17 processada no dia 19)",
          "Parcelamentos: ao importar uma 7/12, gerar as parcelas seguintes",
          "Estornos vinculados à compra original",
          "Importar fatura em PDF/CSV",
        ]}
      />
    </>
  )
}

export function ProjecaoPage() {
  return (
    <>
      <PageHeader titulo="Projeção" descricao="Saldo dia a dia nos próximos 12 meses" />
      <EmBreve
        icon={TrendingUpIcon}
        titulo="Herdado do app atual"
        itens={[
          "Gráfico do saldo diário",
          "Saldo final e saldo mínimo de cada mês",
          "Relatório diário de entradas e saídas",
        ]}
      />
    </>
  )
}

export function AssistentePage() {
  return (
    <>
      <PageHeader titulo="Assistente" descricao="Pergunte sobre seus gastos" />
      <EmBreve
        icon={BotMessageSquareIcon}
        titulo="Chat com IA"
        itens={[
          "“Quanto gastei com delivery em outubro?”",
          "“Quais parcelas terminam este ano?”",
          "Respostas calculadas a partir dos seus dados no Supabase",
        ]}
      />
    </>
  )
}
