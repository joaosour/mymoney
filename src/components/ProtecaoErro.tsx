import { Component, type ErrorInfo, type ReactNode } from "react"
import { RotateCwIcon, TriangleAlertIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

/**
 * Se algo quebrar ao desenhar uma tela, mostra um aviso com "Tentar de novo"
 * em vez de derrubar o app inteiro (tela preta).
 */
export class ProtecaoErro extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null }

  static getDerivedStateFromError(erro: Error) {
    return { erro }
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("Erro na tela:", erro, info.componentStack)
  }

  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="mx-auto mt-10 grid max-w-md gap-4 rounded-xl border border-destructive/40 p-6 text-center">
        <TriangleAlertIcon className="mx-auto size-8 text-amber-400" />
        <div>
          <p className="font-semibold">Algo deu errado nesta tela</p>
          <p className="mt-1 text-sm break-words text-muted-foreground">{this.state.erro.message}</p>
        </div>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={() => this.setState({ erro: null })}>
            Tentar de novo
          </Button>
          <Button onClick={() => window.location.reload()}>
            <RotateCwIcon /> Recarregar
          </Button>
        </div>
      </div>
    )
  }
}
