// Editar vários registros de uma vez: liga só os campos que quer mudar.
import { useState, type ReactNode } from "react"

import { ChipsCategoria } from "@/components/ChipsCategoria"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ehDataValida, hojeISO } from "@/lib/datas"
import type { Entidade, Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export type CamposLote = {
  apelido?: string | null
  data?: string
  status?: "pago" | "pendente"
  categoria_id?: string | null
  entidade?: Entidade
  observacao?: string | null
}

type Campo = keyof CamposLote

export function EdicaoEmLoteDialog({
  aberto,
  itens,
  tipoCategoria,
  salvando,
  onFechar,
  onAplicar,
}: {
  aberto: boolean
  itens: Transacao[]
  tipoCategoria: "receita" | "despesa"
  salvando: boolean
  onFechar: () => void
  onAplicar: (c: CamposLote) => void
}) {
  const [ligados, setLigados] = useState<Set<Campo>>(new Set())
  const [apelido, setApelido] = useState("")
  const [data, setData] = useState(hojeISO())
  const [status, setStatus] = useState<"pago" | "pendente">("pago")
  const [categoria, setCategoria] = useState<string | null>(null)
  const [entidade, setEntidade] = useState<Entidade>("pessoal")
  const [observacao, setObservacao] = useState("")
  // Situação (previsto/confirmado) só existe nos lançamentos da conta
  const soConta = itens.length > 0 && itens.every((t) => t.conta_id)

  const liga = (c: Campo, v: boolean) =>
    setLigados((s) => {
      const n = new Set(s)
      if (v) n.add(c)
      else n.delete(c)
      return n
    })

  const campos: CamposLote = {}
  if (ligados.has("apelido")) campos.apelido = apelido.trim() || null
  if (ligados.has("data") && ehDataValida(data)) campos.data = data
  if (ligados.has("status") && soConta) campos.status = status
  if (ligados.has("categoria_id")) campos.categoria_id = categoria
  if (ligados.has("entidade")) campos.entidade = entidade
  if (ligados.has("observacao")) campos.observacao = observacao.trim() || null
  const qtd = Object.keys(campos).length

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Editar {itens.length} registro{itens.length === 1 ? "" : "s"}
          </DialogTitle>
          <DialogDescription>Ligue só o que quer mudar; o resto fica como está em cada registro.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Bloco titulo="Nome personalizado" ligado={ligados.has("apelido")} onLigar={(v) => liga("apelido", v)}>
            <Input value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="Vazio = volta ao nome original" autoCapitalize="sentences" />
          </Bloco>
          <Bloco titulo="Data" ligado={ligados.has("data")} onLigar={(v) => liga("data", v)}>
            <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </Bloco>
          {soConta && (
            <Bloco titulo="Situação" ligado={ligados.has("status")} onLigar={(v) => liga("status", v)}>
              <Segmentos
                valor={status}
                opcoes={[
                  ["pago", "Confirmado"],
                  ["pendente", "Previsto"],
                ]}
                onChange={(v) => setStatus(v as "pago" | "pendente")}
              />
            </Bloco>
          )}
          <Bloco titulo="Categoria" ligado={ligados.has("categoria_id")} onLigar={(v) => liga("categoria_id", v)}>
            <ChipsCategoria tipo={tipoCategoria} valor={categoria} onChange={setCategoria} />
          </Bloco>
          <Bloco titulo="Pessoal ou empresa" ligado={ligados.has("entidade")} onLigar={(v) => liga("entidade", v)}>
            <Segmentos
              valor={entidade}
              opcoes={[
                ["pessoal", "Pessoal"],
                ["empresa", "Empresa"],
              ]}
              onChange={(v) => setEntidade(v as Entidade)}
            />
          </Bloco>
          <Bloco titulo="Observação" ligado={ligados.has("observacao")} onLigar={(v) => liga("observacao", v)}>
            <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Vazio = apaga a observação" />
          </Bloco>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={qtd === 0 || salvando} onClick={() => onAplicar(campos)}>
            {salvando ? "Aplicando..." : qtd ? `Aplicar ${qtd} mudança${qtd > 1 ? "s" : ""}` : "Aplicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Bloco({ titulo, ligado, onLigar, children }: { titulo: string; ligado: boolean; onLigar: (v: boolean) => void; children: ReactNode }) {
  return (
    <div className={cn("grid gap-2 rounded-lg border px-3 py-2", ligado && "border-primary/50 bg-primary/5")}>
      <label className="flex items-center justify-between gap-2 text-sm">
        {titulo}
        <Switch checked={ligado} onCheckedChange={onLigar} />
      </label>
      {ligado && children}
    </div>
  )
}

function Segmentos({ valor, opcoes, onChange }: { valor: string; opcoes: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-lg border p-1">
      {opcoes.map(([v, r]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cn("rounded-md py-1.5 text-sm font-medium text-muted-foreground", valor === v && "bg-accent text-foreground")}
        >
          {r}
        </button>
      ))}
    </div>
  )
}
