// Tipos da importação de extrato de conta (não cartão de crédito).

export type TipoMovimento =
  | "receita"
  | "despesa"
  | "transferencia_entrada"
  | "transferencia_saida"
  | "pagamento_fatura"

/** O que cada leitor devolve, antes da análise. */
export type MovimentoBruto = {
  /** Onde estava no arquivo (ex.: "linha 5", "pág. 2") */
  origem: string
  data: string
  /** Descrição completa, como no banco */
  descricao: string
  /** Com sinal: positivo entra, negativo sai */
  valor: number
  /** Identificador da transação no banco (quando o arquivo traz) */
  idExterno: string | null
  /** Saldo depois da movimentação (quando o arquivo traz) */
  saldoApos: number | null
  /** Horário "HH:MM" (quando o arquivo traz) */
  hora?: string | null
}

export type MetaExtrato = {
  banco: string
  formato: "csv" | "pdf" | "ofx" | "imagem"
  arquivo: string
  titular: string | null
  periodo: { inicio: string; fim: string } | null
  saldoInicial: number | null
  saldoFinal: number | null
  totalEntradas: number | null
  totalSaidas: number | null
}

export type LeituraExtrato = {
  meta: MetaExtrato
  movimentos: MovimentoBruto[]
  erros: { origem: string; conteudo: string; motivo: string }[]
  totalCandidatas: number
}

/** Movimento já analisado, pronto para revisão. */
export type MovimentoImportado = MovimentoBruto & {
  chave: string
  incluir: boolean
  tipo: TipoMovimento
  /** Nome curto para a lista (ex.: "Pix enviado · Fulano") */
  titulo: string
  /** Sugerida, pelo nome */
  categoriaNome: string | null
  /** Escolhida na revisão (null: você tirou) ou preenchida pela sugestão; undefined: ainda não definida */
  categoriaId?: string | null
  /** Preenchida por um palpite (não é o que você já usou para essa descrição): a revisão marca para conferir */
  categoriaSugerida?: boolean
  entidade: "pessoal" | "empresa"
  etiquetas: string[]
  /** Cartão cuja fatura este pagamento quita */
  cartaoPagoId: string | null
  /** Lançamento previsto que este movimento confirma (conciliação) */
  previstoId: string | null
  previstoDescricao: string | null
  /**
   * Vários previstos que somam este movimento (um Pix só para duas vendas): em vez de criar um
   * registro novo, a importação confirma cada um e liga todos como "recebidos juntos".
   */
  previstosJuntos?: { id: string; descricao: string; valor: number }[] | null
  duplicada: boolean
  /**
   * Registro já lançado no app com o mesmo valor e data igual (dias 0) ou com 1 dia de diferença
   * (nome diferente: lançado à mão). Com dias 0, provavelmente é a mesma transação.
   */
  parecido: { id: string; descricao: string; data: string; dias: number } | null
  antesDoInicio: boolean
  /**
   * Entrou e saiu o mesmo valor no extrato (ex.: +850 hoje e −850 amanhã): fica 0 a 0 e não costuma
   * estar no app. Aponta o outro lado do par.
   */
  zeroAZero?: { chave: string; titulo: string; data: string; valor: number; dias: number } | null
  avisos: string[]
}

export type Conferencia = { ok: boolean; texto: string }
