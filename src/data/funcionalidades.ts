// O que o app já faz, por área. Atualizar junto com cada funcionalidade nova.
export type AreaFuncionalidades = { area: string; rota?: string; itens: string[] }

export const FUNCIONALIDADES: AreaFuncionalidades[] = [
  {
    area: "Geral",
    itens: [
      "Modo do app Tudo / Só pessoal / Só empresa, na faixa do topo de todas as telas (empresa = marcado como Empresa ou iPhone)",
      "Funciona como app no iPhone (PWA): ícone, tela cheia e áreas do relógio e da barra de baixo respeitadas",
      "Cabeçalho e filtros fixos ao rolar; tocar de novo na aba atual volta ao topo",
      "Telas de detalhe travadas para leitura: toque na faixa ou dê dois toques para editar",
      "Nome personalizado em qualquer registro, guardando o nome original",
      "Selecionar vários registros e mudar categoria, pessoal/empresa ou etiqueta iPhone de uma vez",
      "Avisos no topo que somem ao tocar; confirmação antes de descartar o que não foi salvo",
      "Desfazer por alguns segundos depois de editar ou excluir; tela Atividade recente com adicionados, alterados e excluídos",
      "Indicador de carregamento no topo; modais saem de baixo da tela no celular",
      "Logos reais de lojas e bancos (iFood, 99, RecargaPay, Apple...) reconhecidos pela descrição; escolher outro logo vale para os próximos registros",
      "Ícone por categoria (galeria) quando não há logo",
      "Adição rápida (conta e cartão): um campo por vez, Enter avança, revisão, salva em segundo plano e guarda o que falhar; passos configuráveis; o teclado fica aberto do começo ao fim",
      "Barra de navegação sempre presa na base; tela embaçada enquanto carrega",
      "Pendências: aviso ao abrir o app (depois da adição rápida, se ela abrir junto), faixa no Início e tela para pagar, ajustar valor ou adiar (data única ou proporcional); lembrar mais tarde com horário e cancelamento",
      "Conferir saldos: informe o saldo que aparece no banco (contas) e o total das faturas; o app mostra lado a lado com o calculado e a diferença, e pergunta se soma cada novo lançamento no valor do banco; no Extrato, uma linha fina mostra o saldo do banco e a diferença",
      "Faixa no topo do Início: pendências piscando com borda animada, ou “Tudo certo!” em verde",
    ],
  },
  {
    area: "Início",
    rota: "/",
    itens: [
      "Saldo de hoje, saldo previsto no fim do mês, gastos do mês e empresa (ou receitas no modo Pessoal)",
      "Cada indicador abre uma tela explicando o cálculo e listando as transações envolvidas",
      "Saldo por conta (ex.: Nubank pessoal e Mercado Pago profissional)",
      "Alerta com o primeiro dia em que o saldo fica negativo e lançamentos previstos atrasados",
      "Gráfico de entradas e saídas por mês e rosca de gastos por categoria, com valores",
      "Cartões com a fatura aberta e uso do limite; tocar abre a fatura daquele cartão",
      "Seção iPhone: compras no cartão e no Pix, por cartão, faturas a pagar com vencimento e gráfico por mês",
      "Próximos 10 dias e movimentações recentes com paginação",
      "Opção de abrir o formulário de lançamento junto com o app",
      "Tela organizável: ordem, tamanho (inteira/metade) e blocos ocultos, salvos nas configurações",
    ],
  },
  {
    area: "Lançamentos",
    rota: "/lancamentos",
    itens: [
      "Receitas e despesas por conta, do mais recente ao mais antigo, com totais do mês",
      "Vários lançamentos de uma vez (lista) antes de salvar",
      "Previsto ou confirmado, com destaque para os atrasados",
      "Recorrência mensal por quantidade de meses ou até uma data",
      "Transferências entre contas próprias (não contam como receita ou despesa)",
      "Pagamento de faturas de cartão a partir da conta",
    ],
  },
  {
    area: "Extrato",
    rota: "/extrato",
    itens: [
      "Importação de extratos Nubank (CSV e PDF) e Mercado Pago (PDF), com conferência de saldo",
      "Detecção de duplicados, conciliação com previstos e pagamentos de fatura",
      "Etiqueta iPhone automática e transferências entre contas próprias reconhecidas",
      "Filtros por conta, mês, tipo, busca e iPhone; saldo dia a dia",
    ],
  },
  {
    area: "Faturas",
    rota: "/faturas",
    itens: [
      "Cartões como abas, com logo do banco",
      "Compras à vista, parceladas (valor da parcela ou total, parcelas ajustáveis) e recorrentes",
      "Compras em lote, com troca de cartão no formulário sem perder o preenchido",
      "Valor negativo (crédito), estornos e mover compra para a fatura anterior ou seguinte",
      "Ajustar parcelas depois de salvas: quantidade e valor de cada parcela",
      "Importação de faturas Nubank (CSV), Santander e Bradesco (PDF) com análise de acerto",
      "Vencimento editável só no mês escolhido (ex.: próximo dia útil)",
      "Fatura paga ou não, com Pagar (cria o lançamento) ou Vincular um pagamento do extrato",
      "Situação com cores (em aberto, fechada, vencida, paga); diferença de centavos conta como quitada, com opção de lançar o crédito na fatura seguinte",
      "Lembra o cartão, o mês e a posição; ao abrir um cartão mostra a fatura que precisa de atenção",
    ],
  },
  {
    area: "Projeção",
    rota: "/projecao",
    itens: [
      "Saldo dia a dia por conta ou somado, a partir do saldo informado (vale para trás e para frente)",
      "Só confirmados, dias sem movimento, ocultar iPhone das faturas ou ver só iPhone",
      "Cada movimento abre o detalhe; faturas abrem a tela de faturas no cartão e mês certos",
    ],
  },
  {
    area: "Calendário",
    rota: "/calendario",
    itens: ["Mês com marcadores de entrada, saída, cartão e vencimento de fatura", "Visão dia a dia e lista do mês"],
  },
  {
    area: "Classificar despesas",
    rota: "/classificar",
    itens: [
      "Uma despesa por vez com setas para ir e voltar (salvando ao trocar)",
      "Categorias e subcategorias por toque, as mais usadas primeiro",
      "Campos e fila configuráveis (padrão: nome, categoria e observação)",
      "Modo lista para marcar várias e mudar a categoria de uma vez",
    ],
  },
  {
    area: "Empresa (iPhones)",
    rota: "/empresa",
    itens: [
      "Aparelhos com origem (fornecedor ou cliente), forma de pagamento, custo, venda e lucro",
      "Compras com iPhone ainda sem aparelho, para cadastrar com um toque",
      "Investido, em estoque, vendido e lucro com margem",
    ],
  },
  {
    area: "Recorrências",
    rota: "/recorrencias",
    itens: ["Assinaturas e contas fixas com próximas ocorrências", "Cancelar tudo, daqui para frente ou um intervalo de meses"],
  },
  {
    area: "Configurações",
    rota: "/configuracoes",
    itens: [
      "Contas (saldo informado e uso pessoal/empresa), cartões e bancos",
      "Categorias e subcategorias (ex.: Alimentação › Feira), arquivar e reorganizar",
      "Busca e criação de categoria na hora; nomes sem duplicar (ignora maiúsculas e acentos); unificar categorias",
      "Preferências: modo do app, abrir lançamento ao abrir o app e modo de classificação",
      "Perfil: titular e data de início do app",
    ],
  },
]
