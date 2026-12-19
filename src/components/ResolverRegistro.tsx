// Ao ligar "Empréstimo / troca" num registro: pergunta como fica (ainda vai voltar → Acerto de contas;
// já resolvido sem lançamento; já voltou com lançamento → ligar a um registro ou cadastrar a volta).
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2Icon, HandCoinsIcon, LinkIcon, PlusIcon, SearchIcon } from "lucide-react"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe, NomeTransacao } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, ehDataValida, hojeISO, somarDias } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { ordenarCandidatos, type Candidato } from "@/lib/resolucao"
import { supabase } from "@/lib/supabase"
import { nomeDe, type Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export type EscolhaResolucao = "acerto" | "sem-lancamento" | "vincular" | "cadastrar"

/** Primeira pergunta ao ligar o empréstimo */
export function EscolherResolucao({ aberto, item, onFechar, onEscolher }: { aberto: boolean; item: Transacao; onFechar: () => void; onEscolher: (e: EscolhaResolucao) => void }) {
  const entra = item.natureza === "receita" || item.natureza === "transferencia_entrada" || item.natureza === "estorno"
  const empresa = item.entidade === "empresa"
  const Opcao = ({ id, icone, titulo, texto, cor }: { id: EscolhaResolucao; icone: React.ReactNode; titulo: string; texto: string; cor: string }) => (
    <button type="button" onClick={() => onEscolher(id)} className={cn("flex w-full min-w-0 items-start gap-3 rounded-xl px-3 py-2.5 text-left ring-1 transition-colors", cor)}>
      <span className="mt-0.5 shrink-0">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="block text-xs break-words text-muted-foreground">{texto}</span>
      </span>
    </button>
  )
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Empréstimo / troca</DialogTitle>
          <DialogDescription>
            {nomeDe(item)} · {formatarMoeda(item.valor)}. Como ficou?
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Opcao
            id="acerto"
            icone={<HandCoinsIcon className="size-4 text-sky-300" />}
            titulo={entra ? "Ainda vou devolver" : "Ainda vai voltar"}
            texto="Vai para o Acerto de contas, com quem deve, quanto falta e quando volta."
            cor="bg-sky-500/[0.06] ring-sky-400/15 hover:bg-sky-500/10"
          />
          <Opcao
            id="sem-lancamento"
            icone={<CheckCircle2Icon className="size-4 text-emerald-300" />}
            titulo="Já resolvido, sem lançamento"
            texto={`Como marcar “já paguei” no DDA: já acertou por fora (ex.: devolveram em dinheiro). Não vai para o Acerto, sai dos gastos${empresa ? " e não abate do lucro real" : ""}.`}
            cor="bg-emerald-500/[0.06] ring-emerald-400/15 hover:bg-emerald-500/10"
          />
          <Opcao
            id="vincular"
            icone={<LinkIcon className="size-4 text-violet-300" />}
            titulo="Já voltou · ligar a um registro"
            texto={`A volta já está lançada (ex.: o Pix de volta). Liga os dois e os dois saem dos gastos e receitas${empresa ? "; não abate do lucro real" : ""}.`}
            cor="bg-violet-500/[0.06] ring-violet-400/15 hover:bg-violet-500/10"
          />
          <Opcao
            id="cadastrar"
            icone={<PlusIcon className="size-4 text-violet-300" />}
            titulo="Já voltou · cadastrar a volta"
            texto="Lança agora a entrada da volta (ou a transferência de outra conta sua) e liga ao registro."
            cor="bg-violet-500/[0.06] ring-violet-400/15 hover:bg-violet-500/10"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Escolhe o registro da volta: entradas a partir de uns dias antes, o mesmo valor primeiro */
export function VincularVolta({ item, aberto, onFechar, onEscolher }: { item: Transacao; aberto: boolean; onFechar: () => void; onEscolher: (c: Candidato) => Promise<void> }) {
  const [busca, setBusca] = useState("")
  const [salvando, setSalvando] = useState(false)
  // Toque escolhe, o botão confirma (evita ligar sem querer)
  const [escolhido, setEscolhido] = useState<Candidato | null>(null)
  const contas = useContas()
  const entra = item.natureza === "receita" || item.natureza === "transferencia_entrada" || item.natureza === "estorno"
  // A volta vai no sentido contrário do registro
  const naturezas = entra ? ["despesa", "transferencia_saida"] : ["receita", "transferencia_entrada"]
  const candidatos = useQuery({
    queryKey: ["lancamentos", "candidatos-volta", item.id],
    enabled: aberto && !!supabase,
    queryFn: async () => {
      const r = await supabase!
        .from("transacoes")
        .select("id, descricao, apelido, valor, data, natureza, conta_id, entidade")
        .in("natureza", naturezas)
        .gte("data", somarDias(item.data, -15))
        .is("emprestimo_id", null)
        .neq("id", item.id)
        .order("data", { ascending: true })
        .limit(400)
      if (r.error) throw new Error(r.error.message)
      return r.data as Candidato[]
    },
  })
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase()
    const filtrados = (candidatos.data ?? []).filter(
      (c) => !q || `${c.apelido ?? ""} ${c.descricao}`.toLowerCase().includes(q) || formatarMoeda(c.valor).includes(q) || String(c.valor).includes(q.replace(",", ".")),
    )
    return ordenarCandidatos(filtrados, item.valor, item.data).slice(0, 40)
  }, [candidatos.data, busca, item.valor, item.data])

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ligar à volta</DialogTitle>
          <DialogDescription>
            Qual registro é a volta de {nomeDe(item)} ({formatarMoeda(item.valor)})? O mesmo valor aparece primeiro.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou valor..." className="pl-9" />
        </div>
        <div className="-mx-1 grid min-h-0 flex-1 content-start gap-1 overflow-y-auto px-1">
          {candidatos.isLoading && <p className="py-4 text-center text-xs text-muted-foreground">Carregando...</p>}
          {!candidatos.isLoading && lista.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Nenhum registro encontrado. Use “cadastrar a volta”.</p>}
          {lista.map((c) => {
            const igual = Math.abs(c.valor - item.valor) < 0.005
            return (
              <button
                key={c.id}
                type="button"
                disabled={salvando}
                aria-pressed={escolhido?.id === c.id}
                onClick={() => setEscolhido((x) => (x?.id === c.id ? null : c))}
                className={cn(
                  "flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ring-1 ring-white/5 hover:bg-muted/60",
                  igual && "bg-violet-500/[0.07] ring-violet-400/15",
                  escolhido?.id === c.id && "bg-violet-500/20 ring-2 ring-violet-400/60",
                )}
              >
                <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{dataCurta(c.data)}</span>
                <span className="min-w-0 flex-1">
                  <NomeTransacao t={c} className="block truncate" />
                  <span className="block truncate text-[11px] text-muted-foreground">{contas.data?.find((x) => x.id === c.conta_id)?.nome ?? "—"}</span>
                </span>
                <span className={cn("shrink-0 tabular-nums", igual && "font-semibold text-violet-200")}>{formatarMoeda(c.valor)}</span>
              </button>
            )
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={!escolhido || salvando}
            onClick={() => {
              if (!escolhido) return
              setSalvando(true)
              void onEscolher(escolhido).finally(() => setSalvando(false))
            }}
          >
            <LinkIcon /> {escolhido ? `Ligar · ${formatarMoeda(escolhido.valor)}` : "Escolha a volta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export type DadosVolta = { contaId: string; origemId: string | null; valor: number; data: string; hora?: string | null; descricao: string; entidade: Transacao["entidade"]; entidadeOrigem?: Transacao["entidade"]; saida?: boolean }

const FORA = "fora"

/** Cadastra a volta: entra numa conta; veio de fora (pessoa) ou de outra conta sua (transferência) */
export function CadastrarVolta({ item, aberto, onFechar, onSalvar }: { item: Transacao; aberto: boolean; onFechar: () => void; onSalvar: (d: DadosVolta) => Promise<void> }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">{aberto && <FormVolta item={item} onFechar={onFechar} onSalvar={onSalvar} />}</DialogContent>
    </Dialog>
  )
}

function FormVolta({ item, onFechar, onSalvar }: { item: Transacao; onFechar: () => void; onSalvar: (d: DadosVolta) => Promise<void> }) {
  const contas = useContas()
  const todas = contas.data ?? []
  const entra = item.natureza === "receita" || item.natureza === "transferencia_entrada" || item.natureza === "estorno"
  // Saiu da empresa → em geral volta para a conta de onde saiu
  const [conta, setConta] = useState(item.conta_id ?? "")
  const [origem, setOrigem] = useState(FORA)
  const [valor, setValor] = useState<number | null>(item.valor)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [descricao, setDescricao] = useState(`Volta: ${nomeDe(item)}`)
  const [salvando, setSalvando] = useState(false)
  const contaId = conta || todas[0]?.id || ""
  const motivos = [
    !contaId ? "escolha a conta" : null,
    !valor || valor <= 0 ? "informe o valor" : null,
    !ehDataValida(data) ? "data inválida" : null,
    !horaAceita(hora) ? "hora inválida" : null,
    origem !== FORA && origem === contaId ? "origem e destino precisam ser contas diferentes" : null,
  ]
  const entidadeDe = (id: string) => (todas.find((c) => c.id === id)?.entidade_padrao ?? "pessoal") as Transacao["entidade"]

  const Escolha = ({ rotulo, valor: v, onChange, comFora }: { rotulo: string; valor: string; onChange: (v: string) => void; comFora?: boolean }) => (
    <div className="grid gap-1.5">
      <Label>{rotulo}</Label>
      <Select value={v} onValueChange={onChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Conta" />
        </SelectTrigger>
        <SelectContent>
          {comFora && <SelectItem value={FORA}>De fora (uma pessoa, em dinheiro…)</SelectItem>}
          {todas.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Cadastrar a volta</DialogTitle>
        <DialogDescription>
          {entra ? "Lança a saída que devolveu" : "Lança a entrada que devolveu"} {nomeDe(item)} ({formatarMoeda(item.valor)}) e liga ao registro. Fica fora dos gastos e receitas.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <Escolha rotulo={entra ? "Saiu da conta" : "Entrou na conta"} valor={contaId} onChange={setConta} />
        {!entra && <Escolha rotulo="Veio de" valor={origem} onChange={setOrigem} comFora />}
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="vt-valor">Valor</Label>
            <MoneyInput id="vt-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="vt-data">Data</Label>
            <Input id="vt-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <LinhaHora id="vt-hora" value={hora} onChange={setHora} data={data} />
        <div className="grid gap-1.5">
          <Label htmlFor="vt-desc">Descrição</Label>
          <Input id="vt-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando}
          onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            const de = !entra && origem !== FORA ? origem : null
            void onSalvar({
              contaId,
              origemId: de,
              valor: valor!,
              data,
              hora: horaDoForm(hora, data),
              descricao: descricao.trim() || `Volta: ${nomeDe(item)}`,
              entidade: entidadeDe(contaId),
              entidadeOrigem: de ? entidadeDe(de) : undefined,
              saida: entra,
            }).finally(() => setSalvando(false))
          }}
        >
          Lançar e ligar
        </Button>
      </DialogFooter>
    </>
  )
}
