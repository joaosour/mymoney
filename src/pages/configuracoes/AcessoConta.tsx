// Configurações → Perfil: trocar a senha e sair do app
import { useState } from "react"
import { LogOutIcon } from "lucide-react"
import { toast } from "sonner"

import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { nomeDoUsuario, trocarSenha } from "@/lib/login"
import { sair } from "@/lib/sair"

export async function pedirParaSair() {
  const ok = await perguntar({
    titulo: "Sair do MyMoney?",
    descricao: "Os rascunhos guardados neste aparelho são apagados e ele deixa de receber notificações (dá para ativar de novo depois de entrar). Seus registros continuam salvos.",
    sim: "Sair",
    nao: "Cancelar",
  })
  if (!ok) return
  const aviso = toast.loading("Saindo...")
  await sair().finally(() => toast.dismiss(aviso))
}

export function AcessoConta() {
  const [aberto, setAberto] = useState(false)
  const [atual, setAtual] = useState("")
  const [nova, setNova] = useState("")
  const [repetida, setRepetida] = useState("")
  const [salvando, setSalvando] = useState(false)
  const problema = nova && nova.length < 6 ? "Use pelo menos 6 caracteres" : repetida && repetida !== nova ? "As senhas novas não são iguais" : null

  function fechar() {
    setAberto(false)
    setAtual("")
    setNova("")
    setRepetida("")
  }
  async function enviar() {
    setSalvando(true)
    try {
      await trocarSenha(atual, nova)
      toast.success("Senha trocada")
      fechar()
    } catch (e) {
      toast.error("Não foi possível trocar a senha", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-sm font-medium">Acesso{nomeDoUsuario() && `: ${nomeDoUsuario()}`}</CardTitle>
        <p className="text-xs text-muted-foreground">O login fica guardado neste aparelho, mesmo quando o app atualiza.</p>
      </CardHeader>
      <CardContent className="grid gap-3">
        {aberto ? (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void enviar()
            }}
          >
            <div className="grid gap-2">
              <Label htmlFor="senha-atual">Senha atual</Label>
              <Input id="senha-atual" type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="senha-nova">Senha nova</Label>
              <Input id="senha-nova" type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="senha-repetida">Repita a senha nova</Label>
              <Input id="senha-repetida" type="password" autoComplete="new-password" value={repetida} onChange={(e) => setRepetida(e.target.value)} />
            </div>
            {problema && <p className="text-xs text-destructive">{problema}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={fechar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={salvando || !atual || !nova || repetida !== nova || !!problema}>
                {salvando ? "Trocando..." : "Trocar senha"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAberto(true)}>
              Trocar senha
            </Button>
            <Button variant="outline" className="text-destructive" onClick={() => void pedirParaSair()}>
              <LogOutIcon /> Sair
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
