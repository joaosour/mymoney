// Fluxo dos formulários completos: por quais campos o "Próximo" passa, em que ordem, e se há revisão.
import { useState } from "react"
import { Settings2Icon } from "lucide-react"
import { toast } from "sonner"

import { Passos } from "@/components/ConfigAdicaoRapida"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { FLUXO_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigFluxo as Config, type PassoForm } from "@/lib/api-extrato"

const TODOS: Record<"conta" | "cartao", PassoForm[]> = {
  conta: ["descricao", "valor", "data", "hora", "conta", "tipo", "categoria", "entidade", "situacao", "observacao", "etiquetas"],
  cartao: ["descricao", "valor", "data", "hora", "cartao", "categoria", "entidade", "apelido", "etiquetas"],
}
const AJUDA = "“Próximo” passa pelos ligados, nesta ordem. Os desligados continuam no formulário, a um toque."

export function ConfigFluxo({ so }: { so?: "conta" | "cartao" }) {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const c = config.data?.fluxoFormulario ?? FLUXO_PADRAO
  const gravar = (novo: Config, msg?: string) =>
    void salvar
      .mutateAsync({ chave: "fluxo_formulario", valor: novo })
      .then(() => msg && toast.success(msg))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
  return (
    <div className="grid gap-4">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Revisar antes de salvar
          <span className="block text-xs text-muted-foreground">Mostra tudo o que vai ser gravado; tocar numa linha volta ao campo.</span>
        </span>
        <Switch checked={c.revisao} onCheckedChange={(v) => gravar({ ...c, revisao: v })} />
      </label>
      {so !== "cartao" && <Passos titulo="Novo lançamento (conta)" ajuda={AJUDA} todos={TODOS.conta} escolhidos={c.conta} noFim onChange={(l) => gravar({ ...c, conta: l as PassoForm[] })} />}
      {so !== "conta" && <Passos titulo="Compra no cartão" ajuda={AJUDA} todos={TODOS.cartao} escolhidos={c.cartao} noFim onChange={(l) => gravar({ ...c, cartao: l as PassoForm[] })} />}
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => gravar({ ...c, ...(so ? { [so]: FLUXO_PADRAO[so] } : { conta: FLUXO_PADRAO.conta, cartao: FLUXO_PADRAO.cartao }) }, "Fluxo padrão restaurado")}>
        Restaurar fluxo padrão
      </Button>
    </div>
  )
}

/** Engrenagem no título do formulário: ajusta o fluxo ali mesmo, sem perder o que foi preenchido */
export function BotaoFluxo({ modo }: { modo: "conta" | "cartao" }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label="Configurar o fluxo do formulário"
        title="Configurar o fluxo do formulário"
        className="-my-2 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground active:scale-95 [&_svg]:size-[18px]"
      >
        <Settings2Icon />
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Fluxo do formulário</DialogTitle>
            <DialogDescription>Por quais campos passar ao lançar. Vale na hora.</DialogDescription>
          </DialogHeader>
          <ConfigFluxo so={modo} />
          <DialogFooter>
            <Button type="button" onClick={() => setAberto(false)}>
              Pronto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
