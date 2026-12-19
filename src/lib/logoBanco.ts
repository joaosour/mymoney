// Logo próprio de banco: reduz a imagem escolhida (arquivo ou link) para um quadrado pequeno e
// devolve como texto (data URL) para a prévia; ao salvar, o arquivo vai para o bucket.
import { storage } from "@/lib/api-brick"

/** Lado máximo do logo salvo: sobra para o maior ícone do app (44 px) em telas 3x. */
const LADO = 160

function carregar(src: string) {
  return new Promise<HTMLImageElement>((ok, falha) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.onerror = () => falha(new Error("Não foi possível ler a imagem"))
    img.src = src
  })
}

/** Reduz a imagem para caber em 160×160 (sem deformar nem ampliar) e comprime. */
export async function otimizarLogo(arquivo: Blob): Promise<string> {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await carregar(url)
    // SVG sem tamanho próprio: usa o lado máximo
    const lw = img.naturalWidth || LADO
    const lh = img.naturalHeight || LADO
    const escala = Math.min(1, LADO / Math.max(lw, lh))
    const tela = document.createElement("canvas")
    tela.width = Math.max(1, Math.round(lw * escala))
    tela.height = Math.max(1, Math.round(lh * escala))
    const ctx = tela.getContext("2d")
    if (!ctx) throw new Error("Não foi possível preparar a imagem")
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(img, 0, 0, tela.width, tela.height)
    // WebP mantém a transparência e fica bem menor; onde não houver (iPhone antigo), PNG
    const webp = tela.toDataURL("image/webp", 0.9)
    return webp.startsWith("data:image/webp") ? webp : tela.toDataURL("image/png")
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Baixa a imagem de um link e otimiza. Muitos sites bloqueiam esse acesso: aí é salvar e enviar. */
export async function logoDoLink(link: string): Promise<string> {
  const r = await fetch(link, { referrerPolicy: "no-referrer" })
  if (!r.ok) throw new Error("O site não liberou a imagem")
  const blob = await r.blob()
  if (!blob.type.startsWith("image/")) throw new Error("O link não é de uma imagem")
  return otimizarLogo(blob)
}

/** Tamanho aproximado, em kB, de uma imagem em data URL */
export const pesoKb = (dataUrl: string) => Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024))

// ---- Bucket: o logo escolhido vai para o nosso armazenamento ("fotos/logos") e é servido de lá ----

const PASTA = "logos"
const marcaPublica = (url: string) => `${url}/storage/v1/object/public/fotos/${PASTA}/`

/** Envia o logo (data URL já reduzido) para o bucket e devolve o endereço público dele. */
export async function enviarLogoAoBucket(dataUrl: string): Promise<string> {
  const { url, headers } = await storage()
  const blob = await (await fetch(dataUrl)).blob()
  const ext = blob.type === "image/webp" ? "webp" : "png"
  const path = `${PASTA}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const r = await fetch(`${url}/storage/v1/object/fotos/${path}`, {
    method: "POST",
    // Nome único por envio: o arquivo nunca muda, então pode ficar guardado no aparelho por 1 ano
    headers: { ...headers, "Content-Type": blob.type, "x-upsert": "false", "cache-control": "max-age=31536000" },
    body: blob,
  })
  if (!r.ok) {
    const corpo = (await r.json().catch(() => null)) as { message?: string } | null
    throw new Error(`Falha ao guardar o logo (${r.status}${corpo?.message ? `: ${corpo.message}` : ""})`)
  }
  return `${url}/storage/v1/object/public/fotos/${path}`
}

/** Apaga do bucket um logo que deixou de ser usado (só os que estão na nossa pasta de logos). */
export async function apagarLogoDoBucket(endereco: string | null | undefined) {
  if (!endereco) return
  const { url, headers } = await storage()
  if (!endereco.startsWith(marcaPublica(url))) return
  const path = `${PASTA}/${endereco.slice(marcaPublica(url).length)}`
  await fetch(`${url}/storage/v1/object/fotos/${path}`, { method: "DELETE", headers }).catch(() => undefined)
}

/**
 * Antes de salvar: a imagem recém-escolhida (ainda em data URL) sobe para o bucket e o que fica
 * salvo é só o endereço dela.
 */
export async function guardarImagemDoLogo(imagem: string | null): Promise<string | null> {
  return imagem?.startsWith("data:") ? enviarLogoAoBucket(imagem) : imagem
}
