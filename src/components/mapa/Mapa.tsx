// Mapa (MapLibre + OpenFreeMap, sem chave). Desenhado em vetor: fica nítido em qualquer tela e
// com textos legíveis. Carregado só quando um mapa aparece na tela.
import { useEffect, useRef } from "react"
import * as maplibregl from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
// O MapLibre desenha num "worker" separado: o Vite empacota ele num arquivo só e passamos o endereço
import urlDoWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"

maplibregl.setWorkerUrl(urlDoWorker)

export type Ponto = { lat: number; lon: number }

/** Centro do Brasil, para quando não há ponto ainda */
const BRASIL: Ponto = { lat: -14.2, lon: -51.9 }
const ESTILO = "https://tiles.openfreemap.org/styles/liberty"

function alfinete() {
  const el = document.createElement("div")
  el.style.cssText =
    "width:22px;height:22px;border-radius:9999px;background:#f43f5e;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)"
  return el
}

/**
 * Mapa com um ponto. Com `onEscolher`, tocar no mapa escolhe o ponto (e dá para arrastar e dar
 * zoom); sem ele, é só para ver (mini mapa parado).
 */
export default function Mapa({
  ponto,
  onEscolher,
  className,
  zoom = 16,
}: {
  ponto: Ponto | null
  onEscolher?: (p: Ponto) => void
  className?: string
  zoom?: number
}) {
  const div = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const marca = useRef<maplibregl.Marker | null>(null)
  const escolher = useRef(onEscolher)
  useEffect(() => {
    escolher.current = onEscolher
  })

  // Cria o mapa uma vez
  useEffect(() => {
    if (!div.current) return
    const interativo = !!escolher.current
    const m = new maplibregl.Map({
      container: div.current,
      style: ESTILO,
      center: ponto ? [ponto.lon, ponto.lat] : [BRASIL.lon, BRASIL.lat],
      zoom: ponto ? zoom : 3.5,
      interactive: interativo,
      attributionControl: { compact: true },
    })
    if (interativo) {
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right")
      m.on("click", (e: maplibregl.MapMouseEvent) => escolher.current?.({ lat: e.lngLat.lat, lon: e.lngLat.lng }))
    }
    // Créditos começam recolhidos (só o "i"), para não tampar o mapa
    m.on("load", () => div.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"))
    mapa.current = m
    // O mapa nasce dentro de um modal que ainda está animando: recalcula o tamanho
    const t = setTimeout(() => m.resize(), 300)
    return () => {
      clearTimeout(t)
      m.remove()
      mapa.current = null
      marca.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Atualiza o ponto
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    if (!ponto) {
      marca.current?.remove()
      marca.current = null
      return
    }
    const ll: [number, number] = [ponto.lon, ponto.lat]
    if (marca.current) marca.current.setLngLat(ll)
    else marca.current = new maplibregl.Marker({ element: alfinete() }).setLngLat(ll).addTo(m)
    m.easeTo({ center: ll, zoom: Math.max(m.getZoom(), zoom - 1), duration: 500 })
  }, [ponto, zoom])

  return <div ref={div} className={className} />
}
