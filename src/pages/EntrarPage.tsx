// Tela de login: aparece no lugar do app inteiro enquanto não houver sessão (o endereço pedido é mantido)
import { useState } from "react"
import { EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { entrar } from "@/lib/login"

export function EntrarPage() {
  const [usuario, setUsuario] = useState("")
  const [senha, setSenha] = useState("")
  const [mostrar, setMostrar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [entrando, setEntrando] = useState(false)

  async function enviar() {
    if (entrando) return
    setErro(null)
    setEntrando(true)
    try {
      await entrar(usuario, senha)
      // Recomeça já logado: volta para a tela e o formulário que estavam abertos
      window.location.reload()
    } catch (e) {
      setErro((e as Error).message)
      setEntrando(false)
    }
  }

  return (
    <main id="raiz-app" className="fixed inset-0 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid min-h-full w-full max-w-xs content-center gap-6 px-4 py-10">
        <div className="grid justify-items-center gap-3 text-center">
          <img src="/icone.svg" alt="" className="size-14 rounded-2xl" />
          <h1 className="text-xl font-semibold">MyMoney</h1>
        </div>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void enviar()
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="login-usuario">Usuário</Label>
            <Input id="login-usuario" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={usuario} onChange={(e) => setUsuario(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="login-senha">Senha</Label>
            <div className="relative">
              <Input id="login-senha" name="password" type={mostrar ? "text" : "password"} autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className="pr-10" />
              <button type="button" aria-label={mostrar ? "Esconder a senha" : "Mostrar a senha"} onClick={() => setMostrar(!mostrar)} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground">
                {mostrar ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
              </button>
            </div>
          </div>
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <Button type="submit" disabled={entrando || !usuario.trim() || !senha}>
            {entrando && <Loader2Icon className="animate-spin" />}
            {entrando ? "Entrando..." : "Entrar"}
          </Button>
        </form>
      </div>
    </main>
  )
}
