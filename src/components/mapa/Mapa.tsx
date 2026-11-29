// Mapa (Leaflet + OpenStreetMap/CARTO). Carregado só quando um mapa aparece na tela.
import { useEffect, useRef } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"

export type Ponto = { lat: number; lon: number }

/** Centro do Brasil, para quando não há ponto ainda */
const BRASIL: Ponto = { lat: -14.2, lon: -51.9 }

function camadaDeFundo() {
  // OpenStreetMap (sem chave). No tema escuro, as imagens ganham um filtro (ver index.css).
  return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 20,
    maxNativeZoom: 19,
    // Tela de alta densidade (iPhone): busca imagens de um nível acima, para ficar nítido
    detectRetina: true,
    className: "mapa-fundo",
  })
}

/**
 * Mapa com um ponto. Com `onEscolher`, tocar no mapa escolhe o ponto; sem ele, é só para ver
 * (mini mapa estático, sem arrastar).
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
  const mapa = useRef<L.Map | null>(null)
  const marca = useRef<L.CircleMarker | null>(null)
  const escolher = useRef(onEscolher)
  useEffect(() => {
    escolher.current = onEscolher
  })

  // Cria o mapa uma vez
  useEffect(() => {
    if (!div.current) return
    const interativo = !!escolher.current
    const m = L.map(div.current, {
      zoomControl: interativo,
      dragging: interativo,
      scrollWheelZoom: interativo,
      doubleClickZoom: interativo,
      touchZoom: interativo,
      boxZoom: false,
      keyboard: false,
      attributionControl: true,
    }).setView(ponto ? [ponto.lat, ponto.lon] : [BRASIL.lat, BRASIL.lon], ponto ? zoom : 4)
    camadaDeFundo().addTo(m)
    m.attributionControl.setPrefix(false)
    if (interativo) m.on("click", (e: L.LeafletMouseEvent) => escolher.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }))
    mapa.current = m
    // O mapa nasce dentro de um modal que ainda está animando: recalcula o tamanho
    const t = setTimeout(() => m.invalidateSize(), 250)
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
    const ll = L.latLng(ponto.lat, ponto.lon)
    if (marca.current) marca.current.setLatLng(ll)
    else
      marca.current = L.circleMarker(ll, { radius: 9, color: "#fff", weight: 3, fillColor: "#f43f5e", fillOpacity: 1 }).addTo(m)
    m.setView(ll, Math.max(m.getZoom(), zoom - 2), { animate: true })
  }, [ponto, zoom])

  return <div ref={div} className={className} />
}
