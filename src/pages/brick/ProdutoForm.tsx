// Cadastro e edição de um aparelho do Brick (public.produtos), com fotos/documentos e devolução.
import { useRef, useState, type ReactNode } from "react"
import { CameraIcon, FileTextIcon, Loader2Icon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { CampoTextoLongo } from "@/components/CampoTextoLongo"
import { MoneyInput } from "@/components/MoneyInput"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { avisarFeito } from "@/lib/avisoAcao"
import { useTransacoesEmpresa } from "@/lib/brick-investimentos"
import { dataCurta, hojeISO } from "@/lib/datas"
import { nomeDe } from "@/lib/tipos"
import {
  CATEGORIAS_BRICK,
  STATUS_BRICK,
  atualizarProduto,
  criarProduto,
  enviarArquivo,
  excluirProduto,
  removerArquivo,
  useInvalidarBrick,
  type ArquivoBrick,
  type CamposProduto,
  type ProdutoBrick,
  type ProdutoCompleto,
  type StatusBrick,
} from "@/lib/api-brick"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"

import { EscolherTransacao } from "./EscolherTransacao"
import type { CompraParaCadastro } from "./InvestimentosBrick"

type Form = {
  produto: string
  categoria: string
  custo: number | null
  custo_adicional: number | null
  desc_adicional: string
  preco_venda: number | null
  dtcompra: string
  compra_transacao_id: string | null
  status: StatusBrick
  obsprod: string
  obsprod2: string
  dados_exdono: string
  vendedor_endereco: string
  devolvido_em: string
  devolucao_motivo: string
}

const vazio = (): Form => ({
  produto: "",
  categoria: "Celular",
  custo: null,
  custo_adicional: null,
  desc_adicional: "",
  preco_venda: null,
  dtcompra: hojeISO(),
  compra_transacao_id: null,
  status: "disponivel",
  obsprod: "",
  obsprod2: "",
  dados_exdono: "",
  vendedor_endereco: "",
  devolvido_em: hojeISO(),
  devolucao_motivo: "",
})

/** Formulário em branco, já ligado à compra quando o cadastro começou por uma transação */
const inicialDe = (compra?: CompraParaCadastro | null): Form =>
  compra ? { ...vazio(), compra_transacao_id: compra.transacaoId, dtcompra: compra.data, custo: compra.custoSugerido || null } : vazio()

const doProduto = (p: ProdutoBrick): Form => ({
  produto: p.produto ?? "",
  categoria: p.categoria ?? "Celular",
  custo: p.custo,
  custo_adicional: p.custo_adicional,
  desc_adicional: p.desc_adicional ?? "",
  preco_venda: p.preco_venda,
  dtcompra: p.dtcompra?.slice(0, 10) ?? hojeISO(),
  compra_transacao_id: p.compra_transacao_id ?? null,
  status: (p.status as StatusBrick) ?? "disponivel",
  obsprod: p.obsprod ?? "",
  obsprod2: p.obsprod2 ?? "",
  dados_exdono: p.dados_exdono ?? "",
  vendedor_endereco: p.vendedor_endereco ?? "",
  devolvido_em: p.devolvido_em?.slice(0, 10) ?? hojeISO(),
  devolucao_motivo: p.devolucao_motivo ?? "",
})

export function ProdutoDialog({
  aberto,
  editar,
  statusInicial,
  compraInicial,
  onFechar,
  onVenderAgora,
}: {
  aberto: boolean
  editar: ProdutoCompleto | null
  /** Abrir já com um status (ex.: "devolvido" pelo botão Devolver) */
  statusInicial?: StatusBrick
  /** Cadastrar já ligado a uma compra (aba Investimentos) */
  compraInicial?: CompraParaCadastro | null
  onFechar: () => void
  onVenderAgora: (p: ProdutoBrick) => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-x-hidden overflow-y-auto sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        {aberto && <FormProduto key={editar?.id ?? compraInicial?.transacaoId ?? "novo"} editar={editar} statusInicial={statusInicial} compraInicial={compraInicial} onFechar={onFechar} onVenderAgora={onVenderAgora} />}
      </DialogContent>
    </Dialog>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3">
      <p className="-mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{titulo}</p>
      {children}
    </section>
  )
}

function FormProduto({
  editar,
  statusInicial,
  compraInicial,
  onFechar,
  onVenderAgora,
}: {
  editar: ProdutoCompleto | null
  statusInicial?: StatusBrick
  compraInicial?: CompraParaCadastro | null
  onFechar: () => void
  onVenderAgora: (p: ProdutoBrick) => void
}) {
  const invalidar = useInvalidarBrick()
  const transacoes = useTransacoesEmpresa()
  const inicial = editar ? { ...doProduto(editar), ...(statusInicial ? { status: statusInicial } : {}) } : inicialDe(compraInicial)
  const [form, setForm] = useState<Form>(inicial)
  const [original] = useState(JSON.stringify(editar ? doProduto(editar) : inicialDe(compraInicial)))
  const [arquivos, setArquivos] = useState<ArquivoBrick[]>(editar?.arquivos ?? [])
  const [pendentes, setPendentes] = useState<File[]>([])
  const [enviando, setEnviando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [venderAgora, setVenderAgora] = useState(false)
  const [escolhendoCompra, setEscolhendoCompra] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const compra = form.compra_transacao_id ? transacoes.data?.find((t) => t.id === form.compra_transacao_id) : undefined

  const custoTotal = Math.round((form.custo ?? 0) + (form.custo_adicional ?? 0))
  const sujo = JSON.stringify(form) !== original || pendentes.length > 0
  const vendido = editar?.status === "vendido"
  const devolvido = form.status === "devolvido"
  const valido =
    form.produto.trim() !== "" &&
    !!form.categoria &&
    form.custo != null &&
    form.custo >= 0 &&
    form.preco_venda != null &&
    !!form.dtcompra &&
    (!devolvido || (!!form.devolvido_em && form.devolucao_motivo.trim() !== ""))

  const campos = (): CamposProduto => ({
    produto: form.produto.trim(),
    categoria: form.categoria,
    custo: form.custo ?? 0,
    custo_adicional: form.custo_adicional ?? 0,
    desc_adicional: form.desc_adicional.trim() || null,
    custo_total: custoTotal,
    preco_venda: form.preco_venda ?? 0,
    dtcompra: form.dtcompra,
    compra_transacao_id: form.compra_transacao_id,
    // Vendido só muda pela tela de venda
    ...(vendido ? {} : { status: form.status }),
    obsprod: form.obsprod.trim() || null,
    obsprod2: form.obsprod2.trim() || null,
    dados_exdono: form.dados_exdono.trim() || null,
    vendedor_endereco: form.vendedor_endereco.trim(),
    devolvido_em: devolvido ? form.devolvido_em : null,
    devolucao_motivo: devolvido ? form.devolucao_motivo.trim() : null,
  })

  async function enviarPendentes(id: number) {
    const falhas: string[] = []
    for (const f of pendentes) {
      try {
        await enviarArquivo(id, f)
      } catch (e) {
        falhas.push((e as Error).message)
      }
    }
    setPendentes([])
    if (falhas.length) toast.error(`${falhas.length} arquivo(s) não foram enviados`, { description: falhas.join(" · ") })
  }

  async function salvar(depois: "fechar" | "limpar") {
    setSalvando(true)
    try {
      if (editar) {
        const antes = { ...editar }
        await atualizarProduto(editar.id, campos())
        await enviarPendentes(editar.id)
        await invalidar()
        avisarFeito({
          mensagem: devolvido && editar.status !== "devolvido" ? "Marcado como devolvido" : "Produto atualizado",
          linhas: [form.produto.trim()],
          descricaoSaldo: form.produto,
          desfazer: async () => {
            const { id: _i, arquivos: _a, adicionais: _d, ...volta } = antes
            void _i
            void _a
            void _d
            await atualizarProduto(antes.id, volta)
          },
        })
        onFechar()
      } else {
        const novo = await criarProduto(campos())
        await enviarPendentes(novo.id)
        await invalidar()
        avisarFeito({
          mensagem: "Produto cadastrado",
          linhas: [`${novo.produto} · custo ${formatarMoeda(custoTotal)}`],
          descricaoSaldo: form.produto,
          desfazer: () => excluirProduto(novo.id),
        })
        if (venderAgora) {
          onFechar()
          onVenderAgora(novo)
        } else if (depois === "limpar") {
          setForm(inicialDe(compraInicial))
          setArquivos([])
        } else onFechar()
      }
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  async function sair() {
    if (sujo && !(await perguntar({ titulo: "Descartar alterações?", descricao: "O que você preencheu não foi salvo.", sim: "Descartar", nao: "Continuar editando" }))) return
    onFechar()
  }

  async function adicionarArquivos(lista: FileList | null) {
    if (!lista?.length) return
    const files = [...lista]
    if (!editar) {
      setPendentes((p) => [...p, ...files])
      return
    }
    setEnviando(true)
    const falhas: string[] = []
    for (const f of files) {
      try {
        const a = await enviarArquivo(editar.id, f)
        setArquivos((l) => [...l, a])
      } catch (e) {
        falhas.push((e as Error).message)
      }
    }
    setEnviando(false)
    await invalidar()
    if (falhas.length) toast.error(`${falhas.length} arquivo(s) não foram enviados`, { description: falhas.join(" · ") })
    else toast.success(files.length > 1 ? `${files.length} arquivos enviados` : "Arquivo enviado")
  }

  async function remover(a: ArquivoBrick) {
    if (!(await perguntar({ titulo: "Remover este arquivo?", descricao: "A foto ou documento sai do produto e do armazenamento.", sim: "Remover", nao: "Cancelar" }))) return
    try {
      await removerArquivo(a)
      setArquivos((l) => l.filter((x) => x.id !== a.id))
      await invalidar()
      toast.success("Arquivo removido")
    } catch (e) {
      toast.error("Não foi possível remover", { description: (e as Error).message })
    }
  }

  const statusOpcoes = (Object.keys(STATUS_BRICK) as StatusBrick[]).filter((s) => s !== "vendido")

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editar ? "Editar produto" : "Cadastrar produto"}</DialogTitle>
        <DialogDescription>{editar ? `#${editar.id}` : "Aparelho comprado que entra no estoque."}</DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-4">
        <Secao titulo="Produto">
          <div className="grid gap-1.5">
            <Label htmlFor="bp-produto">Produto *</Label>
            <Input id="bp-produto" value={form.produto} onChange={(e) => set("produto", e.target.value)} placeholder="Ex.: iPhone 13 128GB Azul" />
          </div>
          <div className="flex flex-wrap gap-1">
            {CATEGORIAS_BRICK.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set("categoria", c)}
                className={cn(
                  "rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                  form.categoria === c && "border-solid border-primary bg-primary text-primary-foreground",
                )}
              >
                {c === "Acessorio" ? "Acessório" : c}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bp-data">Data da compra *</Label>
              <Input id="bp-data" type="date" value={form.dtcompra} onChange={(e) => set("dtcompra", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-preco">Preço previsto *</Label>
              <MoneyInput id="bp-preco" value={form.preco_venda} onValueChange={(v) => set("preco_venda", v)} />
            </div>
          </div>
        </Secao>

        <Secao titulo="Transação da compra">
          {form.compra_transacao_id ? (
            <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-background/50 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{compra ? nomeDe(compra) : "Transação ligada"}</span>
                {compra && (
                  <span className="block text-xs text-muted-foreground">
                    {dataCurta(compra.data)} · {formatarMoeda(compra.valor)}
                    {compra.parcela_total ? ` · parcela ${compra.parcela_numero}/${compra.parcela_total}` : ""}
                  </span>
                )}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => setEscolhendoCompra(true)}>
                Trocar
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => set("compra_transacao_id", null)}>
                Remover
              </Button>
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setEscolhendoCompra(true)}>
                Ligar a uma transação (extrato ou cartão)
              </Button>
              <p className="text-[11px] text-muted-foreground">Vários aparelhos podem ser da mesma transação. Assim a aba Investimentos mostra quanto já voltou.</p>
            </div>
          )}
        </Secao>

        <Secao titulo="Custos">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bp-custo">Custo *</Label>
              <MoneyInput id="bp-custo" value={form.custo} onValueChange={(v) => set("custo", v)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-adic">Custo adicional</Label>
              <MoneyInput id="bp-adic" value={form.custo_adicional} onValueChange={(v) => set("custo_adicional", v)} />
            </div>
          </div>
          {(form.custo_adicional ?? 0) > 0 && (
            <Input value={form.desc_adicional} onChange={(e) => set("desc_adicional", e.target.value)} placeholder="Descrição do custo adicional (ex.: troca de tela)" />
          )}
          <p className="text-xs text-muted-foreground">
            Custo total: <strong className="text-foreground tabular-nums">{formatarMoeda(custoTotal)}</strong>
            {form.preco_venda != null && <> · lucro previsto {formatarMoeda((form.preco_venda ?? 0) - custoTotal)}</>}
            <span className="block text-[11px]">No banco do Brick os custos são em reais inteiros (centavos são arredondados).</span>
          </p>
        </Secao>

        <Secao titulo="Situação">
          {vendido ? (
            <p className="text-xs text-muted-foreground">Vendido: para mudar, use “Editar venda” ou “Desfazer venda” no histórico.</p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {statusOpcoes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => set("status", s)}
                  className={cn(
                    "rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                    form.status === s && "border-solid border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {STATUS_BRICK[s].rotulo}
                </button>
              ))}
            </div>
          )}
          {devolvido && (
            <div className="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5">
              <p className="text-xs text-amber-200">Devolvido ao antigo dono/fornecedor: fica no histórico com o custo, mas sai do estoque.</p>
              <div className="grid gap-1.5">
                <Label htmlFor="bp-dev-data">Data da devolução *</Label>
                <Input id="bp-dev-data" type="date" value={form.devolvido_em} onChange={(e) => set("devolvido_em", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="bp-dev-motivo">Motivo *</Label>
                <Input id="bp-dev-motivo" value={form.devolucao_motivo} onChange={(e) => set("devolucao_motivo", e.target.value)} placeholder="Ex.: defeito na câmera" />
              </div>
            </div>
          )}
        </Secao>

        <Secao titulo="Identificação">
          <div className="grid gap-1.5">
            <Label htmlFor="bp-obs">Observações (IMEI, bateria, condições)</Label>
            <CampoTextoLongo id="bp-obs" value={form.obsprod} onChange={(e) => set("obsprod", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-serial">Serial</Label>
            <Input id="bp-serial" value={form.obsprod2} onChange={(e) => set("obsprod2", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-exdono">Dados do ex-dono</Label>
            <CampoTextoLongo id="bp-exdono" value={form.dados_exdono} onChange={(e) => set("dados_exdono", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-end">Endereço do vendedor</Label>
            <div className="flex gap-1.5">
              <Input id="bp-end" value={form.vendedor_endereco} onChange={(e) => set("vendedor_endereco", e.target.value)} />
              {form.vendedor_endereco.trim() && (
                <Button asChild variant="outline" size="sm" className="h-9 shrink-0">
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(form.vendedor_endereco)}`} target="_blank" rel="noreferrer">
                    Mapa
                  </a>
                </Button>
              )}
            </div>
          </div>
        </Secao>

        <Secao titulo="Fotos e documentos">
          {(arquivos.length > 0 || pendentes.length > 0) && (
            <div className="grid grid-cols-4 gap-1.5">
              {arquivos.map((a) => (
                <div key={a.id} className="relative aspect-square overflow-hidden rounded-md bg-muted">
                  {a.ehImagem ? (
                    <img src={a.url} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <a href={a.url} target="_blank" rel="noreferrer" className="flex size-full items-center justify-center text-muted-foreground">
                      <FileTextIcon className="size-6" />
                    </a>
                  )}
                  <button type="button" aria-label="Remover arquivo" onClick={() => void remover(a)} className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white">
                    <Trash2Icon className="size-3.5" />
                  </button>
                </div>
              ))}
              {pendentes.map((f, i) => (
                <div key={i} className="flex aspect-square items-center justify-center rounded-md border border-dashed p-1 text-center text-[10px] break-all text-muted-foreground">
                  {f.name}
                </div>
              ))}
            </div>
          )}
          <input ref={entrada} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => void adicionarArquivos(e.target.files).finally(() => (e.target.value = ""))} />
          <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={enviando} onClick={() => entrada.current?.click()}>
            {enviando ? <Loader2Icon className="animate-spin" /> : <CameraIcon />} {enviando ? "Enviando..." : "Adicionar fotos ou PDF"}
          </Button>
          {!editar && pendentes.length > 0 && <p className="text-[11px] text-muted-foreground">Os arquivos são enviados ao salvar.</p>}
        </Secao>

        {!editar && (
          <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
            <span>
              Registrar venda agora
              <span className="block text-xs text-muted-foreground">Depois de salvar, abre a tela de venda deste produto.</span>
            </span>
            <Switch checked={venderAgora} onCheckedChange={setVenderAgora} />
          </label>
        )}
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="outline" onClick={() => void sair()}>
          Cancelar
        </Button>
        {!editar && (
          <Button variant="ghost" onClick={() => setForm(inicialDe(compraInicial))} disabled={!sujo}>
            Limpar
          </Button>
        )}
        {!editar && !venderAgora && (
          <Button variant="outline" disabled={!valido || salvando} onClick={() => void salvar("limpar")}>
            Salvar e limpar
          </Button>
        )}
        <Button disabled={!valido || salvando} onClick={() => void salvar("fechar")}>
          {salvando ? "Salvando..." : venderAgora ? "Salvar e vender" : "Salvar"}
        </Button>
      </DialogFooter>
      <EscolherTransacao
        aberto={escolhendoCompra}
        titulo="Transação da compra"
        descricao="Escolha a compra (Pix, cartão, parcelada) em que este aparelho foi comprado."
        sentido="saida"
        onFechar={() => setEscolhendoCompra(false)}
        onEscolher={(c) => {
          setEscolhendoCompra(false)
          setForm((f) => ({
            ...f,
            compra_transacao_id: c.principal.id,
            ...(editar ? {} : { dtcompra: c.principal.data, custo: f.custo ?? Math.round(c.total) }),
          }))
        }}
      />
    </>
  )
}
