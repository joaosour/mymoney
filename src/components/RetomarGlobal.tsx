// Reabre o formulário que estava aberto quando o sistema fechou o app (ver lib/sessaoApp).
// A adição rápida tem o próprio caminho (AberturaRapida); os outros reabrem aqui, por cima da
// tela em que você estava, e leem o que já tinha sido preenchido com lerRascunho.
import { lazy, Suspense, useEffect, useState } from "react"

import { useCartoes } from "@/lib/api"
import { useContas } from "@/lib/api-lancamentos"
import { definirAbertura } from "@/lib/abertura"
import { pegarFormParaRetomar } from "@/lib/sessaoApp"
import type { ProdutoBrick, ProdutoCompleto, StatusBrick } from "@/lib/api-brick"
import type { Transacao } from "@/lib/tipos"
import type { CompraParaCadastro } from "@/pages/brick/InvestimentosBrick"

const LancamentoDialog = lazy(() => import("@/pages/lancamentos/LancamentoDialog").then((m) => ({ default: m.LancamentoDialog })))
const CompraDialog = lazy(() => import("@/pages/faturas/CompraDialog").then((m) => ({ default: m.CompraDialog })))
const VendaDialog = lazy(() => import("@/pages/brick/VendaForm").then((m) => ({ default: m.VendaDialog })))
const ProdutoDialog = lazy(() => import("@/pages/brick/ProdutoForm").then((m) => ({ default: m.ProdutoDialog })))
const DetalheTransacao = lazy(() => import("@/components/transacoes").then((m) => ({ default: m.DetalheTransacao })))

const TIPOS = ["lancamento-novo", "compra-cartao", "venda", "produto", "transacao"]

type Args = {
  contaId?: string
  cartaoId?: string
  competenciaVista?: string
  produto?: ProdutoBrick | null
  transacao?: Transacao | null
  editar?: ProdutoCompleto | null
  statusInicial?: StatusBrick
  compraInicial?: CompraParaCadastro | null
  travado?: boolean
  item?: Transacao
}

export function RetomarGlobal() {
  const [aberto, setAberto] = useState(() => {
    const f = pegarFormParaRetomar(TIPOS)
    return f ? { tipo: f.tipo, args: (f.args ?? {}) as Args } : null
  })
  // Depois de cadastrar o aparelho, "Vender agora" abre a venda dele aqui mesmo
  const [venda, setVenda] = useState<ProdutoBrick | null>(null)
  const contas = useContas()
  const cartoes = useCartoes()

  // Enquanto o formulário retomado está aberto, os avisos da abertura (pendências) esperam
  const algum = !!aberto || !!venda
  useEffect(() => {
    if (!algum) return
    definirAbertura("rapida-aberta")
    return () => definirAbertura("livre")
  }, [algum])

  // Não dá para reabrir (a conta ou o cartão não existe mais): desiste sem travar os avisos
  const a = aberto?.args ?? {}
  const impossivel =
    (aberto?.tipo === "lancamento-novo" && !!contas.data && contas.data.length === 0) ||
    (aberto?.tipo === "compra-cartao" && !!cartoes.data && (!a.competenciaVista || !cartoes.data.some((c) => c.id === a.cartaoId))) ||
    (aberto?.tipo === "transacao" && !a.item)
  useEffect(() => {
    if (impossivel) setAberto(null)
  }, [impossivel])

  if (!algum) return null
  const fechar = () => setAberto(null)
  let conteudo = null
  switch (aberto?.tipo) {
    case "lancamento-novo": {
      const lista = contas.data ?? []
      const conta = lista.find((c) => c.id === a.contaId) ?? lista[0]
      if (conta) conteudo = <LancamentoDialog open onOpenChange={(o) => !o && fechar()} conta={conta} contas={lista} />
      break
    }
    case "compra-cartao": {
      const cartao = cartoes.data?.find((c) => c.id === a.cartaoId)
      if (cartao && a.competenciaVista) conteudo = <CompraDialog open onOpenChange={(o) => !o && fechar()} cartao={cartao} competenciaVista={a.competenciaVista} />
      break
    }
    case "venda":
      conteudo = <VendaDialog aberto produto={a.produto ?? null} transacao={a.transacao ?? null} travado={a.travado} onFechar={fechar} />
      break
    case "produto":
      conteudo = (
        <ProdutoDialog
          aberto
          editar={a.editar ?? null}
          statusInicial={a.statusInicial}
          compraInicial={a.compraInicial ?? null}
          travado={a.travado}
          onFechar={fechar}
          onVenderAgora={(p) => {
            fechar()
            setVenda(p)
          }}
        />
      )
      break
    case "transacao":
      if (a.item) conteudo = <DetalheTransacao item={a.item} onFechar={fechar} />
      break
  }
  return (
    <Suspense fallback={null}>
      {conteudo}
      {venda && <VendaDialog aberto produto={venda} onFechar={() => setVenda(null)} />}
    </Suspense>
  )
}
