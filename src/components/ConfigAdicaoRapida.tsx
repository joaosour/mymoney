import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import { toast } from "sonner"

import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import {
  ADICAO_RAPIDA_PADRAO,
  useConfiguracoes,
  useSalvarConfiguracao,
  type ConfigAdicaoRapida,
  type PassoCartao,
  type PassoConta,
} from "@/lib/api-extrato"
import { cn } from "@/lib/utils"

const NOMES: Record<string, string> = {
  descricao: "Descrição",
  tipo: "Despesa ou receita",
  valor: "Valor",
  data: "Data",
  hora: "Hora",
  categoria: "Categoria",
  conta: "Conta",
  cartao: "Cartão",
  entidade: "Pessoal ou empresa",
  observacao: "Observação",
  parcelas: "Parcelas",
  revisao: "Revisão antes de salvar",
}
const TODOS_CONTA: PassoConta[] = ["descricao", "tipo", "valor", "data", "hora", "categoria", "conta", "entidade", "observacao", "revisao"]
const TODOS_CARTAO: PassoCartao[] = ["descricao", "cartao", "valor", "parcelas", "data", "hora", "categoria", "entidade", "observacao", "revisao"]

/** Configuração da adição rápida: o que abre com o app e os passos de cada modo. */
export function ConfigAdicaoRapida() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const c: ConfigAdicaoRapida = config.data?.adicaoRapida ?? ADICAO_RAPIDA_PADRAO

  function gravar(novo: ConfigAdicaoRapida, msg?: string) {
    salvar
      .mutateAsync({ chave: "adicao_rapida", valor: novo })
      .then(() => msg && toast.success(msg))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <p className="text-sm">Ao abrir o app</p>
        <div className="grid grid-cols-3 gap-1 rounded-xl border p-1">
          {(
            [
              ["nao", "Não abrir"],
              ["conta", "Conta"],
              ["cartao", "Cartão"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => gravar({ ...c, abrir: v }, v === "nao" ? "O app abre direto no Início" : "A adição rápida vai abrir junto com o app")}
              className={cn("rounded-lg py-1.5 text-sm font-medium text-muted-foreground", c.abrir === v && "bg-primary text-primary-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Também dá para abrir pelo botão “Rápido” no Início.</p>
      </div>
      <div className="grid gap-2">
        <p className="text-sm">Como digitar o valor</p>
        <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
          {(
            [
              ["reais", "Inteiro (5 = R$ 5,00)"],
              ["centavos", "Centavos (maquininha)"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() =>
                salvar
                  .mutateAsync({ chave: "modo_valor", valor: v })
                  .then(() => toast.success("Padrão do valor salvo", { description: "Vale para a adição rápida" }))
                  .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
              }
              className={cn("rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground", (config.data?.modoValor ?? "reais") === v && "bg-primary text-primary-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Vale para a adição rápida. No inteiro, use vírgula para os centavos (5,25). Dá para trocar no próprio campo. Os outros formulários digitam sempre em centavos (45000 = R$ 450,00).</p>
      </div>
      <div className="grid gap-2">
        <p className="text-sm">Teclado nos passos de botão</p>
        <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
          {(
            [
              ["sempre", "Sempre aberto"],
              ["fecha", "Fecha e reabre"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => gravar({ ...c, teclado: v }, v === "sempre" ? "O teclado fica aberto até salvar" : "O teclado fecha nos passos de botão")}
              className={cn("rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground", (c.teclado ?? "sempre") === v && "bg-primary text-primary-foreground")}
            >
              {r}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Nos passos como Despesa/Receita ou Pessoal/Empresa: manter o teclado aberto (mais rápido) ou fechar para ver tudo.</p>
      </div>
      <Passos
        titulo="Passos do lançamento na conta"
        todos={TODOS_CONTA}
        escolhidos={c.conta}
        onChange={(l) => gravar({ ...c, conta: l as PassoConta[] })}
      />
      <Passos
        titulo="Passos da compra no cartão"
        todos={TODOS_CARTAO}
        escolhidos={c.cartao}
        onChange={(l) => gravar({ ...c, cartao: l as PassoCartao[] })}
      />
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => gravar({ ...ADICAO_RAPIDA_PADRAO, abrir: c.abrir }, "Passos padrão restaurados")}>
        Restaurar passos padrão
      </Button>
    </div>
  )
}

/** Liga um campo: a categoria entra logo depois da descrição (é perguntada com as sugestões dela); os outros, antes da revisão */
function ligar(escolhidos: string[], p: string) {
  const l = escolhidos.filter((x) => x !== "revisao")
  const k = l.indexOf("descricao")
  if (p === "categoria" && k >= 0) l.splice(k + 1, 0, p)
  else l.push(p)
  return escolhidos.includes("revisao") ? [...l, "revisao"] : l
}

function Passos({
  titulo,
  todos,
  escolhidos,
  onChange,
}: {
  titulo: string
  todos: string[]
  escolhidos: string[]
  onChange: (l: string[]) => void
}) {
  // Primeiro os escolhidos (na ordem), depois os desligados
  const lista = [...escolhidos, ...todos.filter((p) => !escolhidos.includes(p))]
  const mover = (p: string, d: number) => {
    const l = [...escolhidos]
    const k = l.indexOf(p)
    const j = k + d
    if (k < 0 || j < 0 || j >= l.length) return
    ;[l[k], l[j]] = [l[j], l[k]]
    onChange(l)
  }
  return (
    <div className="grid gap-1.5">
      <p className="text-sm">{titulo}</p>
      <p className="text-xs text-muted-foreground">Os ligados aparecem um por vez (Enter avança). Os desligados ficam em “Mais campos”, recolhidos.</p>
      <ul className="divide-y rounded-lg border">
        {lista.map((p) => {
          const ligado = escolhidos.includes(p)
          const k = escolhidos.indexOf(p)
          return (
            <li key={p} className={cn("flex items-center gap-2 px-3 py-1.5 text-sm", !ligado && "text-muted-foreground")}>
              <span className="w-5 text-xs tabular-nums text-muted-foreground">{ligado ? k + 1 : ""}</span>
              <span className="min-w-0 flex-1 truncate">{NOMES[p]}</span>
              {ligado && (
                <>
                  <Button variant="ghost" size="icon-sm" aria-label="Subir" disabled={k === 0} onClick={() => mover(p, -1)}>
                    <ArrowUpIcon />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Descer" disabled={k === escolhidos.length - 1} onClick={() => mover(p, 1)}>
                    <ArrowDownIcon />
                  </Button>
                </>
              )}
              <Switch
                checked={ligado}
                disabled={p === "descricao" || p === "valor"}
                onCheckedChange={(v) => onChange(v ? ligar(escolhidos, p) : escolhidos.filter((x) => x !== p))}
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
