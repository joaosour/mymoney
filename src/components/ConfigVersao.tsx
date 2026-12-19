// Versão aberta no aparelho e atualização na hora (sem esperar a próxima abertura).
import { useState } from "react"
import { Loader2Icon, RefreshCwIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { baixarTudoDeNovo, buscarVersaoNova, versaoAberta } from "@/lib/versaoNova"

const publicada = new Date(parseInt(__VERSAO__, 36)).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

export function ConfigVersao() {
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null)

  async function procurar() {
    setOcupado(true)
    setAviso(null)
    try {
      if (await buscarVersaoNova()) {
        setAviso({ texto: "Versão nova baixada. Abrindo…" })
        window.location.reload()
        return
      }
      setAviso({ texto: "Você já está na versão mais nova." })
    } catch (e) {
      setAviso({ texto: `Não deu para baixar a versão nova: ${(e as Error).message}.`, erro: true })
    }
    setOcupado(false)
  }
  async function deNovo() {
    setOcupado(true)
    try {
      await baixarTudoDeNovo()
    } catch (e) {
      setAviso({ texto: `${(e as Error).message}. Tente com uma internet melhor.`, erro: true })
      setOcupado(false)
    }
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm">
        Publicada em {publicada} <span className="text-xs text-muted-foreground">· {versaoAberta() ?? "desenvolvimento"}</span>
      </p>
      <Button variant="outline" size="sm" className="justify-self-start" disabled={ocupado} onClick={() => void procurar()}>
        {ocupado ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} {ocupado ? "Procurando…" : "Atualizar agora"}
      </Button>
      {aviso && (
        <p aria-live="polite" className={aviso.erro ? "text-xs text-amber-300" : "text-xs text-muted-foreground"}>
          {aviso.texto}
        </p>
      )}
      {aviso?.erro && (
        <Button variant="outline" size="sm" className="justify-self-start" disabled={ocupado} onClick={() => void deNovo()}>
          Baixar o app de novo
        </Button>
      )}
    </div>
  )
}
