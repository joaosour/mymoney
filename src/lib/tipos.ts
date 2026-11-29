export type Natureza = "receita" | "despesa" | "estorno" | "pagamento_fatura" | "ajuste"
export type Entidade = "pessoal" | "empresa"

export type Conta = {
  id: string
  nome: string
  tipo: string
  banco: string | null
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
}

export type Transacao = {
  id: string
  natureza: Natureza
  descricao: string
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
  criado_em: string
  categoria: { id: string; nome: string } | null
}

export type FaturaResumo = {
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
