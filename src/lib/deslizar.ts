// Deslizar registros nas listas: quais ações ficam em cada lado, por tela (Configurações →
// Extrato e classificação → Deslizar registros).
//
// - Até 4 ações por lado. Deslize curto: mostra os botões das ações daquele lado.
//   Deslize longo: faz a 1ª ação do lado (a que fica na ponta), com destaque no botão dela.
// - "esquerda" = deslizar o dedo para a esquerda (←): os botões aparecem à direita.
// - Cada tela só oferece as ações que fazem sentido nela (ex.: mudar o banco não existe na fatura).
import { useConfiguracoes, type ConfigDeslizar } from "@/lib/api-extrato"

export type AcaoDeslize =
  | "editar"
  | "excluir"
  | "data"
  | "hora"
  | "titulo"
  | "valor"
  | "categoria"
  | "banco"
  | "entidade"
  | "nivel"
  | "situacao"
  | "adiar"
  | "fatura-anterior"
  | "fatura-seguinte"

export type PaginaDeslize = "extrato" | "lancamentos" | "faturas"
export type LadosDeslize = { esquerda: AcaoDeslize[]; direita: AcaoDeslize[] }
export type ConfigDeslizePaginas = { longo: boolean; paginas: Record<PaginaDeslize, LadosDeslize> }

export const MAX_POR_LADO = 4

export const ACOES_DESLIZE: Record<AcaoDeslize, { rotulo: string; descricao: string }> = {
  editar: { rotulo: "Editar", descricao: "Abre o registro já liberado para editar" },
  excluir: { rotulo: "Excluir", descricao: "Pede confirmação antes" },
  data: { rotulo: "Data", descricao: "Muda a data (atalhos hoje, ontem, ±1 dia)" },
  hora: { rotulo: "Hora", descricao: "Define ou tira a hora" },
  titulo: { rotulo: "Nome", descricao: "Nome personalizado (o original fica guardado)" },
  valor: { rotulo: "Valor", descricao: "Corrige o valor" },
  categoria: { rotulo: "Categoria", descricao: "Troca a categoria" },
  banco: { rotulo: "Banco", descricao: "Move para outro banco ajustando os saldos" },
  entidade: { rotulo: "Pessoal/Empresa", descricao: "Alterna entre pessoal e empresa" },
  nivel: { rotulo: "Nível e tipo", descricao: "No orçamento: A, B, C ou D e se é fixo, comum ou eventual" },
  situacao: { rotulo: "Previsto/Concluído", descricao: "Confirma ou volta para previsto" },
  adiar: { rotulo: "Adiar", descricao: "Empurra a data em alguns dias (só este ou os próximos da série)" },
  "fatura-anterior": { rotulo: "Fatura anterior", descricao: "Passa a compra para a fatura do mês anterior" },
  "fatura-seguinte": { rotulo: "Próxima fatura", descricao: "Passa a compra para a fatura do mês seguinte" },
}

export const PAGINAS_DESLIZE: Record<PaginaDeslize, { rotulo: string; acoes: AcaoDeslize[] }> = {
  extrato: { rotulo: "Extrato", acoes: ["hora", "categoria", "nivel", "data", "titulo", "valor", "banco", "entidade", "editar", "excluir"] },
  lancamentos: { rotulo: "Lançamentos", acoes: ["situacao", "adiar", "categoria", "nivel", "data", "hora", "titulo", "valor", "banco", "entidade", "editar", "excluir"] },
  faturas: { rotulo: "Faturas", acoes: ["categoria", "nivel", "hora", "titulo", "entidade", "fatura-anterior", "fatura-seguinte", "editar", "excluir"] },
}

export const DESLIZE_PADRAO: ConfigDeslizePaginas = {
  longo: true,
  paginas: {
    extrato: { esquerda: ["hora", "data", "titulo", "excluir"], direita: ["categoria", "nivel", "entidade", "valor"] },
    lancamentos: { esquerda: ["situacao", "data", "valor", "excluir"], direita: ["categoria", "nivel", "adiar", "titulo"] },
    faturas: { esquerda: ["fatura-seguinte", "titulo", "hora", "excluir"], direita: ["categoria", "nivel", "entidade", "fatura-anterior"] },
  },
}

/** Mapa das ações antigas (uma por lado, só no Extrato) para as novas */
const ANTIGA: Record<string, AcaoDeslize | null> = { hora: "hora", categoria: "categoria", entidade: "entidade", excluir: "excluir", nada: null }

/** Junta o salvo com o padrão; sem nada salvo, o Extrato começa pelas ações antigas */
export function normalizarDeslize(salvo: unknown, antigo?: ConfigDeslizar | null): ConfigDeslizePaginas {
  const s = (salvo ?? {}) as Partial<ConfigDeslizePaginas>
  const paginas = {} as Record<PaginaDeslize, LadosDeslize>
  for (const p of Object.keys(PAGINAS_DESLIZE) as PaginaDeslize[]) {
    const permitidas = new Set(PAGINAS_DESLIZE[p].acoes)
    const lados = s.paginas?.[p]
    const limpar = (l: unknown, usadas: Set<AcaoDeslize>) =>
      (Array.isArray(l) ? (l as AcaoDeslize[]) : []).filter((a) => permitidas.has(a) && !usadas.has(a) && (usadas.add(a), true)).slice(0, MAX_POR_LADO)
    if (lados) {
      const usadas = new Set<AcaoDeslize>()
      paginas[p] = { esquerda: limpar(lados.esquerda, usadas), direita: limpar(lados.direita, usadas) }
    } else if (p === "extrato" && antigo && (antigo.esquerda !== "hora" || antigo.direita !== "categoria")) {
      // Quem tinha mudado o deslizar antigo: as ações dele continuam sendo a 1ª de cada lado
      const padrao = DESLIZE_PADRAO.paginas.extrato
      const e = ANTIGA[antigo.esquerda]
      const d = ANTIGA[antigo.direita]
      const unicos = (l: AcaoDeslize[]) => l.filter((x, i) => l.indexOf(x) === i)
      paginas[p] = {
        esquerda: e ? unicos([e, ...padrao.esquerda]).filter((x) => x !== d).slice(0, MAX_POR_LADO) : [],
        direita: d ? unicos([d, ...padrao.direita]).filter((x) => x !== e).slice(0, MAX_POR_LADO) : [],
      }
    } else paginas[p] = { esquerda: [...DESLIZE_PADRAO.paginas[p].esquerda], direita: [...DESLIZE_PADRAO.paginas[p].direita] }
  }
  return { longo: s.longo ?? true, paginas }
}

export function useConfigDeslize(): ConfigDeslizePaginas {
  const cfg = useConfiguracoes().data
  return normalizarDeslize(cfg?.deslizarPaginas, cfg?.deslizar)
}
