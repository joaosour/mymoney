// Quando a adição rápida abre junto com o app: manual (sempre ou nunca) ou automático (só fora dos
// locais cadastrados, como a casa).
import { lazy, Suspense, useEffect, useState } from "react"
import { CrosshairIcon, Loader2Icon, MapPinIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ADICAO_RAPIDA_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigAdicaoRapida } from "@/lib/api-extrato"
import { ondeEstou, pegarPosicao, RAIO_PADRAO, RAIOS_LOCAL, textoDistancia, type LocalConhecido, type PontoGeo } from "@/lib/locais"
import { cn } from "@/lib/utils"

const Mapa = lazy(() => import("@/components/mapa/Mapa"))

function Opcoes<T extends string>({ opcoes, valor, onChange }: { opcoes: readonly (readonly [T, string])[]; valor: T; onChange: (v: T) => void }) {
  return (
    <div className={cn("grid gap-1 rounded-xl border p-1", opcoes.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {opcoes.map(([v, r]) => (
        <button
          key={v}
          type="button"
          aria-pressed={valor === v}
          onClick={() => onChange(v)}
          className={cn("rounded-lg px-2 py-1.5 text-sm font-medium text-muted-foreground", valor === v && "bg-primary text-primary-foreground")}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

export function ConfigAbertura() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const c = config.data?.adicaoRapida ?? ADICAO_RAPIDA_PADRAO
  const locais = c.locais ?? []
  const automatico = c.quando === "local"
  const [editando, setEditando] = useState<LocalConhecido | "novo" | null>(null)
  const [teste, setTeste] = useState<string | null>(null)
  const [testando, setTestando] = useState(false)

  const gravar = (novo: Partial<ConfigAdicaoRapida>, msg?: string) =>
    salvar
      .mutateAsync({ chave: "adicao_rapida", valor: { ...c, ...novo } })
      .then(() => {
        setTeste(null)
        if (msg) toast.success(msg)
        return true
      })
      .catch((e: Error) => {
        toast.error("Não foi possível salvar", { description: e.message })
        return false
      })

  async function testar() {
    setTestando(true)
    try {
      const { situacao: s, posicao } = await ondeEstou(locais, 0)
      if (s)
        setTeste(
          s.onde === "dentro"
            ? `Você está em ${s.local.nome}: o formulário não abre.`
            : s.onde === "fora"
              ? `Você está a ${textoDistancia(s.metros)} de ${s.local.nome}: o formulário abre.`
              : `Localização imprecisa (erro de ${textoDistancia(posicao.precisao)}) perto de ${s.local.nome}: na dúvida, não abre. Ligue a “localização precisa” ou ajuste o raio.`,
        )
    } catch (e) {
      setTeste(`${(e as Error).message}. Assim, o formulário ${c.semLocal === "abrir" ? "abre" : "não abre"}.`)
    } finally {
      setTestando(false)
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-2">
        <p className="text-sm">Abrir junto com o app</p>
        <Opcoes
          opcoes={[
            ["manual", "Manual"],
            ["local", "Automático"],
          ]}
          valor={automatico ? "local" : "manual"}
          onChange={(v) => {
            void gravar({ quando: v }, v === "manual" ? "Agora quem decide é a chave" : locais.length ? "O formulário abre sozinho fora dos seus locais" : undefined)
            // Sem nenhum local o automático não tem como decidir: já pede o primeiro
            if (v === "local" && !locais.length) setEditando("novo")
          }}
        />
        <p className="text-xs text-muted-foreground">
          {automatico ? "Usa a localização: nos seus locais o app abre direto na tela; fora deles, já com o formulário." : "Você liga e desliga, aqui ou na chave do Início."}
        </p>
      </div>

      {!automatico ? (
        <Opcoes
          opcoes={[
            ["nao", "Não abrir"],
            ["conta", "Conta"],
            ["cartao", "Cartão"],
          ]}
          valor={c.abrir}
          onChange={(v) => void gravar({ abrir: v }, v === "nao" ? "O app abre direto no Início" : "A adição rápida vai abrir junto com o app")}
        />
      ) : (
        <>
          <div className="grid min-w-0 gap-1.5">
            <p className="text-sm">Não abrir quando eu estiver em</p>
            {locais.length === 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Cadastre pelo menos um local (ex.: sua casa). Até lá, o formulário não abre sozinho.</p>}
            {locais.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {locais.map((l) => (
                  <li key={l.id} className="flex min-w-0 items-center gap-2 py-1 pr-1 pl-3 text-sm">
                    <MapPinIcon className="size-4 shrink-0 text-sky-300" />
                    <span className="min-w-0 flex-1 break-words">
                      {l.nome} <span className="text-xs text-muted-foreground">· raio de {textoDistancia(l.raio)}</span>
                    </span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Editar ${l.nome}`} onClick={() => setEditando(l)}>
                      <PencilIcon />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remover ${l.nome}`} disabled={salvar.isPending} onClick={() => void gravar({ locais: locais.filter((x) => x.id !== l.id) }, `${l.nome} removido`)}>
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditando("novo")}>
                <PlusIcon /> Adicionar local
              </Button>
              {locais.length > 0 && (
                <Button variant="outline" size="sm" disabled={testando} onClick={() => void testar()}>
                  {testando ? <Loader2Icon className="animate-spin" /> : <CrosshairIcon />} Testar onde estou
                </Button>
              )}
            </div>
            {teste && (
              <p aria-live="polite" className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
                {teste}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <p className="text-sm">Fora deles, abrir em</p>
            <Opcoes
              opcoes={[
                ["conta", "Conta"],
                ["cartao", "Cartão"],
              ]}
              valor={c.modoLocal ?? "conta"}
              onChange={(v) => void gravar({ modoLocal: v })}
            />
          </div>
          <div className="grid gap-1.5">
            <p className="text-sm">Se a localização falhar</p>
            <Opcoes
              opcoes={[
                ["nao", "Não abrir"],
                ["abrir", "Abrir"],
              ]}
              valor={c.semLocal ?? "nao"}
              onChange={(v) => void gravar({ semLocal: v })}
            />
            <p className="text-xs text-muted-foreground">Sem permissão, sem sinal ou demorando demais. O app nunca espera pela localização para abrir.</p>
          </div>
        </>
      )}

      {editando && (
        <LocalDialog
          inicial={editando === "novo" ? null : editando}
          primeiro={!locais.length}
          onFechar={() => setEditando(null)}
          onSalvar={async (l) => {
            const existe = locais.some((x) => x.id === l.id)
            if (await gravar({ quando: "local", locais: existe ? locais.map((x) => (x.id === l.id ? l : x)) : [...locais, l] }, `${l.nome} salvo`)) setEditando(null)
          }}
        />
      )}
    </div>
  )
}

function LocalDialog({ inicial, primeiro, onFechar, onSalvar }: { inicial: LocalConhecido | null; primeiro: boolean; onFechar: () => void; onSalvar: (l: LocalConhecido) => Promise<void> }) {
  const [nome, setNome] = useState(inicial?.nome ?? (primeiro ? "Casa" : ""))
  const [ponto, setPonto] = useState<PontoGeo | null>(inicial)
  const [raio, setRaio] = useState(inicial?.raio ?? RAIO_PADRAO)
  const [erroGps, setErroGps] = useState<number | null>(null)
  const [pegando, setPegando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  async function usarAtual(soSeVazio = false) {
    setPegando(true)
    try {
      const p = await pegarPosicao({ precisa: true, espera: 12_000, idade: 0 })
      // Já tocou no mapa enquanto procurava: vale o toque
      setPonto((atual) => (soSeVazio && atual ? atual : { lat: p.lat, lon: p.lon }))
      setErroGps(p.precisao)
    } catch (e) {
      toast.error("Não foi possível pegar a localização", { description: `${(e as Error).message}, ou toque no mapa.` })
    } finally {
      setPegando(false)
    }
  }
  // Local novo: já começa onde você está
  useEffect(() => {
    if (!inicial) void usarAtual(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar local" : "Novo local"}</DialogTitle>
          <DialogDescription>Dentro do raio, o app abre sem o formulário. Toque no mapa para ajustar o ponto.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="local-nome">Nome</Label>
            <Input id="local-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Casa, Trabalho" autoCapitalize="sentences" />
          </div>
          <div className="overflow-hidden rounded-xl border">
            <Suspense fallback={<div className="h-56 animate-pulse bg-muted/40" />}>
              <Mapa
                ponto={ponto}
                onEscolher={(p) => {
                  setPonto(p)
                  setErroGps(null)
                }}
                enquadrar
                circulo={ponto ? { centro: ponto, km: raio / 1000 } : null}
                className="h-56 w-full"
              />
            </Suspense>
          </div>
          <Button type="button" variant="outline" size="sm" disabled={pegando} onClick={() => void usarAtual()}>
            {pegando ? <Loader2Icon className="animate-spin" /> : <CrosshairIcon />} {pegando ? "Pegando sua localização…" : "Usar onde estou agora"}
          </Button>
          {erroGps !== null && erroGps > raio / 2 && <p className="text-xs text-amber-300">Localização aproximada (erro de até {textoDistancia(erroGps)}): confira o ponto no mapa.</p>}
          <div className="grid gap-1.5">
            <p className="text-sm font-medium">Raio</p>
            <div className="grid grid-cols-7 gap-0.5 rounded-xl border p-1">
              {RAIOS_LOCAL.map((r) => (
                <button key={r} type="button" aria-pressed={raio === r} onClick={() => setRaio(r)} className={cn("rounded-lg py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground", raio === r && "bg-primary text-primary-foreground")}>
                  {r < 1000 ? `${r} m` : `${r / 1000} km`}
                </button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={!ponto || !nome.trim() || salvando}
            onClick={() => {
              setSalvando(true)
              void onSalvar({ id: inicial?.id ?? crypto.randomUUID(), nome: nome.trim(), lat: ponto!.lat, lon: ponto!.lon, raio }).finally(() => setSalvando(false))
            }}
          >
            {salvando ? "Salvando..." : "Salvar local"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
