// Gera src/data/changelog.json a partir do histórico de commits (git log).
// Uso: npm run changelog                      (só o histórico)
//      npm run changelog -- mensagem.txt       (inclui no topo o commit que ainda vai ser feito)
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const SEP_CAMPO = "\x1f"
const SEP_COMMIT = "\x1e"
const bruto = execFileSync("git", ["log", `--format=%h${SEP_CAMPO}%ad${SEP_CAMPO}%s${SEP_CAMPO}%b${SEP_COMMIT}`, "--date=short"], {
  encoding: "utf8",
})

function entrada(hash, data, titulo, corpo) {
    // Itens: linhas que começam com "- "; linhas seguintes recuadas continuam o item
    const itens = []
    for (const linha of corpo.split("\n")) {
      if (/^co-authored-by:/i.test(linha.trim())) continue
      if (/^\s*-\s+/.test(linha)) itens.push(linha.replace(/^\s*-\s+/, "").trim())
      else if (/^\s{2,}\S/.test(linha) && itens.length) itens[itens.length - 1] += " " + linha.trim()
    }
    // Sem lista no corpo: usa o texto corrido (sem a assinatura)
    const texto = itens.length
      ? []
      : corpo
          .split("\n")
          .filter((l) => l.trim() && !/^co-authored-by:/i.test(l.trim()))
          .map((l) => l.trim())
  return { hash, data, titulo: titulo.trim(), itens: itens.length ? itens : texto }
}

const entradas = bruto
  .split(SEP_COMMIT)
  .map((c) => c.trim())
  .filter(Boolean)
  .map((c) => {
    const [hash, data, titulo, corpo = ""] = c.split(SEP_CAMPO)
    return entrada(hash, data, titulo, corpo)
  })

// Commit que ainda vai ser feito (mensagem num arquivo): entra no topo, sem hash
const arquivo = process.argv[2]
if (arquivo) {
  const [titulo, ...resto] = readFileSync(arquivo, "utf8").replace(/\r/g, "").split("\n")
  const hoje = new Date().toLocaleDateString("sv-SE")
  entradas.unshift(entrada("", hoje, titulo, resto.join("\n")))
}

writeFileSync(new URL("../src/data/changelog.json", import.meta.url), JSON.stringify(entradas, null, 2) + "\n")
console.log(`changelog: ${entradas.length} commits`)
