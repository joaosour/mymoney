import { useState } from "react"
import { ImageIcon, Trash2Icon } from "lucide-react"
import { BuscaLogo } from "@/components/BuscaLogo"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { chaveNome } from "@/lib/categorias"
import { LogoMarca, LogoTransacao, marcaDe, useRegrasLogo, useSalvarRegraLogo } from "@/lib/logos"
import type { Transacao } from "@/lib/tipos"

/** Texto sugerido para reconhecer a loja: tira prefixos de banco ("Pix enviado ·", "Débito ·", "IFD*"...). */
function sugerirPadrao(t: Transacao) {
  const base = t.descricao.split(" · ").slice(-1)[0]
  return chaveNome(base.replace(/^[a-z]{2,4}\s?\*\s?/i, "")).split(" ").slice(0, 2).join(" ")
}

/** Campo "Logo" da tela do registro: mostra o atual e abre a escolha. */
export function CampoLogo({ item }: { item: Transacao }) {
  const [aberto, setAberto] = useState(false)
  const regras = useRegrasLogo()
  const marca = marcaDe(item, regras)
  return (
    <>
      <div className="flex min-w-0 items-center gap-3 rounded-lg border p-2.5">
        <LogoTransacao item={item} reserva={<span className="flex size-8 items-center justify-center rounded-lg bg-muted"><ImageIcon className="size-4 text-muted-foreground" /></span>} />
        <span className="min-w-0 flex-1 text-sm">
          {marca ? marca.nome : "Sem logo (usa o ícone da categoria)"}
          <span className="block text-xs text-muted-foreground">Vale para este e os próximos registros parecidos</span>
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => setAberto(true)}>
          Trocar
        </Button>
      </div>
      <EscolherLogoDialog aberto={aberto} item={item} onFechar={() => setAberto(false)} />
    </>
  )
}

export function EscolherLogoDialog({ aberto, item, onFechar }: { aberto: boolean; item: Transacao; onFechar: () => void }) {
  const regras = useRegrasLogo()
  const { salvarRegra, removerRegra, isPending } = useSalvarRegraLogo()
  const [site, setSite] = useState("")
  const regraAtual = regras.find((r) => chaveNome(`${item.apelido ?? ""} ${item.descricao}`).includes(chaveNome(r.padrao.replace(/^\^/, ""))))
  const [padrao, setPadrao] = useState(regraAtual?.padrao ?? sugerirPadrao(item))

  async function escolher(dominio: string, nome: string) {
    if (!chaveNome(padrao)) {
      toast.error("Diga qual texto da descrição identifica a loja")
      return
    }
    try {
      await salvarRegra({ padrao: padrao.trim(), dominio, nome })
      toast.success(dominio ? `Logo de ${nome} aplicado` : "Sem logo: usa o ícone da categoria", {
        description: `Para todos os registros com “${padrao.trim()}” na descrição`,
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Logo do registro</DialogTitle>
          <DialogDescription>Escolha a marca. Os registros atuais e futuros com o mesmo texto ganham o mesmo logo.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-1.5">
          <Label htmlFor="logo-padrao">Aplicar em registros que contêm</Label>
          <Input id="logo-padrao" value={padrao} onChange={(e) => setPadrao(e.target.value)} placeholder="ex.: ifood" />
          <p className="text-[11px] text-muted-foreground">Descrição deste: {item.descricao}</p>
        </div>

        <BuscaLogo
          termoInicial=""
          escolhido={regraAtual?.dominio}
          onEscolher={(d, n) => void escolher(d, n)}
        />

        <div className="grid gap-1.5">
          <Label htmlFor="logo-site">Não achou? Use o site da loja</Label>
          <div className="flex gap-2">
            <Input id="logo-site" value={site} onChange={(e) => setSite(e.target.value)} placeholder="ex.: recargapay.com.br" inputMode="url" />
            {site.includes(".") && (
              <LogoMarca dominio={site.trim().replace(/^https?:\/\//, "").split("/")[0]} nome={site} className="size-9" />
            )}
            <Button
              type="button"
              variant="secondary"
              disabled={!site.includes(".") || isPending}
              onClick={() => {
                const dominio = site.trim().replace(/^https?:\/\//, "").split("/")[0]
                void escolher(dominio, dominio)
              }}
            >
              Usar
            </Button>
          </div>
        </div>

        <DialogFooter className="flex-row flex-wrap">
          {regraAtual && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-destructive"
              onClick={() =>
                removerRegra(regraAtual.padrao)
                  .then(() => {
                    toast.success("Logo escolhido removido")
                    onFechar()
                  })
                  .catch((e: Error) => toast.error("Não foi possível remover", { description: e.message }))
              }
            >
              <Trash2Icon /> Remover escolha
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => void escolher("", "Sem logo")}>
            Só o ícone da categoria
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
