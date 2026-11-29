import { useMemo, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon, CreditCardIcon, PlusIcon, UploadIcon } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/PageHeader"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useAtualizarTransacao,
  useCartoes,
  useExcluirTransacao,
  useFatura,
  useItensFatura,
  useMoverParaFatura,
} from "@/lib/api"
import {
  competenciaDaData,
  dataCurta,
  dataLonga,
  datasDaFatura,
  hojeISO,
  nomeCompetencia,
  nomeMes,
  somarMeses,
} from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import type { Cartao, Transacao } from "@/lib/tipos"

import { CompraDialog } from "./CompraDialog"
import { EstornoDialog } from "./EstornoDialog"
import { ImportarFaturaDialog } from "./ImportarFaturaDialog"
import { ItemFatura, type AcaoItem } from "./ItemFatura"

export function FaturasPage() {
  const cartoes = useCartoes()
  const [cartaoId, setCartaoId] = useState<string>()
  const cartao = cartoes.data?.find((c) => c.id === cartaoId) ?? cartoes.data?.[0]

  if (cartoes.isLoading) {
    return (
      <>
        <PageHeader titulo="Faturas" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </>
    )
  }

  if (cartoes.error || !cartao) {
    return (
      <>
        <PageHeader titulo="Faturas" />
        <Card className="border-dashed">
          <CardContent className="py-8 text-sm text-muted-foreground">
            {cartoes.error ? `Erro ao carregar cartões: ${cartoes.error.message}` : "Nenhum cartão cadastrado."}
          </CardContent>
        </Card>
      </>
    )
  }

  return (
    <FaturasDoCartao
      key={cartao.id}
      cartao={cartao}
      cartoes={cartoes.data!}
      onTrocarCartao={setCartaoId}
    />
  )
}

function FaturasDoCartao({
  cartao,
  cartoes,
  onTrocarCartao,
}: {
  cartao: Cartao
  cartoes: Cartao[]
  onTrocarCartao: (id: string) => void
}) {
  const hoje = hojeISO()
  const competenciaAberta = competenciaDaData(hoje, cartao.dia_fechamento)
  const [competencia, setCompetencia] = useState(competenciaAberta)

  const fatura = useFatura(cartao.id, competencia)
  const itens = useItensFatura(fatura.data?.id)
  const atualizar = useAtualizarTransacao()
  const mover = useMoverParaFatura()
  const excluir = useExcluirTransacao()

  const [compraAberta, setCompraAberta] = useState(false)
  const [editando, setEditando] = useState<Transacao | null>(null)
  const [estornando, setEstornando] = useState<Transacao | null>(null)
  const [excluindo, setExcluindo] = useState<Transacao | null>(null)
  const [importando, setImportando] = useState(false)

  const { fechamento, vencimento } = datasDaFatura(competencia, cartao.dia_fechamento, cartao.dia_vencimento)
  const situacao =
    fatura.data?.status === "paga"
      ? { texto: "Paga", classe: "border-emerald-500/40 text-emerald-400" }
      : hoje >= fechamento
        ? { texto: "Fechada", classe: "border-amber-500/40 text-amber-400" }
        : competencia === competenciaAberta
          ? { texto: "Aberta", classe: "border-sky-500/40 text-sky-400" }
          : { texto: "Futura", classe: "text-muted-foreground" }

  const grupos = useMemo(() => {
    const mapa = new Map<string, Transacao[]>()
    for (const item of itens.data ?? []) {
      const chave = item.data
      mapa.set(chave, [...(mapa.get(chave) ?? []), item])
    }
    return [...mapa.entries()]
  }, [itens.data])

  async function executar(promessa: Promise<unknown>, sucesso: string) {
    try {
      await promessa
      toast.success(sucesso)
    } catch (e) {
      toast.error("Não foi possível concluir", { description: (e as Error).message })
    }
  }

  function aoAcionar(acao: AcaoItem, item: Transacao) {
    switch (acao) {
      case "editar":
        setEditando(item)
        setCompraAberta(true)
        break
      case "alternar-entidade": {
        const nova = item.entidade === "empresa" ? "pessoal" : "empresa"
        void executar(atualizar.mutateAsync({ id: item.id, entidade: nova }), `Marcada como ${nova}`)
        break
      }
      case "mover-anterior":
      case "mover-seguinte": {
        const destino = somarMeses(competencia, acao === "mover-seguinte" ? 1 : -1)
        void executar(
          mover.mutateAsync({ item, cartao, competencia: destino }),
          `Movida para a fatura de ${nomeMes(destino)}`,
        )
        break
      }
      case "fatura-automatica":
        void executar(
          atualizar.mutateAsync({ id: item.id, fatura_manual: false }),
          "Voltou para a fatura pela data",
        )
        break
      case "estorno":
        setEstornando(item)
        break
      case "excluir":
        setExcluindo(item)
        break
    }
  }

  const resumo = fatura.data
  const carregando = fatura.isLoading || (!!resumo && itens.isLoading)

  return (
    <>
      <PageHeader
        titulo="Faturas"
        descricao={`${cartao.nome}${cartao.final_cartao ? ` · final ${cartao.final_cartao}` : ""}`}
        acoes={
          <div className="flex items-center gap-2">
            {cartoes.length > 1 && (
              <Select value={cartao.id} onValueChange={onTrocarCartao}>
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cartoes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button variant="outline" onClick={() => setImportando(true)}>
              <UploadIcon /> Importar CSV
            </Button>
            <Button
              onClick={() => {
                setEditando(null)
                setCompraAberta(true)
              }}
            >
              <PlusIcon /> Nova compra
            </Button>
          </div>
        }
      />

      {/* Navegação entre faturas */}
      <Card className="mb-4 gap-0 overflow-hidden py-0">
        <div className="flex items-center justify-between gap-2 border-b px-2 py-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Fatura anterior"
            onClick={() => setCompetencia(somarMeses(competencia, -1))}
          >
            <ChevronLeftIcon />
          </Button>
          <div className="text-center">
            <div className="flex items-center justify-center gap-2">
              <span className="font-semibold">{nomeCompetencia(competencia)}</span>
              <Badge variant="outline" className={situacao.classe}>
                {situacao.texto}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              fecha {dataCurta(fechamento)} · vence {dataCurta(vencimento)}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Próxima fatura"
            onClick={() => setCompetencia(somarMeses(competencia, 1))}
          >
            <ChevronRightIcon />
          </Button>
        </div>

        <CardContent className="grid gap-4 px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="text-sm text-muted-foreground">Total da fatura</p>
            {fatura.isLoading ? (
              <Skeleton className="mt-1 h-9 w-40" />
            ) : (
              <p className="text-3xl font-semibold tracking-tight tabular-nums">
                {formatarMoeda(resumo?.total_fatura ?? 0)}
              </p>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-4 text-sm sm:text-right">
            <div>
              <dt className="text-xs text-muted-foreground">Compras</dt>
              <dd className="tabular-nums">{formatarMoeda(resumo?.total_compras ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Estornos</dt>
              <dd className="text-emerald-400 tabular-nums">{formatarMoeda(resumo?.total_estornos ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Empresa</dt>
              <dd className="text-sky-400 tabular-nums">{formatarMoeda(resumo?.total_empresa ?? 0)}</dd>
            </div>
          </dl>
        </CardContent>

        {competencia !== competenciaAberta && (
          <div className="border-t px-5 py-2 text-center">
            <Button variant="link" size="sm" onClick={() => setCompetencia(competenciaAberta)}>
              Ir para a fatura aberta ({nomeMes(competenciaAberta)})
            </Button>
          </div>
        )}
      </Card>

      {/* Itens */}
      {carregando ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : fatura.error || itens.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">
            {(fatura.error ?? itens.error)?.message}
          </CardContent>
        </Card>
      ) : grupos.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-muted">
              <CreditCardIcon className="size-5 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">Nenhuma compra nesta fatura.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {grupos.map(([data, lista]) => (
            <section key={data}>
              <h2 className="mb-1.5 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {dataLonga(data)}
              </h2>
              <Card className="py-0">
                <ul className="divide-y">
                  {lista.map((item) => (
                    <ItemFatura key={item.id} item={item} onAcao={aoAcionar} />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}

      <CompraDialog
        open={compraAberta}
        onOpenChange={(o) => {
          setCompraAberta(o)
          if (!o) setEditando(null)
        }}
        cartao={cartao}
        competenciaVista={competencia}
        editando={editando}
      />

      <EstornoDialog origem={estornando} cartao={cartao} onClose={() => setEstornando(null)} />

      <ImportarFaturaDialog
        open={importando}
        onOpenChange={setImportando}
        cartao={cartao}
        onImportado={setCompetencia}
      />

      <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{excluindo?.descricao}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluindo?.parcela_numero
                ? "Só esta parcela será excluída; as outras parcelas continuam nas suas faturas."
                : "A compra sai da fatura. O registro fica no histórico de alterações."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (excluindo) void executar(excluir.mutateAsync(excluindo.id), "Compra excluída")
                setExcluindo(null)
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
