export type Natureza =
  | "receita"
  | "despesa"
  | "estorno"
  | "pagamento_fatura"
  | "ajuste"
  | "transferencia_entrada"
  | "transferencia_saida"

/** Entra dinheiro na conta? */
export const ehEntrada = (n: string) => n === "receita" || n === "transferencia_entrada"
export const ehTransferencia = (n: string) => n === "transferencia_entrada" || n === "transferencia_saida"
export type Entidade = "pessoal" | "empresa"

export type Conta = {
  id: string
  nome: string
  tipo: string
  banco: string | null
  /** Uso padrão dos lançamentos importados (ex.: Mercado Pago mais profissional) */
  entidade_padrao: "pessoal" | "empresa"
  saldo_inicial: number
  data_saldo_inicial: string
}

export type Cartao = {
  id: string
  nome: string
  banco: string | null
  bandeira: string | null
  /** Só para identificar o cartão; a importação reconhece a fatura pelo banco */
  final_cartao: string | null
  dia_fechamento: number
  dia_vencimento: number
  limite: number | null
  conta_pagamento_id: string | null
}

export type Categoria = {
  id: string
  nome: string
  tipo: "receita" | "despesa"
  /** Categoria mãe (ex.: Feira → Alimentação) */
  categoria_pai_id: string | null
  /** Ícone escolhido na galeria (vazio = sugerido pelo nome) */
  icone?: string | null
  /** Nome para listas: "Alimentação › Feira" */
  rotulo: string
  /** 0 = categoria, 1 = subcategoria */
  nivel: 0 | 1
}

/** Ordena como árvore (mãe seguida das filhas) e monta o rótulo "Mãe › Filha". */
export function arvoreDeCategorias<T extends { id: string; nome: string; categoria_pai_id: string | null }>(lista: T[]) {
  const porId = new Map(lista.map((c) => [c.id, c]))
  const raizes = lista.filter((c) => !c.categoria_pai_id || !porId.has(c.categoria_pai_id))
  const filhas = (id: string) => lista.filter((c) => c.categoria_pai_id === id)
  const comparar = (a: T, b: T) => a.nome.localeCompare(b.nome, "pt-BR")
  return raizes.sort(comparar).flatMap((r) => [
    { ...r, rotulo: r.nome, nivel: 0 as const },
    ...filhas(r.id)
      .sort(comparar)
      .map((f) => ({ ...f, rotulo: `${r.nome} › ${f.nome}`, nivel: 1 as const })),
  ])
}

export type Transacao = {
  id: string
  natureza: Natureza
  /** Nome real (como veio na fatura/extrato) */
  descricao: string
  /** Nome personalizado; quando existe, é o que aparece nas listas */
  apelido: string | null
  /** Etiquetas livres (ex.: "iPhone") */
  etiquetas: string[]
  id_externo: string | null
  valor: number
  data: string
  data_processamento: string | null
  status: "pago" | "pendente"
  conta_id: string | null
  cartao_id: string | null
  fatura_id: string | null
  fatura_manual: boolean
  categoria_id: string | null
  entidade: Entidade
  parcelamento_id: string | null
  parcela_numero: number | null
  parcela_total: number | null
  transacao_origem_id: string | null
  recorrencia_id: string | null
  importacao_id: string | null
  fatura_paga_id: string | null
  final_cartao: string | null
  observacao: string | null
  /** Horário (HH:MM:SS), quando conhecido */
  hora?: string | null
  /** Troca/empréstimo: fora das análises (receitas, despesas, gráficos), mas no saldo */
  troca?: boolean
  /** Brick: saída da empresa usada para gasto pessoal (e como foi resolvida) */
  uso_pessoal?: "pendente" | "corrigido" | "ignorado" | "permitido" | null
  uso_pessoal_correcao_id?: string | null
  /** Marca antiga da aba Investimentos (removida); guardada só para não perder o dado */
  brick_ignorar?: boolean
  /** Liga a saída à volta da troca (mesmo id nos dois) */
  vinculo_id?: string | null
  /** Recebido junto: lançamentos com o mesmo id chegaram num movimento só do banco (um Pix para várias vendas) */
  recebimento_id?: string | null
  /** Valor emprestado: empréstimo do Acerto de contas a que pertence e o papel nele */
  emprestimo_id?: string | null
  emprestimo_papel?: "origem" | "devolucao" | null
  /** Despesa dividida com outras pessoas: quanto é delas (nas análises conta só valor - parte_outros) */
  parte_outros?: number | string | null
  /** Local (nome e coordenadas), quando definido */
  local_nome?: string | null
  local_lat?: number | null
  local_lon?: number | null
  criado_em: string
  categoria: { id: string; nome: string } | null
  /** Fatura em que a compra caiu (só vem em algumas consultas) */
  fatura?: { id: string; competencia: string; data_vencimento: string; status: "aberta" | "fechada" | "paga" } | null
}

export type FaturaResumo = {
  /** Quanto da fatura é pessoal / empresa / iPhone (quando carregado) */
  composicao?: { pessoal: number; empresa: number; iphone: number }
  id: string
  cartao_id: string
  cartao_nome: string
  competencia: string
  data_fechamento: string
  data_vencimento: string
  status: "aberta" | "fechada" | "paga"
  total_compras: number
  total_estornos: number
  total_fatura: number
  total_empresa: number
  qtd_itens: number
  total_pago: number
}

/** Nome para exibir: o personalizado, se houver; senão, o real. */
export function nomeDe(t: { descricao: string; apelido?: string | null }) {
  return t.apelido?.trim() || t.descricao
}
