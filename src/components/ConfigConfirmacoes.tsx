// Configurações: tempos dos avisos, data ao confirmar e o "confirmar previsto" da adição rápida.
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  CONFIRMAR_PREVISTO_PADRAO,
  useConfiguracoes,
  useSalvarConfiguracao,
  type ConfigConfirmarPrevisto,
  type PassoConfirmar,
} from "@/lib/api-extrato"
import { cn } from "@/lib/utils"

const NOMES: Record<PassoConfirmar, string> = {
  valor: "Conferir o valor",
  hora: "Hora",
  data: "Perguntar se a data vira a de hoje",
}
const TODOS: PassoConfirmar[] = ["valor", "hora", "data"]

function useGravar() {
  const salvar = useSalvarConfiguracao()
  return (chave: string, valor: unknown, msg = "Preferência salva") =>
    salvar
      .mutateAsync({ chave, valor })
      .then(() => toast.success(msg))
      .catch((e: Error) => toast.error("Não foi possível salvar", { description: e.message }))
}

function Opcoes<T extends string | number>({ valor, opcoes, onChange }: { valor: T; opcoes: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {opcoes.map(([v, r]) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          className={cn(
            "rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
            valor === v && "border-solid border-primary bg-primary text-primary-foreground",
          )}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

/** Quanto tempo os avisos de "Desfazer" e "Somar no banco" ficam na tela */
export function ConfigTemposAvisos() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  const tempos: [number, string][] = [3, 5, 8, 12, 20, 30].map((s) => [s, `${s} s`])
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <p className="text-sm">Aviso com “Desfazer”</p>
        <Opcoes valor={config.data?.tempoDesfazer ?? 5} opcoes={tempos} onChange={(v) => void gravar("tempo_desfazer", v)} />
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm">Somar lançamentos no saldo do banco (Conferir saldos)</p>
        <Opcoes
          valor={config.data?.somarBanco ?? "automatico"}
          opcoes={[
            ["automatico", "Automático"],
            ["perguntar", "Perguntar"],
            ["nunca", "Nunca"],
          ]}
          onChange={(v) => void gravar("somar_banco", v)}
        />
        <p className="text-[11px] text-muted-foreground">
          Só quando a conta/fatura estava batendo com o banco e o lançamento é concluído até hoje. Automático soma sozinho e mostra “Desfazer”.
        </p>
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm">Aviso “Somar / Subtrair no saldo do banco”</p>
        <Opcoes valor={config.data?.tempoSomar ?? 12} opcoes={tempos} onChange={(v) => void gravar("tempo_somar", v)} />
      </div>
    </div>
  )
}

/** Ao confirmar um previsto (em qualquer tela): o que fazer com a data */
export function ConfigDataAoConfirmar() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  return (
    <div className="grid gap-3">
      <Opcoes
        valor={config.data?.dataAoConfirmar ?? "perguntar"}
        opcoes={[
          ["perguntar", "Perguntar"],
          ["hoje", "Sempre usar hoje"],
          ["manter", "Manter a data"],
        ]}
        onChange={(v) => void gravar("data_ao_confirmar", v)}
      />
      <div className="grid gap-1.5">
        <p className="text-sm">Na pergunta, a opção em destaque</p>
        <Opcoes
          valor={config.data?.destaqueDataConfirmar ?? "hoje"}
          opcoes={[
            ["hoje", "Usar hoje"],
            ["manter", "Manter a data"],
          ]}
          onChange={(v) => void gravar("destaque_data_confirmar", v)}
        />
        <p className="text-xs text-muted-foreground">É a que já vem escolhida. Em Lançamentos, Pendências e notificações a janela de confirmar abre sempre, com a data preenchida conforme estas opções e o campo de hora.</p>
      </div>
    </div>
  )
}

/** Velocidade do texto que passa na faixa de alertas do Início */
export function ConfigVelocidadeLetreiro() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  return (
    <Opcoes
      valor={config.data?.velocidadeLetreiro ?? 60}
      opcoes={[
        [30, "Devagar"],
        [60, "Normal"],
        [100, "Rápido"],
        [150, "Muito rápido"],
      ]}
      onChange={(v) => void gravar("velocidade_letreiro", v)}
    />
  )
}

/** Adição rápida: sugerir previstos e o que pedir ao confirmar um deles (ordem e ligados) */
export function ConfigConfirmarPrevisto() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  const c: ConfigConfirmarPrevisto = config.data?.confirmarPrevisto ?? CONFIRMAR_PREVISTO_PADRAO
  const salvarC = (novo: ConfigConfirmarPrevisto) => void gravar("confirmar_previsto", novo)
  const lista = [...c.passos, ...TODOS.filter((p) => !c.passos.includes(p))]
  const mover = (p: PassoConfirmar, d: number) => {
    const l = [...c.passos]
    const k = l.indexOf(p)
    const j = k + d
    if (k < 0 || j < 0 || j >= l.length) return
    ;[l[k], l[j]] = [l[j], l[k]]
    salvarC({ ...c, passos: l })
  }
  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Sugerir previstos enquanto digito
          <span className="block text-xs text-muted-foreground">Ex.: “sal” mostra o Salário previsto; tocar confirma ele em vez de criar outro.</span>
        </span>
        <Switch checked={c.sugerir} onCheckedChange={(v) => salvarC({ ...c, sugerir: v })} />
      </label>
      <div className="grid gap-1.5">
        <p className="text-sm">Procurar previstos até</p>
        <Opcoes
          valor={c.dias}
          opcoes={[7, 15, 30, 60].map((d) => [d, `${d} dias`] as [number, string])}
          onChange={(v) => salvarC({ ...c, dias: v })}
        />
        <p className="text-xs text-muted-foreground">Para frente e para trás (os atrasados também aparecem).</p>
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm">Etapas ao confirmar um previsto</p>
        <ul className="divide-y rounded-lg border">
          {lista.map((p) => {
            const ligado = c.passos.includes(p)
            const k = c.passos.indexOf(p)
            return (
              <li key={p} className={cn("flex items-center gap-2 px-3 py-1.5 text-sm", !ligado && "text-muted-foreground")}>
                <span className="w-5 text-xs text-muted-foreground tabular-nums">{ligado ? k + 1 : ""}</span>
                <span className="min-w-0 flex-1 break-words">{NOMES[p]}</span>
                {ligado && (
                  <>
                    <Button variant="ghost" size="icon-sm" aria-label="Subir" disabled={k === 0} onClick={() => mover(p, -1)}>
                      <ArrowUpIcon />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Descer" disabled={k === c.passos.length - 1} onClick={() => mover(p, 1)}>
                      <ArrowDownIcon />
                    </Button>
                  </>
                )}
                <Switch
                  checked={ligado}
                  onCheckedChange={(v) => salvarC({ ...c, passos: v ? [...c.passos, p] : c.passos.filter((x) => x !== p) })}
                />
              </li>
            )
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Descrição, tipo, conta, categoria e pessoal/empresa já vêm do previsto. No fim sempre aparece a revisão antes de salvar.
        </p>
      </div>
    </div>
  )
}

/** Ao voltar um confirmado para previsto: data e hora */
export function ConfigVoltarPrevisto() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  const c = config.data?.voltarPrevisto ?? { data: "perguntar", hora: "limpar" }
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <p className="text-sm">Data</p>
        <Opcoes
          valor={c.data}
          opcoes={[
            ["perguntar", "Perguntar"],
            ["voltar", "Voltar para a prevista"],
            ["manter", "Manter a atual"],
          ]}
          onChange={(v) => void gravar("voltar_previsto", { ...c, data: v })}
        />
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm">Hora</p>
        <Opcoes
          valor={c.hora}
          opcoes={[
            ["limpar", "Limpar"],
            ["perguntar", "Perguntar"],
            ["manter", "Manter"],
          ]}
          onChange={(v) => void gravar("voltar_previsto", { ...c, hora: v })}
        />
      </div>
    </div>
  )
}

/** Adição rápida: ordem dos botões da última etapa (o da direita fica em destaque) */
export function ConfigBotoesSalvar() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  return (
    <div className="grid gap-1.5 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
      <p className="text-sm font-medium">Botões de salvar (adição rápida)</p>
      <p className="text-xs text-muted-foreground">Qual fica à direita, perto do polegar e em destaque.</p>
      <Opcoes
        valor={config.data?.botoesSalvar ?? "fechar-direita"}
        opcoes={[
          ["fechar-direita", "Salvar e próximo | Salvar e fechar"],
          ["proximo-direita", "Salvar e fechar | Salvar e próximo"],
        ]}
        onChange={(v) => void gravar("botoes_salvar", v)}
      />
    </div>
  )
}

/** Qual tela abre quando o app é aberto */
export function ConfigTelaInicial() {
  const config = useConfiguracoes()
  const gravar = useGravar()
  return (
    <div className="grid gap-1.5 rounded-xl border bg-card p-4 shadow-sm shadow-black/40">
      <p className="text-sm font-medium">Tela ao abrir o app</p>
      <p className="text-xs text-muted-foreground">Vale ao abrir o app (não muda a navegação depois).</p>
      <Opcoes
        valor={config.data?.telaInicial ?? "/"}
        opcoes={[
          ["/", "Início"],
          ["/lancamentos", "Lançamentos"],
          ["/extrato", "Extrato"],
          ["/faturas", "Faturas"],
          ["/projecao", "Projeção"],
          ["/calendario", "Calendário"],
          ["/acerto", "Acerto de contas"],
          ["ultima", "A última que usei"],
        ]}
        onChange={(v) => void gravar("tela_inicial", v)}
      />
    </div>
  )
}
