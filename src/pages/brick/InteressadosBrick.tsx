// Aba Interessados do Brick: clientes que pediram um aparelho que não havia no estoque. Guarda o
// contato e o que a pessoa quer (modelo, giga, cor, bateria, caixa), sinaliza "qualquer cor" e
// "qualquer bateria", lista por data e deixa marcar quem já comprou ou perdeu o interesse.
import { useMemo, useState } from "react"
import { BatteryIcon, BoxIcon, CheckIcon, CopyIcon, MessageCircleIcon, PaletteIcon, PencilIcon, PlusIcon, RotateCcwIcon, SearchIcon, Trash2Icon, UserIcon, XIcon, ZapIcon } from "lucide-react"
import { toast } from "sonner"

import { barrarSe } from "@/components/Pecas"
import { perguntar } from "@/components/Pergunta"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useInvalidarBrick, type ProdutoBrick } from "@/lib/api-brick"
import {
  NOMES_CAIXA,
  NOMES_STATUS,
  SQL_BATERIA_TEXTO,
  SQL_INTERESSADOS,
  chaveTelefone,
  excluirInteressado,
  formatarTelefone,
  mudarStatusInteressado,
  resumoDoInteresse,
  salvarInteressado,
  soNumeros,
  textoParaCopiar,
  useInteressados,
  type Caixa,
  type Interessado,
  type StatusInteressado,
} from "@/lib/api-interessados"
import { dataCurta, ehDataValida, hojeISO } from "@/lib/datas"
import { cn } from "@/lib/utils"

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
const BATERIAS_RAPIDAS = ["80%+", "90%+", "95%+"]
const BATERIAS_UMA_A_UMA = Array.from({ length: 21 }, (_, k) => `${80 + k}%`)
const MODO_RAPIDO = "mymoney:interessados-bateria-rapida"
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
      toast.success(ok, desfazer ? { action: { label: "Desfazer", onClick: () => void desfazer().then(() => invalidar()) } } : undefined)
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
  async function excluir(i: Interessado) {
    if (!(await perguntar({ titulo: "Excluir este registro?", descricao: `${i.nome || formatarTelefone(i.telefone) || "Sem nome"} · ${resumoDoInteresse(i)}`, sim: "Excluir", nao: "Cancelar" }))) return
    await executar(() => excluirInteressado(i.id), "Registro excluído")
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
                className={cn(
                  "grid gap-2.5 rounded-xl border border-l-4 bg-card px-3 py-3",
                  i.status === "ativo" ? "border-l-violet-400/70" : i.status === "comprou" ? "border-l-emerald-400/70 opacity-80" : "border-l-rose-400/70 opacity-70",
                )}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-base leading-tight font-semibold break-words">
                      {i.modelo} {i.giga && <span className="font-medium text-muted-foreground">{i.giga}</span>}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs leading-snug break-words text-muted-foreground">
                      <UserIcon className="size-3.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="font-medium text-foreground">{i.nome || "Sem nome"}</span>
                        {i.telefone ? ` · ${formatarTelefone(i.telefone)}` : ""}
                      </span>
                    </p>
                  </div>
                  <div className="shrink-0 rounded-lg bg-muted/50 px-2 py-1 text-right text-[11px] leading-tight text-muted-foreground">
                    <p className="font-semibold text-foreground tabular-nums">{dataCurta(i.data)}</p>
                    <p>{haQuanto(i.data, hoje)}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                  <Selo icon={PaletteIcon} qualquer={!i.cor}>
                    {i.cor ?? "Qualquer cor"}
                  </Selo>
                  <Selo icon={BatteryIcon} qualquer={!i.bateria}>
                    {i.bateria ? `Bateria ${i.bateria}` : "Qualquer bateria"}
                  </Selo>
                  <Selo icon={BoxIcon} qualquer={i.caixa === "tanto_faz"}>
                    {NOMES_CAIXA[i.caixa]}
                  </Selo>
                  {i.status !== "ativo" && (
                    <span className={cn("rounded-full border px-2 py-0.5", i.status === "comprou" ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300" : "border-rose-500/50 bg-rose-500/15 text-rose-300")}>
                      {NOMES_STATUS[i.status]}
                      {i.resolvido_em ? ` em ${dataCurta(i.resolvido_em)}` : ""}
                    </span>
                  )}
                </div>
                {i.observacao && <p className="rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs leading-snug break-words text-muted-foreground">{i.observacao}</p>}
                {/* Ações numa linha só (desliza para o lado se não couber) */}
                <div className="flex items-center gap-1 overflow-x-auto border-t pt-2.5 [scrollbar-width:none]">
                  {i.status === "ativo" ? (
                    <>
                      <Acao cor="verde" icon={CheckIcon} onClick={() => void marcar(i, "comprou")}>
                        Comprou
                      </Acao>
                      <Acao cor="rosa" icon={XIcon} onClick={() => void marcar(i, "desistiu")}>
                        Sem interesse
                      </Acao>
                    </>
                  ) : (
                    <Acao cor="violeta" icon={RotateCcwIcon} onClick={() => void marcar(i, "ativo")}>
                      Ainda tem interesse
                    </Acao>
                  )}
                  {numeros.length >= 10 && (
                    <Acao cor="whats" icon={MessageCircleIcon} href={`https://wa.me/55${numeros}`} title="Abrir no WhatsApp" />
                  )}
                  <Acao cor="azul" icon={CopyIcon} onClick={() => void copiar(i)} title="Copiar resumo" />
                  <Acao cor="neutra" icon={PencilIcon} onClick={() => setForm({ editar: i })} title="Editar" />
                  <Acao cor="neutra" icon={Trash2Icon} onClick={() => void excluir(i)} title="Excluir" />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="overflow-y-auto sm:max-w-md">
          {form && (
            <FormInteressado
              inicial={form.editar}
              todos={todos}
              produtos={produtos}
              onFechar={() => setForm(null)}
              onSalvar={(dados) => executar(() => salvarInteressado(dados, bateriaTexto), form.editar ? "Registro atualizado" : "Interessado cadastrado")}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Tracejado e âmbar quando é "qualquer": dá para bater o olho e ver quem não tem exigência */
function Selo({ icon: Icon, qualquer, children }: { icon: typeof PaletteIcon; qualquer: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("flex items-center gap-1 rounded-full border px-2 py-0.5", qualquer ? "border-dashed border-amber-400/60 bg-amber-400/10 text-amber-300" : "border-violet-500/50 bg-violet-500/15 text-violet-200")}>
      <Icon className="size-3" /> {children}
    </span>
  )
}

const CORES_ACAO = {
  verde: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20",
  rosa: "border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20",
  violeta: "border-violet-500/40 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20",
  whats: "border-green-500/40 bg-green-500/10 text-green-300 hover:bg-green-500/20",
  azul: "border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20",
  neutra: "border-border text-muted-foreground hover:bg-muted/50",
}

/** Botão de ação do cartão: cor suave por tipo; sem texto vira só o ícone */
function Acao({ cor, icon: Icon, children, href, onClick, title }: { cor: keyof typeof CORES_ACAO; icon: typeof CheckIcon; children?: React.ReactNode; href?: string; onClick?: () => void; title?: string }) {
  const classe = cn("flex h-8 shrink-0 items-center gap-1 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors", children ? "grow justify-center px-2" : "w-8 justify-center", CORES_ACAO[cor])
  const dentro = (
    <>
      <Icon className={cn("size-3.5 shrink-0", children && "hidden min-[400px]:block")} /> {children}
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

function Alternar({ ligado, onClick, children }: { ligado: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ligado}
      onClick={onClick}
      className={cn("shrink-0 rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground", ligado && "border-solid border-amber-400/60 bg-amber-400/15 text-amber-300")}
    >
      {children}
    </button>
  )
}

function FormInteressado({
  inicial,
  todos,
  produtos,
  onFechar,
  onSalvar,
}: {
  inicial: Interessado | null
  todos: Interessado[]
  produtos: ProdutoBrick[]
  onFechar: () => void
  onSalvar: (dados: Omit<Interessado, "id"> & { id?: number }) => Promise<boolean>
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
  const [rapido, setRapido] = useState(() => {
    try {
      return localStorage.getItem(MODO_RAPIDO) !== "nao"
    } catch {
      return true
    }
  })
  const mudarRapido = (v: boolean) => {
    setRapido(v)
    try {
      localStorage.setItem(MODO_RAPIDO, v ? "sim" : "nao")
    } catch {
      /* sem armazenamento: vale só agora */
    }
  }
  const [caixa, setCaixa] = useState<Caixa>(inicial?.caixa ?? "tanto_faz")
  const [data, setData] = useState(inicial?.data ?? hojeISO())
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "")
  const [salvando, setSalvando] = useState(false)

  // Este número já apareceu antes? (outros pedidos e compras já feitas) — só informa, não impede
  const chave = chaveTelefone(telefone)
  const anteriores = useMemo(() => (chave ? todos.filter((i) => i.id !== inicial?.id && chaveTelefone(i.telefone) === chave) : []), [chave, todos, inicial])
  const compras = useMemo(() => (chave ? produtos.filter((p) => p.status === "vendido" && chaveTelefone(p.comprador_contato) === chave) : []), [chave, produtos])

  // "85" → "85%"; "90+" ou "90%+" → "90%+"
  const nBateria = Number(bateria.replace(/\D/g, ""))
  const bateriaFinal = nBateria >= 1 && nBateria <= 100 ? `${nBateria}%${bateria.includes("+") ? "+" : ""}` : null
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
          <div className="grid gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-2 text-xs text-sky-100">
            <p className="font-medium">Este contato já falou com você antes:</p>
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
              <button type="button" onClick={() => setNome(anteriores[0].nome!)} className="justify-self-start text-sky-300 underline underline-offset-2">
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
          <div className="flex gap-2">
            <Alternar ligado={qualquerCor} onClick={() => setQualquerCor(!qualquerCor)}>
              Qualquer cor
            </Alternar>
            <Input id="in-cor" autoComplete="off" value={qualquerCor ? "" : cor} onChange={(e) => (setCor(e.target.value), setQualquerCor(false))} placeholder={qualquerCor ? "sem preferência" : "Ex.: preto"} className="min-w-0" />
          </div>
          <Atalhos opcoes={CORES} valor={qualquerCor ? "" : cor} onEscolher={(c) => (setCor(c), setQualquerCor(false))} />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="in-bat">Saúde da bateria</Label>
            <button
              type="button"
              aria-pressed={rapido}
              onClick={() => mudarRapido(!rapido)}
              className={cn("flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-medium text-muted-foreground", rapido && "border-solid border-sky-400/60 bg-sky-400/15 text-sky-300")}
            >
              <ZapIcon className="size-3" /> Rápido
            </button>
          </div>
          <div className="flex gap-2">
            <Alternar ligado={qualquerBateria} onClick={() => setQualquerBateria(!qualquerBateria)}>
              Qualquer bateria
            </Alternar>
            <Input
              id="in-bat"
              inputMode="numeric"
              autoComplete="off"
              value={qualquerBateria ? "" : bateria}
              onChange={(e) => (setBateria(e.target.value.replace(/[^\d%+]/g, "").slice(0, 5)), setQualquerBateria(false))}
              onBlur={() => bateriaFinal && setBateria(bateriaFinal)}
              placeholder={qualquerBateria ? "sem exigência" : "Ex.: 85% ou 90%+"}
              className="min-w-0"
            />
          </div>
          <Atalhos opcoes={rapido ? BATERIAS_RAPIDAS : BATERIAS_UMA_A_UMA} valor={qualquerBateria ? "" : bateria} onEscolher={(b) => (setBateria(b), setQualquerBateria(false))} />
          <p className="text-[11px] text-muted-foreground">{rapido ? "Faixas: “90%+” é de 90% para cima." : "De 1 em 1: a porcentagem exata."}</p>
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
        <div className="grid gap-1.5">
          <Label htmlFor="in-data">Pediu em</Label>
          <Input id="in-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="in-obs">Observação</Label>
          <Input id="in-obs" autoComplete="off" value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: paga à vista, quer até R$ 2.500" />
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
            void onSalvar({
              ...(inicial ? { id: inicial.id } : {}),
              nome: nome.trim() || null,
              telefone: soNumeros(telefone) || null,
              modelo: modelo.trim(),
              giga: giga.trim() || null,
              cor: qualquerCor ? null : cor.trim(),
              bateria: qualquerBateria ? null : bateriaFinal,
              caixa,
              data,
              observacao: observacao.trim() || null,
              status: inicial?.status ?? "ativo",
              resolvido_em: inicial?.resolvido_em ?? null,
            })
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
