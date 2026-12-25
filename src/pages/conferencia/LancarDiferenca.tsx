// Lançar de uma vez os registros que explicam a diferença entre o app e o banco (opcional).
import { useMemo, useState } from "react"
import { BadgeCheckIcon, HandCoinsIcon, PencilIcon, PlusIcon, SlidersHorizontalIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"

import { CampoHoraNovo, horaAceita, horaDoForm } from "@/components/CampoHora"
import { AvisoAntesDoSaldoInicial } from "@/components/AvisoAntesDoSaldoInicial"
import { MoneyInput } from "@/components/MoneyInput"
import { oferecerBaixa } from "@/components/JaLancado"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCriarCompra, useItensFatura } from "@/lib/api"
import { useContas, useCriarLancamentos, useLancamentos, type Rascunho } from "@/lib/api-lancamentos"
import { DetalheTransacao, LinhaTransacao } from "@/components/transacoes"
import type { Transacao } from "@/lib/tipos"
import { diferenca as difDe, useConferencia, type ItemConferencia } from "@/lib/conferencia"
import { competenciaDaData, dataCurta, dataDentroDaFatura, hojeISO, somarDias } from "@/lib/datas"
import { recarregarTudo } from "@/lib/desfazer"
import { formatarMoeda } from "@/lib/format"
import { compararRecentes, temColunaHora, temEmprestimos } from "@/lib/hora"
import { cn } from "@/lib/utils"
import { CompraDialog, type CompraPronta, type EstadoCompra } from "@/pages/faturas/CompraDialog"
import { LancamentoDialog, type EstadoForm } from "@/pages/lancamentos/LancamentoDialog"

type Linha = {
  id: string
  descricao: string
  valor: number | null
  positivo: boolean
  data: string
  /** "HH:MM"; vazio = agora, se a data for hoje */
  hora: string
  /** Empréstimo / troca: vai para o Acerto de contas, com quem */
  outra: boolean
  pessoa: string
  /** Voltou do formulário completo: como ele estava (para reabrir) e o registro pronto para lançar */
  form?: Partial<EstadoForm> | Partial<EstadoCompra>
  lancamento?: Rascunho
  compra?: CompraPronta
}

const r2 = (v: number) => Math.round(v * 100) / 100
const novaLinha = (campos: Partial<Linha>): Linha => ({
  id: crypto.randomUUID(),
  descricao: "",
  valor: null,
  positivo: true,
  data: hojeISO(),
  hora: "",
  outra: false,
  pessoa: "",
  ...campos,
})
/** Leva o cursor para um campo de uma linha (descrição → data → valor) */
const focar = (campo: "desc" | "data" | "valor", id: string) =>
  document.querySelector<HTMLInputElement>(`[data-campo="${campo}-${id}"]`)?.focus()
const toque = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches

export function LancarDiferenca({ item, diferenca: inicial, onFechar }: { item: ItemConferencia; diferenca: number; onFechar: () => void }) {
  const criarCompra = useCriarCompra()
  const criarLancamentos = useCriarLancamentos()
  const contas = useContas()
  const conferencia = useConferencia()
  const vivo =
    item.tipo === "conta"
      ? conferencia.contas?.find((i) => i.conta.id === item.conta.id)
      : conferencia.faturas?.find((i) => i.fatura.id === item.fatura.id)
  const diferenca = (vivo && difDe(vivo)) ?? inicial
  const noApp = vivo?.app ?? item.app
  const noBanco = r2(noApp + diferenca)
  const [aberto, setAberto] = useState<Transacao | null>(null)
  // Linha aberta no formulário completo (continua na lista; ao voltar, guarda o que foi preenchido)
  const [completo, setCompleto] = useState<Linha | null>(null)
  const ehConta = item.tipo === "conta"
  const hoje = hojeISO()
  // "positivo" = o que aumenta o número do app: entrada na conta, compra na fatura
  const [linhas, setLinhas] = useState<Linha[]>(() => [novaLinha({ positivo: diferenca > 0 })])
  const [salvando, setSalvando] = useState(false)
  const sinal = (l: Linha) => (l.valor ?? 0) * (l.positivo ? 1 : -1)
  const somado = r2(linhas.reduce((a, l) => a + sinal(l), 0))
  const falta = r2(diferenca - somado)
  const fecha = Math.abs(falta) < 0.005
  const piorou = Math.abs(falta) > Math.abs(diferenca) + 0.005
  const validas = linhas.filter((l) => l.descricao.trim() && l.valor && l.valor > 0 && horaAceita(l.hora) && (!l.outra || l.pessoa.trim()))
  const rotulos = ehConta ? (["Entrada", "Saída"] as const) : (["Compra", "Estorno"] as const)
  const podeOutra = temEmprestimos()
  // Data que faz a compra cair nesta fatura, qualquer que seja a data dela
  const naFatura = item.tipo === "fatura" && item.cartao ? dataDentroDaFatura(item.fatura.competencia, item.cartao.dia_fechamento) : null

  /** Salvou no formulário completo: a linha já foi lançada, sai daqui. */
  function tirarLinha(id: string) {
    setLinhas((ls) => (ls.length > 1 ? ls.filter((x) => x.id !== id) : [novaLinha({ positivo: diferenca > 0 })]))
  }
  // O que falta lançar, dito pelo lado certo (entrada ou saída; compra ou estorno)
  const oQueFalta = (v: number) => `${v > 0 ? (ehConta ? "Falta entrar" : "Falta em compras") : ehConta ? "Falta sair" : "Falta em estornos"} ${formatarMoeda(Math.abs(v))}`

  const mudar = (id: string, campos: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, ...campos } : l)))

  /** Mais uma linha: repete a data e o tipo da última; o cursor vai para a descrição. */
  function maisUma() {
    setLinhas((ls) => {
      const ultima = ls[ls.length - 1]
      return [...ls, novaLinha({ data: ultima?.data ?? hoje, positivo: ultima?.positivo ?? diferenca > 0 })]
    })
  }

  async function salvar() {
    if (validas.length === 0) return
    setSalvando(true)
    let ids: string[] = []
    try {
      if (item.tipo === "conta") {
        const r = await criarLancamentos.mutateAsync({
          conta: item.conta,
          contas: contas.data ?? [],
          rascunhos: validas.map((l) => l.lancamento ?? {
            chave: l.id,
            natureza: l.positivo ? ("receita" as const) : ("despesa" as const),
            descricao: l.descricao.trim(),
            valor: l.valor!,
            data: l.data,
            hora: horaDoForm(l.hora, l.data),
            status: l.data > hoje ? ("pendente" as const) : ("pago" as const),
            categoria_id: null,
            entidade: item.conta.entidade_padrao ?? "pessoal",
            observacao: "",
            etiquetas: [],
            conta_id: item.conta.id,
            recorrenteAte: null,
            // De outra pessoa: vai para o Acerto de contas, fora dos gastos
            emprestimoCom: l.outra ? l.pessoa.trim() : null,
          }),
        })
        ids = r.ids
      } else {
        if (!item.cartao) throw new Error("Cartão não encontrado")
        for (const l of validas)
          await criarCompra.mutateAsync(l.compra ? { ...l.compra.dados, cartao: l.compra.cartao, emprestimoCom: l.outra ? l.pessoa.trim() : null } : {
            cartao: item.cartao,
            descricao: l.descricao.trim(),
            credito: !l.positivo,
            valor: l.valor!,
            data: l.data,
            hora: horaDoForm(l.hora, l.data),
            data_processamento: naFatura,
            categoria_id: null,
            entidade: "pessoal",
            parcelamento: null,
            emprestimoCom: l.outra ? l.pessoa.trim() : null,
          })
      }
      recarregarTudo()
      toast.success(validas.length > 1 ? `${validas.length} registros lançados` : "Registro lançado", {
        description: fecha ? "A diferença com o banco foi fechada." : `${oQueFalta(falta)}.`,
      })
      onFechar()
      void oferecerBaixa(ids)
    } catch (e) {
      toast.error("Não foi possível lançar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Acertar a diferença com o banco</DialogTitle>
          <DialogDescription>
            Pode faltar lançar algo no app, ou pode haver registro no app que não existe no banco (ou com valor errado). Compare os
            últimos registros com o app do banco: toque num deles para corrigir ou excluir, e lance aqui o que faltar.
          </DialogDescription>
        </DialogHeader>

        {/* Os dois números e para que lado a diferença vai */}
        <div className="grid gap-1.5 rounded-lg border p-2.5 text-sm">
          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["No app", noApp, ""],
                ["No banco", noBanco, ""],
                ["App depois", r2(noApp + somado), fecha ? "text-emerald-400" : "text-amber-300"],
              ] as const
            ).map(([rotulo, v, cor]) => (
              <div key={rotulo} className="min-w-0">
                <p className="truncate text-[11px] text-muted-foreground">{rotulo}</p>
                <p className={cn("truncate font-medium tabular-nums", cor)}>{formatarMoeda(v)}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {diferenca > 0
              ? ehConta
                ? `O banco tem ${formatarMoeda(diferenca)} a mais que o app: o que falta no app é entrada (recarga, Pix recebido, saldo que já existia). Lançar saída aumenta a diferença.`
                : `A fatura no banco está ${formatarMoeda(diferenca)} acima do app: faltam compras no app.`
              : ehConta
                ? `O banco tem ${formatarMoeda(-diferenca)} a menos que o app: o que falta no app é saída (gasto, tarifa, Pix enviado).`
                : `A fatura no banco está ${formatarMoeda(-diferenca)} abaixo do app: falta estorno, ou há compra a mais no app.`}
          </p>
          {piorou && (
            <p className="flex items-start gap-1.5 text-xs text-amber-300">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              Do jeito que está, a diferença aumenta em vez de diminuir. Confira se é {diferenca > 0 ? rotulos[0] : rotulos[1]} ou{" "}
              {diferenca > 0 ? rotulos[1] : rotulos[0]}.
            </p>
          )}
        </div>

        {item.tipo === "conta" && <AvisoAntesDoSaldoInicial conta={vivo?.tipo === "conta" ? vivo.conta : item.conta} className="rounded-lg border" />}

        <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <section className="grid min-w-0 content-start gap-2">
        <p className="text-sm font-medium">Lançar no app</p>
        <ul className="grid gap-2">
          {linhas.map((l) => {
            // O que falta sem contar esta linha: é o que o botão "Usar" preenche
            const resto = r2(falta + sinal(l))
            // Voltou do formulário completo com tudo preenchido: fica resumida (editar reabre o formulário)
            if (l.lancamento || l.compra)
              return (
                <li key={l.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{l.descricao}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {l.positivo ? rotulos[0] : rotulos[1]} · {dataCurta(l.data)} · campos extras guardados
                      {l.outra && l.pessoa ? ` · empréstimo: ${l.pessoa}` : ""}
                    </p>
                  </div>
                  <span className={cn("shrink-0 font-medium tabular-nums", l.positivo === ehConta ? "text-emerald-400" : "text-rose-400")}>{formatarMoeda(l.valor ?? 0)}</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Editar no formulário completo" onClick={() => setCompleto(l)}>
                    <PencilIcon />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Tirar linha" onClick={() => tirarLinha(l.id)}>
                    <Trash2Icon />
                  </Button>
                </li>
              )
            return (
              <li key={l.id} className="grid gap-1.5 rounded-lg border p-2">
                <div className="flex gap-1.5">
                  <Input
                    autoFocus
                    data-campo={`desc-${l.id}`}
                    value={l.descricao}
                    onChange={(e) => mudar(l.id, { descricao: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return
                      e.preventDefault()
                      focar("data", l.id)
                    }}
                    enterKeyHint="next"
                    autoComplete="off"
                    placeholder={ehConta ? "Ex.: Pix, tarifa, rendimento" : "Ex.: compra no mercado"}
                    autoCapitalize="sentences"
                    className="min-w-0 flex-1"
                  />
                  {linhas.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" aria-label="Tirar linha" onClick={() => setLinhas((ls) => ls.filter((x) => x.id !== l.id))}>
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <div className="grid h-9 shrink-0 grid-cols-2 gap-0.5 rounded-lg border p-0.5">
                    {[true, false].map((p) => (
                      <button
                        key={String(p)}
                        type="button"
                        onClick={() => mudar(l.id, { positivo: p })}
                        className={cn(
                          "rounded-md px-2 text-xs font-medium text-muted-foreground",
                          l.positivo === p && (p === ehConta ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"),
                        )}
                      >
                        {p ? rotulos[0] : rotulos[1]}
                      </button>
                    ))}
                  </div>
                  <Input
                    type="date"
                    data-campo={`data-${l.id}`}
                    value={l.data}
                    onChange={(e) => {
                      mudar(l.id, { data: e.target.value })
                      // No celular a data vem do seletor: escolheu, segue para o valor
                      if (e.target.value && toque()) focar("valor", l.id)
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return
                      e.preventDefault()
                      focar("valor", l.id)
                    }}
                    enterKeyHint="next"
                    className="h-9 min-w-0 flex-1 px-2 text-sm"
                  />
                </div>
                <div className="flex gap-1.5">
                  <div className="min-w-0 flex-1">
                    <MoneyInput
                      data-campo={`valor-${l.id}`}
                      value={l.valor}
                      onValueChange={(v) => mudar(l.id, { valor: v })}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return
                        e.preventDefault()
                        // Linha pronta: abre a próxima (o cursor vai para a descrição dela)
                        if (l.descricao.trim() && l.valor) maisUma()
                      }}
                      enterKeyHint="next"
                      className="h-10 text-base"
                    />
                  </div>
                  {Math.abs(resto) >= 0.005 && Math.abs(resto - sinal(l)) >= 0.005 && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 shrink-0 px-2 text-xs"
                      title="Preencher com o que falta para fechar a diferença"
                      onClick={() => mudar(l.id, { valor: Math.abs(resto), positivo: resto > 0 })}
                    >
                      Usar {formatarMoeda(Math.abs(resto))}
                    </Button>
                  )}
                </div>
                {temColunaHora() && (
                  <CampoHoraNovo value={l.hora} onChange={(v) => mudar(l.id, { hora: v })} data={l.data} atalhos={false} className="h-9 text-sm" aria-label="Hora (opcional)" />
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  {podeOutra && (
                    // O mesmo "Empréstimo / troca" do formulário completo (aqui só com o nome)
                    <button
                      type="button"
                      aria-pressed={l.outra}
                      onClick={() => mudar(l.id, { outra: !l.outra })}
                      className={cn(
                        "flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium text-muted-foreground",
                        l.outra && "border-sky-500/40 bg-sky-500/15 text-sky-300",
                      )}
                    >
                      <HandCoinsIcon className="size-3.5" /> Empréstimo / troca
                    </button>
                  )}
                  <Button type="button" variant="ghost" size="sm" className="ml-auto h-8 px-2 text-xs" title="Abrir o formulário completo com esta linha" onClick={() => setCompleto(l)}>
                    <SlidersHorizontalIcon /> Mais campos
                  </Button>
                  {l.outra && (
                      <Input
                        value={l.pessoa}
                        onChange={(e) => mudar(l.id, { pessoa: e.target.value })}
                        placeholder={l.positivo === ehConta ? "Quem emprestou (você vai devolver)" : "Quem vai devolver"}
                        autoCapitalize="words"
                        className="order-last h-8 w-full text-sm"
                      />
                  )}
                  {l.outra && <p className="order-last w-full text-[11px] text-muted-foreground">Vai para o Acerto de contas e não conta nos seus gastos.{ehConta ? " Previsão e tipo do acerto ficam em “Mais campos”." : ""}</p>}
                </div>
              </li>
            )
          })}
        </ul>

        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={maisUma}>
            <PlusIcon /> Mais um
          </Button>
          <span className={cn("text-xs tabular-nums", fecha ? "text-emerald-400" : "text-amber-300")}>
            {fecha ? (
              <span className="flex items-center gap-1">
                <BadgeCheckIcon className="size-3.5" /> Fecha a diferença
              </span>
            ) : (
              oQueFalta(falta)
            )}
          </span>
        </div>

        </section>

        {/* Últimos registros no app, do mais recente ao mais antigo, para comparar com o banco */}
        <section className="grid min-w-0 content-start gap-2">
          <p className="text-sm font-medium">
            Últimos registros no app <span className="text-xs font-normal text-muted-foreground">(toque para corrigir ou excluir)</span>
          </p>
          <UltimosRegistros item={item} onAbrir={setAberto} />
        </section>
        </div>

        <DialogFooter className="flex-row flex-wrap">
          <Button type="button" variant="ghost" className="mr-auto" onClick={onFechar}>
            Fechar
          </Button>
          <Button type="button" disabled={validas.length === 0 || salvando} onClick={() => void salvar()}>
            {salvando ? "Lançando..." : `Lançar ${validas.length > 1 ? validas.length : ""}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
      {aberto && <DetalheTransacao item={aberto} onFechar={() => setAberto(null)} />}
      {/* Formulário normal, com todos os campos (categoria, de quem, empréstimo, parcelas...) */}
      {completo && item.tipo === "conta" && (
        <LancamentoDialog
          open
          onOpenChange={(o) => {
            if (o) return
            // Salvou lá: já está lançado
            tirarLinha(completo.id)
            setCompleto(null)
          }}
          conta={item.conta}
          contaFixa
          contas={contas.data ?? [item.conta]}
          inicial={{
            ...(completo.form as Partial<EstadoForm> | undefined),
            natureza: completo.positivo ? "receita" : "despesa",
            descricao: completo.descricao,
            valor: completo.valor,
            data: completo.data,
            hora: completo.hora,
            emprestado: completo.outra,
            emprestimoCom: completo.outra ? completo.pessoa.trim() : "",
          }}
          aoFecharSemSalvar={(estado, pronto) => {
            mudar(completo.id, {
              descricao: estado.descricao,
              valor: estado.valor,
              data: estado.data,
              hora: estado.hora,
              positivo: estado.natureza === "receita",
              outra: estado.emprestado,
              pessoa: estado.emprestimoCom,
              form: estado,
              lancamento: pronto ? { ...pronto, chave: completo.id } : undefined,
            })
            setCompleto(null)
          }}
        />
      )}
      {completo && item.tipo === "fatura" && item.cartao && (
        <CompraDialog
          open
          onOpenChange={(o) => {
            if (o) return
            tirarLinha(completo.id)
            setCompleto(null)
          }}
          cartao={item.cartao}
          competenciaVista={item.fatura.competencia}
          aoFecharSemSalvar={(estado, pronto) => {
            mudar(completo.id, {
              descricao: estado.descricao,
              // Parcelada: nesta fatura entra só a parcela atual
              valor: pronto ? pronto.dados.valor : estado.valor,
              data: estado.data,
              hora: estado.hora,
              positivo: !estado.credito,
              form: estado,
              compra: pronto ?? undefined,
            })
            setCompleto(null)
          }}
          inicial={completo.form ? (completo.form as Partial<EstadoCompra>) : {
            descricao: completo.descricao,
            valor: completo.valor,
            credito: !completo.positivo,
            data: completo.data,
            hora: completo.hora,
            // Data fora desta fatura: mantém a compra nela
            ...(naFatura && competenciaDaData(completo.data, item.cartao.dia_fechamento) !== item.fatura.competencia ? { outraData: true, processamento: naFatura } : {}),
          }}
        />
      )}
    </Dialog>
  )
}

/** Últimos registros da conta (ou da fatura), do mais recente ao mais antigo */
function UltimosRegistros({ item, onAbrir }: { item: ItemConferencia; onAbrir: (t: Transacao) => void }) {
  const hoje = hojeISO()
  const [qtd, setQtd] = useState(15)
  const daConta = useLancamentos(somarDias(hoje, -90), hoje, item.tipo === "conta" ? item.conta.id : null, { semModo: true })
  const daFatura = useItensFatura(item.tipo === "fatura" ? item.fatura.id : undefined)
  const lista = useMemo(() => {
    const base = item.tipo === "conta" ? (daConta.data ?? []).filter((t) => t.status === "pago") : (daFatura.data ?? [])
    // Mesma ordem do Extrato: data, hora (sem hora embaixo no dia) e quando foi criado
    return [...base].sort(compararRecentes)
  }, [item.tipo, daConta.data, daFatura.data])
  const carregando = item.tipo === "conta" ? daConta.isLoading : daFatura.isLoading
  if (carregando) return <div className="h-48 animate-pulse rounded-lg bg-muted/40" />
  if (lista.length === 0) return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum registro recente.</p>
  return (
    <>
      <ul className="-mx-1 grid max-h-[50svh] overflow-y-auto rounded-lg border px-1 md:max-h-[26rem]">
        {lista.slice(0, qtd).map((t) => (
          <LinhaTransacao key={t.id} item={t} onAbrir={onAbrir} mostrarData />
        ))}
      </ul>
      {lista.length > qtd && (
        <Button type="button" variant="ghost" size="sm" className="justify-self-center" onClick={() => setQtd((q) => q + 15)}>
          Mostrar mais ({lista.length - qtd})
        </Button>
      )}
    </>
  )
}
