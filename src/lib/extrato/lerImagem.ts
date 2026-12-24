// Manda o print para a IA ler (api/assistente.ts). A imagem vai reduzida e não fica guardada.
import { SemLogin, buscarComLogin } from "@/lib/login"

import { coresDosValores, corrigirPelaCor, type CorDoValor } from "./cores"
import type { ItemLido } from "./imagem"

const LARGURA = 900
const ALTURA = 3200
const ESPERA = 50_000

export const ehImagem = (f: File) => f.type.startsWith("image/") || /\.(png|jpe?g|heic|webp)$/i.test(f.name)

/** Imagens que vieram ao colar (print copiado no celular ou no computador) */
export const imagensColadas = (d: DataTransfer | null): File[] => {
  const arquivos = [...(d?.files ?? [])].filter(ehImagem)
  if (arquivos.length) return arquivos
  return [...(d?.items ?? [])].filter((i) => i.kind === "file" && i.type.startsWith("image/")).flatMap((i) => i.getAsFile() ?? [])
}

async function reduzir(imagem: Blob): Promise<{ pronta: Blob; cores: CorDoValor[] }> {
  const url = URL.createObjectURL(imagem)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error("Não consegui abrir esta imagem.")
    })
    const escala = Math.min(1, LARGURA / img.naturalWidth, ALTURA / img.naturalHeight)
    const tela = document.createElement("canvas")
    tela.width = Math.round(img.naturalWidth * escala)
    tela.height = Math.round(img.naturalHeight * escala)
    const c = tela.getContext("2d")
    if (!c) throw new Error("Não consegui abrir esta imagem.")
    c.drawImage(img, 0, 0, tela.width, tela.height)
    const pronta = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.9))
    if (!pronta) throw new Error("Não consegui abrir esta imagem.")
    return { pronta, cores: coresDosValores(c.getImageData(0, 0, tela.width, tela.height)) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function lerImagemExtrato(imagem: Blob): Promise<ItemLido[]> {
  const { pronta: corpo, cores } = await reduzir(imagem)
  let r: Response
  let d: { itens?: unknown; erro?: string } | null
  try {
    r = await buscarComLogin("/api/assistente", { method: "POST", headers: { "Content-Type": corpo.type }, body: corpo, signal: AbortSignal.timeout(ESPERA) })
    d = (await r.json().catch(() => null)) as typeof d
  } catch (e) {
    if (e instanceof SemLogin) throw new Error("Sua sessão acabou. Entre de novo no app.", { cause: e })
    throw new Error((e as Error).name === "TimeoutError" ? "Demorou demais para ler. Tente de novo." : "Sem conexão. Confira a internet e tente de novo.", { cause: e })
  }
  if (!r.ok || !Array.isArray(d?.itens)) throw new Error(d?.erro ?? `A leitura não respondeu (erro ${r.status})`)
  const texto = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
  const itens = (d.itens as Record<string, unknown>[])
    .filter((i) => i && typeof i === "object")
    .map((i) => ({ dia: texto(i.dia), hora: texto(i.hora), nome: texto(i.nome), meio: texto(i.meio), valor: texto(i.valor), entrada: i.entrada === true, notificacao: i.notificacao === true, frase: texto(i.frase) }))
  return corrigirPelaCor(itens, cores)
}
