-- Extrato de contas: transferências, etiquetas (ex.: iPhone), ids do banco,
-- cadastro de bancos e configurações gerais.

-- 1. Transferências entre contas próprias (não são receita nem despesa)
alter table public.transacoes drop constraint if exists transacoes_natureza_check;
alter table public.transacoes add constraint transacoes_natureza_check check (
  natureza in ('receita', 'despesa', 'estorno', 'pagamento_fatura', 'ajuste', 'transferencia_entrada', 'transferencia_saida')
);

-- 2. Etiquetas livres (ex.: 'iPhone') e identificador da transação no banco (evita importar duas vezes)
alter table public.transacoes add column if not exists etiquetas text[] not null default '{}';
alter table public.transacoes add column if not exists id_externo text;
create unique index if not exists transacoes_conta_id_externo_uidx
  on public.transacoes (conta_id, id_externo) where id_externo is not null;
create index if not exists transacoes_etiquetas_idx on public.transacoes using gin (etiquetas);

-- 3. Uso padrão da conta (ex.: Mercado Pago mais profissional) e conta da importação
alter table public.contas add column if not exists entidade_padrao text not null default 'pessoal'
  check (entidade_padrao in ('pessoal', 'empresa'));
alter table public.importacoes add column if not exists conta_id uuid references public.contas(id) on delete set null;

-- 4. Cadastro de bancos
create table if not exists public.bancos (
  id text primary key,
  nome text not null,
  cor text not null default '#3F3F46',
  cor_texto text not null default '#FFFFFF',
  sigla text not null,
  criado_em timestamptz not null default now()
);
insert into public.bancos (id, nome, cor, cor_texto, sigla) values
  ('nubank', 'Nubank', '#820AD1', '#FFFFFF', 'nu'),
  ('mercadopago', 'Mercado Pago', '#00B1EA', '#FFFFFF', 'mp'),
  ('santander', 'Santander', '#EC0000', '#FFFFFF', 'S'),
  ('bradesco', 'Bradesco', '#CC092F', '#FFFFFF', 'b'),
  ('itau', 'Itaú', '#EC7000', '#FFFFFF', 'itaú'),
  ('inter', 'Inter', '#FF7A00', '#FFFFFF', 'in'),
  ('c6', 'C6 Bank', '#242424', '#FFFFFF', 'C6'),
  ('bb', 'Banco do Brasil', '#FCFC30', '#003DA5', 'BB'),
  ('caixa', 'Caixa', '#005CA9', '#FFFFFF', 'CX'),
  ('outro', 'Outro', '#3F3F46', '#FFFFFF', '?')
on conflict (id) do nothing;

-- 5. Configurações gerais (chave/valor)
create table if not exists public.configuracoes (
  chave text primary key,
  valor jsonb,
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes (chave, valor) values
  ('data_inicio', '"2026-10-01"'),
  ('titular', 'null')
on conflict (chave) do nothing;

-- 6. Acesso pela chave pública (mesmo padrão das outras tabelas)
alter table public.bancos enable row level security;
alter table public.configuracoes enable row level security;
drop policy if exists acesso_sem_login on public.bancos;
drop policy if exists acesso_sem_login on public.configuracoes;
create policy acesso_sem_login on public.bancos for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.configuracoes for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.bancos, public.configuracoes to anon, authenticated;

notify pgrst, 'reload schema';
