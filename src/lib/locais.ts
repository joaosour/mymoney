// Locais cadastrados (casa, trabalho...) para a adição rápida abrir sozinha só fora deles.
// A posição é pedida em paralelo com a abertura: a tela nunca espera por ela.

export type PontoGeo = { lat: number; lon: number }
/** Um lugar e o raio em volta dele, em metros */
export type LocalConhecido = PontoGeo & { id: string; nome: string; raio: number }
/** Posição do aparelho, com a margem de erro em metros */
export type Posicao = PontoGeo & { precisao: number }

export const RAIOS_LOCAL = [50, 100, 200, 300, 500, 1000, 2000]
export const RAIO_PADRAO = 200

/** Distância em km entre dois pontos */
export function distanciaKm(a: PontoGeo, b: PontoGeo) {
  const rad = (g: number) => (g * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

export const textoDistancia = (metros: number) => (metros < 1000 ? `${Math.round(metros)} m` : `${(metros / 1000).toFixed(1).replace(".", ",")} km`)

/** "incerto": a margem de erro não deixa dizer se está dentro ou fora */
export type Situacao = { onde: "dentro" | "fora" | "incerto"; local: LocalConhecido; metros: number }

/** Onde a posição está em relação ao local mais próximo da borda (null = nenhum local cadastrado) */
export function situar(p: Posicao, locais: LocalConhecido[]): Situacao | null {
  let perto: Situacao | null = null
  for (const local of locais) {
    const metros = distanciaKm(p, local) * 1000
    if (!perto || metros - local.raio < perto.metros - perto.local.raio) perto = { onde: "fora", local, metros }
  }
  if (!perto) return null
  const passou = perto.metros - perto.local.raio
  return { ...perto, onde: passou <= 0 ? "dentro" : passou > p.precisao ? "fora" : "incerto" }
}

export function pegarPosicao({ precisa = false, espera = 5000, idade = 60_000 }: { precisa?: boolean; espera?: number; idade?: number } = {}): Promise<Posicao> {
  return new Promise((ok, erro) => {
    if (!navigator.geolocation) return erro(new Error("Este aparelho não informa a localização"))
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, precisao: p.coords.accuracy }),
      (e) => erro(new Error(e.code === 1 ? "Permita a localização para o MyMoney nos ajustes do celular" : "A localização não respondeu agora. Tente de novo")),
      { enableHighAccuracy: precisa, timeout: espera, maximumAge: idade },
    )
  })
}

/** Primeiro a posição rápida (rede/Wi-Fi, quase na hora); só liga o GPS se ela não bastar para decidir */
export async function ondeEstou(locais: LocalConhecido[], idade?: number): Promise<{ situacao: Situacao | null; posicao: Posicao }> {
  const posicao = await pegarPosicao({ idade })
  const situacao = situar(posicao, locais)
  if (situacao?.onde !== "incerto") return { situacao, posicao }
  try {
    const melhor = await pegarPosicao({ precisa: true, idade: 0 })
    return { situacao: situar(melhor, locais), posicao: melhor }
  } catch {
    return { situacao, posicao }
  }
}

type ConfigAbertura = { quando?: "manual" | "local"; locais?: LocalConhecido[]; semLocal?: "abrir" | "nao" }

/** Automático só vale com algum local cadastrado */
export const abrePorLocal = (c: ConfigAbertura | null | undefined) => c?.quando === "local" && !!c.locais?.length

/** Abre o formulário agora? Na dúvida (perto da borda) considera que está no local e não abre */
export async function deveAbrir(c: ConfigAbertura): Promise<boolean> {
  try {
    const { situacao } = await ondeEstou(c.locais ?? [])
    return situacao?.onde === "fora"
  } catch {
    return c.semLocal === "abrir"
  }
}
