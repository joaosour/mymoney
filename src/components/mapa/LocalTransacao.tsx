// Local da transação: mini mapa no fim da tela de detalhes e a janela para escolher o lugar
// (buscar pelo nome, tocar no mapa ou usar a localização do aparelho).
import { lazy, Suspense, useEffect, useState } from "react"
import { CrosshairIcon, HistoryIcon, MapPinIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { dataLonga } from "@/lib/datas"
import { recarregarTudo } from "@/lib/desfazer"
import { formatarHora, temColunaLocal } from "@/lib/hora"
import { supabase } from "@/lib/supabase"
import { useConfiguracoes } from "@/lib/api-extrato"
import { gravarPreferencia } from "@/lib/preferencias"
import type { Transacao } from "@/lib/tipos"
import { cn } from "@/lib/utils"
import type { Ponto } from "./Mapa"

const Mapa = lazy(() => import("./Mapa"))

type Local = Ponto & { nome: string }
type Resultado = Local & { detalhe: string; km?: number }

/** Pix, débito, crédito... (pela origem e pela descrição) */
export function tipoDaTransacao(t: Transacao) {
  const d = t.descricao.toLowerCase()
  if (t.cartao_id) return t.natureza === "estorno" ? "Estorno no crédito" : "Crédito"
  if (t.natureza === "pagamento_fatura") return "Pagamento de fatura"
  if (/\bpix\b/.test(d)) return "Pix"
  if (/d[eé]bito|nupay/.test(d)) return "Débito"
  if (/boleto/.test(d)) return "Boleto"
  if (t.natureza.startsWith("transferencia")) return "Transferência"
  return t.natureza === "receita" ? "Entrada" : "Saída"
}

// ---------- Busca de lugares (Photon / OpenStreetMap) ----------

// Último local salvo: a busca prioriza lugares perto dele (sua cidade)
const CHAVE_ULTIMO = "mymoney:ultimo-local"
function ultimoLocal(): Ponto | null {
  try {
    const v = localStorage.getItem(CHAVE_ULTIMO)
    return v ? (JSON.parse(v) as Ponto) : null
  } catch {
    return null
  }
}

type FeaturePhoton = {
  geometry: { coordinates: [number, number] }
  properties: { name?: string; street?: string; housenumber?: string; district?: string; city?: string; state?: string; country?: string }
}

function descrever(p: FeaturePhoton["properties"]) {
  const rua = [p.street, p.housenumber].filter(Boolean).join(", ")
  return [rua, p.district, p.city, p.state].filter(Boolean).join(" · ")
}

/** Distância em km entre dois pontos */
function distanciaKm(a: Ponto, b: Ponto) {
  const rad = (g: number) => (g * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

async function consultar(url: string): Promise<Resultado[]> {
  const r = await fetch(url)
  if (!r.ok) throw new Error("A busca de lugares não respondeu")
  const j = (await r.json()) as { features: FeaturePhoton[] }
  return j.features.map((f) => ({
    lat: f.geometry.coordinates[1],
    lon: f.geometry.coordinates[0],
    nome: f.properties.name ?? f.properties.street ?? "Lugar",
    detalhe: descrever(f.properties),
  }))
}

/** Lugares que você já salvou em transações com esse nome (mais usados primeiro) */
async function meusLugares(q: string, centro: Ponto | null): Promise<(Resultado & { vezes: number })[]> {
  if (!supabase) return []
  const termo = q.trim().replace(/[%_,()]/g, " ")
  const { data, error } = await supabase
    .from("transacoes")
    .select("local_nome, local_lat, local_lon")
    .not("local_lat", "is", null)
    .ilike("local_nome", `%${termo}%`)
    .limit(200)
  if (error || !data) return []
  const grupos = new Map<string, Resultado & { vezes: number }>()
  for (const r of data as { local_nome: string | null; local_lat: number; local_lon: number }[]) {
    const nome = (r.local_nome ?? "").trim()
    if (!nome) continue
    const k = `${nome.toLowerCase()}|${r.local_lat.toFixed(4)}|${r.local_lon.toFixed(4)}`
    const g = grupos.get(k)
    if (g) g.vezes++
    else grupos.set(k, { nome, lat: r.local_lat, lon: r.local_lon, detalhe: "", vezes: 1, km: centro ? distanciaKm(centro, { lat: r.local_lat, lon: r.local_lon }) : undefined })
  }
  return [...grupos.values()].sort((a, b) => b.vezes - a.vezes).slice(0, 5)
}

/** Raios oferecidos (km); 0 = sem limite */
export const RAIOS = [2, 5, 10, 25, 50, 0]

/**
 * Busca dentro do raio em volta do centro (sua localização): só lugares até `raioKm`, do mais
 * perto ao mais longe. Com raio 0, busca sem limite (mas ainda puxando para perto).
 */
async function buscarLugares(q: string, centro: Ponto | null, raioKm: number): Promise<Resultado[]> {
  const base = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}`
  if (!centro) return consultar(`${base}&limit=10`)
  const { lat, lon } = centro
  const vies = `&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&location_bias_scale=0.1&zoom=12`
  let lista: Resultado[]
  if (raioKm > 0) {
    // Caixa que cobre o círculo do raio
    const dLat = raioKm / 111
    const dLon = raioKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))
    lista = (await consultar(`${base}&limit=25${vies}&bbox=${lon - dLon},${lat - dLat},${lon + dLon},${lat + dLat}`)).filter(
      (r) => distanciaKm(centro, r) <= raioKm,
    )
  } else lista = await consultar(`${base}&limit=15${vies}`)
  return lista.map((r) => ({ ...r, km: distanciaKm(centro, r) })).sort((a, b) => a.km - b.km)
}

async function nomeDoPonto(p: Ponto): Promise<string> {
  try {
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${p.lat}&lon=${p.lon}`)
    const j = (await r.json()) as { features: FeaturePhoton[] }
    const f = j.features[0]
    if (!f) return "Ponto no mapa"
    return f.properties.name ?? (descrever(f.properties) || "Ponto no mapa")
  } catch {
    return "Ponto no mapa"
  }
}

// ---------- Cartão com o mini mapa (fim da tela de detalhes) ----------

export function CartaoLocal({ item }: { item: Transacao }) {
  const [local, setLocal] = useState<Local | null>(
    item.local_lat != null && item.local_lon != null ? { lat: item.local_lat, lon: item.local_lon, nome: item.local_nome ?? "" } : null,
  )
  const [escolhendo, setEscolhendo] = useState(false)
  const hora = formatarHora(item.hora)

  if (!temColunaLocal())
    return (
      <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
        <MapPinIcon className="mr-1 inline size-3.5" />
        Para guardar o local das transações, rode no Supabase a migração 20261201000200_local.sql.
      </p>
    )

  return (
    <section className="grid gap-2">
      <p className="text-sm font-medium">Local</p>
      {local ? (
        <div className="overflow-hidden rounded-xl border">
          <Suspense fallback={<div className="h-40 animate-pulse bg-muted/40" />}>
            <Mapa ponto={local} className="h-40 w-full" zoom={16} />
          </Suspense>
          <div className="flex items-start gap-2 p-3">
            <MapPinIcon className="mt-0.5 size-4 shrink-0 text-rose-400" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium break-words">{local.nome || "Ponto no mapa"}</p>
              <p className="text-xs text-muted-foreground">
                {tipoDaTransacao(item)} · {dataLonga(item.data)}
                {hora && ` · ${hora}`}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEscolhendo(true)}>
              Alterar
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEscolhendo(true)}
          className="flex items-center gap-2 rounded-xl border border-dashed p-3 text-left text-sm text-muted-foreground hover:bg-muted/30"
        >
          <MapPinIcon className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Definir onde foi
            <span className="block text-xs">
              {tipoDaTransacao(item)} · {dataLonga(item.data)}
              {hora && ` · ${hora}`}
            </span>
          </span>
        </button>
      )}
      {escolhendo && <EscolherLocalDialog item={item} inicial={local} onFechar={() => setEscolhendo(false)} onSalvo={setLocal} />}
    </section>
  )
}

// ---------- Janela de escolha ----------

function EscolherLocalDialog({
  item,
  inicial,
  onFechar,
  onSalvo,
}: {
  item: Transacao
  inicial: Local | null
  onFechar: () => void
  onSalvo: (l: Local | null) => void
}) {
  const [local, setLocal] = useState<Local | null>(inicial)
  const [busca, setBusca] = useState("")
  const raioPadrao = useConfiguracoes().data?.raioBusca ?? 10
  const [raioEscolhido, setRaioEscolhido] = useState<number | null>(null)
  const raio = raioEscolhido ?? raioPadrao
  // Sua localização atual: centro do raio da busca; sem local salvo, o mapa começa nela
  const [aqui, setAqui] = useState<Ponto | null>(null)
  const [situacaoLocalizacao, setSituacaoLocalizacao] = useState<"pegando" | "ok" | "negada">(navigator.geolocation ? "pegando" : "negada")
  const centro = aqui ?? ultimoLocal()
  const [resultados, setResultados] = useState<Resultado[] | null>(null)
  const [meus, setMeus] = useState<(Resultado & { vezes: number })[]>([])
  // Lugar criado por você (nome digitado): tocar no mapa só ajusta a posição, sem trocar o nome
  const [nomeProprio, setNomeProprio] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // Pega a localização ao abrir (o aparelho pede permissão na 1ª vez)
  useEffect(() => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude }
        setAqui(p)
        setSituacaoLocalizacao("ok")
        if (!inicial) setLocal((l) => l ?? { ...p, nome: "Você está aqui" })
      },
      () => setSituacaoLocalizacao("negada"),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Busca enquanto digita (espera parar de digitar); refaz quando a localização chega ou o raio muda
  const esperandoLocalizacao = situacaoLocalizacao === "pegando" && !centro
  useEffect(() => {
    const q = busca.trim()
    if (q.length < 3 || esperandoLocalizacao) return
    const t = setTimeout(() => {
      setBuscando(true)
      void meusLugares(q, centro).then(setMeus)
      buscarLugares(q, centro, raio)
        .then(setResultados)
        .catch((e: Error) => toast.error(e.message))
        .finally(() => setBuscando(false))
    }, 450)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca, aqui, raio, esperandoLocalizacao])
  // Quando a posição atual chega, troca "Você está aqui" pelo nome do lugar
  useEffect(() => {
    if (local?.nome !== "Você está aqui") return
    const p = { lat: local.lat, lon: local.lon }
    void nomeDoPonto(p).then((nome) => setLocal((l) => (l && l.lat === p.lat && l.lon === p.lon ? { ...p, nome } : l)))
  }, [local])

  const noMapa = async (p: Ponto) => {
    if (nomeProprio) return setLocal({ ...p, nome: nomeProprio })
    setLocal({ ...p, nome: "Buscando o nome…" })
    const nome = await nomeDoPonto(p)
    setLocal((l) => (l && l.lat === p.lat && l.lon === p.lon ? { ...p, nome } : l))
  }

  const minhaLocalizacao = () => {
    if (!navigator.geolocation) return toast.error("Este aparelho não informa a localização")
    navigator.geolocation.getCurrentPosition(
      (pos) => void noMapa({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => toast.error("Não foi possível pegar a localização", { description: "Verifique a permissão de localização do app." }),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function gravar(l: Local | null) {
    if (!supabase) return
    setSalvando(true)
    const { error } = await supabase
      .from("transacoes")
      .update({ local_nome: l?.nome ?? null, local_lat: l?.lat ?? null, local_lon: l?.lon ?? null })
      .eq("id", item.id)
    setSalvando(false)
    if (error) return toast.error("Não foi possível salvar o local", { description: error.message })
    toast.success(l ? "Local salvo" : "Local removido")
    if (l) gravarPreferencia(CHAVE_ULTIMO, JSON.stringify({ lat: Number(l.lat.toFixed(3)), lon: Number(l.lon.toFixed(3)) }))
    recarregarTudo()
    onSalvo(l)
    onFechar()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Onde foi?</DialogTitle>
          <DialogDescription>Busque o nome da loja ou do lugar, toque no mapa ou use a sua localização.</DialogDescription>
        </DialogHeader>

        <div className="flex gap-1.5">
          <div className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: Padaria Pão Quente, Shopping..." className="pl-9" />
          </div>
          <Button type="button" variant="outline" size="icon" aria-label="Usar minha localização" title="Minha localização" onClick={minhaLocalizacao}>
            <CrosshairIcon />
          </Button>
        </div>

        {/* Raio em volta de você (dá para trocar aqui; o padrão fica em Configurações) */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className={cn("flex items-center gap-1", situacaoLocalizacao === "negada" && !centro ? "text-amber-300" : "text-muted-foreground")}>
            <CrosshairIcon className="size-3.5" />
            {situacaoLocalizacao === "pegando" && !aqui
              ? "Pegando sua localização…"
              : aqui
                ? raio
                  ? `Num raio de ${raio} km de você`
                  : "Sem limite (mais perto primeiro)"
                : centro
                  ? `Sem sua localização: raio de ${raio || "∞"} km do último local salvo`
                  : "Sem localização: permita o acesso à localização para buscar por perto"}
          </span>
          <div className="ml-auto flex gap-0.5 rounded-lg border p-0.5">
            {RAIOS.map((km) => (
              <button
                key={km}
                type="button"
                onClick={() => setRaioEscolhido(km)}
                className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground", raio === km && "bg-primary text-primary-foreground")}
              >
                {km ? `${km}km` : "∞"}
              </button>
            ))}
          </div>
        </div>

        {busca.trim().length >= 3 && (
          <ul className="grid max-h-44 overflow-y-auto rounded-lg border">
            {buscando && <li className="px-3 py-2 text-xs text-muted-foreground">Buscando…</li>}
            {esperandoLocalizacao && <li className="px-3 py-2 text-xs text-muted-foreground">Esperando sua localização para buscar por perto…</li>}
            {meus.map((r, k) => (
              <li key={`meu-${k}`}>
                <button
                  type="button"
                  onClick={() => {
                    setNomeProprio(null)
                    setLocal(r)
                    setBusca("")
                    setResultados(null)
                    setMeus([])
                  }}
                  className="flex w-full items-start gap-2 border-b bg-violet-500/5 px-3 py-2 text-left text-sm hover:bg-muted/40"
                >
                  <HistoryIcon className="mt-0.5 size-3.5 shrink-0 text-violet-300" />
                  <span className="min-w-0">
                    <span className="block break-words">{r.nome}</span>
                    <span className="block text-xs break-words text-muted-foreground">
                      Seu lugar · usado {r.vezes}x
                      {r.km != null && ` · ${r.km < 1 ? `${Math.round(r.km * 1000)} m` : `${r.km.toFixed(1).replace(".", ",")} km`}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {!buscando && resultados?.length === 0 && meus.length === 0 && (
              <li className="px-3 py-2 text-xs text-muted-foreground">
                {raio && centro ? `Nada num raio de ${raio} km. Aumente o raio ou tente outro nome.` : "Nada encontrado. Tente outro nome ou toque no mapa."}
              </li>
            )}
            {resultados?.map((r, k) => (
              <li key={`${r.lat},${r.lon},${k}`}>
                <button
                  type="button"
                  onClick={() => {
                    setLocal(r)
                    setBusca("")
                    setResultados(null)
                  }}
                  className="flex w-full items-start gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted/40"
                >
                  <MapPinIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block break-words">{r.nome}</span>
                    <span className="block text-xs break-words text-muted-foreground">
                      {r.km != null && <span className="font-medium text-sky-300">{r.km < 1 ? `${Math.round(r.km * 1000)} m` : `${r.km.toFixed(1).replace(".", ",")} km`}</span>}
                      {r.km != null && r.detalhe && " · "}
                      {r.detalhe}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {/* Não achou? Cria o lugar com o nome digitado e marca no mapa */}
            {!buscando && !esperandoLocalizacao && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    const nome = busca.trim().replace(/^./, (c) => c.toUpperCase())
                    setNomeProprio(nome)
                    const p = local ?? centro
                    setLocal(p ? { lat: p.lat, lon: p.lon, nome } : null)
                    setBusca("")
                    setResultados(null)
                    setMeus([])
                    toast(`Toque no mapa onde fica “${nome}”`, { description: "O nome fica como você digitou." })
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-sky-300 hover:bg-muted/40"
                >
                  <PlusIcon className="size-3.5 shrink-0" />
                  <span className="min-w-0 break-words">Criar “{busca.trim()}” e marcar no mapa</span>
                </button>
              </li>
            )}
          </ul>
        )}

        <div className="overflow-hidden rounded-xl border">
          <Suspense fallback={<div className="h-64 animate-pulse bg-muted/40" />}>
            <Mapa ponto={local} onEscolher={(p) => void noMapa(p)} circulo={centro && raio ? { centro, km: raio } : null} className="h-64 w-full" />
          </Suspense>
        </div>
        <p className={cn("text-sm", !local && "text-muted-foreground")}>
          <MapPinIcon className="mr-1 inline size-4 text-rose-400" />
          {local ? local.nome : nomeProprio ? `Toque no mapa onde fica “${nomeProprio}”` : "Nenhum ponto escolhido ainda"}
          {nomeProprio && local && <span className="ml-1 text-xs text-muted-foreground">(toque no mapa para ajustar)</span>}
        </p>

        <DialogFooter className="flex-row flex-wrap">
          {inicial && (
            <Button type="button" variant="ghost" className="mr-auto text-destructive" disabled={salvando} onClick={() => void gravar(null)}>
              <Trash2Icon /> Remover
            </Button>
          )}
          <Button type="button" disabled={!local || salvando} onClick={() => void gravar(local)}>
            {salvando ? "Salvando..." : "Salvar local"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
