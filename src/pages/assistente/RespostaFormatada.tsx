import { Fragment } from "react"

/** **negrito** e nada mais: o texto da IA nunca vira HTML */
function comNegrito(t: string) {
  return t.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <Fragment key={i}>{p}</Fragment>))
}

/** Resposta da IA: parágrafos, tópicos com "-" e negrito */
export function RespostaFormatada({ texto }: { texto: string }) {
  return (
    <div className="space-y-1.5">
      {texto
        // O R$ não se separa do número na quebra de linha
        .replace(/R\$ (?=\d)/g, "R$\u00a0")
        .split("\n")
        .filter((l) => l.trim())
        .map((l, i) => {
          const topico = l.match(/^(\s*)(?:[-*•]|\d+[.)])\s+(.*)$/)
          if (topico)
            return (
              <div key={i} className={topico[1].length > 1 ? "flex gap-2 pl-4" : "flex gap-2"}>
                <span className="text-muted-foreground">•</span>
                <span className="min-w-0 flex-1">{comNegrito(topico[2])}</span>
              </div>
            )
          return <p key={i}>{comNegrito(l.replace(/^#+\s*/, ""))}</p>
        })}
    </div>
  )
}
