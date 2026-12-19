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

/** Círculo (polígono de 64 lados) com raio em km */
function poligonoCirculo(c: Ponto, km: number) {
  const pontos: [number, number][] = []
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI
    const dLat = (km / 111) * Math.sin(a)
    const dLon = (km / (111 * Math.cos((c.lat * Math.PI) / 180))) * Math.cos(a)
    pontos.push([c.lon + dLon, c.lat + dLat])
  }
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [pontos] } }
}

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
  circulo,
  className,
  zoom = 16,
  enquadrar = false,
}: {
  ponto: Ponto | null
  onEscolher?: (p: Ponto) => void
  /** Círculo do raio de busca (em volta da sua localização) */
  circulo?: { centro: Ponto; km: number } | null
  className?: string
  zoom?: number
  /** O mapa acompanha o círculo: mostra o raio inteiro, mesmo com um ponto escolhido */
  enquadrar?: boolean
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
    if (enquadrar) return // quem move o mapa é o círculo
    m.easeTo({ center: ll, zoom: Math.max(m.getZoom(), zoom - 1), duration: 500 })
  }, [ponto, zoom, enquadrar])

  // Desenha (ou tira) o círculo do raio
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const desenhar = () => {
      const dados = circulo ? poligonoCirculo(circulo.centro, circulo.km) : { type: "FeatureCollection" as const, features: [] }
      const fonte = m.getSource("raio") as maplibregl.GeoJSONSource | undefined
      if (fonte) fonte.setData(dados)
      else {
        m.addSource("raio", { type: "geojson", data: dados })
        m.addLayer({ id: "raio-fundo", type: "fill", source: "raio", paint: { "fill-color": "#0ea5e9", "fill-opacity": 0.06 } })
        m.addLayer({ id: "raio-borda", type: "line", source: "raio", paint: { "line-color": "#0ea5e9", "line-width": 2, "line-dasharray": [2, 2] } })
      }
    }
    // Já desenhado: só atualiza. Senão espera o mapa sossegar ("load" só acontece uma vez)
    if (m.getSource("raio") || m.isStyleLoaded()) desenhar()
    else m.once("idle", desenhar)
    // Sem ponto escolhido (ou acompanhando o círculo): mostra a área do raio inteira
    if (circulo && (enquadrar || !ponto)) {
      const dLat = circulo.km / 111
      const dLon = circulo.km / (111 * Math.cos((circulo.centro.lat * Math.PI) / 180))
      m.fitBounds(
        [
          [circulo.centro.lon - dLon, circulo.centro.lat - dLat],
          [circulo.centro.lon + dLon, circulo.centro.lat + dLat],
        ],
        { padding: 16, duration: 0 },
      )
    }
    return () => void m.off("idle", desenhar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circulo?.centro.lat, circulo?.centro.lon, circulo?.km])

  return <div ref={div} className={className} />
}
