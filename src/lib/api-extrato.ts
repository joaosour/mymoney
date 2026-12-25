import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { LocalConhecido } from "@/lib/locais"
import { dataDentroDaFatura, datasDaFatura, primeiroDiaDoMes, somarDias, somarMeses } from "@/lib/datas"
import type { Existente } from "@/lib/extrato/analise"
import type { MetaExtrato, MovimentoImportado } from "@/lib/extrato/tipos"
import { idDaCategoria, type CategoriaDaLista } from "@/lib/categorias"
import { pausarAcompanhamento } from "@/lib/lancados"
import { supabase } from "@/lib/supabase"
import { aplicarPreferencias } from "@/lib/preferencias"
import { gravarCache, lerCache } from "@/lib/cacheLocal"
import { comHora } from "@/lib/hora"
import { aplicarPosicaoAcoes } from "@/lib/rolagem"
import type { Cartao, Conta } from "@/lib/tipos"

function db() {
  if (!supabase) throw new Error("Supabase não configurado (.env.local)")
  return supabase
}

function checar<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

const ENTRADAS = new Set(["receita", "transferencia_entrada"])
export const valorComSinal = (natureza: string, valor: number) => (ENTRADAS.has(natureza) ? valor : -valor)

// ---------- Configurações gerais ----------

/** Campos que aparecem na tela de classificação */
export type CampoClassificacao = "nome" | "categoria" | "nivel" | "tipo" | "observacao" | "entidade" | "etiquetas" | "data" | "valor"

export type ConfigClassificacao = {
  campos: CampoClassificacao[]
  /** Quais transações entram na fila (sem_nivel: gastos pessoais sem nível escolhido no próprio gasto) */
  fila: "sem_categoria" | "sem_nivel" | "todas"
  origem: "tudo" | "cartao" | "conta"
  /** Avança sozinho para a próxima ao salvar */
  avancarAoSalvar: boolean
  /** Ao salvar e ir para a próxima, volta a tela para o topo */
  rolarAoTopo: boolean
}

export const CLASSIFICACAO_PADRAO: ConfigClassificacao = {
  campos: ["nome", "categoria", "observacao"],
  fila: "sem_categoria",
  origem: "tudo",
  avancarAoSalvar: true,
  rolarAoTopo: true,
}

/** Passos da adição rápida (o resto fica em "Mais campos", recolhido) */
export type PassoConta = "descricao" | "tipo" | "valor" | "data" | "hora" | "categoria" | "conta" | "entidade" | "observacao" | "revisao"
export type PassoCartao = "descricao" | "cartao" | "valor" | "parcelas" | "data" | "hora" | "categoria" | "entidade" | "observacao" | "revisao"

export type ConfigAdicaoRapida = {
  /** O que abre junto com o app */
  abrir: "nao" | "conta" | "cartao"
  conta: PassoConta[]
  cartao: PassoCartao[]
  /** Valor: "reais" = "5" vale R$ 5,00 (com vírgula para centavos); "centavos" = como maquininha */
  valor: ModoValor
  /** Teclado nos passos de botão: "sempre" continua aberto; "fecha" fecha e reabre no próximo campo */
  teclado: "sempre" | "fecha"
  /** Quem decide se abre com o app: "manual" = o campo `abrir`; "local" = só fora dos locais (lib/locais) */
  quando?: "manual" | "local"
  /** Casa, trabalho...: dentro do raio deles o formulário não abre */
  locais?: LocalConhecido[]
  /** No automático, abrir em conta ou cartão */
  modoLocal?: "conta" | "cartao"
  /** No automático, quando a localização não vem */
  semLocal?: "abrir" | "nao"
}

export type OrigemRecentes = "conta" | "cartao" | "tudo"

/** Confirmar um previsto pela adição rápida: o que sugerir e o que pedir (na ordem) */
export type PassoConfirmar = "valor" | "hora" | "data"
export type ConfigConfirmarPrevisto = {
  /** Mostrar os previstos parecidos enquanto digita a descrição */
  sugerir: boolean
  /** Quantos dias para frente (e para trás, os atrasados) procurar */
  dias: number
  /** Etapas mostradas ao escolher um previsto, na ordem */
  passos: PassoConfirmar[]
}
export const CONFIRMAR_PREVISTO_PADRAO: ConfigConfirmarPrevisto = { sugerir: true, dias: 15, passos: ["valor", "hora", "data"] }

/** Campos dos formulários completos por onde o "Próximo" passa (na ordem) */
export type PassoForm = "descricao" | "valor" | "data" | "hora" | "conta" | "cartao" | "tipo" | "categoria" | "entidade" | "situacao" | "observacao" | "etiquetas" | "apelido"
export type ConfigFluxo = {
  conta: PassoForm[]
  cartao: PassoForm[]
  /** Tela de revisão antes de salvar */
  revisao: boolean
}
export const FLUXO_PADRAO: ConfigFluxo = {
  conta: ["descricao", "valor", "hora", "categoria"],
  cartao: ["descricao", "valor", "hora", "categoria"],
  revisao: true,
}

/** Filtros do Extrato (a ordem é personalizável) */
export type FiltroExtrato = "todos" | "entradas" | "saidas" | "transferencias" | "faturas" | "iphone" | "semClassificacao" | "semHora" | "trocas" | "categoria"
export const FILTROS_EXTRATO: { id: FiltroExtrato; nome: string }[] = [
  { id: "todos", nome: "Todos" },
  { id: "entradas", nome: "Entradas" },
  { id: "saidas", nome: "Saídas" },
  { id: "transferencias", nome: "Transferências" },
  { id: "faturas", nome: "Faturas" },
  { id: "iphone", nome: "iPhone" },
  { id: "semClassificacao", nome: "Sem classificação" },
  { id: "semHora", nome: "Sem hora" },
  { id: "trocas", nome: "Trocas" },
  { id: "categoria", nome: "Categoria" },
]
/** Junta a ordem salva com os filtros que existem (novos entram no fim) */
export function ordemFiltros(salva: unknown): FiltroExtrato[] {
  const todos = FILTROS_EXTRATO.map((f) => f.id)
  const lista = Array.isArray(salva) ? (salva as string[]).filter((x): x is FiltroExtrato => todos.includes(x as FiltroExtrato)) : []
  return [...new Set([...lista, ...todos])]
}

export type AcaoDeslizar = "hora" | "categoria" | "entidade" | "excluir" | "nada"
export type ConfigDeslizar = { esquerda: AcaoDeslizar; direita: AcaoDeslizar }
/** esquerda = deslizar da direita para a esquerda */
export const DESLIZAR_PADRAO: ConfigDeslizar = { esquerda: "hora", direita: "categoria" }

/** Como digitar valores em todo o app */
export type ModoValor = "reais" | "centavos"

export const ADICAO_RAPIDA_PADRAO: ConfigAdicaoRapida = {
  abrir: "nao",
  conta: ["descricao", "tipo", "valor", "revisao"],
  cartao: ["descricao", "cartao", "valor", "revisao"],
  valor: "reais",
  teclado: "sempre",
}

export type VisualBanco = {
  modo: "sigla" | "logo"
  /** Site de onde vem o logo */
  dominio?: string
  /** Imagem própria (data URL já reduzida); vale mais que o site */
  imagem?: string
  /** Cor atrás do logo (padrão: a da marca ou branco) */
  fundo?: string
  /** true = logo inteiro com folga; false = preenche o formato (padrão: conforme a marca) */
  margem?: boolean
}

export type Configuracoes = {
  dataInicio: string
  titular: string | null
  modo: "tudo" | "pessoal" | "empresa" | null
  classificacao: ConfigClassificacao
  /** Abrir o formulário de novo lançamento (despesa, hoje, Alimentação) ao abrir o app */
  abrirLancamento: boolean
  /** Adição rápida: passos de cada modo e o que abre com o app */
  adicaoRapida: ConfigAdicaoRapida
  /** Descrições embaixo dos títulos ocultas (o usuário tocou no título) */
  ocultarDescricoes: boolean
  /** Organização da tela de Início (ordem, tamanho, ocultos) */
  layoutInicio: unknown
  layoutBrick: unknown
  /** Deslizar por tela (lib/deslizar.ts) */
  deslizarPaginas: unknown
  /** Aparência dos bancos: sigla ou logo (do site ou imagem própria), cor de fundo e encaixe */
  bancosVisual: Record<string, VisualBanco>
  /** Logos escolhidos: texto da descrição → site da marca */
  regrasLogo: { padrao: string; dominio: string; nome: string }[]
  /** Como digitar valores em todos os campos de valor do app */
  modoValor: ModoValor
  /** Segundos do aviso com "Desfazer" */
  tempoDesfazer: number
  /** Segundos do aviso "Somar no saldo do banco?" (e "Subtrair") */
  tempoSomar: number
  /** Lançamento novo com conta/fatura batendo com o banco: somar no saldo do banco sozinho, perguntar ou nunca */
  somarBanco: "automatico" | "perguntar" | "nunca"
  /** Ao voltar um confirmado para previsto: data (voltar à prevista?) e hora (limpar?) */
  voltarPrevisto: { data: "perguntar" | "voltar" | "manter"; hora: "perguntar" | "limpar" | "manter" }
  /** Na pergunta da data ao confirmar: qual opção já vem destacada */
  destaqueDataConfirmar: "hoje" | "manter"
  /** Velocidade do texto que passa na faixa de alertas do Início (px por segundo) */
  velocidadeLetreiro: number
  /** Adição rápida: qual botão fica à direita (em destaque) na última etapa */
  botoesSalvar: "fechar-direita" | "proximo-direita"
  /** Avisos automáticos (Mais → Notificações); formato em lib/notificacoesAuto */
  notificacoesAuto: unknown
  /** Tela ao abrir o app: "/" (Início), outra rota, ou "ultima" (a da última vez) */
  telaInicial: string
  /** Ao confirmar um previsto com data diferente de hoje: perguntar, sempre hoje ou manter */
  dataAoConfirmar: "perguntar" | "hoje" | "manter"
  /** Adição rápida: sugerir previstos parecidos e o que pedir ao confirmar um deles */
  confirmarPrevisto: ConfigConfirmarPrevisto
  fluxoFormulario: ConfigFluxo
  /** Ao escolher ou criar categoria pela busca: fecha o teclado e rola até o fim (botões) */
  fecharTecladoCategoria: boolean
  /** Brick: como agrupar as Vendas por padrão */
  agrupamentoBrick: { vendas: string }
  /** Ordem dos itens da barra de baixo e do "Mais" (rotas); vazio = padrão */
  navegacaoOrdem: { principal: string[]; mais: string[] }
  /** Nomes personalizados das telas (rota → nome), na navegação e no título da tela */
  navegacaoNomes: Record<string, string>
  /** Orçamento do mês por categoria de despesa */
  orcamento: ConfigOrcamento
  /** Segundos até aplicar sozinho a categoria escolhida (0 = nunca aplica sozinho) */
  tempoAplicar: number
  /** Ordem dos filtros do Extrato */
  ordemFiltrosExtrato: FiltroExtrato[]
  /** Busca de lugares: raio em km em volta da sua localização (0 = sem limite) */
  raioBusca: number
  /** iPhone instalado: quantos px a barra de navegação desce além da borda */
  ajusteBarra: number
  /** Extrato: o que acontece ao deslizar um registro para cada lado */
  deslizar: ConfigDeslizar
  /** Movimentações recentes do Início: só conta, só cartão ou tudo */
  origemRecentes: OrigemRecentes
  /** Saldos informados (visto no app do banco): por conta e por fatura */
  saldosReais: SaldosReais
  /** Brick: transação do recebimento lançada ao registrar uma venda (o que vem preenchido) */
  vendaTransacao: ConfigVendaTransacao
  /** Reserva financeira: conta(s) da reserva e a meta */
  reserva: ConfigReserva
  /** Flash (benefício): conta do saldo Flash e como reconhecer os Pix */
  flash: ConfigFlash
}

export type ConfigVendaTransacao = {
  /** Perguntar ao salvar uma venda se quer lançar a transação */
  perguntar: boolean
  /** Conta que recebe (vazio = a do Mercado Pago, se houver) */
  contaId: string | null
  /** Hora = agora menos estes minutos */
  minutosAntes: number
  /** Descrição: {produto}, {comprador} e {valor} são trocados pelos dados da venda */
  descricao: string
  categoriaId: string | null
  etiquetas: string[]
  entidade: "pessoal" | "empresa"
  /** Situação que já vem marcada (null = perguntar sempre) */
  situacao: "pago" | "pendente" | null
  /** Previsto: a data vai para o próximo dia útil */
  previstoProximoDiaUtil: boolean
}
export const VENDA_TRANSACAO_PADRAO: ConfigVendaTransacao = {
  perguntar: true,
  contaId: null,
  minutosAntes: 30,
  descricao: "Venda {produto}",
  categoriaId: null,
  etiquetas: ["iPhone"],
  entidade: "empresa",
  situacao: null,
  previstoProximoDiaUtil: true,
}

export type ConfigReserva = {
  /** Contas que são a reserva (caixinhas); vazio = contas do tipo poupança/investimento */
  contas: string[]
  /** Meta: valor fixo (R$) ou meses de gastos */
  metaModo: "valor" | "meses"
  metaValor: number
  metaMeses: number
}
export const RESERVA_PADRAO: ConfigReserva = { contas: [], metaModo: "meses", metaValor: 0, metaMeses: 6 }

/** Saldos (carteiras) do Flash: cada um é uma conta do app */
export type CarteiraFlash = "refeicao" | "premiacao" | "homeoffice"
export type ConfigFlash = {
  /** (antigo) conta única do Flash */
  contaId: string | null
  /** Conta de cada saldo do Flash */
  contas: Record<CarteiraFlash, string | null>
  /** Quanto cai por mês em cada saldo (sugestão do "Crédito do mês") */
  creditos: Record<CarteiraFlash, number>
  /** Texto que aparece no extrato dos bancos nos Pix para/da Flash */
  reconhecer: string
  /** Contas (recorrência ou nome) que, ao confirmar, abrem "Pagar pelo Flash" */
  pagarPeloFlash?: string[]
  /** Contas de consumo que você paga de outro jeito: não perguntar */
  naoPerguntar?: string[]
}
export const FLASH_PADRAO: ConfigFlash = {
  contaId: null,
  contas: { refeicao: null, premiacao: null, homeoffice: null },
  creditos: { refeicao: 874, premiacao: 150, homeoffice: 150 },
  reconhecer: "flash tecnologia",
}

/** Orçamento pessoal (limites, tipo e nível das categorias, renda): veja lib/orcamento */
import { ORCAMENTO_PADRAO, type ConfigOrcamento } from "@/lib/orcamento"
export { ORCAMENTO_PADRAO, type ConfigOrcamento }

export type SaldoReal = { valor: number; em: string }
export type SaldosReais = { contas: Record<string, SaldoReal>; faturas: Record<string, SaldoReal> }


async function buscarConfiguracoes(): Promise<Configuracoes> {
      const { data, error } = await db().from("configuracoes").select("chave, valor")
      // Antes da migração a tabela não existe: usa os padrões
      if (error) return { dataInicio: "2026-10-01", titular: null, modo: null, classificacao: CLASSIFICACAO_PADRAO, abrirLancamento: false, ocultarDescricoes: false, layoutInicio: null, layoutBrick: null, deslizarPaginas: null, regrasLogo: [], adicaoRapida: ADICAO_RAPIDA_PADRAO, bancosVisual: {}, saldosReais: { contas: {}, faturas: {} }, modoValor: "reais", origemRecentes: "conta", ajusteBarra: 0, deslizar: DESLIZAR_PADRAO, raioBusca: 10, tempoAplicar: 2.5, fecharTecladoCategoria: true, ordemFiltrosExtrato: ordemFiltros(null), tempoDesfazer: 5, tempoSomar: 12, somarBanco: "automatico", dataAoConfirmar: "perguntar", confirmarPrevisto: CONFIRMAR_PREVISTO_PADRAO, fluxoFormulario: FLUXO_PADRAO, destaqueDataConfirmar: "hoje", velocidadeLetreiro: 60, voltarPrevisto: { data: "perguntar", hora: "limpar" }, botoesSalvar: "fechar-direita", notificacoesAuto: null, telaInicial: "/", agrupamentoBrick: { vendas: "data" }, navegacaoOrdem: { principal: [], mais: [] }, navegacaoNomes: {}, orcamento: ORCAMENTO_PADRAO, vendaTransacao: VENDA_TRANSACAO_PADRAO, reserva: RESERVA_PADRAO, flash: FLASH_PADRAO }
      const mapa = new Map((data ?? []).map((r) => [r.chave as string, r.valor]))
      aplicarPreferencias(mapa.get("preferencias_ui"))
      aplicarPosicaoAcoes() // posição/visibilidade da barra dos formulários pode ter vindo de outro aparelho
      return {
        dataInicio: (mapa.get("data_inicio") as string) ?? "2026-10-01",
        titular: (mapa.get("titular") as string | null) ?? null,
        modo: (mapa.get("modo") as Configuracoes["modo"]) ?? null,
        classificacao: { ...CLASSIFICACAO_PADRAO, ...((mapa.get("classificacao") as Partial<ConfigClassificacao>) ?? {}) },
        abrirLancamento: mapa.get("abrir_lancamento") === true,
        ocultarDescricoes: mapa.get("ocultar_descricoes") === true,
        layoutInicio: mapa.get("layout_inicio") ?? null,
        layoutBrick: mapa.get("layout_brick") ?? null,
        deslizarPaginas: mapa.get("deslizar_paginas") ?? null,
        regrasLogo: (mapa.get("logos_regras") as Configuracoes["regrasLogo"] | undefined) ?? [],
        bancosVisual: (mapa.get("bancos_visual") as Configuracoes["bancosVisual"] | undefined) ?? {},
        origemRecentes: (mapa.get("movimentos_origem") as OrigemRecentes | undefined) ?? "conta",
        ajusteBarra: Number(mapa.get("ajuste_barra") ?? 0) || 0,
        fecharTecladoCategoria: mapa.get("fechar_teclado_categoria") !== false,
        agrupamentoBrick: { vendas: "data", ...((mapa.get("agrupamento_brick") as Partial<Configuracoes["agrupamentoBrick"]> | undefined) ?? {}) },
        navegacaoOrdem: { principal: [], mais: [], ...((mapa.get("navegacao_ordem") as Partial<Configuracoes["navegacaoOrdem"]> | undefined) ?? {}) },
        vendaTransacao: { ...VENDA_TRANSACAO_PADRAO, ...((mapa.get("venda_transacao") as Partial<ConfigVendaTransacao> | undefined) ?? {}) },
        reserva: { ...RESERVA_PADRAO, ...((mapa.get("reserva") as Partial<ConfigReserva> | undefined) ?? {}) },
        flash: (() => {
          const f = (mapa.get("flash") as Partial<ConfigFlash> | undefined) ?? {}
          return { ...FLASH_PADRAO, ...f, contas: { ...FLASH_PADRAO.contas, ...(f.contas ?? {}) }, creditos: { ...FLASH_PADRAO.creditos, ...(f.creditos ?? {}) } }
        })(),
        navegacaoNomes: (mapa.get("navegacao_nomes") as Record<string, string> | undefined) ?? {},
        orcamento: { ...ORCAMENTO_PADRAO, ...((mapa.get("orcamento") as Partial<ConfigOrcamento> | undefined) ?? {}) },
        tempoDesfazer: Number(mapa.get("tempo_desfazer") ?? 5) || 5,
        tempoSomar: Number(mapa.get("tempo_somar") ?? 12) || 12,
        somarBanco: (["automatico", "perguntar", "nunca"] as const).find((v) => v === mapa.get("somar_banco")) ?? "automatico",
        voltarPrevisto: {
          data: "perguntar",
          hora: "limpar",
          ...((mapa.get("voltar_previsto") as Partial<Configuracoes["voltarPrevisto"]> | undefined) ?? {}),
        },
        destaqueDataConfirmar: mapa.get("destaque_data_confirmar") === "manter" ? "manter" : "hoje",
        velocidadeLetreiro: Number(mapa.get("velocidade_letreiro") ?? 60) || 60,
        botoesSalvar: mapa.get("botoes_salvar") === "proximo-direita" ? "proximo-direita" : "fechar-direita",
        notificacoesAuto: mapa.get("notificacoes_auto") ?? null,
        telaInicial: typeof mapa.get("tela_inicial") === "string" ? (mapa.get("tela_inicial") as string) : "/",
        dataAoConfirmar: (mapa.get("data_ao_confirmar") as Configuracoes["dataAoConfirmar"] | undefined) ?? "perguntar",
        fluxoFormulario: { ...FLUXO_PADRAO, ...((mapa.get("fluxo_formulario") as Partial<ConfigFluxo> | undefined) ?? {}) },
        confirmarPrevisto: { ...CONFIRMAR_PREVISTO_PADRAO, ...((mapa.get("confirmar_previsto") as Partial<ConfigConfirmarPrevisto> | undefined) ?? {}) },
        tempoAplicar: mapa.has("tempo_aplicar") ? Number(mapa.get("tempo_aplicar")) || 0 : 2.5,
        ordemFiltrosExtrato: ordemFiltros(mapa.get("ordem_filtros_extrato")),
        raioBusca: mapa.has("raio_busca_km") ? Number(mapa.get("raio_busca_km")) || 0 : 10,
        deslizar: { ...DESLIZAR_PADRAO, ...((mapa.get("deslizar_extrato") as Partial<ConfigDeslizar> | undefined) ?? {}) },
        modoValor:
          (mapa.get("modo_valor") as ModoValor | undefined) ??
          ((mapa.get("adicao_rapida") as Partial<ConfigAdicaoRapida> | undefined)?.valor === "centavos" ? "centavos" : "reais"),
        saldosReais: { contas: {}, faturas: {}, ...((mapa.get("saldos_reais") as Partial<SaldosReais> | undefined) ?? {}) },
        adicaoRapida: {
          ...ADICAO_RAPIDA_PADRAO,
          // quem já tinha "abrir o formulário" ligado continua abrindo o de conta
          abrir: mapa.get("abrir_lancamento") === true ? "conta" : "nao",
          ...((mapa.get("adicao_rapida") as Partial<ConfigAdicaoRapida> | undefined) ?? {}),
        },
      }
}

export function useConfiguracoes() {
  return useQuery({
    queryKey: ["configuracoes"],
    staleTime: 30 * 60 * 1000,
    placeholderData: () => lerCache<Configuracoes>("configuracoes"),
    queryFn: async () => gravarCache("configuracoes", await buscarConfiguracoes()),
  })
}

export function useSalvarConfiguracao() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ chave, valor }: { chave: string; valor: unknown }) => {
      checar(await db().from("configuracoes").upsert({ chave, valor, atualizado_em: new Date().toISOString() }))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["configuracoes"] }),
  })
}

// ---------- Contas ----------

export type NovaConta = Pick<Conta, "nome" | "banco" | "saldo_inicial" | "data_saldo_inicial"> & {
  entidade_padrao: "pessoal" | "empresa"
}

export function useCriarConta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (c: NovaConta) =>
      checar(await db().from("contas").insert({ ...c, tipo: "corrente" }).select("*").single()) as unknown as Conta,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["contas"] }),
  })
}

// ---------- Importação de extrato ----------

/** Movimentos já gravados na conta perto do período (para duplicados e conciliação). */
export async function buscarExistentesDaConta(contaId: string, inicio: string, fim: string): Promise<Existente[]> {
  const colunas = "id, data, valor, natureza, descricao, apelido, id_externo, status"
  const buscar = (cols: string) =>
    db().from("transacoes").select(cols).eq("conta_id", contaId).gte("data", somarDias(inicio, -7)).lte("data", somarDias(fim, 7))
  // recebimento_id pode ainda não existir no banco (migração não rodada): busca sem ele
  let resposta = await buscar(`${colunas}, recebimento_id`)
  if (resposta.error && /recebimento_id/.test(resposta.error.message)) resposta = await buscar(colunas)
  const rows = (checar(resposta) ?? []) as unknown as Record<string, unknown>[]
  return rows.map((r) => ({
    recebimento_id: (r.recebimento_id as string | null | undefined) ?? null,
    id: r.id as string,
    data: r.data as string,
    valor: valorComSinal(r.natureza as string, Number(r.valor)),
    descricao: r.descricao as string,
    apelido: (r.apelido as string | null) ?? null,
    id_externo: (r.id_externo as string | null) ?? null,
    status: r.status as "pago" | "pendente",
    natureza: r.natureza as string,
  }))
}

/** Soma (com sinal) do que já está confirmado na conta entre duas datas. */
export async function somaConfirmadaDaConta(contaId: string, inicio: string, fim: string) {
  const rows =
    checar(
      await db()
        .from("transacoes")
        .select("valor, natureza")
        .eq("conta_id", contaId)
        .eq("status", "pago")
        .gte("data", inicio)
        .lte("data", fim),
    ) ?? []
  return rows.reduce((a, r) => a + valorComSinal(r.natureza as string, Number(r.valor)), 0)
}

/** Fatura do cartão cujo vencimento fica mais perto da data do pagamento. */
function competenciaPaga(cartao: Cartao, dataPagamento: string) {
  const base = primeiroDiaDoMes(dataPagamento)
  let melhor = base
  let menor = Infinity
  for (const k of [-2, -1, 0, 1]) {
    const comp = somarMeses(base, k)
    const { vencimento } = datasDaFatura(comp, cartao.dia_fechamento, cartao.dia_vencimento)
    const dist = Math.abs(Date.parse(vencimento) - Date.parse(dataPagamento))
    if (dist < menor) {
      menor = dist
      melhor = comp
    }
  }
  return melhor
}

export function useImportarExtrato() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      conta,
      cartoes,
      meta,
      movimentos,
      categorias,
      novoSaldoInicial,
    }: {
      conta: Conta
      cartoes: Cartao[]
      meta: MetaExtrato
      movimentos: MovimentoImportado[]
      categorias: { receita: CategoriaDaLista[]; despesa: CategoriaDaLista[] }
      novoSaldoInicial: { valor: number; data: string } | null
    }) => {
      // Print é do que acabou de acontecer: o saldo do banco acompanha, como num lançamento à mão.
      // Arquivo costuma ser de um período que o saldo informado já incluía: não acompanha.
      if (meta.formato !== "imagem") pausarAcompanhamento(120000)
      const importacao = checar(
        await db()
          .from("importacoes")
          .insert({
            // O banco só conhece os formatos de arquivo; que veio de print fica em dados_brutos
            origem: meta.formato === "imagem" ? "manual" : meta.formato,
            arquivo_nome: meta.arquivo,
            conta_id: conta.id,
            status: "processada",
            dados_brutos: { meta, movimentos },
          })
          .select("id")
          .single(),
      )!

      try {
        // Pagamentos de fatura: acha (ou cria) a fatura que vence mais perto da data
        const faturaDe = new Map<string, string>()
        for (const m of movimentos.filter((x) => x.tipo === "pagamento_fatura" && x.cartaoPagoId)) {
          const cartao = cartoes.find((c) => c.id === m.cartaoPagoId)!
          const comp = competenciaPaga(cartao, m.data)
          const id = checar(
            await db().rpc("fn_obter_fatura", { p_cartao_id: cartao.id, p_data: dataDentroDaFatura(comp, cartao.dia_fechamento) }),
          ) as string
          faturaDe.set(m.chave, id)
        }

        // Um movimento que vale por vários previstos (só faz sentido como receita ou despesa)
        const juntos = movimentos.filter((m) => !m.previstoId && m.previstosJuntos?.length && (m.tipo === "receita" || m.tipo === "despesa"))
        const novos = movimentos.filter((m) => !m.previstoId && !juntos.includes(m))
        const linhas = novos.map((m) => {
          const pagamento = m.tipo === "pagamento_fatura" && faturaDe.has(m.chave)
          return comHora({
            natureza: pagamento ? "pagamento_fatura" : m.tipo === "pagamento_fatura" ? "despesa" : m.tipo,
            descricao: m.titulo.trim() || m.descricao,
            valor: Math.abs(m.valor),
            data: m.data,
            status: "pago",
            conta_id: conta.id,
            categoria_id: idDaCategoria(m, m.tipo === "receita" ? categorias.receita : categorias.despesa),
            entidade: m.entidade,
            etiquetas: m.etiquetas,
            id_externo: m.idExterno,
            importacao_id: importacao.id,
            fatura_paga_id: pagamento ? faturaDe.get(m.chave)! : null,
            observacao: null,
          }, m.hora)
        })
        const criados = linhas.length ? ((checar(await db().from("transacoes").insert(linhas).select("id")) ?? []) as { id: string }[]) : []

        // Conciliação: o previsto vira confirmado com os dados reais do banco
        for (const m of movimentos.filter((x) => x.previstoId)) {
          checar(
            await db()
              .from("transacoes")
              .update(comHora({ status: "pago", data: m.data, valor: Math.abs(m.valor), id_externo: m.idExterno, importacao_id: importacao.id }, m.hora))
              .eq("id", m.previstoId!),
          )
        }

        // Um movimento para vários previstos: cada um vira confirmado (com o seu valor) e todos
        // ficam ligados como recebidos juntos. O id do banco fica no primeiro, para não reimportar.
        for (const m of juntos) {
          const recebimento_id = crypto.randomUUID()
          const ids = m.previstosJuntos!.map((p) => p.id)
          checar(await db().from("transacoes").update(comHora({ status: "pago", data: m.data, recebimento_id, importacao_id: importacao.id }, m.hora)).in("id", ids))
          if (m.idExterno) checar(await db().from("transacoes").update({ id_externo: m.idExterno }).eq("id", ids[0]))
        }

        // Faturas quitadas
        const faturas = [...new Set(faturaDe.values())]
        if (faturas.length) {
          const resumo = checar(await db().from("vw_faturas_resumo").select("id, total_fatura, total_pago").in("id", faturas)) ?? []
          const pagas = resumo.filter((f) => Number(f.total_pago) >= Number(f.total_fatura) - 0.005).map((f) => f.id as string)
          if (pagas.length) checar(await db().from("faturas").update({ status: "paga" }).in("id", pagas))
        }

        if (novoSaldoInicial) {
          checar(
            await db()
              .from("contas")
              .update({ saldo_inicial: novoSaldoInicial.valor, data_saldo_inicial: novoSaldoInicial.data })
              .eq("id", conta.id),
          )
        }
        return { ids: criados.map((t) => t.id), inseridos: linhas.length, conciliados: movimentos.length - novos.length - juntos.length + juntos.reduce((a, m) => a + m.previstosJuntos!.length, 0) }
      } catch (erro) {
        await db().from("importacoes").delete().eq("id", importacao.id)
        throw erro
      }
    },
    onSuccess: () =>
      Promise.all(
        ["lancamentos", "faturas-a-pagar", "fatura", "itens", "contas", "extrato"].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      ),
    // Depois de recarregar, a próxima comparação só anota os números novos
    onSettled: (_r, _e, v) => {
      if (v.meta.formato !== "imagem") pausarAcompanhamento()
    },
  })
}

/** Importações anteriores do mesmo arquivo nesta conta. */
export async function importacoesAnteriores(contaId: string, arquivo: string) {
  const { data } = await db()
    .from("importacoes")
    .select("criado_em")
    .eq("conta_id", contaId)
    .eq("arquivo_nome", arquivo)
    .order("criado_em", { ascending: false })
  return (data ?? []).map((r) => r.criado_em as string)
}
