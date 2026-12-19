// "Gastei 45 no mercado" dito na conversa: o app lê a frase sozinho (sem IA, sem gastar a cota) e
// mostra o que entendeu. Só entra no controle quando você confere e salva na adição rápida.
import { useMemo, useState } from "react"
import { CheckIcon } from "lucide-react"

import { ForaDaqui, LinhaDaFrase, type ItemMostrado } from "@/components/FraseRapida"
import { Button } from "@/components/ui/button"
import { useConfiguracoes } from "@/lib/api-extrato"
import type { Fala } from "@/lib/assistente/conversa"
import { abrePorLocal } from "@/lib/locais"
import { ultimasSalvas } from "@/lib/preenchimentoRapido"
import { abrirRapidaComFrase } from "@/lib/rascunhoRapida"
import { useFrase } from "@/lib/useFrase"

export function LancamentoContado({ fala, lancar: { hoje, salvos = 0, total = 0 }, onPergunta }: { fala: Fala; lancar: NonNullable<Fala["lancar"]>; /** Era uma pergunta: manda para a IA */ onPergunta?: () => void }) {
  const [ultimas] = useState(ultimasSalvas)
  const { ler, daFrase, completar } = useFrase(!salvos, ultimas)
  const cfg = useConfiguracoes().data?.adicaoRapida
  const modoDoFormulario = cfg && abrePorLocal(cfg) ? (cfg.modoLocal ?? "conta") : cfg?.abrir === "cartao" ? "cartao" : "conta"
  const leitura = useMemo(() => (salvos ? null : ler(fala.texto, hoje)), [salvos, ler, fala.texto, hoje])
  const itens = useMemo(
    () =>
      (leitura?.itens ?? []).map((x, k): ItemMostrado => {
        const { modo, campos } = daFrase(x, modoDoFormulario, hoje)
        return { ...campos, ...completar(modo, campos).valores, id: String(k), modo, faltam: x.falta }
      }),
    [leitura, daFrase, completar, modoDoFormulario, hoje],
  )

  if (salvos)
    return (
      <p className="flex items-center gap-1.5 text-xs text-emerald-300">
        <CheckIcon className="size-3.5 shrink-0" strokeWidth={3} />
        {salvos < total ? `${salvos} de ${total} salvos. O resto está na adição rápida.` : total > 1 ? `${total} lançamentos salvos` : "Lançamento salvo"}
      </p>
    )
  return (
    <div className="grid w-full max-w-sm gap-2.5 rounded-2xl rounded-br-md border border-sky-500/40 bg-sky-500/10 p-3">
      {leitura?.foraDaqui ? <ForaDaqui qual={leitura.foraDaqui} /> : itens.map((x) => <LinhaDaFrase key={x.id} item={x} semCategoria={false} />)}
      <div className="flex flex-wrap gap-2">
        {!leitura?.foraDaqui && (
          <Button size="sm" onClick={() => abrirRapidaComFrase({ texto: fala.texto, hoje, fala: fala.id })}>
            <CheckIcon /> Conferir e salvar
          </Button>
        )}
        {onPergunta && (
          <Button size="sm" variant="outline" onClick={onPergunta}>
            Era uma pergunta
          </Button>
        )}
      </div>
    </div>
  )
}
