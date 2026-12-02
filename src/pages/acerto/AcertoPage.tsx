// Acerto de contas: empréstimos entre as próprias contas (empresa x pessoal, conta x conta) ou
// com outras pessoas. Pendentes, quitados e ignorados, com o rastro dos registros ligados.
import { useMemo, useState } from "react";
import {
  ArrowRightIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  PencilIcon,
  EllipsisVerticalIcon,
  HandCoinsIcon,
  Link2Icon,
  PlusIcon,
  UnlinkIcon,
  Undo2Icon,
} from "lucide-react";
import { toast } from "sonner";

import {
  DevolucaoDialog,
  NovoEmprestimoDialog,
  ObservacaoEmprestimo,
  PrevisaoDialog,
  SituacaoBadge,
  VincularAoEmprestimoDialog,
} from "@/components/acerto";
import { PageHeader } from "@/components/layout/PageHeader"
import { LembretesDoItem } from "@/components/Lembretes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { perguntar } from "@/components/Pergunta";
import { useContas } from "@/lib/api-lancamentos";
import { dataCurta } from "@/lib/datas";
import {
  atualizarEmprestimo,
  atualizarQuitacao,
  desvincularRegistro,
  excluirEmprestimo,
  trazerTrocasParaOAcerto,
  useEmprestimos,
  useInvalidarAcerto,
  useTrocasForaDoAcerto,
  type EmprestimoCompleto,
  type SituacaoEmprestimo,
} from "@/lib/emprestimos";
import { formatarMoeda } from "@/lib/format";
import { formatarHora, temEmprestimos } from "@/lib/hora";
import { DESCRICOES } from "@/navigation";
import { avisarFeito } from "@/lib/avisoAcao";
import { desfazerDesde, marcoSeguro } from "@/lib/desfazer";
import { supabase } from "@/lib/supabase";
import { ehEntrada, nomeDe } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const ABAS: [SituacaoEmprestimo, string][] = [
  ["pendente", "Pendentes"],
  ["quitado", "Quitados"],
  ["ignorado", "Ignorados"],
];

export function AcertoPage() {
  const emprestimos = useEmprestimos();
  const [aba, setAba] = useState<SituacaoEmprestimo>("pendente");
  const [novo, setNovo] = useState(false);
  const [devolvendo, setDevolvendo] = useState<EmprestimoCompleto | null>(null);
  const [vinculando, setVinculando] = useState<EmprestimoCompleto | null>(null);
  const [prevendo, setPrevendo] = useState<EmprestimoCompleto | null>(null);
  const [editando, setEditando] = useState<EmprestimoCompleto | null>(null);
  const contas = useContas();
  const invalidar = useInvalidarAcerto();
  // Trocas marcadas antes do Acerto de contas, ainda em aberto
  const trocas = useTrocasForaDoAcerto();
  const [trazendo, setTrazendo] = useState(false);
  async function trazerTrocas() {
    if (!trocas.data?.length) return;
    setTrazendo(true);
    try {
      const ids = await trazerTrocasParaOAcerto(trocas.data, contas.data ?? []);
      await invalidar();
      avisarFeito({
        mensagem: `${ids.length} troca(s) trazida(s) para o Acerto de contas`,
        linhas: [
          "Quem deve (ou a quem você deve) ficou “A definir”: toque em ⋮ → Editar para pôr o nome",
        ],
        descricaoSaldo: "Trocas antigas",
        desfazer: async () => {
          for (const id of ids) await excluirEmprestimo(id);
        },
      });
    } catch (e) {
      toast.error("Não foi possível trazer", {
        description: (e as Error).message,
      });
    } finally {
      setTrazendo(false);
    }
  }

  const todos = emprestimos.data ?? [];
  const lista = todos.filter((e) => e.status === aba);
  // Pendentes somados por par (quem deve → a quem)
  const pares = useMemo(() => {
    const m = new Map<
      string,
      { devedor: string; credor: string; falta: number; n: number }
    >();
    for (const e of todos.filter((x) => x.status === "pendente")) {
      const k = `${e.devedor}→${e.credor}`;
      const atual = m.get(k) ?? {
        devedor: e.devedor,
        credor: e.credor,
        falta: 0,
        n: 0,
      };
      m.set(k, { ...atual, falta: atual.falta + e.falta, n: atual.n + 1 });
    }
    return [...m.values()].sort((a, b) => b.falta - a.falta);
  }, [todos]);

  return (
    <>
      <PageHeader
        titulo="Acerto de contas"
        descricao={DESCRICOES.acerto}
        acoes={
          temEmprestimos() && (
            <Button size="sm" onClick={() => setNovo(true)}>
              <PlusIcon /> Novo
            </Button>
          )
        }
      />
      {!temEmprestimos() ? (
        <Card className="border-dashed">
          <CardContent className="py-6 text-sm text-muted-foreground">
            Para usar o Acerto de contas, rode no Supabase (SQL Editor) a
            migração{" "}
            <code>supabase/migrations/20261201000400_emprestimos.sql</code> e
            recarregue o app.
          </CardContent>
        </Card>
      ) : emprestimos.isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : (
        <div className="grid min-w-0 gap-3">
          {pares.length > 0 ? (
            <Card className="gap-2 px-4 py-3">
              <p className="text-xs text-muted-foreground">Em aberto</p>
              <ul className="grid gap-1.5">
                {pares.map((p) => (
                  <li
                    key={`${p.devedor}-${p.credor}`}
                    className="flex min-w-0 items-center gap-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {p.devedor}{" "}
                      <ArrowRightIcon className="inline size-3.5 text-muted-foreground" />{" "}
                      {p.credor}
                      <span className="text-xs text-muted-foreground">
                        {" "}
                        ({p.n})
                      </span>
                    </span>
                    <strong className="text-amber-300 tabular-nums">
                      {formatarMoeda(p.falta)}
                    </strong>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card className="gap-1 px-4 py-3 text-sm text-muted-foreground">
              <span className="flex items-center gap-2">
                <CheckCircle2Icon className="size-4 text-emerald-400" /> Nada
                pendente: ninguém está devendo.
              </span>
            </Card>
          )}

          {(trocas.data?.length ?? 0) > 0 && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/5 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                {trocas.data!.length} troca(s) em aberto marcada(s) antes do
                Acerto de contas. Trazer para cá?
              </span>
              <Button
                size="sm"
                disabled={trazendo}
                onClick={() => void trazerTrocas()}
              >
                {trazendo ? "Trazendo..." : "Trazer"}
              </Button>
            </div>
          )}

          <div className="flex gap-1">
            {ABAS.map(([v, r]) => {
              const n = todos.filter((e) => e.status === v).length;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAba(v)}
                  className={cn(
                    "flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium text-muted-foreground",
                    aba === v && "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {r} ({n})
                </button>
              );
            })}
          </div>

          {lista.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {aba === "pendente"
                ? "Nenhum empréstimo pendente. Marque um registro como “Valor emprestado” ou registre pelo resumo do pagamento de uma fatura."
                : aba === "quitado"
                  ? "Nenhum quitado ainda."
                  : "Nenhum ignorado. Use para valores que você usou e sabe que não vai devolver."}
            </p>
          ) : (
            lista.map((e) => (
              <CartaoEmprestimo
                key={e.id}
                emp={e}
                onDevolver={() => setDevolvendo(e)}
                onVincular={() => setVinculando(e)}
                onPrever={() => setPrevendo(e)}
                onEditar={() => setEditando(e)}
              />
            ))
          )}
        </div>
      )}

      <NovoEmprestimoDialog
        aberto={novo}
        onFechar={() => setNovo(false)}
        titulo="Novo empréstimo"
        inicial={{}}
      />
      <DevolucaoDialog
        emp={devolvendo}
        falta={devolvendo?.falta ?? 0}
        onFechar={() => setDevolvendo(null)}
      />
      <VincularAoEmprestimoDialog
        emp={vinculando}
        onFechar={() => setVinculando(null)}
      />
      <PrevisaoDialog emp={prevendo} onFechar={() => setPrevendo(null)} />
      <NovoEmprestimoDialog
        aberto={!!editando}
        editar={editando ?? undefined}
        inicial={{}}
        onFechar={() => setEditando(null)}
      />
    </>
  );
}

function CartaoEmprestimo({
  emp,
  onDevolver,
  onVincular,
  onPrever,
  onEditar,
}: {
  emp: EmprestimoCompleto;
  onDevolver: () => void;
  onVincular: () => void;
  onPrever: () => void;
  onEditar: () => void;
}) {
  const previstas = emp.movimentos.filter(
    (m) => m.emprestimo_papel === "devolucao" && m.status === "pendente",
  );
  const contas = useContas();
  const invalidar = useInvalidarAcerto();
  const conta = (id: string | null) =>
    contas.data?.find((c) => c.id === id)?.nome ?? "cartão";
  const pct =
    emp.valor > 0 ? Math.min(100, (emp.devolvido / emp.valor) * 100) : 0;
  // Começa recolhido (só título, devolvido e falta)
  const [aberto, setAberto] = useState(false);

  /** Faz a ação e mostra o aviso com Desfazer (o histórico desfaz o que mudou nos registros) */
  const acao = async (
    fazer: () => Promise<unknown>,
    ok: string,
    linhas: string[],
    desfazerExtra?: () => Promise<unknown>,
  ) => {
    try {
      const marco = await marcoSeguro();
      await fazer();
      await invalidar();
      avisarFeito({
        mensagem: ok,
        linhas,
        descricaoSaldo: emp.descricao,
        desfazer: async () => {
          await desfazerExtra?.();
          if (marco !== null) await desfazerDesde(marco);
          await atualizarQuitacao(emp.id).catch(() => undefined);
        },
      });
    } catch (e) {
      toast.error("Não foi possível salvar", {
        description: (e as Error).message,
      });
    }
  };
  const mudarSituacao = (status: SituacaoEmprestimo, ok: string) =>
    acao(
      () => atualizarEmprestimo(emp.id, { status }),
      ok,
      [`${emp.descricao}`],
      () => atualizarEmprestimo(emp.id, { status: emp.status }),
    );

  return (
    <Card className="gap-0 py-0">
      <CardContent className="grid min-w-0 gap-2.5 px-3 py-3">
        {/* Recolhido: só o título, o devolvido e o que falta. Tocar abre o resto */}
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          <HandCoinsIcon className="size-4 shrink-0 text-sky-300" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-snug font-medium break-words">
              {emp.descricao}
            </span>
            <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              <span>
                Devolvido{" "}
                <strong className="font-medium text-emerald-400 tabular-nums">
                  {formatarMoeda(emp.devolvido)}
                </strong>
              </span>
              <span>
                Falta{" "}
                <strong
                  className={cn(
                    "font-medium tabular-nums",
                    emp.falta > 0 && emp.status === "pendente"
                      ? "text-amber-300"
                      : "text-muted-foreground",
                  )}
                >
                  {formatarMoeda(emp.falta)}
                </strong>
              </span>
            </span>
          </span>
          <ChevronDownIcon
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              aberto && "rotate-180",
            )}
          />
        </button>
        {aberto && (
          <>
            <div className="flex min-w-0 items-center gap-2 border-t pt-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {emp.devedor} deve para {emp.credor} · {dataCurta(emp.data)}
                  {emp.fatura_id && " · de uma fatura"}
                </p>
              </div>
              <SituacaoBadge status={emp.status} />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Mais ações"
                  >
                    <EllipsisVerticalIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={onEditar}>
                    <PencilIcon /> Editar
                  </DropdownMenuItem>
                  {emp.status !== "quitado" && (
                    <DropdownMenuItem
                      onSelect={() =>
                        void mudarSituacao("quitado", "Marcado como quitado")
                      }
                    >
                      Marcar como quitado
                    </DropdownMenuItem>
                  )}
                  {emp.status !== "ignorado" && (
                    <DropdownMenuItem
                      onSelect={() =>
                        void mudarSituacao(
                          "ignorado",
                          "Ignorado: não vai ser devolvido",
                        )
                      }
                    >
                      Ignorar (não vou devolver)
                    </DropdownMenuItem>
                  )}
                  {emp.status !== "pendente" && (
                    <DropdownMenuItem
                      onSelect={() =>
                        void mudarSituacao("pendente", "Reaberto")
                      }
                    >
                      <Undo2Icon /> Reabrir
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={async () => {
                      const ok = await perguntar({
                        titulo: "Excluir este empréstimo?",
                        descricao:
                          "Sai do Acerto de contas. Os registros ligados continuam no app, só deixam de estar ligados.",
                        sim: "Excluir",
                        nao: "Cancelar",
                      });
                      if (!ok) return;
                      // Guarda o empréstimo para poder recriar ao desfazer (antes de religar os registros)
                      const {
                        movimentos: _m,
                        devolvido: _d,
                        falta: _f,
                        ...linha
                      } = emp;
                      void acao(
                        async () => {
                          // Desfazer: recria o empréstimo primeiro; o histórico religa os registros
                          await excluirEmprestimo(emp.id);
                        },
                        "Empréstimo excluído",
                        [
                          `${emp.devedor} devia ${formatarMoeda(emp.valor)} ao ${emp.credor}`,
                          emp.movimentos.length
                            ? `${emp.movimentos.length} registro(s) desligado(s); continuam no app`
                            : "",
                        ].filter(Boolean),
                        async () => {
                          await supabase!.from("emprestimos").insert(linha);
                        },
                      );
                    }}
                  >
                    Excluir
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="block text-muted-foreground">Valor</span>
                <span className="font-medium tabular-nums">
                  {formatarMoeda(emp.valor)}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">Devolvido</span>
                <span className="font-medium text-emerald-400 tabular-nums">
                  {formatarMoeda(emp.devolvido)}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">Falta</span>
                <span
                  className={cn(
                    "font-medium tabular-nums",
                    emp.falta > 0 && emp.status === "pendente"
                      ? "text-amber-300"
                      : "text-muted-foreground",
                  )}
                >
                  {formatarMoeda(emp.falta)}
                </span>
              </div>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${pct}%` }}
              />
            </div>

            {previstas.map((m) => (
              <p
                key={m.id}
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
              >
                <CalendarClockIcon className="size-3.5 text-sky-300" />
                {ehEntrada(m.natureza)
                  ? "Recebimento"
                  : "Pagamento"} previsto: {formatarMoeda(m.valor)} em{" "}
                {dataCurta(m.data)}
              </p>
            ))}
            <ObservacaoEmprestimo emp={emp} />
        <LembretesDoItem
          vinculo={{ emprestimo_id: emp.id }}
          tituloPadrao={`Acerto: ${emp.devedor} deve ${formatarMoeda(emp.falta || emp.valor)} para ${emp.credor}`}
          corpoPadrao={emp.observacao ?? emp.descricao}
          url="/acerto"
          dataBase={previstas[0]?.data}
        />

            {/* Rastro: registros ligados */}
            {emp.movimentos.length > 0 && (
              <ul className="grid min-w-0 gap-1 border-t pt-2">
                {emp.movimentos.map((m) => {
                  const ent = ehEntrada(m.natureza);
                  return (
                    <li
                      key={m.id}
                      className="flex min-w-0 items-start gap-2 text-xs"
                    >
                      <span
                        className={cn(
                          "mt-0.5 shrink-0 rounded px-1 text-[10px] font-medium",
                          m.emprestimo_papel === "devolucao"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-sky-500/15 text-sky-300",
                        )}
                      >
                        {m.emprestimo_papel === "devolucao"
                          ? "devolução"
                          : "origem"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block leading-snug break-words">
                          {nomeDe(m)}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {dataCurta(m.data)}
                          {m.hora && ` ${formatarHora(m.hora)}`} ·{" "}
                          {conta(m.conta_id)}
                          {m.categoria && ` · ${m.categoria.nome}`}
                          {m.status === "pendente" && " · previsto"}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 font-medium tabular-nums",
                          ent ? "text-emerald-400" : "text-rose-400",
                        )}
                      >
                        {ent ? "+" : "−"}
                        {formatarMoeda(m.valor)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="size-6 shrink-0"
                        aria-label="Desvincular"
                        title="Desvincular (o registro continua no app)"
                        onClick={() =>
                          void acao(
                            () =>
                              desvincularRegistro(m.id).then(() =>
                                atualizarQuitacao(emp.id),
                              ),
                            "Registro desvinculado",
                            [
                              `${nomeDe(m)} (${formatarMoeda(m.valor)}) continua no app`,
                            ],
                          )
                        }
                      >
                        <UnlinkIcon />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}

            {emp.status === "pendente" && (
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" onClick={onDevolver}>
                  Registrar devolução
                </Button>
                <Button size="sm" variant="outline" onClick={onVincular}>
                  <Link2Icon /> Vincular registro
                </Button>
                {previstas.length === 0 && (
                  <Button size="sm" variant="outline" onClick={onPrever}>
                    <CalendarClockIcon /> Lançar quando{" "}
                    {emp.credor_conta_id ? "vai voltar" : "vou pagar"}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
