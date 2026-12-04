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
  responder: (v: boolean) => void
}

let atual: Pedido | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

export function perguntar(p: Omit<Pedido, "responder">): Promise<boolean> {
  return new Promise((resolver) => {
    // Uma pergunta por vez: se já houver uma aberta, ela é respondida como "não"
    atual?.responder(false)
    atual = {
      ...p,
      responder: (v) => {
        atual = null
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
          <BotaoSim p={p} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
