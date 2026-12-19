import { beforeEach, describe, expect, it, vi } from "vitest"

import { credencialDe, GET } from "../../../api/enviar-lembretes"
import { temDados } from "@/lib/sair"

const guardado = new Map<string, string>()
vi.stubGlobal("localStorage", {
  getItem: (k: string) => guardado.get(k) ?? null,
  setItem: (k: string, v: string) => void guardado.set(k, v),
  removeItem: (k: string) => void guardado.delete(k),
})
vi.stubEnv("VITE_SUPABASE_URL", "https://banco.test")
vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publica")

const servidor = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
vi.stubGlobal("fetch", (u: string, i: RequestInit) => servidor(String(u), i))
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status })
const token = (n: number) => ({ access_token: `a${n}`, refresh_token: `r${n}`, expires_in: 3600, user: { email: "joao@mymoney.local", user_metadata: { nome: "João" } } })
const sessao = (vence: number) => JSON.stringify({ acesso: "a0", renovar: "r0", vence, nome: "João", email: "joao@mymoney.local" })
const auth = (i: RequestInit) => new Headers(i.headers).get("Authorization")

/** O módulo lê a sessão ao carregar: cada teste abre "um app novo" */
async function abrir(vence?: number) {
  guardado.clear()
  if (vence !== undefined) guardado.set("mymoney:login", sessao(vence))
  vi.resetModules()
  return import("@/lib/login")
}
beforeEach(() => {
  servidor.mockReset()
})

describe("login", () => {
  it("usuário com ou sem acento e maiúscula é o mesmo", async () => {
    const l = await abrir()
    for (const u of ["João", "joao", " JOÃO "]) expect(l.emailDoUsuario(u)).toBe("joao@mymoney.local")
  })
  it("entra, guarda a sessão e continua logado ao reabrir", async () => {
    let l = await abrir()
    servidor.mockResolvedValueOnce(json(token(1)))
    await l.entrar("João", "x")
    expect(l.logado()).toBe(true)
    vi.resetModules()
    l = await import("@/lib/login")
    expect(l.logado()).toBe(true)
    expect(await l.tokenValido()).toBe("a1")
  })
  it("senha errada não entra", async () => {
    const l = await abrir()
    servidor.mockResolvedValueOnce(json({ error_code: "invalid_credentials" }, 400))
    await expect(l.entrar("João", "errada")).rejects.toThrow("Usuário ou senha incorretos")
    expect(l.logado()).toBe(false)
  })
  it("sem login nenhuma busca sai para a rede", async () => {
    const l = await abrir()
    await expect(l.buscarComLogin("https://banco.test/rest/v1/contas")).rejects.toThrow("Entre no app")
    expect(servidor).not.toHaveBeenCalled()
  })
  it("token vencido: várias buscas fazem uma renovação só e usam o token novo", async () => {
    const l = await abrir(Date.now() - 1000)
    servidor.mockImplementation(async (u) => (u.includes("refresh_token") ? json(token(1)) : json([])))
    await Promise.all([1, 2, 3].map(() => l.buscarComLogin("https://banco.test/rest/v1/contas")))
    const chamadas = servidor.mock.calls
    expect(chamadas.filter(([u]) => u.includes("refresh_token"))).toHaveLength(1)
    expect(chamadas.filter(([u]) => u.includes("/rest/")).map(([, i]) => auth(i))).toEqual(["Bearer a1", "Bearer a1", "Bearer a1"])
  })
  it("servidor recusou o token: renova e repete uma vez", async () => {
    const l = await abrir(Date.now() + 3_600_000)
    servidor.mockImplementation(async (u, i) => (u.includes("refresh_token") ? json(token(1)) : auth(i) === "Bearer a1" ? json([]) : json({}, 401)))
    expect((await l.buscarComLogin("https://banco.test/rest/v1/contas")).status).toBe(200)
  })
  it("sem internet ou servidor fora do ar na renovação: continua logado", async () => {
    const l = await abrir(Date.now() - 1000)
    servidor.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await expect(l.tokenValido()).rejects.toThrow()
    servidor.mockResolvedValueOnce(json({}, 503))
    await expect(l.tokenValido()).rejects.toThrow()
    expect(l.logado()).toBe(true)
  })
  it("sessão recusada na renovação: sai", async () => {
    const l = await abrir(Date.now() - 1000)
    servidor.mockResolvedValueOnce(json({ error_code: "refresh_token_not_found" }, 400))
    await expect(l.tokenValido()).rejects.toThrow("Entre no app")
    expect(l.logado()).toBe(false)
    expect(guardado.has("mymoney:login")).toBe(false)
  })
  it("sair encerra no servidor e no aparelho, mesmo sem internet", async () => {
    let l = await abrir(Date.now() + 3_600_000)
    servidor.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await l.encerrarSessao()
    expect(servidor.mock.calls[0][0]).toContain("/logout")
    expect(l.logado()).toBe(false)
    l = await abrir(Date.now() + 3_600_000)
    servidor.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await l.encerrarSessao()
    expect(l.logado()).toBe(false)
  })
  it("ao sair apaga os dados e mantém as preferências", () => {
    expect(["mymoney:cache:contas", "mymoney:rascunho:x", "mymoney:sessao"].every(temDados)).toBe(true)
    expect(["mymoney:modo-tela-ios", "mymoney:legenda-barra", "mymoney:login"].some(temDados)).toBe(false)
  })
})

describe("função das notificações", () => {
  it("sem credencial responde 401 e nem consulta o banco", async () => {
    for (const u of ["https://app.test/api/enviar-lembretes", "https://app.test/api/enviar-lembretes?teste=1"]) expect((await GET(new Request(u))).status).toBe(401)
    expect(servidor).not.toHaveBeenCalled()
  })
  it("repassa o segredo do agendador ou o login, sem misturar", () => {
    expect(credencialDe("Bearer abc123")).toEqual({ "x-avisos": "abc123" })
    expect(credencialDe("Bearer a.b.c")).toEqual({ Authorization: "Bearer a.b.c" })
    expect(credencialDe("Basic x")).toBeNull()
  })
  it("credencial recusada pelo banco responde 401", async () => {
    const { generateVAPIDKeys } = (await import("web-push")).default
    const k = generateVAPIDKeys()
    vi.stubEnv("VAPID_PRIVATE_KEY", k.privateKey)
    vi.stubEnv("VAPID_PUBLIC_KEY", k.publicKey)
    servidor.mockResolvedValue(json({ message: "Entre no app para continuar" }, 401))
    expect((await GET(new Request("https://app.test/api/enviar-lembretes", { headers: { Authorization: "Bearer errado" } }))).status).toBe(401)
  })
})
