import { ConfigNotificacoes } from "@/components/Lembretes"
import { temRascunhoParaReabrir } from "@/lib/rascunhoRapida"
import { ChevronDownIcon } from "lucide-react"
import { gravarPreferencia } from "@/lib/preferencias"
import { aplicarModoTelaIos, ID_ROLAGEM, lerModoTelaIos, medidaFaixa, type ModoTelaIos as ModoTelaIosTipo } from "@/lib/rolagem"
import { ConfigBotoesSalvar, ConfigTelaInicial, ConfigConfirmarPrevisto, ConfigDataAoConfirmar, ConfigTemposAvisos, ConfigVelocidadeLetreiro, ConfigVoltarPrevisto } from "@/components/ConfigConfirmacoes"
import { supabase } from "@/lib/supabase"
import { useQueryClient } from "@tanstack/react-query"
import { Switch } from "@/components/ui/switch"
import { FILTROS_EXTRATO, ordemFiltros } from "@/lib/api-extrato"
import { DeslizarConfig } from "./ConfigDeslizar"
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import { RAIOS } from "@/components/mapa/LocalTransacao"
import { useState } from "react"
import { useNavigate } from "react-router"
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CheckIcon,
  CreditCardIcon,
  LandmarkIcon,
  ImageUpIcon,
  PencilIcon,
  PlusIcon,
  TagsIcon,
  Trash2Icon,
  UserRoundIcon,
  WalletIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { CornerDownRightIcon, EllipsisVerticalIcon, FolderTreeIcon, MergeIcon, SlidersHorizontalIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { arrumarNome, chaveNome, useCriarCategoria, useUnificarCategorias } from "@/lib/categorias"
import { IconeCategoria } from "@/lib/icones"
import { GaleriaIcones } from "@/components/GaleriaIcones"
import { BuscaLogo } from "@/components/BuscaLogo"
import { DOMINIO_DO_BANCO } from "@/data/marcas"
import { logoDoLink, otimizarLogo, pesoKb } from "@/lib/logoBanco"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { arvoreDeCategorias } from "@/lib/tipos"

const SEM_PAI = "__principal__"
import { SeletorModo } from "@/components/Modo"
import { FormConfigClassificacao } from "@/pages/classificar/ConfigClassificacao"
import { ConfigAdicaoRapida } from "@/components/ConfigAdicaoRapida"

import { BANCOS, BancoLogo, ImagemBanco, useBancos, visualDoLogo, type InfoBanco } from "@/components/BancoLogo"
import { CampoBanco, CampoEntidade } from "@/components/campos"
import { MoneyInput } from "@/components/MoneyInput"
import { PageHeader } from "@/components/layout/PageHeader"
import { DESCRICOES } from "@/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCartoes } from "@/lib/api"
import {
  useCategoriasTodas,
  useExcluirBanco,
  useSalvarBanco,
  useSalvarCategoria,
  useSalvarConta,
  type CategoriaCompleta,
} from "@/lib/api-config"
import { useConfiguracoes, useCriarConta, useSalvarConfiguracao } from "@/lib/api-extrato"
import { AgrupamentoBrickConfig, OrdemNavegacaoConfig } from "./ConfigBrickENavegacao"
import { AtalhoConfigConfig, ColarConfig, ImportarConfig, PosicaoAcoesConfig, VendaTransacaoConfig } from "./ConfigFormularios"
import { useContas } from "@/lib/api-lancamentos"
import { dataCurta } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { normalizar } from "@/lib/importacao/comum"
import type { Cartao, Conta, Entidade } from "@/lib/tipos"
import { cn } from "@/lib/utils"

import { CartaoDialog } from "../faturas/CartaoForm"

type Secao = "preferencias" | "contas" | "cartoes" | "categorias" | "bancos" | "perfil"

const SECOES: { id: Secao; rotulo: string; icon: typeof WalletIcon }[] = [
  { id: "preferencias", rotulo: "Preferências", icon: SlidersHorizontalIcon },
  { id: "contas", rotulo: "Contas", icon: WalletIcon },
  { id: "cartoes", rotulo: "Cartões", icon: CreditCardIcon },
  { id: "categorias", rotulo: "Categorias", icon: TagsIcon },
  { id: "bancos", rotulo: "Bancos", icon: LandmarkIcon },
  { id: "perfil", rotulo: "Perfil", icon: UserRoundIcon },
]

export function ConfiguracoesPage() {
  const navigate = useNavigate()
  // Atalhos de outras telas: /configuracoes?secao=preferencias
  const [secao, setSecao] = useState<Secao>(() => {
    const s = new URLSearchParams(window.location.search).get("secao")
    return s && SECOES.some((x) => x.id === s) ? (s as Secao) : "preferencias"
  })
  return (
    <>
      <PageHeader titulo="Configurações" descricao={DESCRICOES.configuracoes}>
      <div className="trilho -mx-4 px-4 pb-0.5 md:mx-0 md:px-0">
        <ToggleGroup type="single" variant="outline" value={secao} onValueChange={(v) => v && setSecao(v as Secao)}>
          {SECOES.map(({ id, rotulo, icon: Icon }) => (
            <ToggleGroupItem key={id} value={id} className="gap-1.5 px-3">
              <Icon className="size-4" /> {rotulo}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      </PageHeader>
      {temRascunhoParaReabrir() && (
        <div className="mb-3 flex min-w-0 items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2.5 text-sm">
          <span className="min-w-0 flex-1">A adição rápida que você estava preenchendo continua guardada.</span>
          <Button size="sm" onClick={() => navigate(-1)}>
            Voltar para ela
          </Button>
        </div>
      )}
      {secao === "preferencias" && <SecaoPreferencias />}
      {secao === "contas" && <SecaoContas />}
      {secao === "cartoes" && <SecaoCartoes />}
      {secao === "categorias" && <SecaoCategorias />}
      {secao === "bancos" && <SecaoBancos />}
      {secao === "perfil" && <SecaoPerfil />}
    </>
  )
}

// ---------------- Contas ----------------

function SecaoContas() {
  const contas = useContas()
  const [editando, setEditando] = useState<Conta | "nova" | null>(null)
  if (contas.isLoading) return <Skeleton className="h-24 rounded-xl" />
  return (
    <div className="grid grid-cols-1 gap-3">
      {(contas.data ?? []).map((c) => (
        <Card key={c.id} className="py-0">
          <CardContent className="flex items-center gap-3 px-4 py-3">
            <BancoLogo banco={c.banco} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 truncate text-sm font-medium">
                {c.nome}
                {c.entidade_padrao === "empresa" && (
                  <Badge variant="outline" className="h-5 border-sky-500/40 px-1.5 text-sky-400">
                    Empresa
                  </Badge>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                Saldo inicial {formatarMoeda(c.saldo_inicial)} em {dataCurta(c.data_saldo_inicial)}/{c.data_saldo_inicial.slice(0, 4)}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setEditando(c)}>
              <PencilIcon /> Editar
            </Button>
          </CardContent>
        </Card>
      ))}
      <Button variant="outline" onClick={() => setEditando("nova")} className="justify-self-start">
        <PlusIcon /> Nova conta
      </Button>
      <p className="px-1 text-xs text-muted-foreground">
        O saldo inicial é o ponto de partida do “saldo hoje” e da projeção: o saldo real da conta no começo de um dia. Ao importar
        um extrato em PDF, o app sugere o saldo do começo do mês.
      </p>
      <Dialog open={!!editando} onOpenChange={(o) => !o && setEditando(null)}>
        <DialogContent className="sm:max-w-md">
          {editando && (
            <ContaForm
              key={editando === "nova" ? "nova" : editando.id}
              conta={editando === "nova" ? null : editando}
              onClose={() => setEditando(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ContaForm({ conta, onClose }: { conta: Conta | null; onClose: () => void }) {
  const salvar = useSalvarConta()
  const criar = useCriarConta()
  const config = useConfiguracoes()
  const [nome, setNome] = useState(conta?.nome ?? "")
  const [banco, setBanco] = useState(conta?.banco ?? "outro")
  const [entidade, setEntidade] = useState<Entidade>(conta?.entidade_padrao ?? "pessoal")
  const [saldo, setSaldo] = useState<number | null>(conta ? Math.abs(conta.saldo_inicial) : 0)
  const [negativo, setNegativo] = useState((conta?.saldo_inicial ?? 0) < 0)
  const [data, setData] = useState(conta?.data_saldo_inicial ?? config.data?.dataInicio ?? "2026-10-01")
  const valido = nome.trim() !== "" && !!data
  const salvando = salvar.isPending || criar.isPending

  async function enviar() {
    const dados = {
      nome: nome.trim(),
      banco,
      entidade_padrao: entidade,
      saldo_inicial: Math.abs(saldo ?? 0) * (negativo ? -1 : 1),
      data_saldo_inicial: data,
    }
    try {
      if (conta) await salvar.mutateAsync({ id: conta.id, ...dados })
      else await criar.mutateAsync(dados)
      toast.success(conta ? "Conta atualizada" : "Conta criada")
      onClose()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{conta ? "Editar conta" : "Nova conta"}</DialogTitle>
        <DialogDescription>Mudar o saldo inicial recalcula o saldo e a projeção.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="grid grid-cols-[1fr_10rem] gap-3">
          <div className="grid gap-2">
            <Label htmlFor="conta-nome">Nome</Label>
            <Input id="conta-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Mercado Pago" />
          </div>
          <div className="grid gap-2">
            <Label>Banco</Label>
            <CampoBanco valor={banco} onChange={setBanco} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label>Uso principal</Label>
          <CampoEntidade valor={entidade} onChange={setEntidade} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="conta-saldo">Saldo inicial</Label>
            <MoneyInput id="conta-saldo" value={saldo} onValueChange={setSaldo} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="conta-data">No começo do dia</Label>
            <Input id="conta-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>
        <ToggleGroup type="single" variant="outline" size="sm" value={negativo ? "neg" : "pos"} onValueChange={(v) => v && setNegativo(v === "neg")} className="w-full">
          <ToggleGroupItem value="pos" className="flex-1">
            Saldo positivo
          </ToggleGroupItem>
          <ToggleGroupItem value="neg" className="flex-1">
            Saldo negativo
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={() => void enviar()} disabled={!valido || salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}

// ---------------- Cartões ----------------

function SecaoCartoes() {
  const cartoes = useCartoes()
  const [editando, setEditando] = useState<Cartao | null>(null)
  const [novo, setNovo] = useState(false)
  if (cartoes.isLoading) return <Skeleton className="h-24 rounded-xl" />
  return (
    <div className="grid grid-cols-1 gap-3">
      {(cartoes.data ?? []).map((c) => (
        <Card key={c.id} className="py-0">
          <CardContent className="flex items-center gap-3 px-4 py-3">
            <BancoLogo banco={c.banco} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{c.nome}</p>
              <p className="text-xs text-muted-foreground">
                fecha dia {c.dia_fechamento} · vence dia {c.dia_vencimento}
                {c.limite ? ` · limite ${formatarMoeda(c.limite)}` : ""}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setEditando(c)}>
              <PencilIcon /> Editar
            </Button>
          </CardContent>
        </Card>
      ))}
      <Button variant="outline" onClick={() => setNovo(true)} className="justify-self-start">
        <PlusIcon /> Novo cartão
      </Button>
      <CartaoDialog
        cartao={editando}
        open={!!editando || novo}
        onOpenChange={(o) => {
          if (!o) {
            setEditando(null)
            setNovo(false)
          }
        }}
      />
    </div>
  )
}

// ---------------- Categorias ----------------

function SecaoCategorias() {
  const categorias = useCategoriasTodas()
  const salvar = useSalvarCategoria()
  const [tipo, setTipo] = useState<"despesa" | "receita">("despesa")
  const [nova, setNova] = useState("")
  const [paiNova, setPaiNova] = useState<string>(SEM_PAI)
  const [mostrarArquivadas, setMostrarArquivadas] = useState(false)
  const criar = useCriarCategoria()
  const unificar = useUnificarCategorias()
  const [unificando, setUnificando] = useState<CategoriaCompleta | null>(null)
  const [iconeDe, setIconeDe] = useState<CategoriaCompleta | null>(null)
  const qc = useQueryClient()

  // Árvore: categoria seguida das subcategorias
  const lista = arvoreDeCategorias((categorias.data ?? []).filter((c) => c.tipo === tipo && (mostrarArquivadas || c.ativa)))
  // Só categorias principais podem ser "mãe" (um nível de subcategoria)
  const maes = (categorias.data ?? []).filter((c) => c.tipo === tipo && c.ativa && !c.categoria_pai_id)
  const arquivadas = (categorias.data ?? []).filter((c) => c.tipo === tipo && !c.ativa).length

  async function executar(promessa: Promise<unknown>, ok: string) {
    try {
      await promessa
      toast.success(ok)
    } catch (e) {
      const msg = (e as Error).message
      toast.error("Não foi possível salvar", { description: msg.includes("duplicate") ? "Já existe uma categoria com esse nome." : msg })
    }
  }

  async function adicionar() {
    if (!arrumarNome(nova)) return
    try {
      const r = await criar.mutateAsync({ nome: nova, tipo, pai: paiNova === SEM_PAI ? null : paiNova })
      toast.success(r.jaExistia ? `“${r.nome}” já existe (igual ignorando maiúsculas e acentos)` : paiNova === SEM_PAI ? `Categoria “${r.nome}” criada` : `Subcategoria “${r.nome}” criada`)
      setNova("")
    } catch (e) {
      toast.error("Não foi possível criar", { description: (e as Error).message })
    }
  }

  // Vira subcategoria de `pai` (ou categoria principal). As subcategorias dela vão junto para `pai`.
  async function mover(c: CategoriaCompleta, pai: string | null) {
    const filhas = (categorias.data ?? []).filter((f) => f.categoria_pai_id === c.id)
    try {
      if (pai && filhas.length) {
        if (!supabase) throw new Error("Supabase não configurado")
        const { error } = await supabase.from("categorias").update({ categoria_pai_id: pai }).eq("categoria_pai_id", c.id)
        if (error) throw new Error(error.message)
      }
      await salvar.mutateAsync({ ...c, categoria_pai_id: pai })
      const destino = (categorias.data ?? []).find((m) => m.id === pai)
      toast.success(pai ? `“${c.nome}” agora é subcategoria de ${destino?.nome ?? "outra"}` : `“${c.nome}” agora é categoria principal`, {
        description: pai && filhas.length ? `${filhas.length} subcategoria(s) foram junto.` : undefined,
      })
      await qc.invalidateQueries({ queryKey: ["categorias"] })
    } catch (e) {
      toast.error("Não foi possível mover", { description: (e as Error).message })
    }
  }

  // Cria a categoria principal digitada (ou usa a que já existe com o nome) e move para ela
  async function criarEMover(c: CategoriaCompleta, nome: string) {
    try {
      const r = await criar.mutateAsync({ nome, tipo: c.tipo, pai: null })
      if (r.id === c.id) throw new Error("Escolha um nome diferente da própria categoria")
      await mover(c, r.id)
    } catch (e) {
      toast.error("Não foi possível criar", { description: (e as Error).message })
    }
  }

  // Renomear: nome arrumado e sem repetir outro já existente
  async function renomear(c: CategoriaCompleta, nome: string) {
    const arrumado = arrumarNome(nome)
    if (!arrumado || arrumado === c.nome) return
    const outra = (categorias.data ?? []).find((x) => x.tipo === c.tipo && x.id !== c.id && chaveNome(x.nome) === chaveNome(arrumado))
    if (outra) {
      toast.error(`Já existe “${outra.nome}”`, { description: "Use Unificar para juntar as duas." })
      return
    }
    await executar(salvar.mutateAsync({ ...c, nome: arrumado }), "Categoria renomeada")
  }

  // Possíveis duplicadas: mesmo nome ignorando maiúsculas e acentos
  const duplicadas = Object.values(
    (categorias.data ?? [])
      .filter((c) => c.tipo === tipo)
      .reduce<Record<string, CategoriaCompleta[]>>((g, c) => {
        const k = chaveNome(c.nome)
        ;(g[k] ??= []).push(c)
        return g
      }, {}),
  ).filter((g) => g.length > 1)

  async function unificarGrupo(grupo: CategoriaCompleta[]) {
    // Fica a mais usada; as outras vão para ela
    const [destino, ...resto] = [...grupo].sort((a, b) => b.usos - a.usos)
    try {
      let n = 0
      for (const o of resto) n += await unificar.mutateAsync({ origem: o.id, destino: destino.id })
      toast.success(`Unificadas em “${destino.nome}”`, { description: `${n} lançamento(s) movido(s)` })
    } catch (e) {
      toast.error("Não foi possível unificar", { description: (e as Error).message })
    }
  }

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={tipo} onValueChange={(v) => v && setTipo(v as typeof tipo)}>
          <ToggleGroupItem value="despesa">Despesas</ToggleGroupItem>
          <ToggleGroupItem value="receita">Receitas</ToggleGroupItem>
        </ToggleGroup>
        {arquivadas > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setMostrarArquivadas(!mostrarArquivadas)} className="text-muted-foreground">
            {mostrarArquivadas ? "Esconder arquivadas" : `Ver arquivadas (${arquivadas})`}
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-3">
        <form
          className="grid gap-2 sm:grid-cols-[1fr_220px_auto]"
          onSubmit={(e) => {
            e.preventDefault()
            void adicionar()
          }}
        >
          <Input placeholder={`Nova categoria de ${tipo}`} value={nova} onChange={(e) => setNova(e.target.value)} />
          <Select value={paiNova} onValueChange={setPaiNova}>
            <SelectTrigger className="w-full" aria-label="Subcategoria de">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_PAI}>Categoria principal</SelectItem>
              {maes.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  Subcategoria de {m.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" disabled={!nova.trim() || salvar.isPending}>
            <PlusIcon /> Criar
          </Button>
        </form>
        {duplicadas.length > 0 && (
          <div className="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <p className="font-medium text-amber-200">Possíveis categorias repetidas</p>
            {duplicadas.map((g) => (
              <div key={g[0].id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-muted-foreground">{g.map((c) => `“${c.nome}” (${c.usos})`).join(" · ")}</span>
                <Button size="sm" variant="outline" disabled={unificar.isPending} onClick={() => void unificarGrupo(g)}>
                  <MergeIcon /> Unificar
                </Button>
              </div>
            ))}
          </div>
        )}
        {categorias.isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <ul className="divide-y rounded-lg border">
            {lista.map((c) => (
              <LinhaCategoria
                key={c.id}
                categoria={c}
                nivel={c.nivel}
                maes={maes.filter((m) => m.id !== c.id)}
                temFilhas={(categorias.data ?? []).some((f) => f.categoria_pai_id === c.id)}
                onMover={(pai) => void mover(c, pai)}
                onCriarEMover={(nome) => void criarEMover(c, nome)}
                onRenomear={(nome) => void renomear(c, nome)}
                onUnificar={() => setUnificando(c)}
                onIcone={() => setIconeDe(c)}
                onArquivar={() =>
                  void executar(salvar.mutateAsync({ ...c, ativa: !c.ativa }), c.ativa ? "Categoria arquivada" : "Categoria reativada")
                }
              />
            ))}
          </ul>
        )}
        <GaleriaIcones categoria={iconeDe} onFechar={() => setIconeDe(null)} />
        <UnificarDialog
          origem={unificando}
          opcoes={(categorias.data ?? []).filter((c) => c.tipo === tipo && c.ativa && c.id !== unificando?.id)}
          ocupado={unificar.isPending}
          onFechar={() => setUnificando(null)}
          onConfirmar={async (destino) => {
            const origem = unificando!
            try {
              const n = await unificar.mutateAsync({ origem: origem.id, destino: destino.id })
              toast.success(`“${origem.nome}” unificada em “${destino.nome}”`, { description: `${n} lançamento(s) movido(s)` })
              setUnificando(null)
            } catch (e) {
              toast.error("Não foi possível unificar", { description: (e as Error).message })
            }
          }}
        />
        <p className="text-xs text-muted-foreground">
          Subcategorias (ex.: Alimentação › Feira) somam junto da categoria nos gráficos. O botão de pasta transforma uma categoria em
          subcategoria de outra. Categorias arquivadas somem das listas de escolha, mas continuam nos lançamentos antigos.
        </p>
      </CardContent>
    </Card>
  )
}

function LinhaCategoria({
  categoria: c,
  nivel,
  maes,
  temFilhas,
  onMover,
  onRenomear,
  onArquivar,
  onUnificar,
  onIcone,
  onCriarEMover,
}: {
  categoria: CategoriaCompleta
  nivel: 0 | 1
  maes: CategoriaCompleta[]
  temFilhas: boolean
  onMover: (pai: string | null) => void
  onRenomear: (nome: string) => void
  onArquivar: () => void
  onUnificar: () => void
  onIcone: () => void
  onCriarEMover: (nome: string) => void
}) {
  const [movendo, setMovendo] = useState(false)
  const [editando, setEditando] = useState(false)
  const [nome, setNome] = useState(c.nome)
  return (
    <li className={cn("flex items-center gap-2 px-3 py-2", !c.ativa && "opacity-60", nivel === 1 && "pl-8")}>
      {editando ? (
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (nome.trim() && nome.trim() !== c.nome) onRenomear(nome.trim())
            setEditando(false)
          }}
        >
          <Input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} className="h-8" />
          <Button type="submit" size="icon-sm" aria-label="Salvar nome">
            <CheckIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancelar"
            onClick={() => {
              setNome(c.nome)
              setEditando(false)
            }}
          >
            <XIcon />
          </Button>
        </form>
      ) : (
        <>
          <button type="button" onClick={onIcone} aria-label={`Trocar o ícone de ${c.nome}`} className="shrink-0 rounded-lg ring-primary hover:ring-1">
            <IconeCategoria icone={c.icone} nome={c.nome} className="size-7" />
          </button>
          <span className={cn("min-w-0 flex-1 truncate text-sm", nivel === 0 && "font-medium")}>
            {nivel === 1 && <span className="mr-1 text-muted-foreground">↳</span>}
            {c.nome}
          </span>
          {!c.ativa && <Badge variant="outline">arquivada</Badge>}
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {c.usos} uso{c.usos === 1 ? "" : "s"}
          </span>
          {/* Ações num menu só, para caber no celular */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Ações de ${c.nome}`} className="shrink-0">
                <EllipsisVerticalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setEditando(true)}>
                <PencilIcon /> Renomear
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onUnificar}>
                <MergeIcon /> Unificar com outra…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {c.categoria_pai_id ? (
                <>
                  <DropdownMenuItem onSelect={() => onMover(null)}>
                    <FolderTreeIcon /> Transformar em categoria
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setMovendo(true)}>
                    <CornerDownRightIcon /> Mover para outra categoria…
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onSelect={() => setMovendo(true)}>
                  <CornerDownRightIcon /> Transformar em subcategoria…
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onArquivar}>
                {c.ativa ? <ArchiveIcon /> : <ArchiveRestoreIcon />} {c.ativa ? "Arquivar" : "Reativar"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      {movendo && (
        <MoverCategoriaDialog
          categoria={c}
          maes={maes.filter((m) => m.id !== c.categoria_pai_id)}
          temFilhas={temFilhas}
          onFechar={() => setMovendo(false)}
          onMover={(pai) => {
            setMovendo(false)
            onMover(pai)
          }}
          onCriarEMover={(nome) => {
            setMovendo(false)
            onCriarEMover(nome)
          }}
        />
      )}
    </li>
  )
}

/** Escolher a categoria "mãe": vira subcategoria dela (as subcategorias desta vão junto). */
function MoverCategoriaDialog({
  categoria: c,
  maes,
  temFilhas,
  onFechar,
  onMover,
  onCriarEMover,
}: {
  categoria: CategoriaCompleta
  maes: CategoriaCompleta[]
  temFilhas: boolean
  onFechar: () => void
  onMover: (pai: string) => void
  onCriarEMover: (nome: string) => void
}) {
  const [busca, setBusca] = useState("")
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const q = chaveNome(busca)
  const nomeNovo = arrumarNome(busca)
  const lista = maes.filter((m) => !q || chaveNome(m.nome).includes(q)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  const destino = maes.find((m) => m.id === escolhida)
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{c.categoria_pai_id ? `Mover “${c.nome}”` : `“${c.nome}” como subcategoria`}</DialogTitle>
          <DialogDescription>
            Escolha a categoria em que “{c.nome}” vai ficar.
            {temFilhas && " As subcategorias dela vão junto para a categoria escolhida."} Os registros continuam com ela.
          </DialogDescription>
        </DialogHeader>
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar ou criar categoria" autoCapitalize="sentences" />
        <div className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto">
          {lista.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setEscolhida(m.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm text-muted-foreground",
                escolhida === m.id && "border-violet-400 bg-violet-500 text-white",
              )}
            >
              {m.nome}
            </button>
          ))}
          {lista.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma categoria com esse nome.</p>}
        </div>
        {/* Não achou: cria a categoria digitada e já move para ela */}
        {nomeNovo && !maes.some((m) => chaveNome(m.nome) === chaveNome(nomeNovo)) && chaveNome(nomeNovo) !== chaveNome(c.nome) && (
          <button
            type="button"
            onClick={() => onCriarEMover(nomeNovo)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-emerald-500/50 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300 hover:bg-emerald-500/15"
          >
            <PlusIcon className="size-4" /> Criar categoria “{nomeNovo}” e mover “{c.nome}” para ela
          </button>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!escolhida} onClick={() => escolhida && onMover(escolhida)}>
            {destino ? `Mover para ${destino.nome}` : "Escolha a categoria"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------- Bancos ----------------

const IMPORTACAO: Record<string, string> = {
  nubank: "Fatura CSV · extrato CSV/PDF",
  mercadopago: "Extrato PDF",
  santander: "Fatura PDF",
  bradesco: "Fatura PDF",
}

function SecaoBancos() {
  const bancos = useBancos()
  const cartoes = useCartoes()
  const contas = useContas()
  const excluir = useExcluirBanco()
  const [editando, setEditando] = useState<InfoBanco | "novo" | null>(null)
  // Bancos usados por contas/cartões que ainda não estão na tabela (ex.: Flash, que vem da lista
  // fixa): aparecem aqui para dar para personalizar; salvar cadastra de vez.
  const cadastrados = bancos.data ?? []
  const emUsoIds = new Set([...(cartoes.data ?? []), ...(contas.data ?? [])].map((c) => c.banco))
  const lista = [...cadastrados, ...BANCOS.filter((b) => emUsoIds.has(b.id) && !cadastrados.some((c) => c.id === b.id))].sort(
    (a, b) => Number(a.id === "outro") - Number(b.id === "outro") || a.nome.localeCompare(b.nome),
  )

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">Bancos</CardTitle>
        <Button variant="outline" size="sm" onClick={() => setEditando("novo")}>
          <PlusIcon /> Novo banco
        </Button>
      </CardHeader>
      <CardContent>
        <ul className="divide-y rounded-lg border">
          {lista.map((b) => {
            const nCartoes = (cartoes.data ?? []).filter((c) => c.banco === b.id).length
            const nContas = (contas.data ?? []).filter((c) => c.banco === b.id).length
            const emUso = nCartoes + nContas > 0
            return (
              <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                <BancoLogo banco={b.id} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{b.nome}</p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      IMPORTACAO[b.id],
                      nCartoes ? `${nCartoes} cartão${nCartoes > 1 ? "es" : ""}` : null,
                      nContas ? `${nContas} conta${nContas > 1 ? "s" : ""}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "sem uso"}
                  </p>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label="Editar banco" onClick={() => setEditando(b)}>
                  <PencilIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Excluir banco"
                  disabled={emUso || b.id === "outro"}
                  title={emUso ? "Em uso por contas ou cartões" : undefined}
                  onClick={() =>
                    excluir
                      .mutateAsync(b.id)
                      .then(() => toast.success("Banco excluído"))
                      .catch((e: Error) => toast.error("Não foi possível excluir", { description: e.message }))
                  }
                >
                  <Trash2Icon />
                </Button>
              </li>
            )
          })}
        </ul>
      </CardContent>
      <Dialog open={!!editando} onOpenChange={(o) => !o && setEditando(null)}>
        <DialogContent className="sm:max-w-sm">
          {editando && (
            <BancoForm key={editando === "novo" ? "novo" : editando.id} banco={editando === "novo" ? null : editando} onClose={() => setEditando(null)} />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function BancoForm({ banco, onClose }: { banco: InfoBanco | null; onClose: () => void }) {
  const salvar = useSalvarBanco()
  const [nome, setNome] = useState(banco?.nome ?? "")
  const [sigla, setSigla] = useState(banco?.sigla ?? "")
  const [cor, setCor] = useState(banco?.cor ?? "#3F3F46")
  const [texto, setTexto] = useState(banco?.texto ?? "#FFFFFF")
  const id = banco?.id ?? normalizar(nome).replace(/[^a-z0-9]/g, "")
  const valido = nome.trim() !== "" && sigla.trim() !== "" && id !== ""
  // Aparência: sigla ou logo (salvo nas configurações)
  const config = useConfiguracoes()
  const salvarConfig = useSalvarConfiguracao()
  const visualAtual = config.data?.bancosVisual ?? {}
  const padraoDominio = banco ? DOMINIO_DO_BANCO[banco.id] : undefined
  const [modo, setModo] = useState<"sigla" | "logo">(visualAtual[id]?.modo ?? (padraoDominio ? "logo" : "sigla"))
  const [dominio, setDominio] = useState<string | null>(visualAtual[id]?.dominio ?? padraoDominio ?? null)
  const [buscando, setBuscando] = useState(false)
  // Imagem própria (já reduzida), cor de fundo e encaixe do logo
  const [imagem, setImagem] = useState<string | null>(visualAtual[id]?.imagem ?? null)
  const [fundo, setFundo] = useState<string | null>(visualAtual[id]?.fundo ?? null)
  const [margem, setMargem] = useState<boolean | null>(visualAtual[id]?.margem ?? null)
  const [link, setLink] = useState("")
  const [lendo, setLendo] = useState(false)
  const temLogo = modo === "logo" && (!!imagem || !!dominio)
  const previa = temLogo
    ? visualDoLogo({ modo: "logo", dominio: dominio ?? undefined, imagem: imagem ?? undefined, fundo: fundo ?? undefined, margem: margem ?? undefined }, undefined, nome)
    : null

  async function usarImagem(origem: () => Promise<string>) {
    setLendo(true)
    try {
      const img = await origem()
      setImagem(img)
      setBuscando(false)
      setLink("")
      toast.success(`Imagem pronta (${pesoKb(img)} kB)`)
    } catch (e) {
      toast.error("Não deu para usar essa imagem", { description: `${(e as Error).message}. Salve a imagem no aparelho e use “Enviar imagem”.` })
    } finally {
      setLendo(false)
    }
  }

  /** Campo "site ou link": um endereço de imagem é baixado e reduzido; só o site usa o ícone dele */
  function usarLink() {
    const t = link.trim()
    const semProtocolo = t.replace(/^https?:\/\//, "")
    if (semProtocolo.includes("/") && semProtocolo.split("/").slice(1).join("/") !== "") {
      void usarImagem(() => logoDoLink(/^https?:\/\//.test(t) ? t : `https://${t}`))
      return
    }
    setImagem(null)
    setDominio(semProtocolo.split("/")[0])
    setBuscando(false)
    setLink("")
  }

  async function enviar() {
    try {
      await salvarConfig.mutateAsync({
        chave: "bancos_visual",
        valor: {
          ...visualAtual,
          [id]: temLogo
            ? {
                modo,
                ...(dominio ? { dominio } : {}),
                ...(imagem ? { imagem } : {}),
                ...(fundo ? { fundo } : {}),
                ...(margem != null ? { margem } : {}),
              }
            : { modo: "sigla" },
        },
      })
      await salvar.mutateAsync({ id, nome: nome.trim(), sigla: sigla.trim(), cor, cor_texto: texto })
      toast.success(banco ? "Banco atualizado" : "Banco cadastrado")
      onClose()
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{banco ? "Editar banco" : "Novo banco"}</DialogTitle>
        <DialogDescription>Nome e como ele aparece nas listas: sigla colorida ou logo.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="flex items-center gap-3">
          {previa ? (
            <ImagemBanco key={previa.src} {...previa} nome={nome} className="size-11 rounded-xl" />
          ) : (
            <span
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
              style={{ backgroundColor: cor, color: texto }}
            >
              {sigla || "?"}
            </span>
          )}
          <div className="grid flex-1 gap-2">
            <Label htmlFor="banco-nome">Nome</Label>
            <Input id="banco-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: PicPay" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="banco-sigla">Sigla</Label>
            <Input id="banco-sigla" maxLength={4} value={sigla} onChange={(e) => setSigla(e.target.value)} placeholder="pp" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="banco-cor">Cor</Label>
            <Input id="banco-cor" type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="h-9 p-1" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="banco-texto">Texto</Label>
            <Input id="banco-texto" type="color" value={texto} onChange={(e) => setTexto(e.target.value)} className="h-9 p-1" />
          </div>
        </div>
        <div className="grid gap-2">
          <Label>Aparência nas listas</Label>
          <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
            {(["sigla", "logo"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setModo(m)
                  if (m === "logo" && !dominio) setBuscando(true)
                }}
                className={cn("rounded-lg py-1.5 text-sm font-medium text-muted-foreground", modo === m && "bg-primary text-primary-foreground")}
              >
                {m === "sigla" ? "Sigla colorida" : "Logo"}
              </button>
            ))}
          </div>
          {modo === "logo" && (
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">
                  {imagem ? `Imagem enviada (${pesoKb(imagem)} kB)` : dominio ? `Logo de ${dominio}` : "Escolha um logo ou envie uma imagem"}
                </span>
                <span className="flex shrink-0 gap-1.5">
                  <Button asChild type="button" variant="outline" size="sm" disabled={lendo}>
                    <label className="cursor-pointer">
                      <ImageUpIcon /> {lendo ? "Lendo..." : "Enviar imagem"}
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          e.target.value = ""
                          if (f) void usarImagem(() => otimizarLogo(f))
                        }}
                      />
                    </label>
                  </Button>
                  {!buscando && (imagem || dominio) && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setBuscando(true)}>
                      Buscar
                    </Button>
                  )}
                </span>
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                A imagem enviada é reduzida para 160 px e fica salva com as suas configurações. Pode ser grande: o app otimiza.
              </p>
              {(buscando || (!dominio && !imagem)) && (
                <>
                  <BuscaLogo
                    termoInicial={nome}
                    escolhido={imagem ? null : dominio}
                    formato="rounded-xl"
                    onEscolher={(d) => {
                      setImagem(null)
                      setDominio(d)
                      setBuscando(false)
                    }}
                  />
                  <div className="grid gap-1.5">
                    <Label htmlFor="banco-link">Não achou? Site do banco ou link de uma imagem</Label>
                    <div className="flex gap-2">
                      <Input id="banco-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="ex.: flashapp.com.br" inputMode="url" autoCapitalize="none" />
                      <Button type="button" variant="secondary" disabled={!link.includes(".") || lendo} onClick={usarLink}>
                        Usar
                      </Button>
                    </div>
                  </div>
                </>
              )}
              {previa && (
                <div className="grid gap-2 rounded-lg border p-2.5">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="banco-fundo" className="flex-1">
                      Cor de fundo do logo
                    </Label>
                    {(fundo || margem != null) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setFundo(null)
                          setMargem(null)
                        }}
                      >
                        Padrão
                      </Button>
                    )}
                    <Input id="banco-fundo" type="color" value={previa.fundo} onChange={(e) => setFundo(e.target.value)} className="h-9 w-14 p-1" />
                  </div>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
                    {([false, true] as const).map((m) => (
                      <button
                        key={String(m)}
                        type="button"
                        onClick={() => setMargem(m)}
                        className={cn("rounded-lg py-1.5 text-sm font-medium text-muted-foreground", previa.margem === m && "bg-primary text-primary-foreground")}
                      >
                        {m ? "Com margem" : "Preencher"}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    {(["size-6 rounded-md", "size-9 rounded-lg", "size-11 rounded-xl"] as const).map((t) => (
                      <ImagemBanco key={t + previa.src} {...previa} nome={nome} className={t} />
                    ))}
                    <span>Como aparece nas listas</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={() => void enviar()} disabled={!valido || salvar.isPending}>
          {salvar.isPending ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  )
}

// ---------------- Perfil ----------------

function SecaoPerfil() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  if (config.isLoading) return <Skeleton className="h-40 rounded-xl" />
  return <PerfilForm key={`${config.data?.titular}|${config.data?.dataInicio}`} titular={config.data?.titular ?? ""} dataInicio={config.data?.dataInicio ?? "2026-10-01"} salvar={salvar} />
}

function PerfilForm({
  titular: titularInicial,
  dataInicio: dataInicial,
  salvar,
}: {
  titular: string
  dataInicio: string
  salvar: ReturnType<typeof useSalvarConfiguracao>
}) {
  const [titular, setTitular] = useState(titularInicial)
  const [dataInicio, setDataInicio] = useState(dataInicial)
  const sujo = titular !== titularInicial || dataInicio !== dataInicial

  async function enviar() {
    try {
      await salvar.mutateAsync({ chave: "titular", valor: titular.trim() || null })
      await salvar.mutateAsync({ chave: "data_inicio", valor: dataInicio })
      toast.success("Perfil salvo")
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message })
    }
  }

  return (
    <Card className="gap-3">
      <CardContent className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="perfil-nome">Seu nome completo</Label>
          <Input id="perfil-nome" value={titular} onChange={(e) => setTitular(e.target.value)} placeholder="Como aparece no banco" />
          <p className="text-xs text-muted-foreground">
            Usado para reconhecer Pix entre as suas próprias contas (viram transferência, não receita/despesa). É preenchido sozinho na
            primeira importação de extrato em PDF.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="perfil-inicio">O app começa em</Label>
          <Input id="perfil-inicio" type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} className="w-48" />
          <p className="text-xs text-muted-foreground">Movimentos de extratos antes desta data ficam de fora da importação.</p>
        </div>
        <Button onClick={() => void enviar()} disabled={!sujo || salvar.isPending} className="justify-self-start">
          {salvar.isPending ? "Salvando..." : "Salvar"}
        </Button>
      </CardContent>
    </Card>
  )
}

function SecaoPreferencias() {
  return (
    <div className="grid gap-3">
      <GrupoConfig id="lancar" titulo="Lançar e confirmar" descricao="Adição rápida, previstos, datas, botões de salvar e de colar">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Adição rápida</CardTitle>
            <p className="text-xs text-muted-foreground">Formulário de um campo por vez para lançar rápido, na conta ou no cartão.</p>
          </CardHeader>
          <CardContent>
            <ConfigAdicaoRapida />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Confirmar previstos pela adição rápida</CardTitle>
            <p className="text-xs text-muted-foreground">Enquanto digita a descrição, o app mostra os previstos parecidos para confirmar.</p>
          </CardHeader>
          <CardContent>
            <ConfigConfirmarPrevisto />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Ao confirmar um previsto (qualquer tela)</CardTitle>
            <p className="text-xs text-muted-foreground">Quando a data dele não é a de hoje: perguntar se muda para hoje, sempre usar hoje ou manter a data.</p>
          </CardHeader>
          <CardContent>
            <ConfigDataAoConfirmar />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Ao voltar um confirmado para previsto</CardTitle>
            <p className="text-xs text-muted-foreground">O que fazer com a data (a que estava prevista antes de confirmar) e com a hora.</p>
          </CardHeader>
          <CardContent>
            <ConfigVoltarPrevisto />
          </CardContent>
        </Card>
        <ConfigBotoesSalvar />
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Botão de colar</CardTitle>
            <p className="text-xs text-muted-foreground">Nos campos de texto dos formulários (compra, venda, aparelho, lançamentos...): um “Colar” ao tocar no campo e/ou um ícone fixo dentro dele.</p>
          </CardHeader>
          <CardContent>
            <ColarConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Importar arquivo</CardTitle>
            <p className="text-xs text-muted-foreground">Extrato em OFX, CSV ou PDF (Extrato → Importar): o que fazer com o que já está lançado no app.</p>
          </CardHeader>
          <CardContent>
            <ImportarConfig />
          </CardContent>
        </Card>
      </GrupoConfig>
      <GrupoConfig id="avisos" titulo="Avisos e Início" descricao="Tempo dos avisos, faixa de alertas e movimentações recentes">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Tempo dos avisos</CardTitle>
            <p className="text-xs text-muted-foreground">Quanto tempo os avisos com botão ficam na tela antes de sumir (dá para fechar antes tocando neles).</p>
          </CardHeader>
          <CardContent>
            <ConfigTemposAvisos />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Faixa de alertas do Início</CardTitle>
            <p className="text-xs text-muted-foreground">Velocidade do texto que passa na faixa de pendências / diferenças com o banco.</p>
          </CardHeader>
          <CardContent>
            <ConfigVelocidadeLetreiro />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Movimentações recentes (Início)</CardTitle>
            <p className="text-xs text-muted-foreground">O que aparece na lista de movimentações recentes ao abrir o Início.</p>
          </CardHeader>
          <CardContent>
            <OrigemRecentesConfig />
          </CardContent>
        </Card>
        <ConfigNotificacoes />
      </GrupoConfig>
      <GrupoConfig id="extrato" titulo="Extrato e classificação" descricao="Filtros, deslizar, aplicar categoria e classificação">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Filtros do Extrato</CardTitle>
            <p className="text-xs text-muted-foreground">A ordem em que os filtros aparecem no topo do Extrato.</p>
          </CardHeader>
          <CardContent>
            <OrdemFiltrosConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Deslizar registros</CardTitle>
            <p className="text-xs text-muted-foreground">Extrato, Lançamentos e Faturas: até 4 ações de cada lado, na ordem que quiser. Deslize curto mostra os botões; deslize longo faz a 1ª.</p>
          </CardHeader>
          <CardContent>
            <DeslizarConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Aplicar categoria sozinho</CardTitle>
            <p className="text-xs text-muted-foreground">
              Ao escolher a categoria (deslizando no extrato ou em vários registros), o botão Aplicar enche e salva sozinho depois deste
              tempo. “Esperar” para a contagem.
            </p>
          </CardHeader>
          <CardContent className="grid gap-3">
            <TempoAplicarConfig />
            <FecharTecladoConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Modo de classificação</CardTitle>
            <p className="text-xs text-muted-foreground">Campos e fila da tela “Classificar despesas”.</p>
          </CardHeader>
          <CardContent>
            <FormConfigClassificacao />
          </CardContent>
        </Card>
      </GrupoConfig>
      <GrupoConfig id="app" titulo="App e aparelho" descricao="Modo geral, barra do iPhone, busca de lugares e atalho de configurações">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Modo geral do app</CardTitle>
            <p className="text-xs text-muted-foreground">
              Isola o app inteiro: Pessoal esconde o que é da empresa (marcado como Empresa ou iPhone) e Empresa esconde o pessoal —
              saldos, cartões, faturas, extrato, lançamentos e projeção. O saldo informado de cada conta fica com o uso padrão dela
              (ex.: Mercado Pago = empresa). Também dá para trocar na tela de Início.
            </p>
          </CardHeader>
          <CardContent>
            <SeletorModo />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Barra de navegação no iPhone</CardTitle>
            <p className="text-xs text-muted-foreground">
              No app instalado, o iPhone às vezes deixa uma faixa embaixo da barra. Desça a barra até encostar na borda; se ela começar a
              sumir, volte um pouco. “Medir a tela” mostra os números para acertar isso de vez.
            </p>
          </CardHeader>
          <CardContent>
            <AjusteBarraConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Busca de lugares (local das transações)</CardTitle>
            <p className="text-xs text-muted-foreground">Raio em volta da sua localização atual: só aparecem lugares dentro dele. Dá para mudar na própria tela do mapa.</p>
          </CardHeader>
          <CardContent>
            <RaioBuscaConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Botões Cancelar / Salvar dos formulários</CardTitle>
            <p className="text-xs text-muted-foreground">Flutuante: a barra fica sempre visível, logo acima do teclado. No fim: os botões ficam depois do último campo (role até eles).</p>
          </CardHeader>
          <CardContent>
            <PosicaoAcoesConfig />
          </CardContent>
        </Card>
        <ConfigTelaInicial />
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Atalho de configurações</CardTitle>
            <p className="text-xs text-muted-foreground">Botão de engrenagem nas áreas que dá para personalizar, para ver e mudar as opções sem sair da tela.</p>
          </CardHeader>
          <CardContent>
            <AtalhoConfigConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Ordem e nomes dos botões</CardTitle>
            <p className="text-xs text-muted-foreground">Escolha o que fica na barra de baixo (até 6, além do “Mais”), a ordem no “Mais”, o nome de cada tela e como a legenda aparece quando falta espaço.</p>
          </CardHeader>
          <CardContent>
            <OrdemNavegacaoConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Brick: agrupamento das listas</CardTitle>
            <p className="text-xs text-muted-foreground">Como Vendas e Investimentos abrem. Nas telas há um botão para trocar na hora.</p>
          </CardHeader>
          <CardContent>
            <AgrupamentoBrickConfig />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Brick: transação da venda</CardTitle>
            <p className="text-xs text-muted-foreground">O que já vem preenchido ao lançar o recebimento de uma venda (depois de registrar a venda).</p>
          </CardHeader>
          <CardContent>
            <VendaTransacaoConfig />
          </CardContent>
        </Card>
      </GrupoConfig>
    </div>
  )
}

/** Grupo recolhível de preferências (começa fechado; lembra o que ficou aberto nesta visita) */
const gruposAbertos = new Set<string>()
function GrupoConfig({ id, titulo, descricao, children }: { id: string; titulo: string; descricao: string; children: import("react").ReactNode }) {
  const [aberto, setAberto] = useState(() => gruposAbertos.has(id))
  const alternar = () => {
    setAberto((v) => {
      if (v) gruposAbertos.delete(id)
      else gruposAbertos.add(id)
      return !v
    })
  }
  return (
    <section className="grid min-w-0 gap-3">
      <button type="button" onClick={alternar} aria-expanded={aberto} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left shadow-sm shadow-black/40">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{titulo}</span>
          <span className="block text-xs text-muted-foreground">{descricao}</span>
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && <div className="grid min-w-0 gap-3 border-l-2 border-primary/30 pl-3">{children}</div>}
    </section>
  )
}

/** Escolhe a categoria que vai receber os lançamentos da outra (unificar). */
function UnificarDialog({
  origem,
  opcoes,
  ocupado,
  onFechar,
  onConfirmar,
}: {
  origem: CategoriaCompleta | null
  opcoes: CategoriaCompleta[]
  ocupado: boolean
  onFechar: () => void
  onConfirmar: (destino: CategoriaCompleta) => void
}) {
  const [busca, setBusca] = useState("")
  const [destino, setDestino] = useState<CategoriaCompleta | null>(null)
  const q = chaveNome(busca)
  const lista = arvoreDeCategorias(opcoes).filter((c) => !q || chaveNome(c.rotulo).includes(q))
  return (
    <Dialog
      open={!!origem}
      onOpenChange={(o) => {
        if (!o) {
          setBusca("")
          setDestino(null)
          onFechar()
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Unificar “{origem?.nome}”</DialogTitle>
          <DialogDescription>
            Os {origem?.usos ?? 0} lançamento(s) de “{origem?.nome}” passam para a categoria escolhida, e “{origem?.nome}” é apagada.
            Subcategorias dela vão junto.
          </DialogDescription>
        </DialogHeader>
        <Input placeholder="Buscar categoria" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <ul className="grid max-h-72 min-w-0 grid-cols-1 gap-1 overflow-y-auto">
          {lista.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setDestino(c)}
                className={cn(
                  "flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm",
                  destino?.id === c.id ? "border-primary bg-primary/10" : "hover:bg-muted/50",
                  c.nivel === 1 && "pl-6 text-violet-200",
                )}
              >
                <span className="truncate">{c.nivel ? `↳ ${c.rotulo}` : c.nome}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.usos}</span>
              </button>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={!destino || ocupado} onClick={() => destino && onConfirmar(destino)}>
            {destino ? `Unificar em “${destino.nome}”` : "Escolha a categoria"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function OrigemRecentesConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const atual = config.data?.origemRecentes ?? "conta"
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl border p-1">
      {(
        [
          ["conta", "Só conta"],
          ["cartao", "Só cartão"],
          ["tudo", "Tudo"],
        ] as const
      ).map(([v, r]) => (
        <button
          key={v}
          type="button"
          onClick={() =>
            salvar
              .mutateAsync({ chave: "movimentos_origem", valor: v })
              .then(() => toast.success("Preferência salva"))
              .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
          }
          className={cn("rounded-lg py-1.5 text-sm font-medium text-muted-foreground", atual === v && "bg-primary text-primary-foreground")}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

function AjusteBarraConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const atual = config.data?.ajusteBarra ?? 0
  const mudar = (v: number) => {
    const n = Math.max(-40, Math.min(80, v))
    // Mostra na hora; grava logo em seguida
    document.documentElement.style.setProperty("--ajuste-barra", `${n}px`)
    salvar.mutate({ chave: "ajuste_barra", valor: n })
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => mudar(atual - 4)} disabled={atual <= -40}>
        Subir
      </Button>
      <span className="min-w-20 text-center text-sm tabular-nums">{atual} px</span>
      <Button variant="outline" size="sm" onClick={() => mudar(atual + 4)} disabled={atual >= 80}>
        Descer
      </Button>
      {atual !== 0 && (
        <Button variant="ghost" size="sm" onClick={() => mudar(0)}>
          Zerar
        </Button>
      )}
      <ModoTelaIos />
      <MedidaBarra />
    </div>
  )
}

/** Correções para a faixa do iOS 26: testar cada uma no iPhone e ficar com a que funcionar */
function ModoTelaIos() {
  const [modo, setModo] = useState<ModoTelaIosTipo>(() => lerModoTelaIos())
  const escolher = (m: ModoTelaIosTipo) => {
    setModo(m)
    gravarPreferencia("mymoney:modo-tela-ios", m)
    aplicarModoTelaIos(m)
    toast.success(m === "normal" ? "Modo normal" : `Correção ${m} ligada`, { description: "Veja se a barra encostou na borda de baixo." })
  }
  return (
    <div className="grid basis-full gap-1.5 border-t pt-2">
      <p className="text-sm">Modo da tela no iPhone</p>
      <div className="flex flex-wrap gap-1">
        {(
          [
            ["normal", "Normal"],
            ["1", "Correção 1"],
            ["2", "Correção 2"],
            ["3", "Correção 3"],
          ] as [ModoTelaIosTipo, string][]
        ).map(([v, r]) => (
          <button
            key={v}
            type="button"
            onClick={() => escolher(v)}
            className={cn("rounded-lg border px-2.5 py-1.5 text-xs font-medium text-muted-foreground", modo === v && "border-primary bg-primary text-primary-foreground")}
          >
            {r}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        No iPhone instalado, a Correção 1 já vem ligada (resolve a faixa do iOS 26). As outras ficam para o caso de alguma atualização do iOS
        mudar o comportamento.
      </p>
    </div>
  )
}

/** Números medidos (para acertar a barra no iPhone): o usuário copia e manda */
function MedidaBarra() {
  const [texto, setTexto] = useState("")
  const medir = () => {
    const sonda = document.createElement("div")
    sonda.style.cssText = "position:fixed;top:0;left:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden"
    document.body.appendChild(sonda)
    const cs = getComputedStyle(sonda)
    const topo = cs.paddingTop
    const base = cs.paddingBottom
    sonda.remove()
    const raiz = document.getElementById(ID_ROLAGEM)?.closest(".fixed")?.getBoundingClientRect()
    const nav = document.querySelector("nav.z-40")?.getBoundingClientRect()
    const m = medidaFaixa()
    setTexto(
      [
        `instalado=${m.instalado}`,
        `screen=${screen.width}x${screen.height}`,
        `inner=${window.innerWidth}x${window.innerHeight}`,
        `client=${document.documentElement.clientHeight}`,
        `vv=${Math.round(window.visualViewport?.height ?? 0)}`,
        `safeTop=${topo} safeBottom=${base}`,
        `raiz=${Math.round(raiz?.top ?? 0)}..${Math.round(raiz?.bottom ?? 0)}`,
        `nav=${Math.round(nav?.top ?? 0)}..${Math.round(nav?.bottom ?? 0)}`,
      ].join(" | "),
    )
  }
  return (
    <div className="grid basis-full gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" onClick={medir}>
          Medir a tela
        </Button>
        {texto && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              void navigator.clipboard
                .writeText(texto)
                .then(() => toast.success("Copiado"))
                .catch(() => toast.error("Não foi possível copiar"))
            }
          >
            Copiar
          </Button>
        )}
      </div>
      {texto && <p className="text-[11px] break-all text-muted-foreground">{texto}</p>}
    </div>
  )
}

function RaioBuscaConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const atual = config.data?.raioBusca ?? 10
  return (
    <div className="flex flex-wrap gap-1">
      {RAIOS.map((km) => (
        <button
          key={km}
          type="button"
          onClick={() =>
            salvar
              .mutateAsync({ chave: "raio_busca_km", valor: km })
              .then(() => toast.success(km ? `Busca num raio de ${km} km` : "Busca sem limite de distância"))
              .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
          }
          className={cn("rounded-lg border px-3 py-1.5 text-sm font-medium text-muted-foreground", atual === km && "border-primary bg-primary text-primary-foreground")}
        >
          {km ? `${km} km` : "Sem limite"}
        </button>
      ))}
    </div>
  )
}

export function TempoAplicarConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const atual = config.data?.tempoAplicar ?? 2.5
  const gravar = (v: number) =>
    salvar
      .mutateAsync({ chave: "tempo_aplicar", valor: v })
      .then(() => toast.success(v ? `Aplica sozinho em ${String(v).replace(".", ",")} s` : "Não aplica sozinho (só no botão)"))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
  return (
    <div className="flex flex-wrap gap-1">
      {[1, 1.5, 2, 2.5, 3, 4, 5, 0].map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => gravar(v)}
          className={cn("rounded-lg border px-3 py-1.5 text-sm font-medium text-muted-foreground tabular-nums", atual === v && "border-primary bg-primary text-primary-foreground")}
        >
          {v ? `${String(v).replace(".", ",")} s` : "Desligado"}
        </button>
      ))}
    </div>
  )
}

export function FecharTecladoConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const ligado = config.data?.fecharTecladoCategoria ?? true
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>
        Ao escolher ou criar pela busca, fechar o teclado e rolar até os botões
        <span className="block text-xs text-muted-foreground">Assim você vê o Aplicar enchendo e pode tocar em Esperar/Cancelar.</span>
      </span>
      <Switch
        checked={ligado}
        onCheckedChange={(v) =>
          salvar
            .mutateAsync({ chave: "fechar_teclado_categoria", valor: v })
            .then(() => toast.success("Preferência salva"))
            .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
        }
      />
    </label>
  )
}

export function OrdemFiltrosConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const ordem = config.data?.ordemFiltrosExtrato ?? ordemFiltros(null)
  const mover = (k: number, d: number) => {
    const l = [...ordem]
    const j = k + d
    if (j < 0 || j >= l.length) return
    ;[l[k], l[j]] = [l[j], l[k]]
    salvar.mutate({ chave: "ordem_filtros_extrato", valor: l })
  }
  return (
    <div className="grid gap-2">
      <ul className="divide-y rounded-lg border">
        {ordem.map((id, k) => (
          <li key={id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
            <span className="w-5 text-xs text-muted-foreground tabular-nums">{k + 1}</span>
            <span className="min-w-0 flex-1 truncate">{FILTROS_EXTRATO.find((f) => f.id === id)?.nome}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Subir" disabled={k === 0} onClick={() => mover(k, -1)}>
              <ArrowUpIcon />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Descer" disabled={k === ordem.length - 1} onClick={() => mover(k, 1)}>
              <ArrowDownIcon />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => salvar.mutate({ chave: "ordem_filtros_extrato", valor: null })}>
        Restaurar ordem padrão
      </Button>
    </div>
  )
}
