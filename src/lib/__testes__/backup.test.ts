import { describe, expect, it } from "vitest"

import { sqlDosDados } from "@/lib/backup/sql"
import { crc32, criarZip } from "@/lib/backup/zip"

describe("backup", () => {
  it("crc32 conhecido", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926)
  })

  it("zip: assinaturas, quantidade de arquivos e diretório central", () => {
    const zip = criarZip([
      { nome: "LEIA-ME.md", conteudo: "olá" },
      { nome: "dados/transações.json", conteudo: "[]" },
    ])
    const v = new DataView(zip.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    const fim = zip.length - 22
    expect(v.getUint32(fim, true)).toBe(0x06054b50)
    expect(v.getUint16(fim + 10, true)).toBe(2)
    const inicioCentral = v.getUint32(fim + 16, true)
    expect(v.getUint32(inicioCentral, true)).toBe(0x02014b50)
  })

  it("dados.sql: uma chamada por lote, aspas e $ preservados", () => {
    const sql = sqlDosDados({ contas: [{ id: "a", nome: "D'Ávila $json$" }], vazia: [] })
    expect(sql).toContain("set session_replication_role = replica;")
    expect(sql).toContain("select pg_temp.restaurar('contas', $jsonx$")
    expect(sql).toContain(`"nome":"D'Ávila $json$"`)
    expect(sql).not.toContain("'vazia'")
    expect(sql.trim().endsWith("set session_replication_role = origin;")).toBe(true)
  })
})
