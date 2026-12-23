// Aviso padrão depois de uma ação que mexe em várias coisas (pagar fatura, devolver empréstimo...):
// lista o que foi feito, oferece "Desfazer" (que volta tudo junto) e oferece atualizar o saldo
// informado do banco de cada conta que mudou — uma oferta por conta, já somando tudo.
import { ListaAviso } from "@/components/ListaAviso"
import { toast } from "sonner"

import { lerCache } from "@/lib/cacheLocal"
import { recarregarTudo } from "@/lib/desfazer"
import type { Delta } from "@/lib/emprestimos"
import { avisarLancado } from "@/lib/lancados"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

const r2 = (v: number) => Math.round(v * 100) / 100

/** Oferece atualizar o saldo do banco de cada conta que mudou (somando os movimentos da mesma conta) */
export function avisarSaldos(deltas: Delta[], descricao: string) {
  const por = new Map<string, number>()
  for (const d of deltas) por.set(d.contaId, r2((por.get(d.contaId) ?? 0) + d.delta))
  for (const [contaId, delta] of por) avisarLancado({ tipo: "conta", contaId, delta, descricao })
}

export function avisarFeito({
  mensagem,
  linhas,
  deltas = [],
  descricaoSaldo,
  desfazer,
}: {
  mensagem: string
  linhas: string[]
  deltas?: Delta[]
  descricaoSaldo: string
  desfazer?: (() => Promise<unknown>) | null
}) {
  avisarSaldos(deltas, descricaoSaldo)
  const segundos = Math.max(8, lerCache<{ tempoDesfazer?: number }>("configuracoes")?.tempoDesfazer ?? 5)
  toast.success(mensagem, {
    description: linhas.length ? <ListaAviso linhas={linhas} /> : undefined,
    duration: segundos * 1000,
    action: desfazer
      ? botaoDesfazer(mensagem, () =>
            void toast.promise(
              desfazer()
                .then(() => recarregarTudo())
                // Os saldos voltam: oferece tirar do banco o que tinha sido somado
                .then(() => avisarSaldos(deltas.map((d) => ({ ...d, delta: -d.delta })), `Desfeito: ${descricaoSaldo}`)),
              { loading: "Desfazendo...", success: "Desfeito: tudo voltou como estava", error: (e: Error) => `Não foi possível desfazer: ${e.message}` },
            ))
      : undefined,
  })
}
