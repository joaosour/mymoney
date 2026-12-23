// O saldo informado do banco acompanha o app: se a conta (ou fatura) estava batendo com o banco
// e o número do app mudou, por qualquer fluxo (lançamento rápido, confirmar previsto, venda,
// pedido, edição de valor, exclusão, desfazer...), o saldo informado muda junto.
// Não depende de cada tela avisar: compara o número do app antes e depois, sempre com os dados
// já recarregados. Configurações → "Somar lançamentos no saldo do banco": Automático (padrão:
// muda e mostra Desfazer), Perguntar ou Nunca.
import { useEffect, useRef } from "react"
import { useIsFetching, useIsMutating } from "@tanstack/react-query"
import { toast } from "sonner"

import { useConfiguracoes } from "@/lib/api-extrato"
import { iguais, ouvirLancados, useConferencia, useSalvarSaldoReal, type Lancado } from "@/lib/conferencia"
import { hojeISO } from "@/lib/datas"
import { formatarMoeda } from "@/lib/format"
import { acompanhamentoPausado } from "@/lib/lancados"
import { botaoDesfazer } from "@/lib/botaoDesfazer"

/** Só liga quando já existe algum valor do banco informado. */
export function OfertaSaldoReal() {
  const config = useConfiguracoes()
  const r = config.data?.saldosReais
  if (config.data?.somarBanco === "nunca") return null
  if (!r || (Object.keys(r.contas).length === 0 && Object.keys(r.faturas).length === 0)) return null
  return <Oferta />
}

type Foto = { grupo: "contas" | "faturas"; id: string; nome: string; app: number; real: number | null }
type Mudanca = Foto & { antes: number; delta: number; descricao: string }

const r2 = (v: number) => Math.round(v * 100) / 100

function Oferta() {
  const conferencia = useConferencia()
  const { gravarVarios } = useSalvarSaldoReal()
  const cfg = useConfiguracoes().data
  const segundos = cfg?.tempoSomar ?? 12
  const auto = (cfg?.somarBanco ?? "automatico") === "automatico"
  // Só compara com tudo recarregado: nada sendo buscado nem gravado
  const ocupado = useIsFetching() + useIsMutating() > 0
  const atual = useRef({ gravarVarios, segundos, auto })
  useEffect(() => {
    atual.current = { gravarVarios, segundos, auto }
  })

  // Última foto dos números do app (com os dados em dia) e o dia em que foi tirada
  const anterior = useRef<{ dia: string; itens: Map<string, Foto> } | null>(null)
  // O que as telas avisaram desde a última foto: só para dar nome à mudança no aviso
  const avisos = useRef<Lancado[]>([])
  useEffect(() => ouvirLancados((l) => void avisos.current.push(l)), [])

  useEffect(() => {
    if (ocupado || !conferencia.contas || !conferencia.faturas) return
    const fotos: Foto[] = [
      ...conferencia.contas.map((i): Foto => ({ grupo: "contas", id: i.conta.id, nome: i.conta.nome, app: i.app, real: i.real?.valor ?? null })),
      ...conferencia.faturas.map(
        (i): Foto => ({ grupo: "faturas", id: i.fatura.id, nome: `fatura ${i.cartao?.nome ?? i.fatura.cartao_nome}`, app: i.app, real: i.real?.valor ?? null }),
      ),
    ]
    // Espera um instante: uma ação pode disparar mais de uma recarga em seguida
    const t = setTimeout(() => {
      const dia = hojeISO()
      const antes = anterior.current
      anterior.current = { dia, itens: new Map(fotos.map((f) => [`${f.grupo}:${f.id}`, f])) }
      const nomes = avisos.current
      avisos.current = []
      // Primeira foto, virada do dia ou importação de extrato (o banco já tinha esses movimentos): só anota
      if (!antes || antes.dia !== dia || acompanhamentoPausado()) return
      const mudancas: Mudanca[] = []
      for (const f of fotos) {
        const era = antes.itens.get(`${f.grupo}:${f.id}`)
        if (!era || f.real == null || iguais(era.app, f.app)) continue
        // Só acompanha se antes da mudança estava batendo (app = banco)
        if (!iguais(f.real, era.app)) continue
        const doItem = nomes.filter((l) => (l.tipo === "conta" ? f.grupo === "contas" && l.contaId === f.id : f.grupo === "faturas"))
        const descricao = doItem.length === 1 ? doItem[0].descricao : doItem.length > 1 ? `${doItem.length} lançamentos` : "O saldo no app mudou"
        mudancas.push({ ...f, antes: f.real, delta: r2(f.app - era.app), descricao })
      }
      if (mudancas.length === 0) return
      const { gravarVarios: g, segundos: seg, auto: a } = atual.current
      const texto = (m: Mudanca) => `${m.descricao}: ${m.delta > 0 ? "+" : "−"}${formatarMoeda(Math.abs(m.delta))}. Fica ${formatarMoeda(m.app)}, igual ao app.`
      const voltar = (m: Mudanca) => () =>
        void atual.current.gravarVarios([{ tipo: m.grupo, id: m.id, valor: m.antes }]).catch((e: Error) => toast.error("Não foi possível desfazer", { description: e.message }))
      if (a) {
        // Uma gravação só para todas as contas que mudaram (duas gravações seguidas se atropelariam)
        void g(mudancas.map((m) => ({ tipo: m.grupo, id: m.id, valor: m.app })))
          .then(() => {
            for (const m of mudancas)
              toast(`${m.delta > 0 ? "Somado no" : "Tirado do"} saldo do banco (${m.nome})`, {
                description: texto(m),
                duration: seg * 1000,
                action: botaoDesfazer(`${m.delta > 0 ? "Somado no" : "Tirado do"} saldo do banco (${m.nome}): ${formatarMoeda(Math.abs(m.delta))}`, voltar(m), `O saldo do banco volta para ${formatarMoeda(m.antes)}. O lançamento continua no app.`),
              })
          })
          .catch((e: Error) => toast.error("Não foi possível atualizar o saldo do banco", { description: e.message }))
        return
      }
      for (const m of mudancas)
        toast(`${m.delta > 0 ? "Somar no" : "Tirar do"} saldo do banco (${m.nome})?`, {
          description: texto(m),
          duration: seg * 1000,
          action: {
            label: m.delta > 0 ? "Somar" : "Tirar",
            onClick: () =>
              void atual.current
                .gravarVarios([{ tipo: m.grupo, id: m.id, valor: m.app }])
                .then(() => toast.success("Saldo do banco atualizado"))
                .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message })),
          },
        })
    }, 700)
    return () => clearTimeout(t)
  }, [ocupado, conferencia.contas, conferencia.faturas])
  return null
}
