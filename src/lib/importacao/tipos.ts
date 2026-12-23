export type BancoId = "nubank" | "santander" | "bradesco" | "itau" | "inter" | "c6" | "bb" | "caixa" | "outro"

export type TipoLinha = "compra" | "estorno" | "credito" | "pagamento"

/** O que cada leitor (CSV/PDF de um banco) devolve, antes da análise comum. */
export type LinhaBruta = {
  /** Onde a linha estava no arquivo, para o usuário conferir (ex.: "linha 5", "pág. 2") */
  origem: string
  data: string
  /** Texto como veio no arquivo */
  descricaoOriginal: string
  /** Descrição já sem o número da parcela */
  descricao: string
  /** Com sinal: positivo = compra, negativo = crédito/estorno/pagamento */
  valor: number
  parcela: { numero: number; total: number } | null
  /** Final do cartão (titular, adicional ou virtual) em que a compra foi feita */
  finalCartao: string | null
  /** O leitor já sabe que é um pagamento da fatura anterior */
  pagamento?: boolean
}

export type ErroLeitura = { origem: string; conteudo: string; motivo: string }

/** Dados da fatura que vêm no cabeçalho/resumo do documento. */
export type MetaFatura = {
  banco: BancoId
  formato: "csv" | "pdf"
  arquivo: string
  /** Finais de cartão encontrados no documento */
  finais: string[]
  vencimento: string | null
  /** Dia sugerido para o fechamento (= primeiro dia que já cai na fatura seguinte) */
  diaFechamentoSugerido: number | null
  limite: number | null
  /** Total da fatura informado pelo banco, para conferir a leitura */
  totalDeclarado: number | null
  /** Soma das parcelas que ainda virão, informada pelo banco */
  futurasDeclaradas: number | null
  nomeProduto: string | null
}

export type LeituraArquivo = {
  meta: MetaFatura
  linhas: LinhaBruta[]
  erros: ErroLeitura[]
  /** Linhas que pareciam lançamentos (lidas + com erro) */
  totalCandidatas: number
}

export type LinhaImportada = {
  chave: string
  origem: string
  incluir: boolean
  tipo: TipoLinha
  data: string
  descricaoOriginal: string
  descricao: string
  /** Nome personalizado (vem da memória de apelidos ou digitado na revisão) */
  apelido: string | null
  /** Sempre positivo; o sinal vem do tipo */
  valor: number
  /** Sugerida, pelo nome */
  categoriaNome: string | null
  /** Escolhida na revisão (null: você tirou) ou preenchida pela sugestão; undefined: ainda não definida */
  categoriaId?: string | null
  /** Preenchida por um palpite (não é o que você já usou para essa descrição): a revisão marca para conferir */
  categoriaSugerida?: boolean
  entidade: "pessoal" | "empresa"
  parcela: { numero: number; total: number } | null
  grupoParcela: string | null
  lancarFuturas: boolean
  origemChave: string | null
  finalCartao: string | null
  avisos: string[]
  duplicada: boolean
  /** Registro do app (já lançado à mão) com o mesmo valor: na mesma data (dias 0) ou a 1 dia */
  parecido?: {
    id: string
    descricao: string
    data: string
    dias: number
    /** Mês da fatura em que o registro está, quando não é a do arquivo */
    outraFatura?: string | null
  } | null
  /** Registro idêntico que já está na fatura (quando `duplicada`) */
  registroId?: string | null
  /** O usuário disse que é a mesma compra de um registro do app com outra data */
  mesma?: boolean
  /** Trazer para esta fatura o registro que está em outra (o arquivo mostra que é desta) */
  trazer?: boolean
}

export type GrupoParcelas = {
  chave: string
  descricao: string
  valor: number
  total: number
  numeros: number[]
  antecipado: boolean
  ultimaPresente: number
}

export type Conferencia = { ok: boolean; texto: string }

export type AnaliseImportacao = {
  meta: MetaFatura
  linhas: LinhaImportada[]
  grupos: GrupoParcelas[]
  erros: ErroLeitura[]
  totalCandidatas: number
  /** Soma com sinal do que foi lido (compras − créditos), sem pagamentos */
  totalLido: number
  /** Soma das parcelas futuras calculadas a partir das parcelas lidas */
  futurasCalculadas: number
  competencia: string
  origemCompetencia: string
  periodo: { inicio: string; fim: string } | null
  conferencias: Conferencia[]
  avisosGerais: string[]
}
