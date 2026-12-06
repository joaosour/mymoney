import { Component, type ErrorInfo, type ReactNode } from "react"
import { RotateCwIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { ehErroDeVersao, recarregarParaVersaoNova } from "@/lib/versaoNova"

/**
 * Se algo quebrar ao desenhar uma tela, mostra um aviso com "Tentar de novo"
 * em vez de derrubar o app inteiro (tela preta).
 * - Parte do app de uma versão antiga (saiu versão nova com o app aberto): recarrega sozinho.
 * - `discreto`: para o que fica montado por cima de tudo (formulários globais): não desenha nada,
 *   só avisa, e o resto do app continua funcionando (volta a tentar ao trocar de tela).
 */
export class ProtecaoErro extends Component<{ children: ReactNode; discreto?: boolean; /** Mudou (ex.: trocou de tela): tenta de novo */ reiniciarCom?: unknown }, { erro: Error | null }> {
  state = { erro: null as Error | null }

  static getDerivedStateFromError(erro: Error) {
    return { erro }
  }

  componentDidUpdate(antes: { reiniciarCom?: unknown }) {
    if (this.state.erro && antes.reiniciarCom !== this.props.reiniciarCom) this.setState({ erro: null })
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("Erro na tela:", erro, info.componentStack)
    if (ehErroDeVersao(erro) && recarregarParaVersaoNova()) return
    if (this.props.discreto) {
      toast.error("Não foi possível abrir esta parte", {
        description: erro.message,
        action: { label: "Recarregar", onClick: () => window.location.reload() },
        duration: 10_000,
      })
    }
  }

  render() {
    if (!this.state.erro) return this.props.children
    if (this.props.discreto) return null
    const versao = ehErroDeVersao(this.state.erro)
    return (
      <div className="mx-auto mt-10 grid max-w-md gap-4 rounded-xl border border-destructive/40 p-6 text-center">
        <TriangleAlertIcon className="mx-auto size-8 text-amber-400" />
        <div>
          <p className="font-semibold">{versao ? "Saiu uma versão nova do app" : "Algo deu errado nesta tela"}</p>
          <p className="mt-1 text-sm break-words text-muted-foreground">{versao ? "Recarregue para usar a versão nova." : this.state.erro.message}</p>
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
