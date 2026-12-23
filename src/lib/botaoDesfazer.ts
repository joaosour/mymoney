// O "Desfazer" dos avisos. O aviso aparece no topo, onde é fácil encostar sem querer, então o botão
// só pergunta: quem desfaz é o "Sim, desfazer". Todo aviso com Desfazer usa este botão.
import { perguntar } from "@/components/Pergunta"

/** `oQue`: o que foi feito e será desfeito. `efeito`: o que acontece ao confirmar. */
export function botaoDesfazer(oQue: string, desfazer: () => unknown, efeito = "Tudo volta como estava antes.") {
  return {
    label: "Desfazer",
    onClick: () =>
      void perguntar({
        titulo: "Desfazer esta ação?",
        descricao: `${oQue.replace(/[.?!]?$/, ".")} ${efeito}`,
        sim: "Sim, desfazer",
        nao: "Não, manter",
        destaque: "nao",
        // Se já houver outra pergunta na tela, ela continua depois desta
        porCima: true,
      }).then((ok) => (ok ? desfazer() : undefined)),
  }
}
