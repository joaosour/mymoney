// Pagar fatura (usado nas Faturas, Lançamentos e Pendências). A conta escolhida precisa ter o
// dinheiro: se não tiver, pergunta de onde veio o restante (transferência de outra conta,
// que pode ser um empréstimo, ou dinheiro da carteira) e já cria esses registros.
import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { ArrowLeftRightIcon, BanknoteIcon, CheckCircle2Icon, CircleAlertIcon, PlusIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { BancoLogo } from "@/components/BancoLogo"
import { MoneyInput } from "@/components/MoneyInput"
import { acharCarteira } from "@/components/TrocaRegistro"
import { CLASSE_TEXTAREA_PEQUENA } from "@/components/acerto"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta, ehDataValida, hojeISO, nomeMes, somarDias } from "@/lib/datas"
import { desfazerPagamentoCriado, pagarFaturaComFontes, saldoDaConta, useInvalidarAcerto, type FonteNova } from "@/lib/emprestimos"
import { avisarFeito } from "@/lib/avisoAcao"
import { formatarMoeda } from "@/lib/format"
import { temEmprestimos } from "@/lib/hora"
import { usarRepasses, useRepassesLivres } from "@/lib/repasses"
import { supabase } from "@/lib/supabase"
import type { Conta, FaturaResumo } from "@/lib/tipos"
import { cn } from "@/lib/utils"

const r2 = (v: number) => Math.round(v * 100) / 100
/** Conta "Carteira" que ainda não existe (é criada ao salvar) */
const CARTEIRA_NOVA = "carteira-nova"

function useSaldo(conta: Conta | undefined, data: string) {
  return useQuery({
    queryKey: ["lancamentos", "saldo-na-data", conta?.id, data],
    enabled: !!conta && ehDataValida(data),
    queryFn: () => saldoDaConta(conta!, data),
  })
}

type Fonte = FonteNova & { chave: string }

export function PagarFaturaForm({
  fatura,
  restante,
  contaInicialId,
  onFechar,
}: {
  fatura: Pick<FaturaResumo, "id" | "cartao_nome" | "competencia" | "data_vencimento" | "total_pago" | "total_fatura" | "total_empresa" | "composicao">
  restante: number
  contaInicialId?: string | null
  onFechar: () => void
}) {
  const contas = useContas()
  const invalidar = useInvalidarAcerto()
  const hoje = hojeISO()
  const [contaId, setContaId] = useState(contaInicialId ?? contas.data?.[0]?.id ?? "")
  const [valor, setValor] = useState<number | null>(restante)
  const [data, setData] = useState(hoje < fatura.data_vencimento ? hoje : fatura.data_vencimento)
  const [hora, setHora] = useState("")
  const [fontes, setFontes] = useState<Fonte[]>([])
  const conta = contas.data?.find((c) => c.id === contaId)
  const saldo = useSaldo(conta, data)
  const carteira = acharCarteira(contas.data)
  const descricao = `Fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)})`

  // O que entra na conta antes de pagar (as transferências já registradas já estão no saldo)
  const entra = r2(fontes.filter((f) => !f.jaRegistrada).reduce((a, f) => a + (f.valor || 0), 0))
  const disponivel = r2((saldo.data ?? 0) + entra)
  const falta = saldo.data === undefined || !valor ? 0 : r2(valor - disponivel)
  const semSaldo = saldo.data !== undefined && !!valor && r2(valor - (saldo.data ?? 0)) > 0.005

  // ---- Parte da empresa x pessoal: a conta que paga só tem obrigação de pagar a parte dela ----
  const entidadeDe = (id: string) => (id === CARTEIRA_NOVA ? "pessoal" : contas.data?.find((c) => c.id === id)?.entidade_padrao)
  const entPag = conta?.entidade_padrao ?? "pessoal"
  const outraEnt = entPag === "pessoal" ? "empresa" : "pessoal"
  const nomeParte = (e: string) => (e === "empresa" ? "da empresa" : "pessoal")
  const parteEmpresaTotal = fatura.composicao?.empresa ?? fatura.total_empresa ?? 0
  // Pagamento completo: a parte inteira; parcial: proporcional ao valor
  const proporcao = !valor || fatura.total_fatura <= 0 ? 0 : fatura.total_pago <= 0.005 && valor >= restante - 0.005 ? 1 : Math.min(1, valor / fatura.total_fatura)
  const parteOutra = r2((outraEnt === "empresa" ? parteEmpresaTotal : fatura.total_fatura - parteEmpresaTotal) * proporcao)
  const contasOutra = (contas.data ?? []).filter((c) => c.entidade_padrao === outraEnt && c.id !== carteira?.id)
  // O que as contas da outra entidade mandaram para pagar a parte dela (empréstimo não conta: esse a conta que paga devolve)
  const usaParte = temEmprestimos() && parteOutra > 0.005 && contasOutra.length > 0
  // O que a outra entidade já tinha mandado para esta conta (repasse): já está no saldo, então só
  // anota de onde veio. O repasse registrado entra sozinho; outra transferência, se a pessoa tocar.
  const livres = useRepassesLivres(contaId, contasOutra.map((c) => c.id), data, usaParte)
  const [escolhidos, setEscolhidos] = useState<string[]>([])
  const [dispensados, setDispensados] = useState<string[]>([])
  const usos = useMemo(
    () => (usaParte ? usarRepasses(livres.data ?? [], parteOutra, fatura.data_vencimento, escolhidos, dispensados) : []),
    [usaParte, livres.data, parteOutra, fatura.data_vencimento, escolhidos, dispensados],
  )
  const sugestoes = (livres.data ?? []).filter((r) => !usos.some((u) => u.repasse.vinculo === r.vinculo)).slice().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 4)
  const fontesRepasse: Fonte[] = usos.map((u) => ({
    chave: u.repasse.vinculo,
    deContaId: u.repasse.deContaId,
    valor: u.valor,
    emprestimo: false,
    jaRegistrada: true,
    repasseId: u.repasse.vinculo,
    entradaCarteira: null,
  }))
  const usarTransferencia = (vinculo: string) => {
    setDispensados((l) => l.filter((x) => x !== vinculo))
    setEscolhidos((l) => [...l.filter((x) => x !== vinculo), vinculo])
  }
  const largarTransferencia = (vinculo: string) => {
    setEscolhidos((l) => l.filter((x) => x !== vinculo))
    setDispensados((l) => [...l, vinculo])
  }
  const fontesOutra = [...fontesRepasse, ...fontes].filter((f) => entidadeDe(f.deContaId) === outraEnt && !f.emprestimo)
  const colocadoOutra = r2(fontesOutra.reduce((a, f) => a + (f.valor || 0), 0))
  const [semFonteOutra, setSemFonteOutra] = useState(false)
  // Ainda não disse de onde veio o dinheiro da outra parte
  const perguntarParte = usaParte && !livres.isLoading && fontesOutra.length === 0 && !semFonteOutra
  // > 0: a conta que paga está cobrindo a parte da outra; < 0: a outra colocou mais que a parte dela
  const cobre = usaParte && !livres.isLoading && !perguntarParte ? r2(parteOutra - colocadoOutra) : 0
  const [contaOutraId, setContaOutraId] = useState("")
  const contaOutra =
    contas.data?.find((c) => c.id === contaOutraId) ??
    contas.data?.find((c) => c.id === [...fontesOutra].sort((a, b) => b.valor - a.valor)[0]?.deContaId) ??
    contasOutra[0]
  const [decisao, setDecisao] = useState<"pendente" | "ignorado">("pendente")
  const [obsCobertura, setObsCobertura] = useState("")
  const credor = cobre > 0 ? conta : contaOutra
  const devedor = cobre > 0 ? contaOutra : conta
  const cobertura =
    Math.abs(cobre) > 0.005 && credor && devedor
      ? {
          credorContaId: credor.id,
          devedorContaId: devedor.id,
          valor: Math.abs(cobre),
          status: decisao,
          observacao: obsCobertura.trim() || null,
          descricao:
            cobre > 0
              ? `Parte ${nomeParte(outraEnt)} na fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)}) coberta pelo ${credor.nome}`
              : `Parte ${nomeParte(entPag)} na fatura ${fatura.cartao_nome} (${nomeMes(fatura.competencia)}) coberta pelo ${credor.nome}`,
        }
      : null

  async function adicionarFonteDaOutra(c: Conta) {
    // Sugere o que a conta tinha (até a parte dela)
    const s = await saldoDaConta(c, data).catch(() => parteOutra)
    setFontes((l) => [
      ...l,
      { chave: crypto.randomUUID(), deContaId: c.id, valor: r2(Math.max(0, Math.min(s, parteOutra))), emprestimo: false, jaRegistrada: false, entradaCarteira: null },
    ])
  }

  const [problemas, setProblemas] = useState<Record<string, string | null>>({})
  const fontesOk = fontes.every((f) => f.valor > 0 && !!f.deContaId && !problemas[f.chave])
  const valido = !!contaId && !!valor && valor > 0 && ehDataValida(data) && horaAceita(hora) && saldo.isSuccess && falta <= 0.005 && fontesOk && !perguntarParte && !(usaParte && livres.isLoading)

  function adicionarFonte(tipo: "conta" | "carteira") {
    const outra =
      tipo === "carteira"
        ? (carteira?.id ?? CARTEIRA_NOVA)
        : (contas.data?.find((c) => c.id !== contaId && c.id !== carteira?.id)?.id ?? "")
    setFontes((l) => [
      ...l,
      { chave: crypto.randomUUID(), deContaId: outra, valor: Math.max(falta, 0) || 0, emprestimo: false, jaRegistrada: false, entradaCarteira: null },
    ])
  }
  const mudarFonte = (chave: string, campos: Partial<Fonte>) => setFontes((l) => l.map((f) => (f.chave === chave ? { ...f, ...campos } : f)))

  const pagar = useMutation({
    mutationFn: async () => {
      let lista = [...fontesRepasse, ...fontes]
      // Primeira vez usando a carteira: cria a conta "Carteira (dinheiro)"
      if (lista.some((f) => f.deContaId === CARTEIRA_NOVA)) {
        const { data: nova, error } = await supabase!
          .from("contas")
          .insert({ nome: "Carteira (dinheiro)", banco: "dinheiro", tipo: "corrente", saldo_inicial: 0, data_saldo_inicial: somarDias(data, -1), entidade_padrao: "pessoal" })
          .select("*")
          .single()
        if (error) throw new Error(error.message)
        lista = lista.map((f) => (f.deContaId === CARTEIRA_NOVA ? { ...f, deContaId: nova.id as string } : f))
      }
      return pagarFaturaComFontes({ faturaId: fatura.id, descricao, contaId, valor: valor!, data, hora: horaDoForm(hora, data), fontes: lista, contas: contas.data ?? [], cobertura })
    },
    onSuccess: invalidar,
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pagar fatura</DialogTitle>
        <DialogDescription>
          {fatura.cartao_nome} · {nomeMes(fatura.competencia)} · {fatura.total_pago > 0 ? "faltam" : "valor"} {formatarMoeda(restante)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        <div className="grid gap-2">
          <Label>Pago com a conta</Label>
          <Select value={contaId} onValueChange={setContaId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha a conta" />
            </SelectTrigger>
            <SelectContent>
              {contas.data?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {conta && (
            <p className="text-xs text-muted-foreground">
              Saldo em {dataCurta(data)}:{" "}
              {saldo.isLoading ? "calculando…" : <strong className={cn("tabular-nums", semSaldo ? "text-amber-300" : "text-foreground")}>{formatarMoeda(saldo.data ?? 0)}</strong>}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="pf-valor">Valor</Label>
            <MoneyInput id="pf-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="pf-data">Data</Label>
            <Input id="pf-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <LinhaHora id="pf-hora" value={hora} onChange={setHora} data={data} />

        {/* Repasse já feito: o dinheiro da outra parte já está no saldo desta conta */}
        {usos.length > 0 && (
          <div className="grid gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
            <p className="flex gap-2">
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-400" />
              <span className="min-w-0">
                Desta fatura, <strong className="tabular-nums">{formatarMoeda(parteOutra)}</strong> é {outraEnt === "empresa" ? "da empresa" : "pessoal"}, e o dinheiro já está no{" "}
                {conta?.nome}. Nenhuma transferência nova vai ser criada.
              </span>
            </p>
            {usos.map(({ repasse: r, valor: v }) => (
              <div key={r.vinculo} className="flex min-w-0 items-center gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs">
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{r.descricao}</span>
                  <span className="block text-muted-foreground tabular-nums">
                    {dataCurta(r.data)} · {formatarMoeda(r.valor)} · usa {formatarMoeda(v)} aqui
                  </span>
                </span>
                <Button variant="ghost" size="icon-sm" aria-label="Não usar esta transferência" title="Não usar esta transferência" onClick={() => largarTransferencia(r.vinculo)}>
                  <XIcon />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* A fatura tem parte da outra entidade: de qual conta dela veio o dinheiro? */}
        {perguntarParte && (
          <div className="grid gap-2 rounded-lg border border-sky-500/40 bg-sky-500/5 p-3 text-sm">
            <p>
              Desta fatura, <strong className="tabular-nums">{formatarMoeda(parteOutra)}</strong> é {outraEnt === "empresa" ? "da empresa" : "pessoal"}. Pagando com o{" "}
              {conta?.nome} ({entPag}): o dinheiro {outraEnt === "empresa" ? "da empresa" : "pessoal"} veio de qual conta?
            </p>
            {sugestoes.length > 0 && (
              <div className="grid gap-1.5">
                <p className="text-xs text-muted-foreground">Já transferi antes (só anota, não cria outra):</p>
                {sugestoes.map((r) => (
                  <Button key={r.vinculo} size="sm" variant="outline" className="h-auto justify-start py-1.5 text-left whitespace-normal" onClick={() => usarTransferencia(r.vinculo)}>
                    <CheckCircle2Icon />
                    <span className="min-w-0 break-words">
                      {formatarMoeda(r.livre)}
                      {r.usado > 0 && " que sobraram"} em {dataCurta(r.data)} · {r.descricao}
                    </span>
                  </Button>
                ))}
                <p className="text-xs text-muted-foreground">Ou transferir agora:</p>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {contasOutra.map((c) => (
                <Button key={c.id} size="sm" variant="outline" onClick={() => void adicionarFonteDaOutra(c)}>
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-4" /> Do {c.nome}
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setSemFonteOutra(true)}>
                Não veio nada {outraEnt === "empresa" ? "da empresa" : "do pessoal"}
              </Button>
            </div>
          </div>
        )}

        {/* Sem saldo: de onde veio o restante */}
        {semSaldo && fontes.length === 0 && !perguntarParte && (
          <div className="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <p className="flex gap-2">
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-300" />
              <span className="min-w-0">
                O {conta?.nome} tinha {formatarMoeda(saldo.data ?? 0)} em {dataCurta(data)}. Faltam <strong>{formatarMoeda(falta)}</strong>. De onde veio esse dinheiro?
              </span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => adicionarFonte("conta")}>
                <ArrowLeftRightIcon /> Transferi de outra conta
              </Button>
              <Button size="sm" variant="outline" onClick={() => adicionarFonte("carteira")}>
                <BanknoteIcon /> Dinheiro da carteira
              </Button>
            </div>
          </div>
        )}

        {fontes.length > 0 && (
          <div className="grid min-w-0 gap-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">De onde veio o dinheiro</p>
            {fontes.map((f) => (
              <LinhaFonte
                key={f.chave}
                fonte={f}
                data={data}
                contaPagamento={conta}
                contas={contas.data ?? []}
                carteiraId={carteira?.id}
                onMudar={(c) => mudarFonte(f.chave, c)}
                onRemover={() => setFontes((l) => l.filter((x) => x.chave !== f.chave))}
                onProblema={(p) => setProblemas((m) => (m[f.chave] === p ? m : { ...m, [f.chave]: p }))}
              />
            ))}
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => adicionarFonte("conta")}>
                <PlusIcon /> Outra conta
              </Button>
              <Button size="sm" variant="ghost" onClick={() => adicionarFonte("carteira")}>
                <PlusIcon /> Carteira
              </Button>
            </div>
            {falta > 0.005 && <p className="text-xs text-amber-300">Ainda faltam {formatarMoeda(falta)} para cobrir o pagamento.</p>}
            <p className="text-[11px] text-muted-foreground">
              “Empréstimo” ligado só quando a outra conta está emprestando para o {conta?.nome} (ele vai devolver). Dinheiro mandado para pagar a própria parte
              na fatura não é empréstimo.
            </p>
          </div>
        )}
        {!semSaldo && fontes.length === 0 && saldo.isSuccess && (
          <button type="button" className="justify-self-start text-xs text-primary underline-offset-2 hover:underline" onClick={() => adicionarFonte("conta")}>
            Parte do dinheiro veio de outra conta?
          </button>
        )}
        {cobertura && credor && devedor && (
          <div className="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <p className="flex gap-2">
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-300" />
              <span className="min-w-0">
                {cobre > 0 ? (
                  <>
                    Você está usando saldo do <strong>{conta?.nome}</strong> para pagar <strong className="tabular-nums">{formatarMoeda(cobertura.valor)}</strong> da parte{" "}
                    {nomeParte(outraEnt)} ({outraEnt === "empresa" ? "a empresa" : "o pessoal"} colocou {formatarMoeda(colocadoOutra)} de {formatarMoeda(parteOutra)}). O{" "}
                    {conta?.nome} não tem obrigação de cobrir isso.
                  </>
                ) : (
                  <>
                    O <strong>{contaOutra?.nome}</strong> está colocando <strong className="tabular-nums">{formatarMoeda(cobertura.valor)}</strong> a mais do que a parte{" "}
                    {nomeParte(outraEnt)}: esse dinheiro paga parte {nomeParte(entPag)}.
                  </>
                )}
              </span>
            </p>
            {contasOutra.length > 1 && (
              <Select value={contaOutra?.id ?? ""} onValueChange={setContaOutraId}>
                <SelectTrigger className="h-8 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {contasOutra.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="grid gap-1">
              {(
                [
                  ["pendente", `Registrar empréstimo: ${devedor.nome} deve ${formatarMoeda(cobertura.valor)} ao ${credor.nome}`],
                  ["ignorado", "Não vai ser devolvido (fica em Ignorados no Acerto de contas)"],
                ] as const
              ).map(([v, r]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDecisao(v)}
                  className={cn("rounded-md border px-2.5 py-1.5 text-left text-xs text-muted-foreground", decisao === v && "border-primary bg-primary text-primary-foreground")}
                >
                  {r}
                </button>
              ))}
            </div>
            {decisao === "pendente" && (
              <textarea
                className={CLASSE_TEXTAREA_PEQUENA}
                value={obsCobertura}
                onChange={(e) => setObsCobertura(e.target.value)}
                placeholder={`Como pretende devolver? Ex.: Pix do ${devedor.nome} para o ${credor.nome} quando vender o próximo iPhone`}
              />
            )}
          </div>
        )}
        <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          Cria uma saída na conta (“pagamento de fatura”). Ela não conta como gasto, para não somar duas vezes com as compras.
        </p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={!valido || pagar.isPending}
          onClick={async () => {
            if (cobertura && credor && devedor) {
              const ok = await perguntar({
                titulo: "Usar saldo de outro banco?",
                descricao:
                  `O ${credor.nome} vai cobrir ${formatarMoeda(cobertura.valor)} que não era obrigação dele. ` +
                  (cobertura.status === "pendente"
                    ? `Vai ficar registrado como empréstimo: ${devedor.nome} deve ${formatarMoeda(cobertura.valor)} ao ${credor.nome} (pendente no Acerto de contas).`
                    : "Vai para Ignorados no Acerto de contas (sem devolução)."),
                sim: cobertura.status === "pendente" ? "Salvar como empréstimo" : "Salvar",
                nao: "Voltar",
              })
              if (!ok) return
            }
            void pagar
              .mutateAsync()
              .then((reg) => {
                // O que foi feito, Desfazer (volta tudo junto) e atualizar o saldo do banco de cada conta
                avisarFeito({
                  mensagem: valor! >= restante - 0.005 ? "Fatura paga" : "Pagamento parcial registrado",
                  linhas: reg.resumo,
                  deltas: reg.deltas,
                  descricaoSaldo: descricao,
                  desfazer: () => desfazerPagamentoCriado(reg),
                })
                onFechar()
              })
              .catch((e: Error) => toast.error("Não foi possível pagar", { description: e.message }))
          }}
        >
          {pagar.isPending ? "Salvando..." : "Registrar pagamento"}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Uma fonte: de qual conta, quanto, se é empréstimo e se já está registrada */
function LinhaFonte({
  fonte,
  data,
  contaPagamento,
  contas,
  carteiraId,
  onMudar,
  onRemover,
  onProblema,
}: {
  fonte: Fonte
  data: string
  contaPagamento: Conta | undefined
  contas: Conta[]
  carteiraId: string | undefined
  onMudar: (c: Partial<Fonte>) => void
  onRemover: () => void
  onProblema: (p: string | null) => void
}) {
  const ehCarteira = fonte.deContaId === CARTEIRA_NOVA || (!!carteiraId && fonte.deContaId === carteiraId)
  const origem = contas.find((c) => c.id === fonte.deContaId)
  const saldo = useSaldo(origem, data)
  const saldoOrigem = fonte.deContaId === CARTEIRA_NOVA ? 0 : saldo.data
  // A origem também precisa ter o dinheiro (a não ser que a transferência já esteja registrada)
  const faltaNaOrigem = fonte.jaRegistrada || saldoOrigem === undefined ? 0 : r2(fonte.valor - saldoOrigem)
  const entradaCarteira = ehCarteira && faltaNaOrigem > 0.005 ? faltaNaOrigem : 0

  // Avisa o formulário se esta linha impede salvar
  const problema =
    !fonte.deContaId
      ? "Escolha a conta"
      : fonte.deContaId === contaPagamento?.id
        ? "É a mesma conta do pagamento"
        : !ehCarteira && faltaNaOrigem > 0.005
          ? `${origem?.nome} só tinha ${formatarMoeda(saldoOrigem ?? 0)} em ${dataCurta(data)}`
          : null
  // Carteira sem dinheiro: a entrada na carteira entra junto (com a origem informada)
  const entradaAtual = fonte.entradaCarteira?.valor ?? 0
  useEffect(() => {
    if (entradaCarteira !== entradaAtual)
      onMudar({ entradaCarteira: entradaCarteira ? { valor: entradaCarteira, descricao: fonte.entradaCarteira?.descricao ?? "" } : null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entradaCarteira, entradaAtual])
  useEffect(() => {
    onProblema(problema)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problema])

  return (
    <div className="grid min-w-0 gap-2 rounded-lg border p-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <Select value={fonte.deContaId} onValueChange={(v) => onMudar({ deContaId: v, jaRegistrada: false })}>
          <SelectTrigger className="h-8 min-w-0 flex-1">
            <SelectValue placeholder="Conta" />
          </SelectTrigger>
          <SelectContent>
            {contas
              .filter((c) => c.id !== contaPagamento?.id)
              .map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5" /> {c.nome}
                </SelectItem>
              ))}
            {!carteiraId && <SelectItem value={CARTEIRA_NOVA}>Carteira (dinheiro) — nova</SelectItem>}
          </SelectContent>
        </Select>
        <MoneyInput className="h-8 w-32" value={fonte.valor || null} onValueChange={(v) => onMudar({ valor: v ?? 0 })} />
        <Button variant="ghost" size="icon-sm" aria-label="Remover" onClick={onRemover}>
          <XIcon />
        </Button>
      </div>
      {fonte.deContaId && (
        <p className="text-[11px] text-muted-foreground">
          Saldo {ehCarteira ? "da carteira" : `do ${origem?.nome ?? ""}`} em {dataCurta(data)}: {saldo.isLoading ? "…" : formatarMoeda(saldoOrigem ?? 0)}
        </p>
      )}
      {entradaCarteira > 0 && (
        <div className="grid gap-1.5 rounded-md bg-muted/50 p-2 text-xs">
          <p>
            A carteira não tinha esse dinheiro registrado. Vai entrar <strong>{formatarMoeda(entradaCarteira)}</strong> na carteira antes. De onde veio?
          </p>
          <Input
            className="h-8"
            placeholder="Ex.: dinheiro guardado em casa, venda em espécie…"
            value={fonte.entradaCarteira?.descricao ?? ""}
            onChange={(e) => onMudar({ entradaCarteira: { valor: entradaCarteira, descricao: e.target.value } })}
          />
        </div>
      )}
      {!ehCarteira && (
        <>
          <label className="flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0">
              Empréstimo
              <span className="block text-[11px] text-muted-foreground">
                O {contaPagamento?.nome ?? "destino"} vai ter que devolver ao {origem?.nome ?? "origem"} (vai para o Acerto de contas)
              </span>
            </span>
            <Switch checked={fonte.emprestimo} disabled={!temEmprestimos()} onCheckedChange={(v) => onMudar({ emprestimo: v })} />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0">
              Já registrei essa transferência no app
              <span className="block text-[11px] text-muted-foreground">Então não cria outra, só anota de onde veio.</span>
            </span>
            <Switch checked={fonte.jaRegistrada} onCheckedChange={(v) => onMudar({ jaRegistrada: v })} />
          </label>
        </>
      )}
      {problema && <p className="text-xs text-rose-400">{problema}</p>}
    </div>
  )
}
