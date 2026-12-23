// Aba Interessados do Brick: clientes que pediram um aparelho que não havia no estoque. Guarda o
// contato e o que a pessoa quer (modelo, giga, cor, bateria, caixa), sinaliza "qualquer cor" e
// "qualquer bateria", lista por data e deixa marcar quem já comprou ou perdeu o interesse.
import { useEffect, useMemo, useRef, useState } from "react"
import { CheckIcon, CopyIcon, ImagePlusIcon, ImageIcon, MessageCircleIcon, PencilIcon, PlusIcon, RotateCcwIcon, SearchIcon, Share2Icon, Trash2Icon, UserPlusIcon, XIcon, CrosshairIcon } from "lucide-react"
import { toast } from "sonner"

import { abrirAlbum } from "@/components/Album"
import { MoneyInput } from "@/components/MoneyInput"
import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useInvalidarBrick, type ProdutoBrick } from "@/lib/api-brick"
import {
  NOMES_CAIXA,
  NOME_ATALHO_CONTATO,
  NOMES_STATUS,
  SQL_BATERIA_TEXTO,
  SQL_FOTOS_INTERESSADO,
  SQL_INTERESSADOS,
  SQL_VALOR_INTERESSADO,
  chaveTelefone,
  enviarFotoInteressado,
  excluirInteressado,
  formatarTelefone,
  linkAtalhoContato,
  linkWhatsApp,
  mudarStatusInteressado,
  nomeDoAparelho,
  removerFotoInteressado,
  resumoDoInteresse,
  salvarInteressado,
  soNumeros,
  textoParaCopiar,
  useInteressados,
  vcardDoInteressado,
  type Caixa,
  type DadosInteressado,
  type FotoInteressado,
  type Interessado,
  type StatusInteressado,
} from "@/lib/api-interessados"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { cn } from "@/lib/utils"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

type Filtro = StatusInteressado | "todos"
const FILTROS: [Filtro, string][] = [
  ["ativo", "Com interesse"],
  ["comprou", "Compraram"],
  ["desistiu", "Sem interesse"],
  ["todos", "Todos"],
]
// Atalhos do cadastro (o campo continua livre para digitar outro valor)
const MODELOS = ["iPhone 13", "iPhone 14", "iPhone 15", "iPhone 13 Pro"]
const GIGAS = ["128GB", "256GB"]
const CORES = ["Branco", "Branco/Rosé", "Preto", "Azul", "Gold", "Silver"]
const QUALQUER_COR = "Qualquer cor"
const QUALQUER_BATERIA = "Qualquer bateria"
const BATERIAS_RAPIDAS = ["80%+", "90%+", "95%+"]
const BATERIAS_UMA_A_UMA = Array.from({ length: 21 }, (_, k) => `${80 + k}%`)
const MODO_RAPIDO = "mymoney:interessados-bateria-rapida"
const LEVAR_FOTO = "mymoney:interessados-levar-foto"
const USAR_ATALHO = "mymoney:interessados-atalho-contato"
const ATALHO_DEPOIS_WHATS = "mymoney:interessados-atalho-depois-whatsapp"
const lerPref = (chave: string, padrao: boolean) => {
  try {
    const v = localStorage.getItem(chave)
    return v == null ? padrao : v === "sim"
  } catch {
    return padrao
  }
}
const gravarPref = (chave: string, v: boolean) => {
  try {
    localStorage.setItem(chave, v ? "sim" : "nao")
  } catch {
    /* sem armazenamento: vale só agora */
  }
}

const NO_IPHONE = /iPhone|iPad|iPod/i.test(navigator.userAgent)
const NO_CELULAR = NO_IPHONE || /Android/i.test(navigator.userAgent)

/** A foto como PNG (o único formato de imagem que a área de transferência aceita) */
async function fotoEmPng(url: string): Promise<Blob> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`foto indisponível (${r.status})`)
  const blob = await r.blob()
  if (blob.type === "image/png") return blob
  const img = await createImageBitmap(blob)
  const tela = document.createElement("canvas")
  tela.width = img.width
  tela.height = img.height
  tela.getContext("2d")!.drawImage(img, 0, 0)
  return new Promise((ok, erro) => tela.toBlob((b) => (b ? ok(b) : erro(new Error("não foi possível converter a foto"))), "image/png"))
}
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const diasDesde = (iso: string, hoje: string) => Math.round((new Date(`${hoje}T12:00:00`).getTime() - new Date(`${iso}T12:00:00`).getTime()) / 86_400_000)
function haQuanto(iso: string, hoje: string) {
  const d = diasDesde(iso, hoje)
  if (d <= 0) return "hoje"
  if (d === 1) return "ontem"
  if (d < 30) return `há ${d} dias`
  const m = Math.floor(d / 30)
  return `há ${m} ${m === 1 ? "mês" : "meses"}`
}

export function InteressadosBrick({ produtos }: { produtos: ProdutoBrick[] }) {
  const q = useInteressados()
  const invalidar = useInvalidarBrick()
  const [filtro, setFiltro] = useState<Filtro>("ativo")
  const [busca, setBusca] = useState("")
  const [modelo, setModelo] = useState<string | null>(null)
  const [antigosPrimeiro, setAntigosPrimeiro] = useState(false)
  const [form, setForm] = useState<{ editar: Interessado | null } | null>(null)
  const hoje = hojeISO()
  const todos = useMemo(() => q.data?.lista ?? [], [q.data])
  const ausente = !!q.data?.ausente

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    const numeros = termo.replace(/\D/g, "")
    const filtrados = todos.filter(
      (i) =>
        (filtro === "todos" || i.status === filtro) &&
        (!modelo || igual(i.modelo, modelo)) &&
        (!termo || [i.nome, i.modelo, i.giga, i.cor, i.observacao].some((c) => c?.toLowerCase().includes(termo)) || (numeros.length >= 3 && soNumeros(i.telefone).includes(numeros))),
    )
    // Já vem do mais recente para o mais antigo
    return antigosPrimeiro ? [...filtrados].reverse() : filtrados
  }, [todos, filtro, busca, modelo, antigosPrimeiro])
  // Modelos do filtro: os atalhos e os outros que já existem nos registros
  const modelos = useMemo(() => {
    const extras = todos.map((i) => i.modelo.trim()).filter((m) => m && !MODELOS.some((x) => igual(x, m)))
    return [...MODELOS, ...new Set(extras)]
  }, [todos])
  const bateriaTexto = q.data?.bateriaTexto ?? false
  const fotosOk = q.data?.fotosOk ?? false
  const valorOk = q.data?.valorOk ?? false
  // Toque no cartão: tela de informações (o registro vem da lista, para acompanhar as mudanças)
  const [detalheId, setDetalheId] = useState<number | null>(null)
  const detalhe = detalheId == null ? null : (todos.find((i) => i.id === detalheId) ?? null)
  // Ao abrir o WhatsApp, copiar a foto do registro para colar na conversa
  const [levarFoto, setLevarFoto] = useState(() => lerPref(LEVAR_FOTO, true))
  // iPhone: salvar o contato por um atalho do app Atalhos (sem a ficha "Criar Novo Contato")
  const [usarAtalho, setUsarAtalho] = useState(() => lerPref(USAR_ATALHO, false))
  const [ajudaAtalho, setAjudaAtalho] = useState(false)
  // Ao terminar, o atalho abre a conversa no WhatsApp (o iPhone não deixa voltar sozinho para o app)
  const [depoisWhats, setDepoisWhats] = useState(() => lerPref(ATALHO_DEPOIS_WHATS, true))

  /** Abre a conversa com a mensagem pronta; com a opção ligada, a primeira foto vai copiada para colar */
  async function abrirWhatsApp(i: Interessado) {
    // No celular vai direto para o aplicativo: abrir a página do WhatsApp tirava o app da tela em que estava
    const abrir = () => {
      if (NO_CELULAR) window.location.href = linkWhatsApp(i, true)
      else window.open(linkWhatsApp(i), "_blank", "noreferrer")
    }
    await copiarFoto(i)
    abrir()
  }

  /** Com "Foto no WhatsApp" ligada, deixa a primeira foto copiada para colar na conversa */
  async function copiarFoto(i: Interessado) {
    const foto = levarFoto ? i.fotos.find((f) => f.ehImagem) : undefined
    if (!foto || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") return
    try {
      // A promessa vai dentro do item: o navegador exige que a cópia comece no próprio toque
      await navigator.clipboard.write([new ClipboardItem({ "image/png": fotoEmPng(foto.url) })])
      toast.success("Foto copiada", { description: "Na conversa, toque e segure o campo de mensagem e escolha Colar." })
    } catch (e) {
      toast.warning("Não deu para copiar a foto", { description: (e as Error).message })
    }
  }

  /**
   * Cartão de contato com o resumo no nome. O padrão é abrir no próprio telefone (tela de novo
   * contato já preenchida); com `compartilhar`, abre o menu de compartilhar do aparelho.
   */
  async function salvarContato(i: Interessado, compartilhar = false) {
    const arquivo = new File([vcardDoInteressado(i)], `${(i.nome || "interessado").replace(/[^\p{L}\p{N} _-]/gu, "")}.vcf`, { type: "text/vcard" })
    if (compartilhar && navigator.canShare?.({ files: [arquivo] })) {
      await navigator.share({ files: [arquivo] }).catch(() => undefined)
      return
    }
    if (NO_IPHONE && usarAtalho) {
      if (depoisWhats) await copiarFoto(i)
      window.location.href = linkAtalhoContato(i, depoisWhats ? linkWhatsApp(i, true) : undefined)
      return
    }
    const local = URL.createObjectURL(arquivo)
    setTimeout(() => URL.revokeObjectURL(local), 60_000)
    // iPhone: abrir o cartão mostra a ficha do contato com "Criar Novo Contato"
    if (NO_IPHONE) {
      window.location.href = local
      return
    }
    const a = document.createElement("a")
    a.href = local
    a.download = arquivo.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    toast.success("Contato baixado", { description: "Abra o arquivo para criar o contato com o nome já preenchido." })
  }

  async function copiar(i: Interessado) {
    const texto = textoParaCopiar(i)
    try {
      await navigator.clipboard.writeText(texto)
      toast.success("Copiado", { description: texto })
    } catch {
      toast.error("Não foi possível copiar", { description: texto })
    }
  }
  const qtd = (f: Filtro) => (f === "todos" ? todos.length : todos.filter((i) => i.status === f).length)

  async function executar(acao: () => Promise<unknown>, ok: string, desfazer?: () => Promise<unknown>) {
    try {
      await acao()
      await invalidar()
      toast.success(ok, desfazer ? { action: botaoDesfazer(ok, () => void desfazer().then(() => invalidar())) } : undefined)
      return true
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
      return false
    }
  }
  const marcar = (i: Interessado, status: StatusInteressado) =>
    executar(
      () => mudarStatusInteressado(i.id, status, hoje),
      status === "ativo" ? "Voltou para a lista de interessados" : status === "comprou" ? "Marcado como já comprou" : "Marcado como sem interesse",
      () => mudarStatusInteressado(i.id, i.status, hoje),
    )
  /** Grava o registro e, em seguida, envia as fotos escolhidas no formulário */
  async function salvar(dados: DadosInteressado, arquivos: File[]) {
    try {
      const id = await salvarInteressado(dados, { bateriaTexto, valorOk })
      const falhas: string[] = []
      for (const f of arquivos) await enviarFotoInteressado(id, f).catch((e: Error) => falhas.push(e.message))
      await invalidar()
      if (falhas.length) toast.warning(`Registro salvo, mas ${falhas.length} foto(s) não foram enviadas`, { description: falhas.join(" · ") })
      else toast.success(dados.id ? "Registro atualizado" : "Interessado cadastrado")
      return true
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
      return false
    }
  }
  async function excluir(i: Interessado) {
    if (!(await perguntar({ titulo: "Excluir este registro?", descricao: `${i.nome || formatarTelefone(i.telefone) || "Sem nome"} · ${resumoDoInteresse(i)}`, sim: "Excluir", nao: "Cancelar" }))) return false
    return executar(() => excluirInteressado(i), "Registro excluído")
  }

  return (
    <div className="grid min-w-0 gap-3">
      <Card className="min-w-0 gap-2 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Clientes esperando um aparelho</p>
            {q.isLoading ? <Skeleton className="h-7 w-16" /> : <p className="text-2xl font-semibold tracking-tight tabular-nums">{qtd("ativo")}</p>}
          </div>
          <Button size="sm" disabled={ausente} onClick={() => setForm({ editar: null })}>
            <PlusIcon /> Novo interessado
          </Button>
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">Quem pediu um aparelho que você não tinha. Quando chegar um parecido, é só chamar.</p>
        {NO_IPHONE && (
          <button type="button" onClick={() => setAjudaAtalho(true)} className="justify-self-start text-left text-[11px] text-muted-foreground underline underline-offset-2">
            Salvar contato direto, sem a ficha do iPhone: {usarAtalho ? "atalho ligado" : "configurar atalho"}
          </button>
        )}
        {!ausente && q.data && !bateriaTexto && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200">
            Para guardar a bateria como “85%” ou “90%+”, rode <code className="break-all">{SQL_BATERIA_TEXTO}</code> no SQL Editor do Supabase. Até lá o app grava só o número.
          </p>
        )}
        {ausente && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200">
            Falta criar a tabela no Supabase: rode o arquivo <code className="break-all">{SQL_INTERESSADOS}</code> no SQL Editor. Depois disso o cadastro é liberado.
          </p>
        )}
      </Card>

      <div className="trilho -mx-1 flex gap-1 rounded-xl border p-1">
        {FILTROS.map(([v, r]) => (
          <button
            key={v}
            type="button"
            onClick={() => setFiltro(v)}
            className={cn("flex-1 shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground", filtro === v && "bg-primary text-primary-foreground")}
          >
            {r} <span className="tabular-nums opacity-70">{qtd(v)}</span>
          </button>
        ))}
      </div>

      <div className="trilho -mx-1 flex gap-1.5 px-1">
        {[null, ...modelos].map((m) => (
          <button
            key={m ?? "todos"}
            type="button"
            aria-pressed={modelo === m}
            onClick={() => setModelo(m)}
            className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground", modelo === m && "border-primary bg-primary text-primary-foreground")}
          >
            {m ?? "Todos os modelos"}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone, modelo..." className="pl-8" aria-label="Buscar interessado" />
        </div>
        <Button variant="outline" className="shrink-0" onClick={() => setAntigosPrimeiro((v) => !v)} title="Trocar a ordem por data">
          {antigosPrimeiro ? "Mais antigos" : "Mais recentes"}
        </Button>
      </div>

      {q.isLoading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((k) => (
            <Skeleton key={k} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{todos.length === 0 ? "Nenhum interessado cadastrado ainda." : "Nenhum registro com esse filtro."}</p>
      ) : (
        <ul className="grid gap-2">
          {lista.map((i) => {
            const numeros = soNumeros(i.telefone)
            return (
              <li
                key={i.id}
                role="button"
                tabIndex={0}
                onClick={() => setDetalheId(i.id)}
                onKeyDown={(e) => e.target === e.currentTarget && e.key === "Enter" && setDetalheId(i.id)}
                className={cn("grid cursor-pointer gap-2 rounded-xl border border-foreground/20 bg-linear-to-b from-foreground/[0.09] to-foreground/[0.04] px-3 py-3 shadow-sm", i.status !== "ativo" && "opacity-70")}>
                <div className="flex min-w-0 items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-snug font-semibold break-words">{nomeDoAparelho(i)}</p>
                    <p className="mt-0.5 text-xs leading-snug break-words text-muted-foreground">
                      <span className="font-medium text-foreground">{i.nome || "Sem nome"}</span>
                      {i.telefone ? ` · ${formatarTelefone(i.telefone)}` : ""}
                    </p>
                  </div>
                  <div className="grid shrink-0 justify-items-end gap-1 text-[11px] leading-snug">
                    {/* Há quanto tempo a pessoa está esperando: em destaque, e âmbar depois de uma semana */}
                    <span className={cn("rounded-full px-2 py-0.5 font-semibold whitespace-nowrap", diasDesde(i.data, hoje) >= 7 ? "bg-amber-400/15 text-amber-300" : "bg-foreground/10 text-foreground")}>
                      {haQuanto(i.data, hoje)}
                    </span>
                    <span className="text-muted-foreground tabular-nums">{dataCurta(i.data)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  {!i.cor && <Selo qualquer>Qualquer cor</Selo>}
                  {!i.bateria && <Selo qualquer>Qualquer bateria</Selo>}
                  <Selo qualquer={i.caixa === "tanto_faz"}>{NOMES_CAIXA[i.caixa]}</Selo>
                  {i.status !== "ativo" && (
                    <Selo>
                      {NOMES_STATUS[i.status]}
                      {i.resolvido_em ? ` em ${dataCurta(i.resolvido_em)}` : ""}
                    </Selo>
                  )}
                  {i.valor != null && <Selo>{formatarMoeda(i.valor)}</Selo>}
                  {/* Cabe ao lado das etiquetas se for curta; senão desce para a linha de baixo */}
                  {i.observacao && (
                    <span className="min-w-0 self-center text-xs leading-snug break-words">
                      <span className="font-medium text-foreground">Obs.:</span> {i.observacao}
                    </span>
                  )}
                </div>
                {i.fotos.length > 0 && (
                  <div onClick={(e) => e.stopPropagation()} className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
                    {i.fotos.map((f, k) => (
                      <button key={f.id} type="button" aria-label="Abrir foto" onClick={() => abrirAlbum(i.fotos, k, i.nome || nomeDoAparelho(i))} className="size-12 shrink-0 overflow-hidden rounded-md bg-muted">
                        <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
                      </button>
                    ))}
                    {numeros.length >= 10 && (
                      <button
                        type="button"
                        aria-pressed={levarFoto}
                        onClick={() => (setLevarFoto(!levarFoto), gravarPref(LEVAR_FOTO, !levarFoto))}
                        title="Ao abrir o WhatsApp, a foto vai copiada para colar na conversa"
                        className={cn("ml-auto flex h-7 shrink-0 items-center gap-1 self-center rounded-full border border-dashed px-2 text-[11px] font-medium text-muted-foreground", levarFoto && "border-solid border-foreground/40 bg-muted text-foreground")}
                      >
                        <ImageIcon className="size-3" /> Foto no WhatsApp
                      </button>
                    )}
                  </div>
                )}
                {/* Ações numa linha só */}
                <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 overflow-x-auto border-t border-foreground/10 pt-2.5 [scrollbar-width:none]">
                  {i.status === "ativo" ? (
                    <>
                      <Acao tom="verde" icon={CheckIcon} onClick={() => void marcar(i, "comprou")}>
                        Comprou
                      </Acao>
                      <Acao tom="vermelho" icon={XIcon} onClick={() => void marcar(i, "desistiu")}>
                        Sem interesse
                      </Acao>
                    </>
                  ) : (
                    <Acao icon={RotateCcwIcon} onClick={() => void marcar(i, "ativo")}>
                      Ainda tem interesse
                    </Acao>
                  )}
                  {numeros.length >= 10 && <Acao icon={MessageCircleIcon} onClick={() => void abrirWhatsApp(i)} title="Abrir o WhatsApp com a mensagem pronta" />}
                  {numeros.length >= 10 && <Acao icon={UserPlusIcon} onClick={() => void salvarContato(i)} title="Salvar na agenda do telefone, com o resumo no nome" />}
                  <Acao icon={CopyIcon} onClick={() => void copiar(i)} title="Copiar resumo" />
                  <Acao icon={PencilIcon} onClick={() => setForm({ editar: i })} title="Editar" />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Dialog open={ajudaAtalho} onOpenChange={setAjudaAtalho}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Salvar contato por atalho</DialogTitle>
            <DialogDescription>O iPhone só cria o contato direto, sem mostrar a ficha, por um atalho do app Atalhos. Crie uma vez e ligue a opção abaixo.</DialogDescription>
          </DialogHeader>
          <ol className="grid list-decimal gap-1.5 pl-5 text-xs leading-snug text-muted-foreground">
            <li>
              Abra o app <strong className="text-foreground">Atalhos</strong>, toque em <strong className="text-foreground">+</strong> e dê o nome exato{" "}
              <strong className="text-foreground">{NOME_ATALHO_CONTATO}</strong>.
            </li>
            <li>
              Adicione a ação <strong className="text-foreground">Dividir Texto</strong>. No texto, escolha <strong className="text-foreground">Entrada do Atalho</strong>; no separador, escolha{" "}
              <strong className="text-foreground">Personalizado</strong> e digite a barra <strong className="text-foreground">|</strong>.
            </li>
            <li>
              Adicione <strong className="text-foreground">Obter Item da Lista</strong> duas vezes, as duas apontando para o resultado de Dividir Texto: uma com{" "}
              <strong className="text-foreground">Primeiro Item</strong> e a outra com <strong className="text-foreground">Último Item</strong>.
            </li>
            <li>
              Adicione <strong className="text-foreground">Adicionar Novo Contato</strong>: em Nome, ponha o primeiro item; toque na seta, em Telefone, e ponha o último item.
            </li>
            <li>Salve. Na primeira vez o iPhone pergunta se pode rodar o atalho e criar contatos: permita.</li>
          </ol>
          <details className="rounded-xl border p-3 text-xs leading-snug text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">Abre o WhatsApp Business em vez do normal?</summary>
            <p className="mt-2">
              Os dois aplicativos atendem pelo mesmo endereço e é o iPhone que escolhe qual abrir. Para garantir o WhatsApp normal, mande a mensagem pelo próprio atalho e desligue a opção “Depois de
              salvar, abrir a conversa” abaixo:
            </p>
            <ol className="mt-1.5 grid list-decimal gap-1.5 pl-5">
              <li>
                Adicione mais um <strong className="text-foreground">Obter Item da Lista</strong> (de Dividir Texto), com <strong className="text-foreground">Item no Índice</strong> 2: é a mensagem.
              </li>
              <li>
                No fim do atalho, adicione a ação <strong className="text-foreground">Enviar Mensagem</strong> do aplicativo <strong className="text-foreground">WhatsApp</strong> (procure por “WhatsApp” na
                lista de ações): na mensagem, ponha o item de índice 2; no destinatário, o contato criado em Adicionar Novo Contato.
              </li>
            </ol>
          </details>
          <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
            <span>
              Usar o atalho no botão de contato
              <span className="block text-xs text-muted-foreground">Desligado, o botão abre a ficha com “Criar Novo Contato”.</span>
            </span>
            <Switch checked={usarAtalho} onCheckedChange={(v) => (setUsarAtalho(v), gravarPref(USAR_ATALHO, v))} />
          </label>
          <label className={cn("flex items-center justify-between gap-3 rounded-xl border p-3 text-sm", !usarAtalho && "opacity-50")}>
            <span>
              Depois de salvar, abrir a conversa no WhatsApp
              <span className="block text-xs text-muted-foreground">Com a mensagem pronta (e a foto copiada, se “Foto no WhatsApp” estiver ligada). Desligado, o iPhone fica parado no app Atalhos.</span>
            </span>
            <Switch checked={depoisWhats} disabled={!usarAtalho} onCheckedChange={(v) => (setDepoisWhats(v), gravarPref(ATALHO_DEPOIS_WHATS, v))} />
          </label>
          <p className="text-[11px] leading-snug text-muted-foreground">O iPhone não deixa o atalho rodar escondido nem voltar sozinho para o MyMoney: ele só consegue abrir outro aplicativo ao terminar.</p>
          <DialogFooter>
            <Button onClick={() => setAjudaAtalho(false)}>Pronto</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setDetalheId(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          {detalhe && (
            <>
              <DialogHeader>
                <DialogTitle>{nomeDoAparelho(detalhe)}</DialogTitle>
                <DialogDescription>
                  {NOMES_STATUS[detalhe.status]}
                  {detalhe.resolvido_em ? ` em ${dataCurta(detalhe.resolvido_em)}` : ""} · pediu em {dataCurta(detalhe.data)} ({haQuanto(detalhe.data, hoje)})
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {(
                  [
                    ["Nome", detalhe.nome || "Sem nome"],
                    ["Telefone", formatarTelefone(detalhe.telefone) || "Não informado"],
                    ["Modelo", detalhe.modelo],
                    ["Armazenamento", detalhe.giga ?? "Qualquer"],
                    ["Cor", detalhe.cor ?? "Qualquer cor"],
                    ["Bateria", detalhe.bateria ?? "Qualquer bateria"],
                    ["Caixa", NOMES_CAIXA[detalhe.caixa]],
                    ["Valor interessado", detalhe.valor != null ? formatarMoeda(detalhe.valor) : "Não informado"],
                    ["Obs.", detalhe.observacao || "Nenhuma"],
                  ] as const
                ).map(([r, v]) => (
                  <div key={r} className="contents">
                    <dt className="text-muted-foreground">{r}</dt>
                    <dd className="min-w-0 text-right font-medium break-words">{v}</dd>
                  </div>
                ))}
              </dl>
              {detalhe.fotos.length > 0 && (
                <div className="grid gap-1.5">
                  <p className="text-xs text-muted-foreground">Fotos · toque para abrir e baixar</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {detalhe.fotos.map((f, k) => (
                      <button key={f.id} type="button" aria-label="Abrir foto" onClick={() => abrirAlbum(detalhe.fotos, k, detalhe.nome || nomeDoAparelho(detalhe))} className="aspect-square overflow-hidden rounded-md bg-muted">
                        <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs break-words text-muted-foreground">{textoParaCopiar(detalhe)}</p>
              <div className="flex flex-wrap gap-1.5">
                {soNumeros(detalhe.telefone).length >= 10 && (
                  <>
                    <Acao icon={MessageCircleIcon} onClick={() => void abrirWhatsApp(detalhe)}>
                      WhatsApp
                    </Acao>
                    <Acao icon={UserPlusIcon} onClick={() => void salvarContato(detalhe)}>
                      Salvar contato
                    </Acao>
                    <Acao icon={Share2Icon} onClick={() => void salvarContato(detalhe, true)}>
                      Compartilhar contato
                    </Acao>
                  </>
                )}
                <Acao icon={CopyIcon} onClick={() => void copiar(detalhe)}>
                  Copiar
                </Acao>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDetalheId(null)}>
                  Fechar
                </Button>
                <Button onClick={() => (setForm({ editar: detalhe }), setDetalheId(null))}>
                  <PencilIcon /> Editar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          {form && (
            <FormInteressado
              inicial={form.editar}
              todos={todos}
              produtos={produtos}
              onFechar={() => setForm(null)}
              fotosOk={fotosOk}
              valorOk={valorOk}
              onFotoRemovida={() => void invalidar()}
              onExcluir={form.editar ? () => excluir(form.editar!) : undefined}
              onSalvar={salvar}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Etiqueta discreta; tracejada quando é "qualquer" (a pessoa não exigiu) */
function Selo({ qualquer, children }: { qualquer?: boolean; children: React.ReactNode }) {
  return <span className={cn("rounded-full border px-2 py-0.5", qualquer && "border-dashed")}>{children}</span>
}

/** Botão de ação do cartão, sem cor; sem texto vira só o ícone */
function Acao({ icon: Icon, children, href, onClick, title, tom }: { icon: typeof CheckIcon; children?: React.ReactNode; href?: string; onClick?: () => void; title?: string; tom?: "verde" | "vermelho" }) {
  const classe = cn(
    "flex h-8 shrink-0 items-center gap-1 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors",
    children ? "grow justify-center px-2" : "w-8 justify-center",
    // Verde e vermelho bem de leve em "Comprou" e "Sem interesse"; o resto fica neutro
    tom === "verde"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
      : tom === "vermelho"
        ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
        : cn("border-foreground/15 bg-background/40 hover:bg-muted hover:text-foreground", children ? "text-foreground" : "text-muted-foreground"),
  )
  const dentro = (
    <>
      <Icon className={cn("size-3.5 shrink-0", children && "hidden opacity-80 min-[400px]:block")} /> {children}
    </>
  )
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={classe} title={title} aria-label={children ? undefined : title}>
      {dentro}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={classe} title={title} aria-label={children ? undefined : title}>
      {dentro}
    </button>
  )
}

/** Fileira de atalhos que desliza para o lado; o marcado fica destacado */
function Atalhos({ opcoes, valor, onEscolher, rotulo }: { opcoes: string[]; valor: string; onEscolher: (v: string) => void; rotulo?: (v: string) => string }) {
  return (
    <div className="trilho -mx-1 flex gap-1.5 px-1">
      {opcoes.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={igual(valor, o)}
          onClick={() => onEscolher(o)}
          className={cn("shrink-0 rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums", igual(valor, o) && "border-solid border-primary bg-primary text-primary-foreground")}
        >
          {rotulo ? rotulo(o) : o}
        </button>
      ))}
    </div>
  )
}

function FormInteressado({
  inicial,
  todos,
  produtos,
  fotosOk,
  valorOk,
  onFechar,
  onFotoRemovida,
  onExcluir,
  onSalvar,
}: {
  inicial: Interessado | null
  todos: Interessado[]
  produtos: ProdutoBrick[]
  /** A tabela das fotos já existe no banco? */
  fotosOk: boolean
  /** A coluna do valor interessado já existe no banco? */
  valorOk: boolean
  onFechar: () => void
  onFotoRemovida: () => void
  onExcluir?: () => Promise<boolean>
  onSalvar: (dados: DadosInteressado, arquivos: File[]) => Promise<boolean>
}) {
  const [nome, setNome] = useState(inicial?.nome ?? "")
  const [telefone, setTelefone] = useState(formatarTelefone(inicial?.telefone))
  const [modelo, setModelo] = useState(inicial?.modelo ?? "iPhone ")
  const [giga, setGiga] = useState(inicial?.giga ?? "")
  const [qualquerCor, setQualquerCor] = useState(inicial ? !inicial.cor : true)
  const [cor, setCor] = useState(inicial?.cor ?? "")
  const [qualquerBateria, setQualquerBateria] = useState(inicial ? !inicial.bateria : true)
  const [bateria, setBateria] = useState(inicial?.bateria ?? "")
  // Modo rápido: só as faixas (80%+, 90%+, 95%+); desligado, de 1 em 1
  const [rapido, setRapido] = useState(() => lerPref(MODO_RAPIDO, true))
  const mudarRapido = (v: boolean) => (setRapido(v), gravarPref(MODO_RAPIDO, v))
  const [caixa, setCaixa] = useState<Caixa>(inicial?.caixa ?? "tanto_faz")
  const [valor, setValor] = useState<number | null>(inicial?.valor ?? null)
  const [data, setData] = useState(inicial?.data ?? hojeISO())
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "")
  const [salvando, setSalvando] = useState(false)
  // Fotos: as já enviadas (ao editar) e as escolhidas agora, que sobem ao salvar
  const [fotos, setFotos] = useState<FotoInteressado[]>(inicial?.fotos ?? [])
  const [novas, setNovas] = useState<{ file: File; url: string }[]>([])
  const entrada = useRef<HTMLInputElement>(null)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const escolher = (lista: FileList | null) => {
    const itens = [...(lista ?? [])].map((file) => ({ file, url: URL.createObjectURL(file) }))
    urls.current.push(...itens.map((x) => x.url))
    setNovas((n) => [...n, ...itens])
  }
  async function removerFoto(f: FotoInteressado) {
    if (!(await perguntar({ titulo: "Remover esta foto?", descricao: "Ela sai do registro e do armazenamento.", sim: "Remover", nao: "Cancelar" }))) return
    try {
      await removerFotoInteressado(f)
      setFotos((l) => l.filter((x) => x.id !== f.id))
      onFotoRemovida()
    } catch (e) {
      toast.error("Não foi possível remover", { description: (e as Error).message })
    }
  }

  // Este número já apareceu antes? (outros pedidos e compras já feitas) — só informa, não impede
  const chave = chaveTelefone(telefone)
  const anteriores = useMemo(() => (chave ? todos.filter((i) => i.id !== inicial?.id && chaveTelefone(i.telefone) === chave) : []), [chave, todos, inicial])
  const compras = useMemo(() => (chave ? produtos.filter((p) => p.status === "vendido" && chaveTelefone(p.comprador_contato) === chave) : []), [chave, produtos])

  // "85" → "85%"; "90+" ou "90%+" → "90%+"
  const nBateria = Number(bateria.replace(/\D/g, ""))
  const bateriaFinal = nBateria >= 1 && nBateria <= 100 ? `${nBateria}%${bateria.includes("+") ? "+" : ""}` : null
  // Título do aparelho: vai se montando conforme as opções são escolhidas
  const titulo = nomeDoAparelho({ modelo, giga: giga.trim() || null, cor: qualquerCor ? null : cor.trim() || null, bateria: qualquerBateria ? null : (bateriaFinal ?? null) })
  const motivos = [
    !modelo.trim() || modelo.trim().toLowerCase() === "iphone" ? "informe o modelo" : null,
    !nome.trim() && soNumeros(telefone).length < 8 ? "informe o nome ou o telefone" : null,
    !ehDataValida(data) ? "data inválida" : null,
    !qualquerCor && !cor.trim() ? "informe a cor ou marque Qualquer cor" : null,
    !qualquerBateria && !bateriaFinal ? "informe a bateria (1 a 100) ou marque Qualquer bateria" : null,
  ]

  return (
    <>
      <DialogHeader>
        <DialogTitle>{inicial ? "Editar interessado" : "Novo interessado"}</DialogTitle>
        <DialogDescription>Quem pediu e o que quer. O que a pessoa não exigiu fica como “qualquer”.</DialogDescription>
      </DialogHeader>
      <div className="sticky -top-4 z-10 -mx-4 -my-2 border-b bg-popover px-4 py-2">
        <p className="text-[11px] text-muted-foreground">Aparelho</p>
        <p className="text-base leading-snug font-semibold break-words">{titulo}</p>
      </div>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="in-tel">Telefone</Label>
            <Input id="in-tel" inputMode="tel" autoComplete="off" value={telefone} onChange={(e) => setTelefone(e.target.value)} onBlur={() => setTelefone(formatarTelefone(telefone))} placeholder="(11) 91234-5678" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="in-nome">Nome</Label>
            <Input id="in-nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
        </div>
        {(anteriores.length > 0 || compras.length > 0) && (
          <div className="grid gap-1 rounded-lg border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Este contato já falou com você antes:</p>
            <ul className="grid gap-0.5">
              {anteriores.map((a) => (
                <li key={`i-${a.id}`}>
                  {dataCurta(a.data)} · {a.nome ? `${a.nome} · ` : ""}
                  {resumoDoInteresse(a)} · <span className="opacity-80">{NOMES_STATUS[a.status].toLowerCase()}</span>
                </li>
              ))}
              {compras.map((p) => (
                <li key={`p-${p.id}`}>
                  {p.data_venda ? `${dataCurta(p.data_venda.slice(0, 10))} · ` : ""}comprou {p.produto ?? "um aparelho"}
                  {p.comprador ? ` (${p.comprador})` : ""}
                </li>
              ))}
            </ul>
            {!nome.trim() && anteriores[0]?.nome && (
              <button type="button" onClick={() => setNome(anteriores[0].nome!)} className="justify-self-start text-foreground underline underline-offset-2">
                Usar o nome “{anteriores[0].nome}”
              </button>
            )}
          </div>
        )}

        <div className="grid gap-1.5">
          <Label htmlFor="in-modelo">Modelo *</Label>
          <Input id="in-modelo" autoComplete="off" value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="iPhone 13 Pro" />
          <Atalhos opcoes={MODELOS} valor={modelo} onEscolher={setModelo} rotulo={(m) => m.replace("iPhone ", "")} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="in-giga">Armazenamento</Label>
          <Input id="in-giga" autoComplete="off" value={giga} onChange={(e) => setGiga(e.target.value)} placeholder="em aberto: qualquer armazenamento" />
          <Atalhos opcoes={GIGAS} valor={giga} onEscolher={(g) => setGiga(igual(giga, g) ? "" : g)} rotulo={(g) => g.replace("GB", "")} />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="in-cor">Cor</Label>
          <Input id="in-cor" autoComplete="off" value={qualquerCor ? "" : cor} onChange={(e) => (setCor(e.target.value), setQualquerCor(false))} placeholder={qualquerCor ? "sem preferência" : "Ex.: preto"} />
          <Atalhos opcoes={[QUALQUER_COR, ...CORES]} valor={qualquerCor ? QUALQUER_COR : cor} onEscolher={(c) => (c === QUALQUER_COR ? setQualquerCor(true) : (setCor(c), setQualquerCor(false)))} />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="in-bat">Saúde da bateria</Label>
            <button
              type="button"
              aria-pressed={!rapido}
              title="Alterna entre faixas (90%+) e a porcentagem exata, de 1 em 1"
              onClick={() => mudarRapido(!rapido)}
              className={cn("flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-medium text-muted-foreground", !rapido && "border-solid border-foreground/40 bg-muted text-foreground")}
            >
              <CrosshairIcon className="size-3" /> Preciso
            </button>
          </div>
          <div className="grid">
            <Input
              id="in-bat"
              inputMode="numeric"
              autoComplete="off"
              value={qualquerBateria ? "" : bateria}
              onChange={(e) => (setBateria(e.target.value.replace(/[^\d%+]/g, "").slice(0, 5)), setQualquerBateria(false))}
              onBlur={() => bateriaFinal && setBateria(bateriaFinal)}
              placeholder={qualquerBateria ? "sem exigência" : "Ex.: 85% ou 90%+"}
            />
          </div>
          <Atalhos
            opcoes={[QUALQUER_BATERIA, ...(rapido ? BATERIAS_RAPIDAS : BATERIAS_UMA_A_UMA)]}
            valor={qualquerBateria ? QUALQUER_BATERIA : bateria}
            onEscolher={(b) => (b === QUALQUER_BATERIA ? setQualquerBateria(true) : (setBateria(b), setQualquerBateria(false)))}
          />
          <p className="text-[11px] text-muted-foreground">{rapido ? "Faixas: “90%+” é de 90% para cima. Ligue Preciso para a porcentagem exata." : "Preciso: a porcentagem exata, de 1 em 1."}</p>
        </div>
        <div className="grid gap-1.5">
          <Label>Caixa</Label>
          <div className="grid grid-cols-3 gap-1">
            {(["tanto_faz", "com", "sem"] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={caixa === c}
                onClick={() => setCaixa(c)}
                className={cn("rounded-lg border border-dashed px-2 py-1.5 text-xs font-medium text-muted-foreground", caixa === c && "border-solid border-primary bg-primary text-primary-foreground")}
              >
                {c === "tanto_faz" ? "Tanto faz" : NOMES_CAIXA[c]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="in-valor">Valor interessado</Label>
            <MoneyInput id="in-valor" value={valor} onValueChange={setValor} disabled={!valorOk} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="in-data">Pediu em</Label>
            <Input id="in-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        {!valorOk && (
          <p className="text-[11px] leading-snug text-muted-foreground">
            Para guardar o valor, rode <code className="break-all">{SQL_VALOR_INTERESSADO}</code> no SQL Editor do Supabase.
          </p>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="in-obs">Observação</Label>
          <Input id="in-obs" autoComplete="off" value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: paga à vista, tem pressa" />
        </div>
        <div className="grid gap-1.5">
          <Label>Fotos</Label>
          {(fotos.length > 0 || novas.length > 0) && (
            <div className="grid grid-cols-4 gap-1.5">
              {fotos.map((f, k) => (
                <div key={f.id} className="relative aspect-square overflow-hidden rounded-md bg-muted">
                  <button type="button" aria-label="Abrir foto" onClick={() => abrirAlbum(fotos, k, nome || titulo)} className="size-full">
                    <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
                  </button>
                  <button type="button" aria-label="Remover foto" onClick={() => void removerFoto(f)} className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white">
                    <Trash2Icon className="size-3.5" />
                  </button>
                </div>
              ))}
              {novas.map((n) => (
                <div key={n.url} className="relative aspect-square overflow-hidden rounded-md border border-dashed bg-muted">
                  <img src={n.url} alt="" className="size-full object-cover opacity-80" />
                  <button type="button" aria-label="Tirar da lista" onClick={() => setNovas((l) => l.filter((x) => x.url !== n.url))} className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white">
                    <XIcon className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <input ref={entrada} type="file" accept="image/*" multiple className="hidden" onChange={(e) => (escolher(e.target.files), (e.target.value = ""))} />
          <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={!fotosOk} onClick={() => entrada.current?.click()}>
            <ImagePlusIcon /> Anexar foto
          </Button>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {!fotosOk ? (
              <>
                Para anexar fotos, rode <code className="break-all">{SQL_FOTOS_INTERESSADO}</code> no SQL Editor do Supabase.
              </>
            ) : novas.length > 0 ? (
              "As fotos novas são enviadas ao salvar."
            ) : (
              "Print da conversa, por exemplo. Toque na foto para abrir e baixar."
            )}
          </p>
        </div>
      </div>
      <DialogFooter>
        {onExcluir && (
          <Button variant="ghost" className="mr-auto text-destructive" disabled={salvando} onClick={() => void onExcluir().then((ok) => ok && onFechar())}>
            <Trash2Icon /> Excluir
          </Button>
        )}
        <Button variant="outline" onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          disabled={salvando}
          onClickCapture={barrarSe(motivos)}
          onClick={() => {
            setSalvando(true)
            void onSalvar(
              {
              ...(inicial ? { id: inicial.id } : {}),
              nome: nome.trim() || null,
              telefone: soNumeros(telefone) || null,
              modelo: modelo.trim(),
              giga: giga.trim() || null,
              cor: qualquerCor ? null : cor.trim(),
              bateria: qualquerBateria ? null : bateriaFinal,
              caixa,
              valor,
              data,
              observacao: observacao.trim() || null,
              status: inicial?.status ?? "ativo",
              resolvido_em: inicial?.resolvido_em ?? null,
              },
              novas.map((n) => n.file),
            )
              .then((ok) => ok && onFechar())
              .finally(() => setSalvando(false))
          }}
        >
          {inicial ? "Salvar" : "Cadastrar"}
        </Button>
      </DialogFooter>
    </>
  )
}
