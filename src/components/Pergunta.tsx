// Pergunta rápida de sim/não, chamada de qualquer lugar: `await perguntar({...})` devolve true/false.
// O componente <Perguntas /> fica montado uma vez no app (AppLayout).
import { useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type Pedido = {
  titulo: string
  descricao?: string
  sim?: string
  nao?: string
  /** Qual botão fica em destaque (o principal). Padrão: "sim" */
  destaque?: "sim" | "nao"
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
          <Button variant={p?.destaque === "nao" ? "outline" : "default"} onClick={() => p?.responder(true)}>
            {p?.sim ?? "Sim"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
