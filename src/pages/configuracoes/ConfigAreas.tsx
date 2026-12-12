// Configurações de cada área, para a engrenagem das telas (BotaoConfigArea): as mesmas opções de
// Configurações → Preferências, só as daquela área.
import type { ReactNode } from "react"

import { ConfigBotoesSalvar, ConfigDataAoConfirmar, ConfigTelaInicial, ConfigVelocidadeLetreiro, ConfigVoltarPrevisto } from "@/components/ConfigConfirmacoes"
import { ConfigCorModo } from "@/components/ConfigCorModo"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AreaConfig } from "@/lib/configArea"
import { ConfigRecorrencias } from "@/pages/recorrencias/ConfigRecorrencias"
import { ConfigProjecao } from "@/pages/projecao/ConfigProjecao"
import { FormConfigClassificacao } from "@/pages/classificar/ConfigClassificacao"
import { AgrupamentoBrickConfig, OrdemNavegacaoConfig } from "./ConfigBrickENavegacao"
import { DeslizarConfig } from "./ConfigDeslizar"
import { AtalhoConfigConfig, ColarConfig, ImportarConfig, PosicaoAcoesConfig, VendaTransacaoConfig } from "./ConfigFormularios"
import { FecharTecladoConfig, OrdemFiltrosConfig, OrigemRecentesConfig, TempoAplicarConfig } from "./ConfiguracoesPage"

function Bloco({ titulo, descricao, children }: { titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
        {descricao && <p className="text-xs text-muted-foreground">{descricao}</p>}
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  )
}

const deslizar = (pagina: "extrato" | "lancamentos" | "faturas") => (
  <Bloco titulo="Deslizar registros" descricao="Até 4 ações de cada lado. Deslize curto mostra os botões; deslize longo faz a 1ª.">
    <DeslizarConfig paginaInicial={pagina} />
  </Bloco>
)

const formularios = (
  <>
    <Bloco titulo="Botão de colar" descricao="Nos campos de texto dos formulários (compra, venda, aparelho, lançamentos...).">
      <ColarConfig />
    </Bloco>
    <Bloco titulo="Botões Cancelar / Salvar dos formulários">
      <PosicaoAcoesConfig />
    </Bloco>
  </>
)

export function ConfigDaArea({ area }: { area: AreaConfig }) {
  switch (area) {
    case "inicio":
      return (
        <>
          <Bloco titulo="Movimentações recentes">
            <OrigemRecentesConfig />
          </Bloco>
          <Bloco titulo="Faixa de alertas">
            <ConfigVelocidadeLetreiro />
          </Bloco>
          <ConfigTelaInicial />
          <ConfigCorModo />
          <p className="text-[11px] text-muted-foreground">A ordem e o tamanho dos blocos ficam no botão “Organizar” do próprio Início.</p>
        </>
      )
    case "extrato":
      return (
        <>
          <Bloco titulo="Filtros do Extrato" descricao="A ordem em que os filtros aparecem no topo.">
            <OrdemFiltrosConfig />
          </Bloco>
          {deslizar("extrato")}
          <Bloco titulo="Aplicar categoria sozinho">
            <TempoAplicarConfig />
            <FecharTecladoConfig />
          </Bloco>
        </>
      )
    case "lancamentos":
      return (
        <>
          {deslizar("lancamentos")}
          <Bloco titulo="Ao confirmar um previsto">
            <ConfigDataAoConfirmar />
          </Bloco>
          <Bloco titulo="Ao voltar um confirmado para previsto">
            <ConfigVoltarPrevisto />
          </Bloco>
        </>
      )
    case "faturas":
      return deslizar("faturas")
    case "brick":
      return (
        <>
          <Bloco titulo="Agrupamento das listas">
            <AgrupamentoBrickConfig />
          </Bloco>
          <Bloco titulo="Transação da venda" descricao="O que já vem preenchido ao lançar o recebimento de uma venda.">
            <VendaTransacaoConfig />
          </Bloco>
          {formularios}
          <p className="text-[11px] text-muted-foreground">A ordem dos blocos do Painel fica no botão “Organizar o painel”.</p>
        </>
      )
    case "classificar":
      return (
        <Bloco titulo="Modo de classificação">
          <FormConfigClassificacao />
        </Bloco>
      )
    case "navegacao":
      return (
        <>
          <Bloco titulo="Ordem e nomes dos botões">
            <OrdemNavegacaoConfig />
          </Bloco>
          <Bloco titulo="Atalho de configurações">
            <AtalhoConfigConfig />
          </Bloco>
        </>
      )
    case "importar":
      return (
        <Bloco titulo="Importar arquivo" descricao="Extrato em OFX, CSV ou PDF: o que fazer com o que já está lançado.">
          <ImportarConfig />
        </Bloco>
      )
    case "projecao":
      return <ConfigProjecao />
    case "recorrencias":
      return <ConfigRecorrencias />
    case "formularios":
      return (
        <>
          {formularios}
          <ConfigBotoesSalvar />
        </>
      )
  }
}
