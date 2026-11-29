-- MyMoney: tabelas principais

create table public.contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'corrente' check (tipo in ('corrente', 'poupanca', 'dinheiro', 'investimento')),
  saldo_inicial numeric(14,2) not null default 0,
  data_saldo_inicial date not null default current_date,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.cartoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  bandeira text,
  final_cartao text check (final_cartao ~ '^[0-9]{4}$'),
  dia_fechamento smallint not null check (dia_fechamento between 1 and 31),
  dia_vencimento smallint not null check (dia_vencimento between 1 and 31),
  limite numeric(14,2),
  conta_pagamento_id uuid references public.contas(id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null check (tipo in ('receita', 'despesa')),
  cor text,
  icone text,
  categoria_pai_id uuid references public.categorias(id) on delete set null,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (nome, tipo)
);

-- competencia = primeiro dia do mês em que a fatura FECHA
create table public.faturas (
  id uuid primary key default gen_random_uuid(),
  cartao_id uuid not null references public.cartoes(id) on delete cascade,
  competencia date not null check (extract(day from competencia) = 1),
  data_fechamento date not null,
  data_vencimento date not null,
  status text not null default 'aberta' check (status in ('aberta', 'fechada', 'paga')),
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (cartao_id, competencia)
);

create table public.parcelamentos (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  cartao_id uuid references public.cartoes(id) on delete set null,
  data_compra date not null,
  valor_total numeric(14,2) not null check (valor_total > 0),
  qtd_parcelas smallint not null check (qtd_parcelas between 2 and 72),
  criado_em timestamptz not null default now()
);

create table public.importacoes (
  id uuid primary key default gen_random_uuid(),
  origem text not null check (origem in ('pdf', 'csv', 'ofx', 'manual')),
  arquivo_nome text,
  cartao_id uuid references public.cartoes(id) on delete set null,
  fatura_id uuid references public.faturas(id) on delete set null,
  status text not null default 'pendente' check (status in ('pendente', 'processada', 'erro')),
  dados_brutos jsonb,
  criado_em timestamptz not null default now()
);

-- Toda movimentação: lançamentos da conta e itens de fatura do cartão.
-- natureza:
--   receita / despesa  -> entrada ou saída (na conta ou compra no cartão)
--   estorno            -> crédito no cartão, ligado à compra original (transacao_origem_id)
--   pagamento_fatura   -> saída da conta que quita uma fatura (fatura_paga_id)
--   ajuste             -> correção de saldo
create table public.transacoes (
  id uuid primary key default gen_random_uuid(),
  natureza text not null check (natureza in ('receita', 'despesa', 'estorno', 'pagamento_fatura', 'ajuste')),
  descricao text not null,
  valor numeric(14,2) not null check (valor > 0),
  data date not null,
  data_processamento date,
  data_vencimento date,
  status text not null default 'pendente' check (status in ('pago', 'pendente')),
  conta_id uuid references public.contas(id) on delete restrict,
  cartao_id uuid references public.cartoes(id) on delete restrict,
  fatura_id uuid references public.faturas(id) on delete set null,
  fatura_manual boolean not null default false,
  fatura_paga_id uuid references public.faturas(id) on delete set null,
  categoria_id uuid references public.categorias(id) on delete set null,
  entidade text not null default 'pessoal' check (entidade in ('pessoal', 'empresa')),
  reembolsavel boolean not null default false,
  reembolsado_em date,
  parcelamento_id uuid references public.parcelamentos(id) on delete cascade,
  parcela_numero smallint,
  parcela_total smallint,
  transacao_origem_id uuid references public.transacoes(id) on delete set null,
  importacao_id uuid references public.importacoes(id) on delete set null,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint transacao_conta_ou_cartao check (num_nonnulls(conta_id, cartao_id) = 1),
  constraint fatura_somente_com_cartao check (fatura_id is null or cartao_id is not null),
  constraint pagamento_fatura_consistente check (
    natureza <> 'pagamento_fatura' or (conta_id is not null and fatura_paga_id is not null)
  ),
  constraint estorno_no_cartao check (natureza <> 'estorno' or cartao_id is not null),
  constraint parcela_consistente check (
    (parcela_numero is null and parcela_total is null)
    or (parcela_total >= 1 and parcela_numero between 1 and parcela_total)
  )
);

create index transacoes_data_idx on public.transacoes (data);
create index transacoes_conta_idx on public.transacoes (conta_id);
create index transacoes_cartao_idx on public.transacoes (cartao_id);
create index transacoes_fatura_idx on public.transacoes (fatura_id);
create index transacoes_fatura_paga_idx on public.transacoes (fatura_paga_id);
create index transacoes_categoria_idx on public.transacoes (categoria_id);
create index transacoes_parcelamento_idx on public.transacoes (parcelamento_id);
create index transacoes_origem_idx on public.transacoes (transacao_origem_id);

-- Histórico de alterações (substitui as colunas dt_alteracao / valor_anterior do app antigo)
create table public.historico_alteracoes (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id uuid not null,
  operacao text not null check (operacao in ('UPDATE', 'DELETE')),
  antes jsonb,
  depois jsonb,
  campos_alterados text[],
  criado_em timestamptz not null default now()
);

create index historico_registro_idx on public.historico_alteracoes (tabela, registro_id, criado_em desc);
