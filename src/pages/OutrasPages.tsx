import { BotMessageSquareIcon } from "lucide-react"

import { EmBreve } from "@/components/layout/EmBreve"
import { PageHeader } from "@/components/layout/PageHeader"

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
