// Configurações → Backup: gera um .zip com os dados de todas as tabelas, a estrutura do banco,
// o código do app e um guia para recriar tudo em outro lugar. Só lê o banco.
import { useState } from "react"
import { ArchiveIcon, CheckCircle2Icon, DownloadIcon, Share2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import type { Progresso, ResultadoBackup } from "@/lib/backup/gerar"
import { gravarPreferencia } from "@/lib/preferencias"
import { cn } from "@/lib/utils"

const CHAVE_ULTIMO = "mymoney:ultimo-backup"
const tamanho = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

function lerUltimo() {
  try {
    return localStorage.getItem(CHAVE_ULTIMO)
  } catch {
    return null
  }
}

export function SecaoBackup() {
  const [progresso, setProgresso] = useState<Progresso | null>(null)
  const [pronto, setPronto] = useState<ResultadoBackup | null>(null)
  const [ultimo, setUltimo] = useState(lerUltimo)
  const gerando = !!progresso && !pronto

  async function gerar() {
    setPronto(null)
    setProgresso({ etapa: "Começando", feito: 0, total: 1 })
    try {
      const { gerarBackup } = await import("@/lib/backup/gerar")
      const r = await gerarBackup(setProgresso)
      setPronto(r)
      const agora = new Date().toISOString()
      gravarPreferencia(CHAVE_ULTIMO, agora)
      setUltimo(agora)
    } catch (e) {
      setProgresso(null)
      toast.error("Não foi possível gerar o backup", { description: (e as Error).message })
    }
  }

  function baixar(r: ResultadoBackup) {
    const url = URL.createObjectURL(r.blob)
    const a = document.createElement("a")
    a.href = url
    a.download = r.nome
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  // iPhone instalado: o compartilhamento é o jeito de salvar em Arquivos / Drive / e-mail
  const arquivo = pronto ? new File([pronto.blob], pronto.nome, { type: "application/zip" }) : null
  const podeCompartilhar = !!arquivo && typeof navigator.canShare === "function" && navigator.canShare({ files: [arquivo] })

  return (
    <div className="grid gap-3">
      <Card className="gap-3">
        <CardContent className="grid gap-3">
          <p className="flex items-center gap-2 font-medium">
            <ArchiveIcon className="size-4 text-muted-foreground" /> Backup completo
          </p>
          <p className="text-sm text-muted-foreground">
            Um arquivo .zip com tudo para recriar o app em outro lugar se algo der errado: os dados de todas as tabelas (JSON e um script SQL que restaura
            tudo), a estrutura do banco, o código do app e um guia passo a passo. Só lê o banco, não muda nada.
          </p>
          <ul className="grid gap-1 text-xs text-muted-foreground">
            <li>• Não vão: chaves e senhas (.env), inscrições de notificação e as fotos (vai o link de cada uma).</li>
            <li>• Guarde fora do celular (Drive, e-mail, computador). Tem seus dados financeiros: não compartilhe.</li>
          </ul>
          <p className="text-xs text-muted-foreground">
            Último backup: {ultimo ? new Date(ultimo).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "nunca feito neste aparelho"}
          </p>
          <Button onClick={() => void gerar()} disabled={gerando} className="justify-self-start">
            <ArchiveIcon /> {gerando ? "Gerando…" : pronto ? "Gerar de novo" : "Gerar backup"}
          </Button>

          {progresso && !pronto && (
            <div className="grid gap-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round((progresso.feito / Math.max(1, progresso.total)) * 100)}%` }} />
              </div>
              <p className="text-[11px] text-muted-foreground">{progresso.etapa}…</p>
            </div>
          )}

          {pronto && (
            <div className="grid gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-300">
                <CheckCircle2Icon className="size-4" /> Pronto: {pronto.nome} ({tamanho(pronto.bytes)})
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => baixar(pronto)}>
                  <DownloadIcon /> Baixar
                </Button>
                {podeCompartilhar && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void navigator.share({ files: [arquivo!], title: pronto.nome }).catch(() => undefined)}
                  >
                    <Share2Icon /> Salvar em… / Enviar
                  </Button>
                )}
              </div>
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground">Registros por tabela</summary>
                <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5">
                  {pronto.resumo.map((r) => (
                    <li key={r.tabela} className={cn("flex justify-between gap-2", r.erro && "text-muted-foreground/60")} title={r.erro}>
                      <span className="truncate">{r.tabela}</span>
                      <span className="tabular-nums">{r.erro ? "—" : r.linhas}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
