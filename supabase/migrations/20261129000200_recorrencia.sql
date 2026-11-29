-- Lançamentos recorrentes: todos os meses de uma mesma série compartilham o recorrencia_id
alter table public.transacoes add column if not exists recorrencia_id uuid;

create index if not exists transacoes_recorrencia_idx on public.transacoes (recorrencia_id);
create index if not exists transacoes_conta_data_idx on public.transacoes (conta_id, data);
