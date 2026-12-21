import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  CLASSIFICACAO_PADRAO,
  useConfiguracoes,
  useSalvarConfiguracao,
  type CampoClassificacao,
  type ConfigClassificacao,
} from "@/lib/api-extrato"

export const NOMES_CAMPO: Record<CampoClassificacao, string> = {
  nome: "Nome (personalizado)",
  categoria: "Categoria",
  nivel: "Nível (A a D)",
  tipo: "Tipo (fixo, comum, eventual)",
  observacao: "Observação",
  entidade: "Pessoal / Empresa",
  etiquetas: "Etiquetas (iPhone...)",
  data: "Data",
  valor: "Valor",
}
export const ORDEM_CAMPOS: CampoClassificacao[] = ["nome", "nivel", "tipo", "categoria", "observacao", "entidade", "etiquetas", "data", "valor"]
const ORDEM = ORDEM_CAMPOS

/** Formulário do "modo de classificação" — usado no botão da tela e em Configurações. */
export function FormConfigClassificacao({ onSalvo }: { onSalvo?: () => void }) {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const [c, setC] = useState<ConfigClassificacao>(config.data?.classificacao ?? CLASSIFICACAO_PADRAO)

  function alternar(campo: CampoClassificacao, ligado: boolean) {
    setC((x) => ({ ...x, campos: ligado ? ORDEM.filter((k) => k === campo || x.campos.includes(k)) : x.campos.filter((k) => k !== campo) }))
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Label>Campos que aparecem ao classificar</Label>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {ORDEM.map((campo) => (
            <label key={campo} className="flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-sm">
              {NOMES_CAMPO[campo]}
              <Switch checked={c.campos.includes(campo)} onCheckedChange={(v) => alternar(campo, v)} />
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-2">
        <Label>O que entra na fila</Label>
        <ToggleGroup type="single" variant="outline" value={c.fila} onValueChange={(v) => v && setC({ ...c, fila: v as ConfigClassificacao["fila"] })} className="w-full">
          <ToggleGroupItem value="sem_categoria" className="flex-1">
            Sem categoria
          </ToggleGroupItem>
          <ToggleGroupItem value="sem_nivel" className="flex-1">
            Sem nível
          </ToggleGroupItem>
          <ToggleGroupItem value="todas" className="flex-1">
            Todas
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="grid gap-2">
        <Label>De onde</Label>
        <ToggleGroup type="single" variant="outline" value={c.origem} onValueChange={(v) => v && setC({ ...c, origem: v as ConfigClassificacao["origem"] })} className="w-full">
          <ToggleGroupItem value="tudo" className="flex-1">
            Tudo
          </ToggleGroupItem>
          <ToggleGroupItem value="cartao" className="flex-1">
            Cartão
          </ToggleGroupItem>
          <ToggleGroupItem value="conta" className="flex-1">
            Conta
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <Label htmlFor="cl-avancar" className="font-normal">
          Ir para a próxima ao salvar
        </Label>
        <Switch id="cl-avancar" checked={c.avancarAoSalvar} onCheckedChange={(v) => setC({ ...c, avancarAoSalvar: v })} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="cl-topo" className="font-normal">
          Ao trocar de registro, mostrar o registro no topo (a barra "Classificar agora" fica acima)
        </Label>
        <Switch id="cl-topo" checked={c.rolarAoTopo ?? true} onCheckedChange={(v) => setC({ ...c, rolarAoTopo: v })} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setC(CLASSIFICACAO_PADRAO)}>
          Restaurar padrão
        </Button>
        <Button
          type="button"
          disabled={c.campos.length === 0 || salvar.isPending}
          onClick={() =>
            salvar
              .mutateAsync({ chave: "classificacao", valor: c })
              .then(() => {
                toast.success("Modo de classificação salvo")
                onSalvo?.()
              })
              .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
          }
        >
          Salvar
        </Button>
      </div>
    </div>
  )
}

export function ConfigClassificacaoDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Modo de classificação</DialogTitle>
          <DialogDescription>Fica salvo nas configurações do app.</DialogDescription>
        </DialogHeader>
        {aberto && <FormConfigClassificacao onSalvo={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}
