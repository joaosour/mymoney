// A fila da adição rápida: o que está sendo salvo, o que não salvou e os rascunhos. Fica fora do
// formulário: fechar no meio não perde nada, e o que falhou (sem internet, por exemplo) continua na
// lista quando ele abrir de novo, mesmo depois de fechar o app.
import { logado } from "@/lib/login"
import type { CampoAutomatico } from "@/lib/preenchimentoRapido"
import type { Entidade, Transacao } from "@/lib/tipos"

export type ModoRapido = "conta" | "cartao"

export type FormRapido = {
  descricao: string
  tipo: "despesa" | "receita"
  valor: number | null
  data: string
  /** "HH:MM"; vazio = hora do registro (se a data for hoje) */
  hora: string
  categoria_id: string | null
  conta_id: string | null
  cartao_id: string | null
  entidade: Entidade | null
  observacao: string
  parcelas: number
  /** Campos que você escolheu; os outros se preenchem sozinhos. Sem a lista (rascunho antigo): tudo escolhido */
  escolhidos?: CampoAutomatico[]
}

export type NaFila = {
  /** É também o id do lançamento no banco: tentar de novo não duplica o que já tinha chegado lá */
  id: string
  modo: ModoRapido
  dados: FormRapido
  estado: "salvando" | "erro" | "rascunho"
  erro?: string
  /** Mudado depois de tentar salvar: os ids das tentativas, que podem ter chegado ao banco com os dados de antes */
  antigos?: string[]
  /** Confirmando um previsto (em vez de criar um novo) */
  previsto?: Transacao
  /** Contado no Assistente: a conversa mostra quantos da frase já foram salvos */
  fala?: { id: string; total: number }
  /** Veio de um aviso do banco: sai da lista de avisos quando for salvo */
  aviso?: string
}

const CHAVE = "mymoney:rapida-fila"

function ler(): NaFila[] {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE) ?? "[]") as NaFila[]
    if (!Array.isArray(l)) return []
    return l
      .filter((x) => x && typeof x.id === "string" && !!x.dados)
      .map((x) => (x.estado === "salvando" ? { ...x, estado: "erro", erro: "o app fechou antes de terminar" } : x))
  } catch {
    return []
  }
}

let fila = ler()
const ouvintes = new Set<() => void>()

export const lerFila = () => fila
export function ouvirFila(f: () => void) {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}

export function mudarFila(f: (l: NaFila[]) => NaFila[]) {
  fila = f(fila)
  try {
    if (!fila.length) localStorage.removeItem(CHAVE)
    else if (logado()) localStorage.setItem(CHAVE, JSON.stringify(fila))
  } catch {
    /* sem armazenamento: vale enquanto o app estiver aberto */
  }
  ouvintes.forEach((f) => f())
}
