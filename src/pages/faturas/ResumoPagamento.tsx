// Resumo do pagamento da fatura: de quem era a despesa (empresa x pessoal), de onde saiu o
// dinheiro (cada banco separado em "parte própria" e "emprestado para a outra parte", e o que
// veio por transferência de outro banco) e quem ficou devendo — com o empréstimo no Acerto de
// contas e a observação de como pretendo pagar. Nada some daqui sem desfazer o pagamento.
import { useState } from "react"
import { useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowRightIcon, HandCoinsIcon, PlusIcon } from "lucide-react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { NovoEmprestimoDialog, ObservacaoEmprestimo, SituacaoBadge } from "@/components/acerto"
import { BancoLogo } from "@/components/BancoLogo"
import { MoneyInput } from "@/components/MoneyInput"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useContas } from "@/lib/api-lancamentos"
import { avisarFeito } from "@/lib/avisoAcao"
import { dataCurta, nomeMes } from "@/lib/datas"
import {
  adicionarFontes,
  criarEmprestimo,
  moverDinheiro,
  resumoDoPagamento,
  saldoDaConta,
  tirarFonte,
  TOLERANCIA,
  useEmprestimosDaFatura,
  useFontesDaFatura,
  useInvalidarAcerto,
} from "@/lib/emprestimos"
import { formatarMoeda } from "@/lib/format"
import { temEmprestimos } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import type { FaturaResumo, Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"

export function ResumoPagamento({ fatura, pagamentos }: { fatura: FaturaResumo; pagamentos: Transacao[] }) {
  const navigate = useNavigate()
  const contas = useContas()
  const fontes = useFontesDaFatura(fatura.id)
  const emprestimos = useEmprestimosDaFatura(fatura.id)
  const [registrando, setRegistrando] = useState(false)
  const [informando, setInformando] = useState(false)

  if (!temEmprestimos())
    return (
      <p className="rounded-lg border border-dashed p-2.5 text-xs text-muted-foreground">
        Para ver o resumo do pagamento e usar o Acerto de contas, rode no Supabase a migração 20261201000400_emprestimos.sql.
      </p>
    )
  if (!contas.data || fontes.isLoading) return null

  const parteEmpresa = fatura.composicao?.empresa ?? fatura.total_empresa
  const r = resumoDoPagamento(parteEmpresa, fatura.total_fatura, pagamentos, fontes.data ?? [], contas.data)
  const deve = Math.abs(r.empresaDeve)
  const empresaDeve = r.empresaDeve > 0
  const credorEnt = empresaDeve ? "pessoal" : "empresa"
  const devedorEnt = empresaDeve ? "empresa" : "pessoal"
  // Empréstimos desta fatura no mesmo sentido (já registrados, inclusive os ignorados)
  const entidadeDe = (id: string | null) => contas.data!.find((c) => c.id === id)?.entidade_padrao
  const lista = emprestimos.data ?? []
  const jaRegistrado = lista
    .filter((e) => entidadeDe(e.credor_conta_id) === credorEnt && entidadeDe(e.devedor_conta_id) === devedorEnt)
    .reduce((a, e) => a + e.valor, 0)
  const aRegistrar = Math.round((deve - jaRegistrado) * 100) / 100
  // Contas sugeridas: quem cobriu (lado credor) e a principal do lado devedor
  const cobriu = r.linhas.find((l) => l.tipo === "emprestado" && l.para === devedorEnt)?.conta ?? contas.data.find((c) => c.entidade_padrao === credorEnt)
  const devedorConta = r.linhas.find((l) => l.conta?.entidade_padrao === devedorEnt)?.conta ?? contas.data.find((c) => c.entidade_padrao === devedorEnt)
  const ultimoPagamento = pagamentos[pagamentos.length - 1]
  // Total por banco (quando o mesmo banco aparece em mais de uma linha)
  const porBanco = new Map<string, { nome: string; total: number; n: number }>()
  for (const l of r.linhas) {
    const a = porBanco.get(l.contaId) ?? { nome: l.conta?.nome ?? "Conta", total: 0, n: 0 }
    porBanco.set(l.contaId, { ...a, total: a.total + l.valor, n: a.n + 1 })
  }
  const nomeParte = (e: string) => (e === "empresa" ? "da empresa" : "pessoal")

  return (
    <div className="grid min-w-0 gap-2 rounded-lg border bg-background/40 p-2.5">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Resumo do pagamento</p>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-md bg-muted/40 px-2 py-1.5">
          <span className="block text-muted-foreground">Parte da empresa</span>
          <span className="font-medium text-amber-300 tabular-nums">{formatarMoeda(r.parte.empresa)}</span>
        </div>
        <div className="rounded-md bg-muted/40 px-2 py-1.5">
          <span className="block text-muted-foreground">Parte pessoal</span>
          <span className="font-medium text-sky-300 tabular-nums">{formatarMoeda(r.parte.pessoal)}</span>
        </div>
      </div>

      {/* De onde saiu o dinheiro: cada banco separado pela parte que pagou */}
      <p className="text-[11px] text-muted-foreground">De onde saiu o dinheiro</p>
      <ul className="grid min-w-0 gap-1.5 text-xs">
        {r.linhas.map((l, i) => (
          <li key={i} className="flex min-w-0 items-start gap-2">
            <BancoLogo banco={l.conta?.banco} de={l.conta?.id} tamanho="sm" className="mt-0.5 size-5" />
            <span className="min-w-0 flex-1">
              <span className="block leading-snug break-words">
                {l.conta?.nome ?? "Conta"}
                {l.via && <span className="text-muted-foreground"> · transferido para o {l.via}</span>}
              </span>
              <span
                className={cn(
                  "mt-0.5 inline-block rounded px-1 text-[10px] font-medium",
                  l.tipo === "emprestado" ? "bg-orange-500/15 text-orange-300" : l.para === "empresa" ? "bg-amber-500/15 text-amber-300" : "bg-sky-500/15 text-sky-300",
                )}
              >
                {l.tipo === "emprestado" ? `emprestado para a parte ${nomeParte(l.para)}` : `parte ${nomeParte(l.para)}`}
              </span>
            </span>
            <span className="shrink-0 tabular-nums">{formatarMoeda(l.valor)}</span>
          </li>
        ))}
      </ul>
      <div className="grid gap-0.5 border-t pt-1.5 text-[11px] text-muted-foreground">
        {[...porBanco.values()]
          .filter((b) => b.n > 1)
          .map((b) => (
            <p key={b.nome} className="flex justify-between gap-2">
              <span>Total do {b.nome}</span>
              <span className="text-foreground tabular-nums">{formatarMoeda(b.total)}</span>
            </p>
          ))}
        <p className="flex justify-between gap-2">
          <span>Total pago</span>
          <span className="font-medium text-foreground tabular-nums">{formatarMoeda(r.pagoTotal)}</span>
        </p>
      </div>
      <button type="button" className="justify-self-start text-xs text-primary underline-offset-2 hover:underline" onClick={() => setInformando(true)}>
        <PlusIcon className="mr-0.5 inline size-3.5" />
        Informar de onde veio o dinheiro (ex.: transferência de outra conta)
      </button>

      {/* Quem ficou devendo */}
      {r.pagoTotal >= fatura.total_fatura - TOLERANCIA && deve <= TOLERANCIA ? (
        <p className="text-xs text-emerald-400">Cada parte pagou o que era dela.</p>
      ) : deve > TOLERANCIA ? (
        <p className="text-xs">
          {empresaDeve ? "A empresa" : "O pessoal"} colocou {formatarMoeda(r.colocado[devedorEnt])} de {formatarMoeda(r.parte[devedorEnt])}:{" "}
          <strong className="text-amber-300">ficou devendo {formatarMoeda(deve)}</strong> {empresaDeve ? "ao pessoal" : "à empresa"}.
        </p>
      ) : null}

      {lista.map((e) => (
        <div key={e.id} className="grid min-w-0 gap-1.5 rounded-md border p-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <HandCoinsIcon className="size-4 shrink-0 text-sky-300" />
            <span className="min-w-0 flex-1 break-words">
              {e.devedor} deve ao {e.credor}: <strong className="tabular-nums">{formatarMoeda(e.valor)}</strong>
              {e.devolvido > 0 && <span className="text-muted-foreground"> · devolvido {formatarMoeda(e.devolvido)}</span>}
            </span>
            <SituacaoBadge status={e.status} />
          </div>
          <ObservacaoEmprestimo emp={e} />
        </div>
      ))}

      <div className="flex flex-wrap gap-1.5">
        {aRegistrar > TOLERANCIA && (
          <Button size="sm" onClick={() => setRegistrando(true)}>
            <HandCoinsIcon /> Registrar no Acerto de contas
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => navigate("/acerto")}>
          Acerto de contas <ArrowRightIcon />
        </Button>
      </div>

      <NovoEmprestimoDialog
        aberto={registrando}
        onFechar={() => setRegistrando(false)}
        explicacao={`Fatura ${fatura.cartao_nome} de ${nomeMes(fatura.competencia)}: ${empresaDeve ? "a empresa" : "o pessoal"} ficou devendo ${formatarMoeda(aRegistrar)}.`}
        inicial={{
          descricao: `Parte ${nomeParte(devedorEnt)} na fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)}) coberta pelo ${cobriu?.nome ?? credorEnt}`,
          valor: aRegistrar,
          data: ultimoPagamento?.data,
          credor: cobriu?.nome,
          credor_conta_id: cobriu?.id ?? null,
          devedor: devedorConta?.nome,
          devedor_conta_id: devedorConta?.id ?? null,
          fatura_id: fatura.id,
        }}
      />
      <InformarFonteDialog aberto={informando} fatura={fatura} pagamento={ultimoPagamento ?? null} onFechar={() => setInformando(false)} />
    </div>
  )
}

/** Informar (ou criar) a transferência que trouxe dinheiro para pagar a fatura */
function InformarFonteDialog({ aberto, fatura, pagamento, onFechar }: { aberto: boolean; fatura: FaturaResumo; pagamento: Transacao | null; onFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-md">{aberto && <FormFonte fatura={fatura} pagamento={pagamento} onFechar={onFechar} />}</DialogContent>
    </Dialog>
  )
}

function FormFonte({ fatura, pagamento, onFechar }: { fatura: FaturaResumo; pagamento: Transacao | null; onFechar: () => void }) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const [para, setPara] = useState(pagamento?.conta_id ?? contas.data?.[0]?.id ?? "")
  const [de, setDe] = useState(contas.data?.find((c) => c.id !== para)?.id ?? "")
  const [valor, setValor] = useState<number | null>(null)
  const [criar, setCriar] = useState(true)
  const [hora, setHora] = useState("")
  const [emprestimo, setEmprestimo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const data = pagamento?.data ?? fatura.data_vencimento
  const contaDe = contas.data?.find((c) => c.id === de)
  const contaPara = contas.data?.find((c) => c.id === para)
  const saldo = useQuery({
    queryKey: ["lancamentos", "saldo-na-data", de, data],
    enabled: !!contaDe && criar,
    queryFn: () => saldoDaConta(contaDe!, data),
  })
  const semSaldo = criar && saldo.data !== undefined && !!valor && valor > saldo.data + 0.005
  const valido = !!de && !!para && de !== para && !!valor && valor > 0 && !semSaldo && (!criar || horaAceita(hora))
  const descricao = `Fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)})`

  async function salvar() {
    setSalvando(true)
    let empId: string | undefined
    let ids: string[] = []
    const fonteId = crypto.randomUUID()
    try {
      const linhas: string[] = []
      if (emprestimo) {
        const emp = await criarEmprestimo({
          descricao: `${contaDe?.nome} emprestou para ${descricao}`,
          credor: contaDe?.nome ?? "conta",
          devedor: contaPara?.nome ?? "conta",
          credor_conta_id: de,
          devedor_conta_id: para,
          valor: valor!,
          data,
          fatura_id: fatura.id,
        })
        empId = emp.id
        linhas.push(`Empréstimo: ${contaPara?.nome} deve ${formatarMoeda(valor!)} ao ${contaDe?.nome}`)
      }
      const mov = criar
        ? await moverDinheiro({ deContaId: de, paraContaId: para, valor: valor!, data, hora: horaDoForm(hora, data), descricao: `Para pagar ${descricao}`, emprestimo: empId ? { id: empId, papel: "origem" } : undefined })
        : { ids: [], deltas: [] }
      ids = mov.ids
      if (criar) linhas.unshift(`Transferência ${contaDe?.nome} → ${contaPara?.nome}: ${formatarMoeda(valor!)}`)
      linhas.push("Anotado no resumo do pagamento da fatura")
      await adicionarFontes(fatura.id, [
        { id: fonteId, tipo: "transferencia", de_conta_id: de, para_conta_id: para, valor: valor!, emprestimo, transacoes: ids, pagamento_id: pagamento?.id, emprestimo_id: empId ?? null },
      ])
      await invalidar()
      avisarFeito({
        mensagem: "De onde veio o dinheiro: registrado",
        linhas,
        deltas: mov.deltas,
        descricaoSaldo: `Transferência para pagar ${descricao}`,
        desfazer: async () => {
          if (ids.length) await supabase!.from("transacoes").delete().in("id", ids)
          if (empId) await supabase!.from("emprestimos").delete().eq("id", empId)
          await tirarFonte(fatura.id, fonteId)
        },
      })
      onFechar()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const opcoes = contas.data?.map((c) => (
    <SelectItem key={c.id} value={c.id}>
      <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
    </SelectItem>
  ))
  return (
    <>
      <DialogHeader>
        <DialogTitle>De onde veio o dinheiro</DialogTitle>
        <DialogDescription>Ex.: mandei do Mercado Pago para o Nubank e paguei a fatura pelo Nubank.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label>Saiu de</Label>
            <Select value={de} onValueChange={setDe}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Conta" />
              </SelectTrigger>
              <SelectContent>{opcoes}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Foi para</Label>
            <Select value={para} onValueChange={setPara}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Conta" />
              </SelectTrigger>
              <SelectContent>{opcoes}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ff-valor">Valor</Label>
          <MoneyInput id="ff-valor" value={valor} onValueChange={setValor} />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0">
            Criar a transferência no app
            <span className="block text-xs text-muted-foreground">Desligue se ela já está registrada (ex.: veio do extrato).</span>
          </span>
          <Switch checked={criar} onCheckedChange={setCriar} />
        </label>
        {criar && <LinhaHora id="ff-hora" value={hora} onChange={setHora} data={data} />}
        {criar && contaDe && (
          <p className={cn("text-xs", semSaldo ? "text-rose-400" : "text-muted-foreground")}>
            Saldo do {contaDe.nome} em {dataCurta(data)}: {saldo.isLoading ? "…" : formatarMoeda(saldo.data ?? 0)}
            {semSaldo && " — não tinha esse dinheiro."}
          </p>
        )}
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0">
            Empréstimo
            <span className="block text-xs text-muted-foreground">
              Desligado: o dinheiro era para pagar a parte de quem mandou (ex.: a empresa pagando as compras dela). Ligado: {contaPara?.nome ?? "o destino"} vai devolver.
            </span>
          </span>
          <Switch checked={emprestimo} onCheckedChange={setEmprestimo} />
        </label>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={!valido || salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}
