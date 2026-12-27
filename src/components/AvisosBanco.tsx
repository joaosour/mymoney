// Avisos do banco (Atalhos do iPhone): a lista do que espera ser lançado e a configuração do atalho.
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronDownIcon, CopyIcon, KeyRoundIcon, LandmarkIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { useCartoes } from "@/lib/api"
import { useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { abrirAviso, descricaoDoAviso, pareceMinhaConta, quandoFoi, useAvisosBanco, useMudarAviso, useUltimosAvisos, type AvisoBanco } from "@/lib/avisosBanco"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { abrirTransferencia } from "@/lib/transferenciaAviso"
import { cn } from "@/lib/utils"

const quando = (iso: string) => {
  const q = quandoFoi(iso)
  return `${dataCurta(q.data)} às ${q.hora}`
}

/** "Para lançar": os avisos que você ainda não tocou. Não aparece quando não há nenhum */
export function ListaAvisosBanco() {
  const avisos = useAvisosBanco()
  const contas = useContas()
  const cartoes = useCartoes()
  const config = useConfiguracoes()
  const mudar = useMudarAviso()
  if (!avisos.data?.length) return null

  async function descartar(a: AvisoBanco) {
    try {
      await mudar(a.id, "descartado")
      toast.success("Aviso descartado", {
        description: descricaoDoAviso(a) || a.titulo,
        action: { label: "Voltar", onClick: () => void mudar(a.id, "novo").catch((e: Error) => toast.error("Não foi possível voltar", { description: e.message })) },
      })
    } catch (e) {
      toast.error("Não foi possível descartar", { description: (e as Error).message })
    }
  }

  return (
    <section className="mb-3 overflow-hidden rounded-xl border border-sky-500/30 bg-card">
      <header className="flex items-center gap-2 border-b px-3.5 py-2 text-xs font-medium text-sky-300">
        <LandmarkIcon className="size-3.5" /> Avisos do banco para lançar
        <span className="ml-auto font-normal text-muted-foreground tabular-nums">{avisos.data.length}</span>
      </header>
      <ul className="divide-y">
        {avisos.data.map((a) => {
          const Icone = a.entrada ? ArrowDownLeftIcon : ArrowUpRightIcon
          return (
            <li key={a.id} className="flex items-center">
              <button
                type="button"
                disabled={!contas.data || !cartoes.data}
                onClick={() => (pareceMinhaConta(a, config.data?.titular) ? abrirTransferencia(a) : abrirAviso(a, contas.data!, cartoes.data!, config.data?.adicaoRapida))}
                className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 text-left active:bg-muted/50"
              >
                <Icone className={cn("size-4 shrink-0", a.entrada ? "text-emerald-400" : "text-rose-400")} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm break-words">{descricaoDoAviso(a) || a.titulo}</span>
                  <span className="block text-xs text-muted-foreground">
                    {a.banco && `${a.banco} · `}
                    {quando(a.recebido_em)}
                  </span>
                  {pareceMinhaConta(a, config.data?.titular) ? (
                    <span className="block text-xs text-sky-300">Entre as suas contas: entra como transferência</span>
                  ) : (
                    a.jaLancado && <span className="block text-xs text-amber-300">Já há um lançamento com este valor perto deste dia</span>
                  )}
                </span>
                <span className={cn("shrink-0 text-sm font-medium tabular-nums", a.entrada ? "text-emerald-400" : "text-rose-400")}>
                  {a.entrada ? "+ " : "− "}
                  {formatarMoeda(a.valor)}
                </span>
              </button>
              <Button variant="ghost" size="icon" className="mx-1 shrink-0 text-muted-foreground" aria-label="Descartar aviso" onClick={() => void descartar(a)}>
                <XIcon />
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const SITUACAO: Record<AvisoBanco["situacao"], string> = { novo: "esperando você lançar", lancado: "lançado", descartado: "descartado", ignorado: "ignorado" }

function Copiavel({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-muted/40 py-1.5 pr-1.5 pl-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] text-muted-foreground">{rotulo}</span>
        <span className="block text-xs break-all">{valor}</span>
      </span>
      <Button
        size="sm"
        variant="outline"
        onClick={() =>
          void navigator.clipboard.writeText(valor).then(
            () => toast.success("Copiado", { description: rotulo }),
            () => toast.error("Não foi possível copiar", { description: "Segure o texto para copiar" }),
          )
        }
      >
        <CopyIcon /> Copiar
      </Button>
    </div>
  )
}

const PASSOS = [
  "No app Atalhos, crie um atalho novo e escolha o gatilho “Quando eu receber uma notificação”, com o app do banco e sem filtro.",
  "Deixe a automação ligada e sem pedir confirmação para executar.",
  "Adicione a ação “Obter conteúdo de URL” e cole o endereço acima.",
  "Em Mostrar mais: Método POST, Corpo da solicitação JSON.",
  "Adicione 4 campos de Texto, com estes nomes: chave (cole a chave), banco (o nome do banco como está no app, ex.: Nubank), titulo (o Título da notificação) e texto (o Corpo da notificação).",
  "Para outro banco, duplique o atalho e troque o app e o campo banco.",
  "Para as compras da Carteira, duplique também: escolha o app Carteira, escreva Carteira no campo banco e adicione mais um campo de Texto, subtitulo (o Subtítulo da notificação). Um atalho serve para todos os cartões.",
]

/** Mais → Notificações: a chave, o passo a passo e os últimos avisos que chegaram */
export function ConfigAvisosBanco() {
  const qc = useQueryClient()
  const ultimos = useUltimosAvisos()
  const [chave, setChave] = useState<string | null>(null)
  const [passos, setPassos] = useState(false)
  const [criando, setCriando] = useState(false)
  const temChave = !!ultimos.data?.chaveDe

  async function criar() {
    if (temChave && !(await perguntar({ titulo: "Trocar a chave?", descricao: "Os atalhos que usam a chave atual param de funcionar até você colar a nova.", sim: "Trocar", nao: "Cancelar" }))) return
    setCriando(true)
    try {
      const r = await supabase!.rpc("criar_chave_avisos_banco")
      if (r.error) throw new Error(r.error.message)
      setChave(r.data as string)
      setPassos(true)
      await qc.invalidateQueries({ queryKey: ["avisos-banco"] })
    } catch (e) {
      toast.error("Não foi possível criar a chave", { description: (e as Error).message })
    } finally {
      setCriando(false)
    }
  }

  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
      <div>
        <p className="text-sm font-medium">Avisos do banco (Atalhos do iPhone)</p>
        <p className="text-xs text-muted-foreground">
          Chegou um Pix ou uma compra: o Atalhos manda o aviso para cá, você recebe uma notificação do MyMoney e, ao tocar, o lançamento abre preenchido. Nada é salvo sem você conferir. Precisa do iOS 27.
        </p>
      </div>
      <Button size="sm" variant={temChave ? "outline" : "default"} className="justify-self-start" disabled={criando || ultimos.isLoading} onClick={() => void criar()}>
        <KeyRoundIcon /> {temChave ? "Trocar a chave" : "Criar a chave do atalho"}
      </Button>
      {chave && (
        <>
          <Copiavel rotulo="Chave (só aparece agora)" valor={chave} />
          <p className="text-xs text-muted-foreground">A chave só serve para mandar avisos: com ela não dá para ver nem mudar nada no app.</p>
        </>
      )}
      <Copiavel rotulo="Endereço" valor={`${window.location.origin}/api/aviso-banco`} />
      <button type="button" onClick={() => setPassos(!passos)} aria-expanded={passos} className="flex items-center gap-2 text-left text-xs font-medium">
        <ChevronDownIcon className={cn("size-4 transition-transform", passos && "rotate-180")} /> Como montar o atalho
      </button>
      {passos && (
        <ol className="grid list-decimal gap-1.5 pl-5 text-xs text-muted-foreground">
          {PASSOS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      )}
      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Últimos que chegaram</p>
        {ultimos.error ? (
          <p className="text-xs text-destructive">{ultimos.error.message}</p>
        ) : !ultimos.data?.avisos.length ? (
          <p className="text-xs text-muted-foreground">Nenhum ainda.</p>
        ) : (
          ultimos.data.avisos.map((a) => (
            <div key={a.id} className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
              <p className="break-words">{a.titulo ? `${a.titulo}: ${a.texto}` : a.texto}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {a.banco && `${a.banco} · `}
                {quando(a.recebido_em)} · {SITUACAO[a.situacao]}
                {a.situacao === "ignorado" && a.motivo && `: ${a.motivo}`}
              </p>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
