// Interessados do Brick: quem pediu um aparelho que não havia no estoque (modelo, giga, cor,
// bateria, caixa) e quando pediu. "Qualquer cor" e "qualquer bateria" ficam como null.
import { useQuery } from "@tanstack/react-query"

import { ehImagem, storage, tabelaAusente } from "@/lib/api-brick"
import { supabase } from "@/lib/supabase"

export type StatusInteressado = "ativo" | "comprou" | "desistiu"
export type Caixa = "com" | "sem" | "tanto_faz"
/** Foto anexada ao registro (print da conversa, por exemplo) */
export type FotoInteressado = { id: string; url: string; path: string | null; ehImagem: boolean }
export type Interessado = {
  id: number
  nome: string | null
  telefone: string | null
  modelo: string
  giga: string | null
  /** null = qualquer cor */
  cor: string | null
  /** Bateria desejada: "85%" (exata) ou "90%+" (dessa faixa para cima); null = qualquer */
  bateria: string | null
  caixa: Caixa
  /** Quanto a pessoa disse que pagaria, em reais; null = não falou */
  valor: number | null
  data: string
  observacao: string | null
  status: StatusInteressado
  resolvido_em: string | null
  fotos: FotoInteressado[]
}
/** O que vai para a tabela (as fotos ficam numa tabela à parte) */
export type DadosInteressado = Omit<Interessado, "id" | "fotos"> & { id?: number }
export const NOMES_STATUS: Record<StatusInteressado, string> = { ativo: "Com interesse", comprou: "Já comprou", desistiu: "Sem interesse" }
export const NOMES_CAIXA: Record<Caixa, string> = { com: "Com caixa", sem: "Sem caixa", tanto_faz: "Caixa tanto faz" }
export const SQL_INTERESSADOS = "supabase/migrations/20261208000100_brick_interessados.sql"
export const SQL_BATERIA_TEXTO = "supabase/migrations/20261208000200_brick_interessados_bateria_texto.sql"
export const SQL_VALOR_INTERESSADO = "supabase/migrations/20261208000400_brick_interessados_valor.sql"
export const SQL_FOTOS_INTERESSADO = "supabase/migrations/20261208000300_brick_interessado_fotos.sql"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

export function useInteressados() {
  return useQuery({
    queryKey: ["brick", "interessados"],
    enabled: !!supabase,
    queryFn: async () => {
      const r = await db().from("brick_interessados").select("*").order("data", { ascending: false }).order("id", { ascending: false }).limit(5000)
      if (r.error) {
        // Migração ainda não rodada: lista vazia e aviso na tela
        if (tabelaAusente(r.error.message)) return { lista: [] as Interessado[], ausente: true, bateriaTexto: false, fotosOk: false, valorOk: false }
        throw new Error(r.error.message)
      }
      // A bateria virou texto ("90%+") numa migração à parte: enquanto ela não roda, a coluna antiga é um número
      const bateriaTexto = !(await db().from("brick_interessados").select("bateria").limit(1)).error
      // O valor interessado também veio numa migração à parte
      const valorOk = !(await db().from("brick_interessados").select("valor").limit(1)).error
      // Fotos: tabela à parte, também opcional (sem ela o botão de anexar fica desligado)
      const f = await db().from("brick_interessado_fotos").select("id, interessado_id, url, path").order("criado_em").limit(10000)
      const fotos = new Map<number, FotoInteressado[]>()
      for (const x of (f.data ?? []) as { id: string; interessado_id: number; url: string; path: string | null }[])
        fotos.set(x.interessado_id, [...(fotos.get(x.interessado_id) ?? []), { id: x.id, url: x.url, path: x.path, ehImagem: ehImagem(x.url) }])
      const lista = ((r.data ?? []) as (Omit<Interessado, "fotos"> & { bateria_min?: number | string | null })[]).map(({ bateria_min, ...i }): Interessado => ({
        ...i,
        fotos: fotos.get(i.id) ?? [],
        valor: i.valor == null ? null : Number(i.valor),
        bateria: i.bateria ?? (bateria_min == null ? null : /%/.test(String(bateria_min)) ? String(bateria_min) : `${bateria_min}%+`),
      }))
      return { lista, ausente: false, bateriaTexto, fotosOk: !f.error, valorOk }
    },
  })
}

/** Grava e devolve o id do registro (para anexar as fotos de um cadastro novo) */
export async function salvarInteressado(i: DadosInteressado, { bateriaTexto, valorOk }: { bateriaTexto: boolean; valorOk: boolean }): Promise<number> {
  const { id, bateria, valor, ...campos } = i
  // Sem a coluna do valor no banco, ele fica de fora
  const resto = valorOk ? { ...campos, valor } : campos
  // Sem a migração da bateria em texto: grava só o número, na coluna antiga
  const dados: Record<string, unknown> = bateriaTexto ? { ...resto, bateria } : { ...resto, bateria_min: bateria ? Number(bateria.replace(/\D/g, "")) || null : null }
  if (id) {
    const r = await db().from("brick_interessados").update(dados).eq("id", id)
    if (r.error) throw new Error(r.error.message)
    return id
  }
  const r = await db().from("brick_interessados").insert(dados).select("id").single()
  if (r.error) throw new Error(r.error.message)
  return (r.data as { id: number }).id
}

export async function enviarFotoInteressado(interessadoId: number, arquivo: File): Promise<FotoInteressado> {
  const { url, headers } = await storage()
  const ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "")
  const path = `interessados/${interessadoId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const r = await fetch(`${url}/storage/v1/object/fotos/${path}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": arquivo.type || "application/octet-stream", "x-upsert": "false" },
    body: arquivo,
  })
  if (!r.ok) {
    const corpo = (await r.json().catch(() => null)) as { message?: string } | null
    throw new Error(`Falha ao enviar ${arquivo.name} (${r.status}${corpo?.message ? `: ${corpo.message}` : ""})`)
  }
  const publica = `${url}/storage/v1/object/public/fotos/${path}`
  const l = await db().from("brick_interessado_fotos").insert({ interessado_id: interessadoId, url: publica, path }).select("id").single()
  if (l.error) throw new Error(l.error.message)
  return { id: (l.data as { id: string }).id, url: publica, path, ehImagem: ehImagem(publica) }
}
async function apagarDoBucket(path: string | null) {
  if (!path) return
  const { url, headers } = await storage()
  // Se o arquivo já não existir no bucket, segue do mesmo jeito
  await fetch(`${url}/storage/v1/object/fotos/${path}`, { method: "DELETE", headers }).catch(() => undefined)
}
export async function removerFotoInteressado(f: FotoInteressado) {
  const r = await db().from("brick_interessado_fotos").delete().eq("id", f.id)
  if (r.error) throw new Error(r.error.message)
  await apagarDoBucket(f.path)
}
export async function mudarStatusInteressado(id: number, status: StatusInteressado, hoje: string) {
  const r = await db().from("brick_interessados").update({ status, resolvido_em: status === "ativo" ? null : hoje }).eq("id", id)
  if (r.error) throw new Error(r.error.message)
}
export async function excluirInteressado(i: Pick<Interessado, "id" | "fotos">) {
  // As linhas das fotos somem em cascata; os arquivos saem do bucket depois
  const r = await db().from("brick_interessados").delete().eq("id", i.id)
  if (r.error) throw new Error(r.error.message)
  for (const f of i.fotos) await apagarDoBucket(f.path)
}

/** Mensagem que já vai escrita ao abrir o WhatsApp: "Olá, Maria, já comprou o seu iPhone 13?" */
export const mensagemWhatsApp = (i: Pick<Interessado, "nome" | "modelo">) => `Olá, ${i.nome ? `${i.nome.trim()}, ` : ""}já comprou o seu ${i.modelo.trim()}?`
/**
 * Link da conversa. `noApp` usa o endereço do próprio aplicativo (whatsapp://), que abre o WhatsApp
 * direto, sem passar pelo navegador: no celular, o app instalado não sai da tela em que estava.
 */
export const linkWhatsApp = (i: Pick<Interessado, "nome" | "modelo" | "telefone">, noApp = false) =>
  `${noApp ? "whatsapp://send?phone=" : "https://wa.me/"}55${soNumeros(i.telefone)}${noApp ? "&" : "?"}text=${encodeURIComponent(mensagemWhatsApp(i))}`

/**
 * Cartão de contato (.vcf) com o resumo no lugar do nome: ao abrir, o telefone mostra a tela de
 * novo contato já preenchida. O WhatsApp não tem link para a tela dele de adicionar contato.
 * O resumo vai só no campo "nome" (no sobrenome também, ele aparecia duas vezes).
 */
export function vcardDoInteressado(i: Pick<Interessado, "nome" | "modelo" | "giga" | "cor" | "bateria" | "caixa" | "data" | "telefone">) {
  const nome = textoParaCopiar(i).replace(/([\\;,])/g, "\\$1")
  return ["BEGIN:VCARD", "VERSION:3.0", `N:;${nome};;;`, `FN:${nome}`, `TEL;TYPE=CELL:+55${soNumeros(i.telefone)}`, "END:VCARD"].join("\r\n")
}

/** Nome do atalho que a pessoa cria no app Atalhos do iPhone (tem de ser exatamente este) */
export const NOME_ATALHO_CONTATO = "Salvar Interessado"
/**
 * Chama o atalho do iPhone que cria o contato sem passar pela ficha. Ele recebe um texto só,
 * "nome|mensagem|telefone", e separa pela barra: o primeiro item é o nome, o último é o telefone e
 * o do meio é a mensagem do WhatsApp (para quem manda a mensagem pelo próprio atalho). Com `depois`, o app Atalhos abre esse endereço ao terminar
 * (ex.: a conversa no WhatsApp); sem ele, o iPhone fica parado no Atalhos.
 */
export const linkAtalhoContato = (i: Parameters<typeof textoParaCopiar>[0] & Pick<Interessado, "telefone">, depois?: string) =>
  `shortcuts://${depois ? "x-callback-url/" : ""}run-shortcut?name=${encodeURIComponent(NOME_ATALHO_CONTATO)}&input=text&text=${encodeURIComponent(`${textoParaCopiar(i).replace(/\|/g, "/")}|${mensagemWhatsApp(i).replace(/\|/g, "/")}|+55${soNumeros(i.telefone)}`)}${depois ? `&x-success=${encodeURIComponent(depois)}` : ""}`

/** Nome completo do aparelho pedido: "iPhone 13 128GB Branco 90%+" (a caixa fica de fora) */
export const nomeDoAparelho = (i: { modelo: string; giga: string | null; cor: string | null; bateria: string | null }) =>
  [i.modelo.trim(), i.giga, i.cor, i.bateria].filter(Boolean).join(" ")

/** Só os números do telefone, sem o 55 do país */
export function soNumeros(tel: string | null | undefined) {
  const d = (tel ?? "").replace(/\D/g, "")
  return d.length > 11 && d.startsWith("55") ? d.slice(2) : d
}
/** Chave para achar o mesmo contato: os 8 últimos números (ignora DDD, o 9 e o código do país) */
export const chaveTelefone = (tel: string | null | undefined) => {
  const d = soNumeros(tel)
  return d.length >= 8 ? d.slice(-8) : null
}
/** "(11) 91234-5678" */
export function formatarTelefone(tel: string | null | undefined) {
  const d = soNumeros(tel)
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  if (d.length === 9) return `${d.slice(0, 5)}-${d.slice(5)}`
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4)}`
  return tel ?? ""
}
/** O que a pessoa quer, numa linha: "iPhone 13 128GB · qualquer cor · bateria 85%+ · com caixa" */
export function resumoDoInteresse(i: Pick<Interessado, "modelo" | "giga" | "cor" | "bateria" | "caixa">) {
  return [
    [i.modelo, i.giga].filter(Boolean).join(" "),
    i.cor ?? "qualquer cor",
    i.bateria ? `bateria ${i.bateria}` : "qualquer bateria",
    i.caixa === "tanto_faz" ? null : NOMES_CAIXA[i.caixa].toLowerCase(),
  ]
    .filter(Boolean)
    .join(" · ")
}

/**
 * Texto para colar na descrição do contato (WhatsApp / agenda):
 * "08/12 - Interessado João iPhone 13 128GB Branco 90%+ X CX".
 * O que a pessoa não exigiu vira X: "X cor", "X%" e "X CX".
 */
export function textoParaCopiar(i: Pick<Interessado, "nome" | "modelo" | "giga" | "cor" | "bateria" | "caixa" | "data">) {
  const [, mes, dia] = i.data.split("-")
  const caixa = i.caixa === "com" ? "C/ CX" : i.caixa === "sem" ? "S/ CX" : "X CX"
  return `${dia}/${mes} - ${["Interessado", i.nome, i.modelo, i.giga, i.cor ?? "X cor", i.bateria ?? "X%", caixa].filter(Boolean).join(" ")}`
}
