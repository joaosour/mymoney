// Painel que abre ao tocar numa notificação (?lembrete=<id> no endereço). O iOS não mostra botões
// nas notificações de apps web, então as ações ficam aqui: abrir o registro, confirmar, lembrar de
// novo (daqui 1h, amanhã ou quando escolher) e parar os próximos avisos deste registro.
import { useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BellOffIcon, BellRingIcon, CheckIcon, ExternalLinkIcon } from "lucide-react"
import { toast } from "sonner"

import { perguntarQuandoFoi } from "@/components/ConfirmarPrevisto"
import { LembreteDialog, quandoTexto } from "@/components/Lembretes"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useAtualizarLancamento } from "@/lib/api-lancamentos"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta, hojeISO, somarDias } from "@/lib/datas"
import { desfazerDesde, marcoSeguro } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { criarLembrete, pararLembretes, useInvalidarLembretes, type Lembrete } from "@/lib/notificacoes"
import { useNotificacoesAuto } from "@/lib/notificacoesAuto"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"

export function PainelLembrete() {
  const location = useLocation()
  const navigate = useNavigate()
  const id = new URLSearchParams(location.search).get("lembrete")
  const fechar = () => {
    const p = new URLSearchParams(location.search)
    p.delete("lembrete")
    navigate({ pathname: location.pathname, search: p.toString() ? `?${p}` : "" }, { replace: true })
  }
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && fechar()}>
      <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto rounded-t-2xl pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        {id && <Conteudo id={id} onFechar={fechar} />}
      </SheetContent>
    </Sheet>
  )
}

function Conteudo({ id, onFechar }: { id: string; onFechar: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const invalidar = useInvalidarLembretes()
  const auto = useNotificacoesAuto()
  const [escolhendo, setEscolhendo] = useState(false)
  const atualizar = useAtualizarLancamento()
  const dados = useQuery({
    queryKey: ["lembretes", "painel", id],
    enabled: !!supabase,
    queryFn: async () => {
      const { data: l } = await supabase!.from("lembretes").select("*").eq("id", id).maybeSingle()
      const lembrete = l as Lembrete | null
      let transacao: Transacao | null = null
      if (lembrete?.transacao_id) {
        const { data } = await supabase!.from("transacoes").select("*, categoria:categorias(id, nome)").eq("id", lembrete.transacao_id).maybeSingle()
        transacao = data ? ({ ...data, valor: Number(data.valor) } as Transacao) : null
      }
      return { lembrete, transacao }
    },
  })
  const l = dados.data?.lembrete
  const t = dados.data?.transacao
  const vinculo = l?.transacao_id ? { transacao_id: l.transacao_id } : l?.fatura_id ? { fatura_id: l.fatura_id } : l?.emprestimo_id ? { emprestimo_id: l.emprestimo_id } : {}
  const destino = (l?.url ?? "/").replace(/([?&])lembrete=[^&]*&?/, "$1").replace(/[?&]$/, "")

  async function lembrarEm(quando: Date, rotulo: string) {
    if (!l) return
    try {
      const novo = await criarLembrete({ ...vinculo, titulo: l.titulo, corpo: l.corpo, url: l.url, quando })
      await invalidar()
      avisarFeito({ mensagem: `Vou lembrar ${rotulo}`, linhas: [`${l.titulo} — ${quandoTexto(novo.quando)}`], descricaoSaldo: l.titulo, desfazer: async () => {
          await supabase!.from("lembretes").delete().eq("id", novo.id)
        },
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível criar", { description: (e as Error).message })
    }
  }

  async function confirmar() {
    if (!t) return
    const quando = await perguntarQuandoFoi(t)
    if (!quando) return
    try {
      const marco = await marcoSeguro()
      // O mesmo caminho das outras telas: os dois lados da transferência, fatura, empréstimo e saldo
      await atualizar.mutateAsync({ item: t, escopo: "este", campos: { status: "pago", ...quando } })
      await qc.invalidateQueries()
      avisarFeito({
        mensagem: "Confirmado",
        linhas: [`${nomeDe(t)} · ${formatarMoeda(t.valor)} em ${dataCurta(quando.data)}${quando.hora ? ` às ${quando.hora}` : ""}`],
        descricaoSaldo: nomeDe(t),
        desfazer: marco === null ? null : () => desfazerDesde(marco),
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível confirmar", { description: (e as Error).message })
    }
  }

  async function parar() {
    if (!l) return
    try {
      const apagados = await pararLembretes(vinculo)
      // Avisos automáticos: silencia o registro (a recorrência inteira, se for de uma)
      const chave = t?.recorrencia_id ?? l.transacao_id ?? l.fatura_id ?? l.emprestimo_id
      const antes = auto.atual
      if (chave && !antes.silenciados.includes(chave)) await auto.gravar({ ...antes, silenciados: [...antes.silenciados, chave] })
      await invalidar()
      avisarFeito({
        mensagem: "Avisos deste registro parados",
        linhas: [
          ...(apagados ? [`${apagados} lembrete(s) agendado(s) removido(s)`] : []),
          t?.recorrencia_id ? "A recorrência inteira não gera mais avisos automáticos" : "Não gera mais avisos automáticos",
          "Dá para voltar em Mais → Notificações → Silenciados",
        ],
        descricaoSaldo: l.titulo,
        desfazer: chave ? () => auto.gravar(antes) : null,
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível parar", { description: (e as Error).message })
    }
  }

  if (dados.isLoading) return <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
  if (!l)
    return (
      <SheetHeader>
        <SheetTitle>Lembrete</SheetTitle>
        <SheetDescription>Este lembrete não existe mais.</SheetDescription>
      </SheetHeader>
    )
  const amanha9 = new Date(`${somarDias(hojeISO(), 1)}T09:00:00`)
  return (
    <>
      <SheetHeader>
        <SheetTitle className="flex items-center gap-2">
          <BellRingIcon className="size-5 text-amber-300" /> {l.titulo}
        </SheetTitle>
        <SheetDescription>
          {l.corpo}
          {l.enviado_em && <span className="mt-1 block text-[11px]">Enviado {quandoTexto(l.enviado_em)}</span>}
        </SheetDescription>
      </SheetHeader>
      <div className="grid min-w-0 gap-3 px-4">
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            onClick={() => {
              onFechar()
              navigate(destino || "/")
            }}
          >
            <ExternalLinkIcon /> Abrir
          </Button>
          {t?.status === "pendente" ? (
            <Button onClick={() => void confirmar()}>
              <CheckIcon /> {t.natureza === "receita" ? "Recebi" : "Paguei"}
            </Button>
          ) : (
            <Button variant="outline" disabled>
              <CheckIcon /> {t ? "Já confirmado" : "—"}
            </Button>
          )}
        </div>
        <div className="grid gap-1.5 rounded-lg bg-muted/40 p-3">
          <p className="text-xs font-medium text-muted-foreground">Lembrar de novo</p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => void lembrarEm(new Date(Date.now() + 3600_000), "daqui 1h")}>
              Daqui 1h
            </Button>
            <Button size="sm" variant="outline" onClick={() => void lembrarEm(new Date(Date.now() + 3 * 3600_000), "daqui 3h")}>
              Daqui 3h
            </Button>
            <Button size="sm" variant="outline" onClick={() => void lembrarEm(amanha9, "amanhã às 9h")}>
              Amanhã, 9h
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEscolhendo(true)}>
              Escolher…
            </Button>
          </div>
        </div>
        <Button variant="ghost" className="justify-self-start text-muted-foreground" onClick={() => void parar()}>
          <BellOffIcon /> Parar os avisos deste registro
        </Button>
      </div>
      <LembreteDialog
        aberto={escolhendo}
        onFechar={() => {
          setEscolhendo(false)
          onFechar()
        }}
        dados={{ vinculo, tituloPadrao: l.titulo, corpoPadrao: l.corpo ?? undefined, url: l.url ?? undefined, dataBase: t?.data }}
      />
    </>
  )
}
