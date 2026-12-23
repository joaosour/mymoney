// Pergunta rápida de sim/não, chamada de qualquer lugar: `await perguntar({...})` devolve true/false.
// O componente <Perguntas /> fica montado uma vez no app (AppLayout).
import { useEffect, useState, useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type Pedido = {
  titulo: string
  descricao?: string
  sim?: string
  nao?: string
  /** Qual botão fica em destaque (o principal). Padrão: "sim" */
  destaque?: "sim" | "nao"
  /** Segundos de espera antes de o botão de confirmar liberar (confirmações perigosas) */
  espera?: number
  /** Terceiro botão (ex.: "Salvar rascunho"); a resposta vira "extra" */
  extra?: string
  /** Abre por cima da pergunta que já estiver na tela (que volta depois), em vez de respondê-la com "não" */
  porCima?: boolean
  responder: (v: boolean | "extra") => void
}

let atual: Pedido | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

export function perguntar(p: Omit<Pedido, "responder" | "extra">): Promise<boolean> {
  return perguntarComExtra(p).then((v) => v === true)
}

/** Como perguntar, com um terceiro botão (`extra`) que responde "extra" */
export function perguntarComExtra(p: Omit<Pedido, "responder">): Promise<boolean | "extra"> {
  return new Promise((resolver) => {
    // Uma pergunta por vez: se já houver uma aberta, ela é respondida como "não"
    // (com porCima, ela espera e volta depois)
    if (!p.porCima) while (atual) atual.responder(false)
    const anterior = atual
    atual = {
      ...p,
      responder: (v) => {
        atual = anterior
        avisar()
        resolver(v)
      },
    }
    avisar()
  })
}

function BotaoSim({ p }: { p: Pedido | null }) {
  const [restante, setRestante] = useState(p?.espera ?? 0)
  useEffect(() => {
    setRestante(p?.espera ?? 0)
    if (!p?.espera) return
    const id = setInterval(() => setRestante((r) => (r <= 1 ? (clearInterval(id), 0) : r - 1)), 1000)
    return () => clearInterval(id)
  }, [p])
  return (
    <Button variant={p?.destaque === "nao" ? "outline" : p?.espera ? "destructive" : "default"} disabled={restante > 0} onClick={() => p?.responder(true)}>
      {p?.sim ?? "Sim"}
      {restante > 0 ? ` (${restante})` : ""}
    </Button>
  )
}

export function Perguntas() {
  const p = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => atual,
    () => null,
  )
  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && p?.responder(false)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{p?.titulo}</DialogTitle>
          {p?.descricao && <DialogDescription className="break-words">{p.descricao}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button variant={p?.destaque === "nao" ? "default" : "outline"} onClick={() => p?.responder(false)}>
            {p?.nao ?? "Não"}
          </Button>
          {p?.extra && (
            <Button variant="outline" onClick={() => p.responder("extra")}>
              {p.extra}
            </Button>
          )}
          <BotaoSim p={p} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
