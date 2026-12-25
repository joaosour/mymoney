import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { BotaoFluxo } from "@/components/ConfigFluxo";
import { RevisaoLancamento, type LinhaRevisao } from "@/components/RevisaoLancamento";
import { useCategoriasTodas } from "@/lib/api-config";
import { FLUXO_PADRAO, useConfiguracoes } from "@/lib/api-extrato";
import { editarDaRevisao } from "@/lib/editarDaRevisao";
import { PistaDoUltimo, ValorDoUltimo } from "@/components/PistaDoUltimo";
import { CAMPOS_AUTOMATICOS, lembrarUltimas, type CampoAutomatico } from "@/lib/preenchimentoRapido";
import { usePreenchimento } from "@/lib/usePreenchimento";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilIcon,
  PlusIcon,
  RepeatIcon,
  Trash2Icon,
  HandCoinsIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";

import { BancoLogo } from "@/components/BancoLogo";
import { CampoEtiquetas } from "@/components/campos";
import { MoneyInput } from "@/components/MoneyInput";
import { SugestoesDescricao } from "@/components/SugestoesDescricao";
import { CampoCategoria } from "@/components/campos";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { oferecerBaixa } from "@/components/JaLancado"
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { temColunaHora, temEmprestimos } from "@/lib/hora";
import { CampoHoraNovo, horaAceita, horaDoForm, SEM_HORA } from "@/components/CampoHora";
import { NIVEIS, type NivelAcerto } from "@/lib/emprestimos";
import { apagarRascunho, avisarRascunhoRecuperado, gravarRascunho, lerRascunho } from "@/lib/rascunhoForm";
import { useRetomavel } from "@/lib/sessaoApp";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  datasDaRecorrencia,
  useCriarLancamentos,
  type Rascunho,
} from "@/lib/api-lancamentos";
import {
  dataCurta,
  hojeISO,
  nomeCompetencia,
  partesISO,
  primeiroDiaDoMes,
  somarMeses,
} from "@/lib/datas";
import { formatarMoeda } from "@/lib/format";
import { EditorDivisao, linhasDe, novaLinha, paraPartes, type LinhaDivisao } from "@/components/DividirRegistro";
import { problemaDaDivisao, sobraParaMim } from "@/lib/divisao";
import { BlocoOrcamento, textoEscolha } from "@/components/OrcamentoDoGasto";
import { ESCOLHA_VAZIA, escolhaVazia, partesValidas, type EscolhaOrc } from "@/lib/orcamento";
import type { Conta, Entidade, Transacao } from "@/lib/tipos";
import { perguntar } from "@/components/Pergunta";
import { abrirVendaDaTransacao } from "@/components/VendaGlobal";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const SEM_CATEGORIA = "__nenhuma__";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Salvou (antes de fechar) */
  aoSalvar?: () => void;
  /** Conta pré-selecionada */
  conta: Conta;
  /** Com mais de uma, o formulário deixa escolher a conta */
  contas?: Conta[];
  /** A conta veio de um filtro da tela (ex.: extrato do Nubank): o histórico não troca */
  contaFixa?: boolean;
  /** Categoria já marcada ao abrir (ex.: Alimentação na abertura rápida) */
  categoriaInicial?: string | null;
  /** Abre já preenchido (ex.: vindo de "Acertar a diferença"); com ele, o rascunho guardado não é usado */
  inicial?: Partial<EstadoForm>;
  /**
   * Fechar sem salvar (X ou Voltar) devolve o que está no formulário em vez de perguntar se
   * descarta: quem abriu guarda para lançar depois. `pronto` vem preenchido se dá para salvar.
   */
  aoFecharSemSalvar?: (estado: EstadoForm, pronto: Rascunho | null) => void;
};

type NaoSalvos = { lista: number; formulario: boolean };

const CHAVE_RASCUNHO = "lancamentos-novos";
/** O que o rascunho guarda (os campos do formulário e a lista ainda não salva) */
export type EstadoForm = {
  natureza: "receita" | "despesa";
  descricao: string;
  valor: number | null;
  data: string;
  /** "HH:MM", "" (agora, se for hoje) ou SEM_HORA */
  hora: string;
  status: "pendente" | "pago" | null;
  categoriaId: string;
  entidade: Entidade;
  observacao: string;
  etiquetas: string[];
  contaId: string;
  recorrente: boolean;
  emprestado: boolean;
  emprestimoCom: string;
  emprestimoPrevisao: string;
  emprestimoNosGastos: boolean;
  emprestimoNivel: NivelAcerto;
  /** Dividir com outras pessoas (só despesa) */
  dividir?: boolean;
  divisao?: LinhaDivisao[];
  orc?: EscolhaOrc;
  modoRec: ModoRecorrencia;
  mesFinal: string;
  rascunhos: Rascunho[];
  /** Campos que você escolheu; os outros se preenchem pelo histórico */
  escolhidos?: CampoAutomatico[];
};

export function LancamentoDialog(props: Props) {
  const fluxo = useConfiguracoes().data?.fluxoFormulario ?? FLUXO_PADRAO;
  // O que ainda não foi salvo, informado pelo formulário
  const naoSalvos = useRef<NaoSalvos>({ lista: 0, formulario: false });
  const [confirmando, setConfirmando] = useState<NaoSalvos | null>(null);
  // Estado atual do formulário (para "Salvar rascunho") e recomeçar do zero
  const estadoAtualRef = useRef<() => EstadoForm>(null);
  const prontoRef = useRef<() => Rascunho | null>(null);
  const [geracao, setGeracao] = useState(0);
  // App fechado com o formulário aberto: reabre preenchido (ver lib/sessaoApp).
  // Aberto no meio de outro fluxo (aoFecharSemSalvar), quem abriu é que cuida.
  useRetomavel(
    props.open && !props.aoFecharSemSalvar,
    () => ({ tipo: "lancamento-novo", chave: CHAVE_RASCUNHO, args: { contaId: props.conta.id } }),
    () => estadoAtualRef.current?.() ?? null,
  );
  const recomecar = useCallback(() => {
    apagarRascunho(CHAVE_RASCUNHO);
    naoSalvos.current = { lista: 0, formulario: false };
    setGeracao((g) => g + 1);
  }, []);

  function pedirParaFechar() {
    const pendente = naoSalvos.current;
    // Aberto por outra tela: o que foi preenchido volta para ela (sem perguntar)
    const estado = props.aoFecharSemSalvar ? estadoAtualRef.current?.() : null;
    if (estado && estado.rascunhos.length === 0) {
      naoSalvos.current = { lista: 0, formulario: false };
      props.aoFecharSemSalvar!(estado, prontoRef.current?.() ?? null);
      return;
    }
    if (pendente.lista > 0 || pendente.formulario)
      setConfirmando({ ...pendente });
    else props.onOpenChange(false);
  }

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={(o) => (o ? props.onOpenChange(true) : pedirParaFechar())}
      >
        <DialogContent data-fluxo={fluxo.conta.join(",")} className="overflow-x-hidden overflow-y-auto sm:max-w-lg">
          {props.open && (
            <LancamentoForm
              key={geracao}
              {...props}
              estadoAtualRef={estadoAtualRef}
              prontoRef={prontoRef}
              onRecomecar={recomecar}
              onPedirParaFechar={pedirParaFechar}
              onNaoSalvos={(n) => (naoSalvos.current = n)}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!confirmando}
        onOpenChange={(o) => !o && setConfirmando(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar o que não foi salvo?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmando && confirmando.lista > 0
                ? `${confirmando.lista} lançamento${confirmando.lista > 1 ? "s" : ""} na lista ainda não ${confirmando.lista > 1 ? "foram salvos" : "foi salvo"}`
                : "O formulário está preenchido e ainda não foi salvo"}
              {confirmando &&
                confirmando.lista > 0 &&
                confirmando.formulario &&
                ", além do que está no formulário"}
              .
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                const estado = estadoAtualRef.current?.();
                if (estado) gravarRascunho(CHAVE_RASCUNHO, estado);
                naoSalvos.current = { lista: 0, formulario: false };
                setConfirmando(null);
                props.onOpenChange(false);
              }}
            >
              Salvar rascunho
            </AlertDialogAction>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                apagarRascunho(CHAVE_RASCUNHO);
                naoSalvos.current = { lista: 0, formulario: false };
                setConfirmando(null);
                props.onOpenChange(false);
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type ModoRecorrencia = "12" | "fim-ano-que-vem" | "mes";

function fimDaRecorrencia(
  data: string,
  modo: ModoRecorrencia,
  mesEscolhido: string,
) {
  if (modo === "12") return somarMeses(primeiroDiaDoMes(data), 11);
  if (modo === "fim-ano-que-vem")
    return `${partesISO(hojeISO()).ano + 1}-12-01`;
  return mesEscolhido ? `${mesEscolhido}-01` : primeiroDiaDoMes(data);
}

function LancamentoForm({
  onOpenChange,
  aoSalvar,
  onPedirParaFechar,
  onNaoSalvos,
  conta,
  contas,
  contaFixa,
  categoriaInicial,
  inicial,
  aoFecharSemSalvar,
  estadoAtualRef,
  prontoRef,
  onRecomecar,
}: Props & {
  prontoRef: React.RefObject<(() => Rascunho | null) | null>;
  onPedirParaFechar: () => void;
  onNaoSalvos: (n: NaoSalvos) => void;
  estadoAtualRef: React.RefObject<(() => EstadoForm) | null>;
  onRecomecar: () => void;
}) {
  const criar = useCriarLancamentos();
  const comRevisao = (useConfiguracoes().data?.fluxoFormulario ?? FLUXO_PADRAO).revisao;
  const [revisando, setRevisando] = useState(false);
  const nomesCategorias = useCategoriasTodas().data;
  const descricaoRef = useRef<HTMLInputElement>(null);
  // Rascunho guardado ao sair ("Salvar rascunho"): o formulário volta como estava
  const [salvo] = useState(() =>
    inicial ?? lerRascunho<Partial<EstadoForm>>(CHAVE_RASCUNHO),
  );
  function ini<K extends keyof EstadoForm>(k: K, padrao: EstadoForm[K]): EstadoForm[K] {
    return salvo && k in salvo ? (salvo[k] as EstadoForm[K]) : padrao;
  }
  useEffect(() => {
    if (salvo && !inicial) avisarRascunhoRecuperado(onRecomecar);
  }, [salvo, inicial, onRecomecar]);

  // Tipo, conta, categoria e dono se preenchem pelo último lançamento igual, como na adição rápida,
  // até você escolher. Rascunho ou formulário já preenchido: o que veio nele conta como escolhido.
  const [escolhidos, setEscolhidos] = useState<CampoAutomatico[]>(() => [
    ...(salvo?.escolhidos ?? [
      ...(salvo?.natureza ? (["tipo"] as const) : []),
      ...(salvo?.categoriaId || categoriaInicial ? (["categoria_id"] as const) : []),
      ...(salvo?.entidade ? (["entidade"] as const) : []),
      ...(salvo?.contaId ? (["conta_id"] as const) : []),
    ]),
    ...(contaFixa ? (["conta_id"] as const) : []),
  ]);
  const escolheu = (...c: CampoAutomatico[]) => setEscolhidos((e) => [...new Set([...e, ...c])]);
  const [naturezaEscolhida, setNatureza] = useState<"receita" | "despesa">(ini("natureza", "despesa"));
  const [descricao, setDescricao] = useState(ini("descricao", ""));
  const [valor, setValor] = useState<number | null>(ini("valor", null));
  const [data, setData] = useState(ini("data", hojeISO()));
  const [hora, setHora] = useState(ini("hora", ""));
  const [status, setStatus] = useState<"pendente" | "pago" | null>(ini("status", null));
  const [categoriaEscolhida, setCategoriaId] = useState(ini("categoriaId", categoriaInicial ?? SEM_CATEGORIA));
  const [entidadeEscolhida, setEntidade] = useState<Entidade>(ini("entidade", conta.entidade_padrao ?? "pessoal"));
  const [observacao, setObservacao] = useState(ini("observacao", ""));
  const [etiquetas, setEtiquetas] = useState<string[]>(ini("etiquetas", []));
  const [contaEscolhida, setContaId] = useState(ini("contaId", conta.id));
  const auto = usePreenchimento(
    "conta",
    { descricao, tipo: naturezaEscolhida, categoria_id: categoriaEscolhida === SEM_CATEGORIA ? null : categoriaEscolhida, conta_id: contaEscolhida, cartao_id: null, entidade: entidadeEscolhida },
    escolhidos,
    conta.id,
  );
  const natureza = auto.valores.tipo;
  const categoriaId = auto.valores.categoria_id ?? SEM_CATEGORIA;
  const contaId = auto.valores.conta_id ?? conta.id;
  const entidade: Entidade = auto.valores.entidade ?? "pessoal";
  const [recorrente, setRecorrente] = useState(ini("recorrente", false));
  const [dividir, setDividir] = useState(ini("dividir", false) ?? false);
  const [linhasDiv, setLinhasDiv] = useState<LinhaDivisao[]>(() => ini("divisao", undefined) ?? [novaLinha()]);
  const [orc, setOrc] = useState<EscolhaOrc>(() => ini("orc", undefined) ?? ESCOLHA_VAZIA);
  // Valor emprestado: vai para o Acerto de contas, "com quem" (conta, Empresa/Pessoal ou pessoa)
  const [emprestado, setEmprestado] = useState(ini("emprestado", false));
  const [emprestimoCom, setEmprestimoCom] = useState(ini("emprestimoCom", ""));
  const [emprestimoPrevisao, setEmprestimoPrevisao] = useState(ini("emprestimoPrevisao", ""));
  const [emprestimoNosGastos, setEmprestimoNosGastos] = useState(ini("emprestimoNosGastos", false));
  const [emprestimoNivel, setEmprestimoNivel] = useState<NivelAcerto>(ini("emprestimoNivel", "A"));
  const [modoRec, setModoRec] = useState<ModoRecorrencia>(ini("modoRec", "fim-ano-que-vem"));
  const [mesFinal, setMesFinal] = useState(ini("mesFinal", somarMeses(primeiroDiaDoMes(hojeISO()), 5).slice(0, 7)));
  const [rascunhos, setRascunhos] = useState<Rascunho[]>(ini("rascunhos", []));

  // Sem escolha explícita: data futura = previsto; hoje ou passado = confirmado
  const statusEfetivo = status ?? (data > hojeISO() ? "pendente" : "pago");
  const recorrenteAte = recorrente
    ? fimDaRecorrencia(data, modoRec, mesFinal)
    : null;
  const ocorrencias = datasDaRecorrencia(data, recorrenteAte);
  // Dividir: despesa paga inteira, com parte de outras pessoas (não junto com empréstimo nem repetir)
  const podeDividirAqui = natureza === "despesa" && !emprestado && !recorrente && temEmprestimos();
  const dividindo = dividir && podeDividirAqui;
  // Orçamento: tipo e nível deste gasto (despesa pessoal que não é empréstimo)
  const podeOrcAqui = natureza === "despesa" && entidade === "pessoal" && !emprestado;
  const minhaParteDoValor = dividindo ? sobraParaMim(valor ?? 0, paraPartes(linhasDiv)) : (valor ?? 0);
  const formValido =
    descricao.trim() !== "" &&
    !!valor &&
    valor > 0 &&
    !!data &&
    horaAceita(hora) &&
    ocorrencias.length > 0 &&
    (!emprestado || emprestimoCom.trim() !== "") &&
    (!dividindo || !problemaDaDivisao(valor ?? 0, paraPartes(linhasDiv))) &&
    (!podeOrcAqui || partesValidas(orc, minhaParteDoValor));
  const formVazio = descricao.trim() === "" && !valor;
  const salvando = criar.isPending;
  const receita = natureza === "receita";

  // Avisa o diálogo do que ainda não foi salvo
  const qtdNaLista = rascunhos.length;
  const formularioSujo = !formVazio;
  useEffect(() => {
    onNaoSalvos({ lista: qtdNaLista, formulario: formularioSujo });
  }, [qtdNaLista, formularioSujo, onNaoSalvos]);

  useEffect(() => {
    estadoAtualRef.current = () => ({
      natureza, descricao, valor, data, hora, status, categoriaId, entidade, observacao, etiquetas, contaId, recorrente,
      emprestado, emprestimoCom, emprestimoPrevisao, emprestimoNosGastos, emprestimoNivel, dividir, divisao: linhasDiv, orc, modoRec, mesFinal, rascunhos, escolhidos,
    });
    prontoRef.current = () => (formValido ? rascunhoAtual() : null);
  });

  function rascunhoAtual(): Rascunho {
    return {
      chave: crypto.randomUUID(),
      natureza,
      descricao: descricao.trim(),
      valor: valor!,
      data,
      hora: temColunaHora() ? horaDoForm(hora, data) : undefined,
      status: statusEfetivo,
      categoria_id: categoriaId === SEM_CATEGORIA ? null : categoriaId,
      entidade,
      observacao,
      etiquetas,
      conta_id: contaId,
      recorrenteAte,
      emprestimoCom: emprestado ? emprestimoCom.trim() || null : null,
      emprestimoPrevisao:
        emprestado && emprestimoPrevisao ? emprestimoPrevisao : null,
      emprestimoNosGastos: emprestado ? emprestimoNosGastos : undefined,
      emprestimoNivel: emprestado ? emprestimoNivel : undefined,
      divisao: dividindo ? paraPartes(linhasDiv) : undefined,
      orc: podeOrcAqui && !escolhaVazia(orc) ? orc : undefined,
    };
  }

  function limparParaProximo() {
    setDescricao("");
    setValor(null);
    setHora("");
    setObservacao("");
    setStatus(null);
    // O próximo volta a se preencher sozinho
    setEscolhidos(contaFixa ? ["conta_id"] : []);
    setContaId(conta.id);
    setRecorrente(false);
    setEmprestado(false);
    setEmprestimoCom("");
    setEmprestimoPrevisao("");
    setEmprestimoNosGastos(false);
    setEmprestimoNivel("A");
    setDividir(false);
    setLinhasDiv([novaLinha()]);
    setOrc(ESCOLHA_VAZIA);
    descricaoRef.current?.focus();
  }

  function adicionarALista() {
    if (!formValido) return;
    setRascunhos((r) => [...r, rascunhoAtual()]);
    lembrarUltimas("conta", { conta_id: contaId, cartao_id: null, entidade });
    limparParaProximo();
  }

  function editarRascunho(r: Rascunho) {
    setRascunhos((lista) => lista.filter((x) => x.chave !== r.chave));
    setEscolhidos([...CAMPOS_AUTOMATICOS]);
    setNatureza(r.natureza);
    setDescricao(r.descricao);
    setValor(r.valor);
    setData(r.data);
    setHora(r.hora ?? (r.hora === null && r.data === hojeISO() ? SEM_HORA : ""));
    setStatus(r.status);
    setCategoriaId(r.categoria_id ?? SEM_CATEGORIA);
    setEntidade(r.entidade);
    setObservacao(r.observacao);
    setEtiquetas(r.etiquetas);
    if (r.conta_id) setContaId(r.conta_id);
    setRecorrente(!!r.recorrenteAte);
    setEmprestado(!!r.emprestimoCom);
    setEmprestimoCom(r.emprestimoCom ?? "");
    setEmprestimoPrevisao(r.emprestimoPrevisao ?? "");
    setEmprestimoNosGastos(!!r.emprestimoNosGastos);
    setEmprestimoNivel(r.emprestimoNivel ?? "A");
    setDividir(!!r.divisao?.length);
    setLinhasDiv(linhasDe(r.divisao));
    setOrc(r.orc ?? ESCOLHA_VAZIA);
    if (r.recorrenteAte) {
      setModoRec("mes");
      setMesFinal(r.recorrenteAte.slice(0, 7));
    }
  }

  const paraSalvar = [...rascunhos, ...(formValido ? [rascunhoAtual()] : [])];

  async function salvar() {
    try {
      if (paraSalvar.length === 0) return;
      const { n, ids } = await criar.mutateAsync({
        conta,
        rascunhos: paraSalvar,
        contas: contas ?? [],
      });
      apagarRascunho(CHAVE_RASCUNHO);
      if (formValido) lembrarUltimas("conta", { conta_id: contaId, cartao_id: null, entidade });
      toast.success(n > 1 ? `${n} lançamentos salvos` : "Lançamento salvo");
      aoSalvar?.();
      onOpenChange(false);
      // Uma receita da empresa (ex.: Pix de cliente): pode ser venda do Brick → registrar já ligada
      const unico = paraSalvar.length === 1 && n === 1 ? paraSalvar[0] : null;
      if (unico && unico.natureza === "receita" && unico.entidade === "empresa" && ids[0] && supabase) {
        setTimeout(() => {
          void oferecerBaixa(ids).then(() => perguntar({
            titulo: "É uma venda do Brick?",
            descricao: `${unico.descricao} · ${formatarMoeda(unico.valor)}. Registrar a venda do aparelho já ligada a esta receita.`,
            sim: "Registrar venda",
            nao: "Não é",
            destaque: "nao",
          })).then(async (sim) => {
            if (!sim) return;
            const { data } = await supabase!.from("transacoes").select("*").eq("id", ids[0]).single();
            if (data) abrirVendaDaTransacao({ ...(data as Transacao), valor: Number((data as Transacao).valor) });
          });
        }, 250);
      } else void oferecerBaixa(ids);
    } catch (e) {
      toast.error("Não foi possível salvar", {
        description: (e as Error).message,
      });
    }
  }

  if (revisando) {
    const cat = nomesCategorias?.find((c) => c.id === categoriaId);
    const pai = cat?.categoria_pai_id ? nomesCategorias?.find((c) => c.id === cat.categoria_pai_id) : null;
    const horaTexto = horaDoForm(hora, data);
    const linhas: LinhaRevisao[] = [
      { passo: "conta", rotulo: "Conta", valor: (contas ?? [conta]).find((c) => c.id === contaId)?.nome ?? conta.nome },
      { passo: "categoria", rotulo: "Categoria", valor: cat ? (pai ? `${pai.nome} › ${cat.nome}` : cat.nome) : "Sem categoria", falta: !cat },
      { passo: "data", rotulo: "Data", valor: data === hojeISO() ? `Hoje (${dataCurta(data)})` : `${dataCurta(data)}/${data.slice(0, 4)}` },
      ...(temColunaHora() ? [{ passo: "hora", rotulo: "Hora", valor: horaTexto ?? "Sem hora" }] : []),
      { passo: "entidade", rotulo: "De quem", valor: entidade === "empresa" ? "Empresa" : "Pessoal" },
      { passo: "situacao", rotulo: "Situação", valor: statusEfetivo === "pendente" ? "Previsto" : "Confirmado" },
      ...(observacao.trim() ? [{ passo: "observacao", rotulo: "Observação", valor: observacao.trim() }] : []),
      ...(etiquetas.length ? [{ passo: "etiquetas", rotulo: "Etiquetas", valor: etiquetas.join(", ") }] : []),
      ...(emprestado ? [{ passo: "emprestimo", rotulo: "Empréstimo / troca", valor: emprestimoCom.trim() }] : []),
      ...(dividindo
        ? [{ passo: "dividir", rotulo: "Dividir", valor: `Sua parte ${formatarMoeda(sobraParaMim(valor ?? 0, paraPartes(linhasDiv)))} · ${linhasDiv.map((l) => l.nome.trim()).join(", ")}` }]
        : []),
      ...(podeOrcAqui && !escolhaVazia(orc) ? [{ passo: "orcamento", rotulo: "Orçamento", valor: textoEscolha(orc) }] : []),
      ...(recorrenteAte ? [{ passo: "repetir", rotulo: "Repetir", valor: `${ocorrencias.length}x, até ${nomeCompetencia(recorrenteAte).toLowerCase()}` }] : []),
    ];
    return (
      <RevisaoLancamento
        atual={formValido ? { tipo: receita ? "Receita" : "Despesa", nome: descricao.trim(), valor: valor!, entrada: receita } : null}
        linhas={linhas}
        lista={rascunhos.map((r) => {
          const qtd = datasDaRecorrencia(r.data, r.recorrenteAte).length;
          return {
            chave: r.chave,
            nome: r.descricao,
            detalhe: [dataCurta(r.data), (contas ?? []).find((c) => c.id === r.conta_id)?.nome, nomesCategorias?.find((c) => c.id === r.categoria_id)?.nome ?? "sem categoria", r.status === "pendente" && "previsto", qtd > 1 && `${qtd}x`].filter(Boolean).join(" · "),
            valor: r.valor,
            entrada: r.natureza === "receita",
          };
        })}
        salvando={salvando}
        onVoltar={() => setRevisando(false)}
        onEditar={(passo) => editarDaRevisao(passo, setRevisando)}
        onOutro={() => {
          flushSync(() => {
            adicionarALista();
            setRevisando(false);
          });
          descricaoRef.current?.focus();
        }}
        onSalvar={() => void salvar()}
      />
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-1">
          Novos lançamentos <BotaoFluxo modo="conta" />
        </DialogTitle>
        <DialogDescription>
          Preencha, toque em “Adicionar à lista” e repita. No fim, salve todos
          de uma vez.
        </DialogDescription>
      </DialogHeader>

      <form
        className="grid min-w-0 grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          adicionarALista();
        }}
      >
        <SecaoForm titulo="Lançamento">
          <div data-campo className="grid gap-2">
            <Label htmlFor="lanc-descricao">Descrição</Label>
            <Input
              id="lanc-descricao"
              data-passo="descricao"
              ref={descricaoRef}
              autoComplete="off"
              // Só sobe o teclado se a descrição está vazia (lançamento novo); numa edição, não
              autoFocus={!descricao}
              placeholder={receita ? "Ex.: Salário" : "Ex.: Aluguel"}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
            <SugestoesDescricao
              texto={descricao}
              origem="conta"
              onEscolher={(s) => {
                // O resto vem do último lançamento igual; já segue para o valor
                setDescricao(s.texto);
                document.getElementById("lanc-valor")?.focus();
              }}
            />
            <PistaDoUltimo auto={auto} descricao={descricao} modo="conta" />
          </div>

          <div className="grid grid-cols-2 items-start gap-3">
            <div data-campo className="grid gap-2">
              <Label htmlFor="lanc-valor">Valor</Label>
              <MoneyInput
                id="lanc-valor"
                data-passo="valor"
                value={valor}
                onValueChange={setValor}
                placeholder="0,00"
              />
              {!valor && <ValorDoUltimo auto={auto} onUsar={setValor} />}
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="lanc-data">Data</Label>
              <Input
                id="lanc-data"
                data-passo="data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
                className="min-w-0"
              />
            </div>
          </div>
          {temColunaHora() && (
            <div className="grid gap-2">
              <Label htmlFor="lanc-hora">Hora</Label>
              <CampoHoraNovo id="lanc-hora" data-passo="hora" value={hora} onChange={setHora} data={data} />
            </div>
          )}
        </SecaoForm>

        <SecaoForm titulo="Conta e tipo">
          {contas && contas.length > 1 && (
            <ToggleGroup
              type="single"
              variant="outline"
              data-passo="conta"
              data-nome="Conta"
              value={contaId}
              onValueChange={(v) => {
                if (!v) return;
                // O dono acompanha a conta (último uso dela ou o padrão), a não ser que você escolha
                setContaId(v);
                escolheu("conta_id");
              }}
              className="w-full flex-wrap"
            >
              {/* Muitas contas: quebram em linhas (2 por linha), sem passar da largura */}
              {contas.map((c) => (
                <ToggleGroupItem
                  key={c.id}
                  value={c.id}
                  className="min-w-0 shrink grow basis-[calc(50%-0.25rem)] justify-start gap-2"
                >
                  <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-5 shrink-0" />
                  <span className="min-w-0 truncate">{c.nome}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}

          <ToggleGroup
            type="single"
            variant="outline"
            data-passo="tipo"
            data-nome="Despesa ou receita"
            value={natureza}
            onValueChange={(v) => {
              if (!v) return;
              setNatureza(v as "receita" | "despesa");
              setCategoriaId(SEM_CATEGORIA);
              setEscolhidos((e) => [...new Set([...e.filter((c) => c !== "categoria_id"), "tipo" as const])]);
            }}
            className="w-full"
          >
            <ToggleGroupItem
              value="despesa"
              className="flex-1 data-[state=on]:border-rose-500/50 data-[state=on]:bg-rose-500/15 data-[state=on]:text-rose-400"
            >
              <ArrowDownIcon /> Despesa
            </ToggleGroupItem>
            <ToggleGroupItem
              value="receita"
              className="flex-1 data-[state=on]:border-emerald-500/50 data-[state=on]:bg-emerald-500/15 data-[state=on]:text-emerald-400"
            >
              <ArrowUpIcon /> Receita
            </ToggleGroupItem>
          </ToggleGroup>
        </SecaoForm>

        <SecaoForm titulo="Situação e dono">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>Situação</Label>
              <ToggleGroup
                type="single"
                variant="outline"
                data-passo="situacao"
                data-nome="Situação"
                value={statusEfetivo}
                onValueChange={(v) => v && setStatus(v as "pendente" | "pago")}
                className="w-full"
              >
                <ToggleGroupItem value="pendente" className="flex-1">
                  Previsto
                </ToggleGroupItem>
                <ToggleGroupItem value="pago" className="flex-1">
                  Confirmado
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            <div className="grid gap-2">
              <Label>De quem</Label>
              <ToggleGroup
                type="single"
                variant="outline"
                data-passo="entidade"
                data-nome="De quem"
                value={entidade}
                onValueChange={(v) => {
                  if (!v) return;
                  setEntidade(v as Entidade);
                  escolheu("entidade");
                }}
                className="w-full"
              >
                <ToggleGroupItem value="pessoal" className="flex-1">
                  Pessoal
                </ToggleGroupItem>
                <ToggleGroupItem value="empresa" className="flex-1">
                  Empresa
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
        </SecaoForm>

        <SecaoForm titulo="Detalhes">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>Categoria</Label>
              <CampoCategoria
                tipo={natureza}
                descricao={descricao}
                valor={categoriaId === SEM_CATEGORIA ? null : categoriaId}
                onChange={(v) => {
                  setCategoriaId(v ?? SEM_CATEGORIA);
                  escolheu("categoria_id");
                }}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lanc-obs">Observação</Label>
              <Input
                id="lanc-obs"
                data-passo="observacao"
                autoComplete="off"
                placeholder="Opcional"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label>Etiquetas</Label>
            <CampoEtiquetas valor={etiquetas} onChange={setEtiquetas} />
          </div>
        </SecaoForm>

        <SecaoForm titulo="Opções">
          {podeOrcAqui && (
            <BlocoOrcamento valor={orc} onChange={setOrc} categoriaId={categoriaId === SEM_CATEGORIA ? null : categoriaId} total={minhaParteDoValor} />
          )}
          {podeDividirAqui && (
            <div data-passo="dividir" className="grid gap-3 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="lanc-dividir" className="flex min-w-0 items-start gap-2 font-normal">
                  <UsersIcon className="mt-0.5 size-4 shrink-0 text-sky-300" />
                  <span className="min-w-0">
                    Dividir com outras pessoas
                    <span className="block text-[11px] text-muted-foreground">
                      Pagou a conta toda e os outros te mandam a parte deles (ex.: restaurante). Nos gastos fica só a sua parte.
                    </span>
                  </span>
                </Label>
                <Switch id="lanc-dividir" checked={dividir} onCheckedChange={setDividir} />
              </div>
              {dividir && (
                <EditorDivisao total={valor ?? 0} linhas={linhasDiv} onChange={setLinhasDiv} dataBase={data} contaPadrao={contaId} descricao={descricao} />
              )}
            </div>
          )}
          {temEmprestimos() && !dividindo && (
            <div data-passo="emprestimo" className="grid gap-3 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-3">
                <Label
                  htmlFor="lanc-emp"
                  className="flex items-center gap-2 font-normal"
                >
                  <HandCoinsIcon className="size-4 text-sky-300" /> Empréstimo /
                  troca
                </Label>
                <Switch
                  id="lanc-emp"
                  checked={emprestado}
                  onCheckedChange={setEmprestado}
                />
              </div>
              {emprestado && (
                <div className="grid gap-1.5">
                  <Label
                    htmlFor="lanc-emp-com"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    {receita
                      ? "Quem emprestou (você vai devolver)"
                      : "Quem vai devolver (pessoa, fornecedor ou outra conta sua)"}
                  </Label>
                  <Input
                    id="lanc-emp-com"
                    list="lanc-emp-opcoes"
                    value={emprestimoCom}
                    onChange={(e) => setEmprestimoCom(e.target.value)}
                    placeholder="Ex.: fornecedor João, Mercado Pago"
                  />
                  <datalist id="lanc-emp-opcoes">
                    {(contas ?? [])
                      .filter((c) => c.id !== contaId)
                      .map((c) => (
                        <option key={c.id} value={c.nome} />
                      ))}
                    <option value="Empresa" />
                    <option value="Pessoal" />
                  </datalist>
                  <div className="grid gap-1.5">
                    <Label
                      htmlFor="lanc-emp-prev"
                      className="text-xs font-normal text-muted-foreground"
                    >
                      {receita
                        ? "Quando você vai pagar (opcional)"
                        : "Quando vai voltar (opcional)"}
                    </Label>
                    <Input
                      id="lanc-emp-prev"
                      type="date"
                      value={emprestimoPrevisao}
                      onChange={(e) => setEmprestimoPrevisao(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Tipo do acerto
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {NIVEIS.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          aria-pressed={emprestimoNivel === n.id}
                          title={n.rotulo}
                          onClick={() => setEmprestimoNivel(n.id)}
                          className={cn(
                            "flex flex-col items-center rounded-lg border px-1 py-1.5 text-[11px] leading-tight text-muted-foreground transition-colors",
                            emprestimoNivel === n.id ? n.cor : "border-dashed",
                          )}
                        >
                          <span className="text-sm font-semibold">{n.id}</span>
                          <span className="text-center">{n.curto}</span>
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {NIVEIS.find((n) => n.id === emprestimoNivel)?.rotulo}
                    </span>
                  </div>
                  <label className="flex items-center justify-between gap-3 text-xs">
                    <span className="min-w-0">
                      Conta nos gastos?
                      <span className="block text-[11px] text-muted-foreground">
                        Desligado: não é gasto de verdade. Ligado: é (ex.:
                        compra da empresa paga com conta pessoal).
                      </span>
                    </span>
                    <Switch
                      checked={emprestimoNosGastos}
                      onCheckedChange={setEmprestimoNosGastos}
                    />
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    Vai para o Acerto de contas
                    {emprestimoPrevisao
                      ? `, com ${receita ? "a despesa prevista" : "a receita prevista"} na data`
                      : ""}
                    .
                  </p>
                </div>
              )}
            </div>
          )}

          <div data-passo="repetir" className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="lanc-rec"
                className="flex items-center gap-2 font-normal"
              >
                <RepeatIcon className="size-4 text-violet-400" /> Repetir todo
                mês
              </Label>
              <Switch
                id="lanc-rec"
                checked={recorrente}
                onCheckedChange={setRecorrente}
              />
            </div>
            {recorrente && (
              <>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={modoRec}
                  onValueChange={(v) => v && setModoRec(v as ModoRecorrencia)}
                  className="w-full"
                >
                  <ToggleGroupItem value="12" className="flex-1">
                    12 meses
                  </ToggleGroupItem>
                  <ToggleGroupItem value="fim-ano-que-vem" className="flex-1">
                    Até dez/{partesISO(hojeISO()).ano + 1}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="mes" className="flex-1">
                    Até o mês…
                  </ToggleGroupItem>
                </ToggleGroup>
                {modoRec === "mes" && (
                  <Input
                    type="month"
                    value={mesFinal}
                    onChange={(e) => setMesFinal(e.target.value)}
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  {ocorrencias.length > 1
                    ? `Cria ${ocorrencias.length} lançamentos, de ${nomeCompetencia(ocorrencias[0])} a ${nomeCompetencia(ocorrencias[ocorrencias.length - 1])}. Os futuros entram como previstos.`
                    : "O mês final precisa ser depois do mês da data."}
                </p>
              </>
            )}
          </div>
        </SecaoForm>

        <Button type="submit" variant="secondary" disabled={!formValido}>
          <PlusIcon /> Adicionar à lista
        </Button>

        {rascunhos.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-1.5">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Na lista ({rascunhos.length})
            </p>
            <ul className="divide-y rounded-lg border">
              {rascunhos.map((r) => {
                const qtd = datasDaRecorrencia(r.data, r.recorrenteAte).length;
                return (
                  <li
                    key={r.chave}
                    className="flex min-w-0 items-center gap-1.5 px-3 py-2 text-sm"
                  >
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full",
                        r.natureza === "receita"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400",
                      )}
                    >
                      {r.natureza === "receita" ? (
                        <ArrowUpIcon className="size-3.5" />
                      ) : (
                        <ArrowDownIcon className="size-3.5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{r.descricao}</p>
                      <p className="text-xs text-muted-foreground">
                        {dataCurta(r.data)} ·{" "}
                        {r.status === "pendente" ? "previsto" : "confirmado"}
                        {qtd > 1 &&
                          ` · ${qtd}x até ${nomeCompetencia(r.recorrenteAte!).toLowerCase()}`}
                      </p>
                    </div>
                    {qtd > 1 && (
                      <Badge
                        variant="outline"
                        className="border-violet-500/40 text-violet-400"
                      >
                        <RepeatIcon className="size-3" />
                      </Badge>
                    )}
                    <span
                      className={cn(
                        "shrink-0 font-medium whitespace-nowrap tabular-nums",
                        r.natureza === "receita"
                          ? "text-emerald-400"
                          : "text-rose-400",
                      )}
                    >
                      {formatarMoeda(r.valor)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Editar"
                      onClick={() => editarRascunho(r)}
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remover"
                      onClick={() =>
                        setRascunhos((l) =>
                          l.filter((x) => x.chave !== r.chave),
                        )
                      }
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onPedirParaFechar}>
            {aoFecharSemSalvar ? "Voltar (guarda)" : "Cancelar"}
          </Button>
          <Button
            type="button"
            data-concluir={comRevisao ? "Revisar" : "Salvar"}
            onClick={() => (comRevisao ? setRevisando(true) : void salvar())}
            disabled={
              paraSalvar.length === 0 || salvando || (!formVazio && !formValido)
            }
          >
            {salvando
              ? "Salvando..."
              : comRevisao
                ? paraSalvar.length > 1
                  ? `Revisar (${paraSalvar.length})`
                  : "Revisar"
              : paraSalvar.length > 1
                ? `Salvar todos (${paraSalvar.length})`
                : "Salvar"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** Bloco do formulário com título e fundo próprio (separa as áreas) */
function SecaoForm({
  titulo,
  children,
}: {
  titulo: string;
  children: import("react").ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3">
      <p className="-mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {titulo}
      </p>
      {children}
    </section>
  );
}
