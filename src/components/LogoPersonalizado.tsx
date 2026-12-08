// Personalização de logo (banco, conta ou cartão): logo de um site, imagem própria, cor de fundo
// e encaixe. `CamposLogo` são os campos; `CampoLogoProprio` é a linha "Logo desta conta/cartão"
// dos formulários, que abre os campos numa folha e salva na hora.
import { useState } from "react"
import { ImageUpIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo, ImagemBanco, visualDoLogo } from "@/components/BancoLogo"
import { BuscaLogo } from "@/components/BuscaLogo"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useConfiguracoes, useSalvarConfiguracao, type VisualBanco } from "@/lib/api-extrato"
import { apagarLogoDoBucket, guardarImagemDoLogo, logoDoLink, otimizarLogo, pesoKb } from "@/lib/logoBanco"
import { cn } from "@/lib/utils"

export type LogoEscolhido = { dominio: string | null; imagem: string | null; fundo: string | null; margem: boolean | null }

export const logoDe = (v: VisualBanco | undefined, dominioPadrao?: string): LogoEscolhido => ({
  dominio: v?.dominio ?? dominioPadrao ?? null,
  imagem: v?.imagem ?? null,
  fundo: v?.fundo ?? null,
  margem: v?.margem ?? null,
})

export const temLogo = (l: LogoEscolhido) => !!l.imagem || !!l.dominio

/** O que vai para as configurações (só o que foi escolhido) */
export const visualDe = (l: LogoEscolhido): VisualBanco => ({
  modo: "logo",
  ...(l.dominio ? { dominio: l.dominio } : {}),
  ...(l.imagem ? { imagem: l.imagem } : {}),
  ...(l.fundo ? { fundo: l.fundo } : {}),
  ...(l.margem != null ? { margem: l.margem } : {}),
})

/**
 * Salvar um logo: a imagem nova sobe para o bucket (fica só o endereço) e, depois de gravar, a
 * imagem antiga que saiu de uso é apagada de lá. `gravar` recebe o visual pronto (ou null = sem logo).
 */
export async function salvarLogo(novo: LogoEscolhido | null, anterior: VisualBanco | undefined, gravar: (v: VisualBanco | null) => Promise<unknown>) {
  const imagem = novo ? await guardarImagemDoLogo(novo.imagem) : null
  try {
    await gravar(novo ? visualDe({ ...novo, imagem }) : null)
  } catch (e) {
    // Não gravou: o arquivo recém-enviado não fica sobrando no bucket
    if (imagem && imagem !== novo?.imagem) void apagarLogoDoBucket(imagem)
    throw e
  }
  if (anterior?.imagem && anterior.imagem !== imagem) void apagarLogoDoBucket(anterior.imagem)
}

export const previaDe = (l: LogoEscolhido, nome: string) => (temLogo(l) ? visualDoLogo(visualDe(l), undefined, nome) : null)

export function CamposLogo({ valor, onChange, nome }: { valor: LogoEscolhido; onChange: (v: LogoEscolhido) => void; nome: string }) {
  const { dominio, imagem, fundo, margem } = valor
  const [buscando, setBuscando] = useState(false)
  const [link, setLink] = useState("")
  const [lendo, setLendo] = useState(false)
  const previa = previaDe(valor, nome)

  async function usarImagem(origem: () => Promise<string>) {
    setLendo(true)
    try {
      const img = await origem()
      onChange({ ...valor, imagem: img })
      setBuscando(false)
      setLink("")
      toast.success(`Imagem pronta (${pesoKb(img)} kB)`)
    } catch (e) {
      toast.error("Não deu para usar essa imagem", { description: `${(e as Error).message}. Salve a imagem no aparelho e use “Enviar imagem”.` })
    } finally {
      setLendo(false)
    }
  }

  /** Campo "site ou link": um endereço de imagem é baixado e reduzido; só o site usa o ícone dele */
  function usarLink() {
    const t = link.trim()
    const semProtocolo = t.replace(/^https?:\/\//, "")
    if (semProtocolo.split("/").slice(1).join("/") !== "") {
      void usarImagem(() => logoDoLink(/^https?:\/\//.test(t) ? t : `https://${t}`))
      return
    }
    onChange({ ...valor, imagem: null, dominio: semProtocolo.split("/")[0] })
    setBuscando(false)
    setLink("")
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {imagem ? (imagem.startsWith("data:") ? `Imagem pronta (${pesoKb(imagem)} kB) · salve para guardar` : "Imagem guardada no app") : dominio ? `Logo de ${dominio}` : "Escolha um logo ou envie uma imagem"}
        </span>
        <span className="flex shrink-0 gap-1.5">
          <Button asChild type="button" variant="outline" size="sm" disabled={lendo}>
            <label className="cursor-pointer">
              <ImageUpIcon /> {lendo ? "Lendo..." : "Enviar imagem"}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ""
                  if (f) void usarImagem(() => otimizarLogo(f))
                }}
              />
            </label>
          </Button>
          {!buscando && temLogo(valor) && (
            <Button type="button" variant="outline" size="sm" onClick={() => setBuscando(true)}>
              Buscar
            </Button>
          )}
        </span>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        A imagem (enviada ou de um link) é reduzida para 160 px e guardada no armazenamento do app: o link só é usado uma vez.
      </p>
      {(buscando || !temLogo(valor)) && (
        <>
          <BuscaLogo
            termoInicial={nome}
            escolhido={imagem ? null : dominio}
            formato="rounded-xl"
            onEscolher={(d) => {
              onChange({ ...valor, imagem: null, dominio: d })
              setBuscando(false)
            }}
          />
          <div className="grid gap-1.5">
            <Label htmlFor="logo-link">Não achou? Site ou link de uma imagem</Label>
            <div className="flex gap-2">
              <Input id="logo-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="ex.: flashapp.com.br" inputMode="url" autoCapitalize="none" />
              <Button type="button" variant="secondary" disabled={!link.includes(".") || lendo} onClick={usarLink}>
                Usar
              </Button>
            </div>
          </div>
        </>
      )}
      {previa && (
        <div className="grid gap-2 rounded-lg border p-2.5">
          <div className="flex items-center gap-2">
            <Label htmlFor="logo-fundo" className="flex-1">
              Cor de fundo do logo
            </Label>
            {(fundo || margem != null) && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...valor, fundo: null, margem: null })}>
                Padrão
              </Button>
            )}
            <Input id="logo-fundo" type="color" value={previa.fundo} onChange={(e) => onChange({ ...valor, fundo: e.target.value })} className="h-9 w-14 p-1" />
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
            {([false, true] as const).map((m) => (
              <button
                key={String(m)}
                type="button"
                onClick={() => onChange({ ...valor, margem: m })}
                className={cn("rounded-lg py-1.5 text-sm font-medium text-muted-foreground", previa.margem === m && "bg-primary text-primary-foreground")}
              >
                {m ? "Com margem" : "Preencher"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {(["size-6 rounded-md", "size-9 rounded-lg", "size-11 rounded-xl"] as const).map((t) => (
              <ImagemBanco key={t + previa.src} {...previa} nome={nome} className={t} />
            ))}
            <span>Como aparece nas listas</span>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Linha "Logo desta conta/cartão" dos formulários: mostra o logo atual (o próprio ou o do banco)
 * e abre a personalização. O logo próprio fica nas configurações, na chave do id da conta/cartão,
 * e vale mais que o do banco em todo o app.
 */
export function CampoLogoProprio({ id, nome, banco, oQue }: { id: string; nome: string; banco: string | null; oQue: "conta" | "cartão" }) {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const visual = config.data?.bancosVisual ?? {}
  const proprio = visual[id]
  const [aberto, setAberto] = useState(false)
  const [logo, setLogo] = useState<LogoEscolhido>(logoDe(undefined))
  const artigo = oQue === "conta" ? "desta conta" : "deste cartão"

  const [enviando, setEnviando] = useState(false)
  async function gravar(l: LogoEscolhido | null) {
    setEnviando(true)
    try {
      await salvarLogo(l, proprio, (v) => {
        const novo = { ...visual }
        if (v) novo[id] = v
        else delete novo[id]
        return salvar.mutateAsync({ chave: "bancos_visual", valor: novo })
      })
      toast.success(l ? "Logo salvo" : "Voltou a usar o logo do banco")
      setAberto(false)
    } catch (e) {
      toast.error("Não foi possível salvar o logo", { description: (e as Error).message })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <div className="flex min-w-0 items-center gap-3 rounded-lg border p-2.5">
        <BancoLogo banco={banco} de={id} />
        <span className="min-w-0 flex-1 text-sm">
          Logo {artigo}
          <span className="block text-xs text-muted-foreground">{proprio ? "Personalizado" : "Usando o logo do banco"}</span>
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setLogo(logoDe(proprio))
            setAberto(true)
          }}
        >
          Personalizar
        </Button>
      </div>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Logo {artigo}</DialogTitle>
            <DialogDescription>Vale só para “{nome}”, em todas as telas. Sem logo próprio, usa o do banco.</DialogDescription>
          </DialogHeader>
          <CamposLogo valor={logo} onChange={setLogo} nome={nome} />
          <DialogFooter className="flex-row flex-wrap">
            {proprio && (
              <Button type="button" variant="ghost" className="mr-auto" disabled={enviando} onClick={() => void gravar(null)}>
                Usar o do banco
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={!temLogo(logo) || enviando} onClick={() => void gravar(logo)}>
              {enviando ? "Salvando..." : "Salvar logo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
