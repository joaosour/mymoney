-- Recebido junto: vários lançamentos (ex.: duas vendas de iPhone) que entraram ou saíram da
-- conta num movimento só (um Pix de R$ 3.950 para vendas de R$ 2.000 e R$ 1.950). Cada lançamento
-- continua separado; os que têm o mesmo recebimento_id formam o movimento único do banco.
alter table public.transacoes add column if not exists recebimento_id uuid;
create index if not exists transacoes_recebimento_idx on public.transacoes (recebimento_id) where recebimento_id is not null;

notify pgrst, 'reload schema';
