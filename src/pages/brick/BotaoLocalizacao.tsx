// Botão que pega a localização atual e preenche o campo (sem abrir mapa), para registrar o local na hora.
import { useState } from "react"
import { Loader2Icon, MapPinIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

export function BotaoLocalizacaoAtual({ onLocal }: { onLocal: (coordenadas: string) => void }) {
  const [buscando, setBuscando] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-9 shrink-0"
      disabled={buscando}
      title="Preenche com a latitude e longitude de onde você está agora"
      onClick={() => {
        if (!navigator.geolocation) return void toast.error("Este aparelho não informa a localização")
        setBuscando(true)
        navigator.geolocation.getCurrentPosition(
          (p) => {
            setBuscando(false)
            onLocal(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`)
            toast.success("Localização atual preenchida")
          },
          (e) => {
            setBuscando(false)
            toast.error("Não consegui a localização", { description: e.code === 1 ? "Permita o acesso à localização no navegador." : "Tente de novo em um lugar com sinal." })
          },
          { enableHighAccuracy: true, timeout: 12000 },
        )
      }}
    >
      {buscando ? <Loader2Icon className="animate-spin" /> : <MapPinIcon />} Aqui
    </Button>
  )
}

/** Link do mapa para texto de endereço ou "lat, lon" */
export const linkMapa = (texto: string) => {
  const t = texto.trim()
  return /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(t) ? `https://www.google.com/maps?q=${t.replace(/\s/g, "")}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t)}`
}
