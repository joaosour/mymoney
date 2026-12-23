// "Recebi o reembolso": marca os aparelhos que o dinheiro do fornecedor cobriu (um ou vários) e lança
// a entrada na conta, ou usa a que já está no extrato. Uma transação só, ligada a todos eles.
import { useMemo, useState } from "react"
import { CheckIcon, LinkIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"

import { BancoLogo } from "@/components/BancoLogo"
import { LinhaHora, horaAceita, horaDoForm } from "@/components/CampoHora"
import { CampoCategoria } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe, NomeTransacao } from "@/components/Pecas"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCategorias } from "@/lib/api"
import { useInvalidarTudo } from "@/lib/api-brick"
import { VENDA_TRANSACAO_PADRAO, useConfiguracoes } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { usePagamentosBrick } from "@/lib/api-pedidos"
import { chaveDaCompra, useTransacoesEmpresa, type Compra } from "@/lib/brick-investimentos"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { EscolherTransacao } from "./EscolherTransacao"
import { contaPadraoDaVenda } from "./TransacaoDaVenda"
import type { Devolucao } from "./capital"
import { fornecedorDe, porFornecedor, registrarReembolso, repartirReembolso } from "./reembolso"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

const aparelhos = (q: number) => `${q} aparelho${q === 1 ? "" : "s"}`

export function ReembolsoDialog({ alvo, pendentes, onFechar }: { alvo: Devolucao | "varios" | null; pendentes: Devolucao[]; onFechar: () => void }) {
  return (
    <Dialog open={!!alvo} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        {alvo && <Form alvo={alvo} pendentes={pendentes} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  )
}

function Form({ alvo, pendentes, onFechar }: { alvo: Devolucao | "varios"; pendentes: Devolucao[]; onFechar: () => void }) {
  const invalidar = useInvalidarTudo()
  const contas = useContas()
  const config = useConfiguracoes()
  const categorias = useCategorias("receita")
  const pagamentos = usePagamentosBrick()
  const empresa = useTransacoesEmpresa()

  const grupos = useMemo(() => porFornecedor(pendentes), [pendentes])
  const [fornecedor, setFornecedor] = useState(() => (alvo === "varios" ? grupos[0]?.nome : grupos.find((g) => g.itens.some((d) => d.chave === alvo.chave))?.nome) ?? "")
  const grupo = grupos.find((g) => g.nome === fornecedor) ?? grupos[0]
  const doGrupo = grupo?.itens ?? []
  // Pelo botão geral: já vêm marcados os que são reembolso (ou todos, se só houver troca)
  const iniciais = (itens: Devolucao[]) => {
    const r = itens.filter((d) => d.tipo === "reembolso")
    return (r.length ? r : itens).map((d) => d.chave)
  }
  const [marcados, setMarcados] = useState<string[]>(() => (alvo === "varios" ? iniciais(doGrupo) : [alvo.chave]))
  const escolhidos = doGrupo.filter((d) => marcados.includes(d.chave))
  const soma = Math.round(escolhidos.reduce((a, d) => a + d.aVoltar, 0) * 100) / 100

  const [modo, setModo] = useState<"nova" | "existente">("nova")
  const [compra, setCompra] = useState<Compra | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  // Enquanto não for digitado, o valor acompanha os aparelhos marcados
  const [digitado, setDigitado] = useState<number | null | undefined>(undefined)
  const [data, setData] = useState(hojeISO())
  const [hora, setHora] = useState("")
  const [contaId, setContaId] = useState<string | null>(null)
  const [descricao, setDescricao] = useState("")
  const [categoriaEscolhida, setCategoria] = useState<string | null | undefined>(undefined)
  const [salvando, setSalvando] = useState(false)

  const valor = modo === "existente" ? (compra?.total ?? 0) : digitado === undefined ? soma : (digitado ?? 0)
  const listaContas = contas.data ?? []
  const conta = contaId ?? contaPadraoDaVenda(listaContas, { ...VENDA_TRANSACAO_PADRAO, ...(config.data?.vendaTransacao ?? {}) })?.id ?? null
  const categoria = categoriaEscolhida !== undefined ? categoriaEscolhida : (categorias.data?.find((c) => /reembols|estorno|ressarc|devolu/i.test(c.nome))?.id ?? null)
  const descricaoPadrao = `Reembolso${grupo && grupo.nome !== "Sem fornecedor" ? ` ${grupo.nome}` : ""} · ${aparelhos(escolhidos.length)}`
  const rateio = repartirReembolso(escolhidos, valor)

  const marcas = useMemo(() => {
    const porId = new Map((empresa.data ?? []).map((t) => [t.id, t]))
    const m = new Map<string, string>()
    for (const p of pagamentos.data ?? []) {
      const t = p.transacao_id ? porId.get(p.transacao_id) : undefined
      if (t) m.set(chaveDaCompra(t), p.pedido_id ? `pedido #${p.pedido_id}` : "aparelho")
    }
    return m
  }, [pagamentos.data, empresa.data])

  const motivos = [
    !escolhidos.length && "marque pelo menos um aparelho",
    modo === "existente" && !compra && "escolha a transação do reembolso",
    modo === "nova" && !(valor > 0) && "informe o valor",
    modo === "nova" && !ehDataValida(data) && "data inválida",
    modo === "nova" && ehDataValida(data) && data > hojeISO() && "a data não pode ser depois de hoje (o dinheiro já caiu)",
    modo === "nova" && !horaAceita(hora) && "hora inválida",
    modo === "nova" && !conta && "escolha a conta",
  ]

  async function salvar() {
    if (motivos.some(Boolean) || salvando) return
    setSalvando(true)
    try {
      const { desfazer } = await registrarReembolso(
        escolhidos,
        modo === "existente" && compra
          ? { existente: compra.principal, valor: compra.total }
          : { nova: { contaId: conta!, valor, data, hora: horaDoForm(hora, data), descricao: descricao.trim() || descricaoPadrao, categoriaId: categoria } },
      )
      await invalidar()
      const cobertos = rateio.partes.filter((p) => p.valor > 0).length
      toast.success(`Reembolso de ${formatarMoeda(valor)} registrado`, {
        description: `Ligado a ${aparelhos(cobertos)}.${rateio.falta > 0.005 ? ` Ainda faltam ${formatarMoeda(rateio.falta)}.` : ""}`,
        action: botaoDesfazer(`Reembolso de ${formatarMoeda(valor)} registrado`, () =>
            void desfazer()
              .then(() => toast.success("Reembolso desfeito"))
              .catch((e: Error) => toast.error("Não foi possível desfazer tudo", { description: e.message }))
              .finally(() => void invalidar())),
      })
      onFechar()
    } catch (e) {
      await invalidar()
      toast.error("Não foi possível registrar o reembolso", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Recebi o reembolso</DialogTitle>
        <DialogDescription>Marque os aparelhos que este dinheiro cobriu. Fica uma transação só, ligada a todos eles.</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        {grupos.length > 1 && (
          <div className="grid gap-1.5">
            <Label>Fornecedor</Label>
            <div className="flex flex-wrap gap-1.5">
              {grupos.map((g) => (
                <button
                  key={g.nome}
                  type="button"
                  aria-pressed={g === grupo}
                  onClick={() => {
                    if (g === grupo) return
                    setFornecedor(g.nome)
                    setMarcados(iniciais(g.itens))
                  }}
                  className={cn("rounded-lg border px-2.5 py-1.5 text-xs text-muted-foreground", g === grupo && "border-primary bg-primary text-primary-foreground")}
                >
                  {g.nome} ({g.itens.length})
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label>Aparelhos{grupos.length === 1 && doGrupo[0] ? ` · ${fornecedorDe(doGrupo[0])}` : ""}</Label>
            {doGrupo.length > 1 && (
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setMarcados(escolhidos.length === doGrupo.length ? [] : doGrupo.map((d) => d.chave))}>
                {escolhidos.length === doGrupo.length ? "Desmarcar todos" : `Marcar todos (${doGrupo.length})`}
              </Button>
            )}
          </div>
          <ul className="grid gap-1.5">
            {doGrupo.map((d) => {
              const marcado = marcados.includes(d.chave)
              const parte = rateio.partes.find((p) => p.d.chave === d.chave)
              return (
                <li key={d.chave}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={marcado}
                    onClick={() => setMarcados((l) => (marcado ? l.filter((x) => x !== d.chave) : [...l, d.chave]))}
                    className={cn("flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left", marcado && "border-primary bg-primary/10")}
                  >
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded border", marcado && "border-primary bg-primary text-primary-foreground")}>{marcado && <CheckIcon className="size-3.5" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-snug break-words">{d.nome}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {d.pedido ? `pedido #${d.pedido.id}` : "sem pedido"}
                        {d.tipo === "troca" ? " · está como troca, vira reembolso" : ""}
                      </span>
                      {parte && valor > 0 && parte.falta > 0.005 && (
                        <span className="block text-[11px] text-amber-300">{parte.valor > 0 ? `Cobre ${formatarMoeda(parte.valor)}, faltam ${formatarMoeda(parte.falta)}` : "O valor não chega neste: continua aguardando"}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-sm font-medium tabular-nums">{formatarMoeda(d.aVoltar)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="flex justify-between text-sm">
            <span className="text-muted-foreground">{aparelhos(escolhidos.length)}</span>
            <span className="font-semibold tabular-nums">{formatarMoeda(soma)}</span>
          </p>
        </div>

        <ToggleGroup type="single" variant="outline" size="sm" value={modo} onValueChange={(v) => v && setModo(v as typeof modo)} className="w-full">
          <ToggleGroupItem value="nova" className="flex-1">
            Lançar agora
          </ToggleGroupItem>
          <ToggleGroupItem value="existente" className="flex-1">
            Já está no extrato
          </ToggleGroupItem>
        </ToggleGroup>

        {modo === "existente" ? (
          <Button type="button" variant="outline" className="h-auto min-w-0 justify-between gap-3 py-2 whitespace-normal" onClick={() => setEscolhendo(true)}>
            {compra ? (
              <>
                <span className="min-w-0 text-left">
                  <NomeTransacao t={compra.principal} />
                  <span className="block text-xs font-normal text-muted-foreground">{dataCurta(compra.principal.data)} · tocar para mudar</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatarMoeda(compra.total)}</span>
              </>
            ) : (
              <span className="flex items-center gap-2">
                <LinkIcon /> Escolher a transação
              </span>
            )}
          </Button>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="rb-valor">Valor recebido</Label>
                <MoneyInput id="rb-valor" value={digitado === undefined ? soma || null : digitado} onValueChange={setDigitado} />
              </div>
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="rb-data">Data</Label>
                <Input id="rb-data" type="date" max={hojeISO()} value={data} onChange={(e) => setData(e.target.value)} className="min-w-0" />
              </div>
            </div>
            <LinhaHora id="rb-hora" value={hora} onChange={setHora} data={data} />
            <div className="grid gap-1.5">
              <Label>Caiu em qual conta?</Label>
              <ToggleGroup type="single" variant="outline" value={conta ?? ""} onValueChange={(v) => v && setContaId(v)} className="w-full flex-wrap">
                {listaContas.map((c) => (
                  <ToggleGroupItem key={c.id} value={c.id} className="min-w-0 shrink grow basis-[calc(50%-0.25rem)] justify-start gap-1.5">
                    <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5 shrink-0" />
                    <span className="min-w-0 truncate">{c.nome}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rb-desc">Descrição</Label>
              <Input id="rb-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={descricaoPadrao} autoComplete="off" />
            </div>
            <div className="grid gap-1.5">
              <Label>Categoria</Label>
              <CampoCategoria tipo="receita" valor={categoria} onChange={setCategoria} />
            </div>
          </>
        )}

        {escolhidos.length > 0 && valor > 0 && (
          <p className={cn("flex items-start gap-1.5 text-xs", rateio.falta > 0.005 || rateio.sobra > 0.005 ? "text-amber-300" : "text-emerald-400")}>
            {rateio.falta > 0.005 || rateio.sobra > 0.005 ? <TriangleAlertIcon className="mt-px size-3.5 shrink-0" /> : <CheckIcon className="mt-px size-3.5 shrink-0" />}
            {rateio.falta > 0.005
              ? `Faltam ${formatarMoeda(rateio.falta)}: essa parte continua em “Aguardando volta”.`
              : rateio.sobra > 0.005
                ? `Veio ${formatarMoeda(rateio.sobra)} a mais que os aparelhos marcados. Confira se não falta marcar algum.`
                : `Bate: ${formatarMoeda(valor)} cobre ${aparelhos(escolhidos.length)}.`}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button disabled={salvando} onClickCapture={barrarSe(motivos)} onClick={() => void salvar()}>
          {salvando ? "Salvando..." : "Registrar reembolso"}
        </Button>
      </DialogFooter>

      <EscolherTransacao
        aberto={escolhendo}
        titulo="Qual é o reembolso?"
        descricao="A entrada de dinheiro que o fornecedor mandou."
        sentido="entrada"
        marcas={marcas}
        onFechar={() => setEscolhendo(false)}
        onEscolher={(c) => {
          const ligada = marcas.get(c.chave)
          if (ligada) return void toast.error("Esta transação já está ligada", { description: `Ligada a: ${ligada}. Escolha outra ou desligue antes.` })
          if (c.principal.status !== "pago") return void toast.error("Esta entrada ainda está prevista", { description: "Confirme o recebimento dela antes de ligar aos aparelhos." })
          setCompra(c)
          setEscolhendo(false)
        }}
      />
    </>
  )
}
