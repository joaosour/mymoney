import { describe, expect, it } from "vitest"

import pagina from "@/pages/configuracoes/ConfiguracoesPage.tsx?raw"
import { GRUPO_DO_ITEM, itemDoEndereco, linkConfig, type ItemConfig } from "@/lib/linkConfig"

describe("links para Configurações", () => {
  it("todo item existe na tela, dentro do grupo certo", () => {
    for (const [item, grupo] of Object.entries(GRUPO_DO_ITEM)) {
      const posicao = pagina.indexOf(`idDoItem("${item}")`)
      expect(posicao, item).toBeGreaterThan(0)
      expect(pagina.slice(0, posicao).match(/<GrupoConfig id="(\w+)"/g)?.at(-1), item).toBe(`<GrupoConfig id="${grupo}"`)
    }
  })
  it("lê o item do endereço e ignora o que não existe", () => {
    for (const i of Object.keys(GRUPO_DO_ITEM) as ItemConfig[]) expect(itemDoEndereco(linkConfig(i).split("?")[1])).toBe(i)
    expect(itemDoEndereco("?item=toString")).toBeNull()
    expect(itemDoEndereco("?secao=contas")).toBeNull()
  })
})
