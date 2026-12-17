// Configurações: posição da barra Cancelar/Salvar dos formulários e o que vem preenchido na
// "Transação da venda" do Brick (o formulário que abre depois de registrar uma venda).
import { useState } from "react"

import { BancoLogo } from "@/components/BancoLogo"
import { CampoCategoria, CampoEntidade, CampoEtiquetas } from "@/components/campos"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { VENDA_TRANSACAO_PADRAO, useConfiguracoes, useSalvarConfiguracao, type ConfigVendaTransacao } from "@/lib/api-extrato"
import { useContas } from "@/lib/api-lancamentos"
import { gravarConfigColar, useConfigColar } from "@/lib/colar"
import { gravarAtalhoConfig, useAtalhoConfig } from "@/lib/configArea"
import { gravarConfigImportar, useConfigImportar } from "@/lib/importarConfig"
import { gravarPreferencia } from "@/lib/preferencias"
import { aplicarPosicaoAcoes, CHAVE_ACOES_TECLADO, CHAVE_POSICAO_ACOES, lerEsconderComTeclado, lerPosicaoAcoes, type PosicaoAcoes } from "@/lib/rolagem"
import { cn } from "@/lib/utils"

const chip = (ativo: boolean) => cn("rounded-lg border px-2.5 py-1.5 text-xs font-medium text-muted-foreground", ativo && "border-primary bg-primary text-primary-foreground")

export function PosicaoAcoesConfig() {
  const [pos, setPos] = useState<PosicaoAcoes>(() => lerPosicaoAcoes())
  const [esconder, setEsconder] = useState(() => lerEsconderComTeclado())
  const escolher = (p: PosicaoAcoes) => {
    setPos(p)
    gravarPreferencia(CHAVE_POSICAO_ACOES, p === "flutuante" ? null : p)
    aplicarPosicaoAcoes(p, esconder)
  }
  const mudarEsconder = (v: boolean) => {
    setEsconder(v)
    gravarPreferencia(CHAVE_ACOES_TECLADO, v ? "esconder" : null)
    aplicarPosicaoAcoes(pos, v)
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-1">
        <button type="button" className={chip(pos === "flutuante")} onClick={() => escolher("flutuante")}>
          Flutuante (acima do teclado)
        </button>
        <button type="button" className={chip(pos === "no-fim")} onClick={() => escolher("no-fim")}>
          No fim do formulário
        </button>
      </div>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Só com o teclado fechado
          <span className="block text-[11px] text-muted-foreground">Enquanto digita, a barra some e sobra mais espaço. Feche o teclado para ver Cancelar/Salvar.</span>
        </span>
        <Switch checked={esconder} onCheckedChange={mudarEsconder} />
      </label>
    </div>
  )
}

export function VendaTransacaoConfig() {
  const config = useConfiguracoes()
  const salvar = useSalvarConfiguracao()
  const contas = useContas()
  const cfg: ConfigVendaTransacao = { ...VENDA_TRANSACAO_PADRAO, ...(config.data?.vendaTransacao ?? {}) }
  const [descricao, setDescricao] = useState(cfg.descricao)
  const mudar = (m: Partial<ConfigVendaTransacao>) => salvar.mutate({ chave: "venda_transacao", valor: { ...cfg, ...m } })

  return (
    <div className="grid gap-4">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Perguntar depois de registrar uma venda
          <span className="block text-[11px] text-muted-foreground">“Lançar a transação da venda?” Também dá para lançar depois, pela lista de Vendas.</span>
        </span>
        <Switch checked={cfg.perguntar} onCheckedChange={(v) => mudar({ perguntar: v })} />
      </label>

      <div className="grid gap-1.5">
        <Label className="text-xs">Conta padrão</Label>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={chip(!cfg.contaId)} onClick={() => mudar({ contaId: null })}>
            Automática (Mercado Pago)
          </button>
          {(contas.data ?? []).map((c) => (
            <button key={c.id} type="button" className={cn(chip(cfg.contaId === c.id), "flex items-center gap-1.5")} onClick={() => mudar({ contaId: c.id })}>
              <BancoLogo banco={c.banco} de={c.id} tamanho="sm" className="size-4" /> {c.nome}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label className="text-xs">Hora: quantos minutos antes de agora</Label>
        <div className="flex flex-wrap gap-1">
          {[0, 15, 30, 45, 60, 90].map((m) => (
            <button key={m} type="button" className={chip(cfg.minutosAntes === m)} onClick={() => mudar({ minutosAntes: m })}>
              {m === 0 ? "Agora" : `${m} min`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label className="text-xs" htmlFor="cfg-vt-desc">
          Descrição
        </Label>
        <Input
          id="cfg-vt-desc"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          onBlur={() => descricao.trim() && descricao !== cfg.descricao && mudar({ descricao: descricao.trim() })}
          autoComplete="off"
        />
        <p className="text-[11px] text-muted-foreground">Use {"{produto}"}, {"{comprador}"} e {"{valor}"} para preencher com os dados da venda.</p>
      </div>

      <div className="grid gap-1.5">
        <Label className="text-xs">O dinheiro já caiu? (já vem marcado)</Label>
        <div className="flex flex-wrap gap-1">
          {(
            [
              [null, "Sempre perguntar"],
              ["pago", "Concluído"],
              ["pendente", "Previsto"],
            ] as [ConfigVendaTransacao["situacao"], string][]
          ).map(([v, r]) => (
            <button key={String(v)} type="button" className={chip(cfg.situacao === v)} onClick={() => mudar({ situacao: v })}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Previsto vai para o próximo dia útil
          <span className="block text-[11px] text-muted-foreground">Cartão costuma cair só no dia útil seguinte.</span>
        </span>
        <Switch checked={cfg.previstoProximoDiaUtil} onCheckedChange={(v) => mudar({ previstoProximoDiaUtil: v })} />
      </label>

      <div className="grid gap-1.5">
        <Label className="text-xs">De quem</Label>
        <CampoEntidade valor={cfg.entidade} onChange={(v) => mudar({ entidade: v })} />
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">Categoria</Label>
        <CampoCategoria tipo="receita" valor={cfg.categoriaId} onChange={(v) => mudar({ categoriaId: v })} />
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">Etiquetas</Label>
        <CampoEtiquetas valor={cfg.etiquetas} onChange={(v) => mudar({ etiquetas: v })} />
      </div>
    </div>
  )
}

/** Botões de colar nos campos de texto dos formulários */
export function ColarConfig() {
  const cfg = useConfigColar()
  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Botão “Colar” ao tocar no campo
          <span className="block text-[11px] text-muted-foreground">Aparece logo acima do campo que você tocou, sem mexer no formulário. Some ao sair do campo.</span>
        </span>
        <Switch checked={cfg.flutuante} onCheckedChange={(v) => gravarConfigColar({ ...cfg, flutuante: v })} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Ícone de colar fixo dentro do campo
          <span className="block text-[11px] text-muted-foreground">Na ponta direita de cada campo de texto, por dentro (o campo não muda de tamanho). Um toque já cola.</span>
        </span>
        <Switch checked={cfg.fixo} onCheckedChange={(v) => gravarConfigColar({ ...cfg, fixo: v })} />
      </label>
      <p className="text-[11px] text-muted-foreground">
        Se o campo já tem texto, o que foi copiado entra depois dele, com um espaço. Campos de valor são substituídos. No iPhone, o aparelho pode pedir
        para você tocar em “Colar” para permitir.
      </p>
    </div>
  )
}

/** Engrenagem nas telas que têm personalização */
/** Importação de arquivo: o que já parece lançado vem desmarcado (ver lib/importarConfig) */
export function ImportarConfig() {
  const cfg = useConfigImportar()
  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Desmarcar o que já parece lançado
          <span className="block text-[11px] text-muted-foreground">
            Movimento do arquivo com o mesmo valor e a mesma data de um registro que você já lançou (mesmo com outro nome) vem desmarcado, para não
            duplicar. O registro parecido aparece embaixo dele e dá para marcar de volta.
          </span>
        </span>
        <Switch checked={cfg.desmarcarParecidos} onCheckedChange={(v) => gravarConfigImportar({ ...cfg, desmarcarParecidos: v })} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          Mostrar parecidos com 1 dia de diferença
          <span className="block text-[11px] text-muted-foreground">
            Mesmo valor, mas no dia anterior ou seguinte: aparece em letra pequena, só como aviso (continua marcado para importar).
          </span>
        </span>
        <Switch checked={cfg.mostrarProximos} onCheckedChange={(v) => gravarConfigImportar({ ...cfg, mostrarProximos: v })} />
      </label>
      <div className="grid gap-2">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Desmarcar o que entrou e saiu (0 a 0)
            <span className="block text-[11px] text-muted-foreground">
              Uma entrada e uma saída do mesmo valor (ex.: +R$ 850 e −R$ 850) que não estão no app: o dinheiro só passou pela conta. As duas vêm
              desmarcadas, com o motivo na linha, e dá para marcar de volta.
            </span>
          </span>
          <Switch checked={cfg.zeroAZero} onCheckedChange={(v) => gravarConfigImportar({ ...cfg, zeroAZero: v })} />
        </label>
        {cfg.zeroAZero && (
          <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <span className="mr-1">Até</span>
            {[0, 1, 3, 7, 10, 15, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => gravarConfigImportar({ ...cfg, diasZeroAZero: d })}
                className={cn("rounded-full border px-2.5 py-1", cfg.diasZeroAZero === d ? "border-primary bg-primary text-primary-foreground" : "border-dashed")}
              >
                {d === 0 ? "mesmo dia" : `${d} dia${d > 1 ? "s" : ""}`}
              </button>
            ))}
            <span className="ml-1">de diferença (vale na próxima leitura do arquivo)</span>
          </div>
        )}
      </div>
    </div>
  )
}

export function AtalhoConfigConfig() {
  const mostrar = useAtalhoConfig()
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>
        Mostrar o botão de configurações nas áreas
        <span className="block text-[11px] text-muted-foreground">
          Uma engrenagem no topo do Início, Extrato, Lançamentos, Faturas, Brick, Classificar, Recorrências e no “Mais” abre ali mesmo as opções daquela área.
        </span>
      </span>
      <Switch checked={mostrar} onCheckedChange={gravarAtalhoConfig} />
    </label>
  )
}
