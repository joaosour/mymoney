// Logo próprio de banco: reduz a imagem escolhida (arquivo ou link) para um quadrado pequeno e
// devolve como texto (data URL), que é salvo junto das configurações.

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
