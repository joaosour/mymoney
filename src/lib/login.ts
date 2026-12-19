// Login do dono (Supabase Auth, direto pela API: sem a biblioteca inteira, para não pesar a abertura).
// A sessão fica guardada no aparelho e não depende da versão do app: atualizar não pede login de
// novo. O token de acesso dura pouco (1 h) e é renovado sozinho, na hora em que for preciso.
// Só sai se a pessoa tocar em Sair ou se o servidor recusar a sessão (nunca por falta de internet).

const CHAVE = "mymoney:login"
/** Renova um pouco antes de vencer, para não sair uma busca com o token no fim */
const FOLGA = 60_000
const ESPERA = 15_000

type Sessao = { acesso: string; renovar: string; vence: number; nome: string; email: string }
type Resposta = { access_token: string; refresh_token: string; expires_in: number; user?: { email?: string; user_metadata?: { nome?: string } } }

export class SemLogin extends Error {
  constructor() {
    super("Entre no app para continuar")
  }
}

function servidor() {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "")
  const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
  if (!url || !chave) throw new Error("Supabase não configurado (.env.local)")
  return { url, chave }
}

function ler(): Sessao | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Sessao | null
    return s?.acesso && s.renovar ? s : null
  } catch {
    return null
  }
}

let sessao = ler()
const ouvintes = new Set<() => void>()

function guardar(s: Sessao | null) {
  const mudou = !!s !== !!sessao
  sessao = s
  try {
    if (s) localStorage.setItem(CHAVE, JSON.stringify(s))
    else localStorage.removeItem(CHAVE)
  } catch {
    /* sem armazenamento: vale enquanto o app estiver aberto */
  }
  if (mudou) ouvintes.forEach((f) => f())
}

export const logado = () => sessao !== null
export const nomeDoUsuario = () => sessao?.nome ?? ""
export function ouvirLogin(f: () => void) {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}

// Entrou ou saiu em outra aba: esta acompanha
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key !== CHAVE && e.key !== null) return
    const antes = !!sessao
    sessao = ler()
    if (antes !== !!sessao) ouvintes.forEach((f) => f())
  })

async function chamar(caminho: string, corpo: unknown, { metodo = "POST", acesso, espera = ESPERA }: { metodo?: string; acesso?: string; espera?: number } = {}) {
  const { url, chave } = servidor()
  return fetch(`${url}/auth/v1/${caminho}`, {
    method: metodo,
    headers: { apikey: chave, "Content-Type": "application/json", ...(acesso ? { Authorization: `Bearer ${acesso}` } : {}) },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(espera),
  })
}

const daResposta = (r: Resposta, antes?: Sessao | null): Sessao => ({
  acesso: r.access_token,
  renovar: r.refresh_token,
  vence: Date.now() + r.expires_in * 1000,
  nome: r.user?.user_metadata?.nome ?? antes?.nome ?? "",
  email: r.user?.email ?? antes?.email ?? "",
})

/** O Supabase identifica por e-mail; aqui se entra pelo nome ("João", "joao" e "JOAO " são o mesmo) */
export function emailDoUsuario(usuario: string) {
  const u = usuario.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
  return u.includes("@") ? u : `${u.replace(/\s+/g, ".")}@mymoney.local`
}

async function pedirEntrada(email: string, senha: string): Promise<Sessao> {
  let r: Response
  try {
    r = await chamar("token?grant_type=password", { email, password: senha })
  } catch {
    throw new Error("Sem conexão. Confira a internet e tente de novo.")
  }
  if (r.ok) return daResposta((await r.json()) as Resposta)
  if (r.status === 429) throw new Error("Muitas tentativas. Espere alguns minutos e tente de novo.")
  if (r.status === 400 || r.status === 401 || r.status === 422) throw new Error("Usuário ou senha incorretos")
  throw new Error(`O servidor não respondeu direito (erro ${r.status}). Tente de novo.`)
}

export async function entrar(usuario: string, senha: string) {
  guardar(await pedirEntrada(emailDoUsuario(usuario), senha))
}

let renovando: Promise<string> | null = null

/** Troca o token vencido por um novo (várias buscas ao mesmo tempo fazem uma troca só) */
function renovar(): Promise<string> {
  renovando ??= trocar().finally(() => (renovando = null))
  return renovando
}

async function trocar(): Promise<string> {
  const antes = ler() ?? sessao
  if (!antes) throw new SemLogin()
  // Outra aba já renovou
  if (antes.acesso !== sessao?.acesso && antes.vence - FOLGA > Date.now()) {
    sessao = antes
    return antes.acesso
  }
  let r: Response
  try {
    r = await chamar("token?grant_type=refresh_token", { refresh_token: antes.renovar })
  } catch {
    throw new Error("Sem conexão com o servidor")
  }
  if (r.ok) {
    const nova = daResposta((await r.json()) as Resposta, antes)
    // Saiu enquanto renovava: não volta a entrar sozinho
    if (!sessao) throw new SemLogin()
    guardar(nova)
    return nova.acesso
  }
  // Só uma recusa de verdade tira do app; servidor fora do ar ou excesso de pedidos, não
  if (r.status === 400 || r.status === 401 || r.status === 403) {
    const agora = ler()
    if (agora && agora.renovar !== antes.renovar) {
      sessao = agora
      return agora.acesso
    }
    guardar(null)
    throw new SemLogin()
  }
  throw new Error(`O servidor não respondeu direito (erro ${r.status})`)
}

/** Token pronto para usar (renova antes, se estiver vencendo) */
export async function tokenValido(): Promise<string> {
  if (!sessao) throw new SemLogin()
  return sessao.vence - FOLGA > Date.now() ? sessao.acesso : renovar()
}

/** fetch com o login: se o servidor disser que o token não vale mais, renova e tenta mais uma vez */
export async function buscarComLogin(endereco: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const pedir = (token: string) => {
    const headers = new Headers(init.headers)
    headers.set("Authorization", `Bearer ${token}`)
    return fetch(endereco, { ...init, headers })
  }
  const token = await tokenValido()
  const r = await pedir(token)
  if (r.status !== 401) return r
  return pedir(sessao && sessao.acesso !== token ? sessao.acesso : await renovar())
}

/** Encerra a sessão no servidor (o token para de valer na hora) e neste aparelho */
export async function encerrarSessao() {
  const s = sessao
  if (!s) return
  try {
    const acesso = await tokenValido()
    await chamar("logout?scope=local", {}, { acesso, espera: 5000 })
  } catch {
    /* sem internet: sai deste aparelho do mesmo jeito */
  }
  guardar(null)
}

/** Confere a senha atual e troca pela nova */
export async function trocarSenha(atual: string, nova: string) {
  if (!sessao) throw new SemLogin()
  let conferida: Sessao
  try {
    conferida = await pedirEntrada(sessao.email, atual)
  } catch (e) {
    throw new Error((e as Error).message === "Usuário ou senha incorretos" ? "A senha atual não confere" : (e as Error).message)
  }
  const anterior = sessao.acesso
  guardar(conferida)
  // A conferência abriu uma sessão nova: a anterior é encerrada
  void chamar("logout?scope=local", {}, { acesso: anterior }).catch(() => undefined)
  const r = await chamar("user", { password: nova }, { metodo: "PUT", acesso: conferida.acesso }).catch(() => null)
  if (!r) throw new Error("Sem conexão. A senha não foi trocada.")
  if (r.ok) return
  const corpo = (await r.json().catch(() => null)) as { error_code?: string; msg?: string } | null
  if (corpo?.error_code === "same_password") throw new Error("A senha nova é igual à atual")
  if (corpo?.error_code === "weak_password") throw new Error("Senha fraca: use pelo menos 6 caracteres")
  throw new Error(corpo?.msg ?? `Não foi possível trocar (erro ${r.status})`)
}
