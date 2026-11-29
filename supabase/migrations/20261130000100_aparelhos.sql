-- Mini gestão da empresa: aparelhos (iPhones) comprados e vendidos.
-- Cada aparelho guarda de quem foi comprado (fornecedor ou cliente), como foi pago
-- (pix, cartão...), o custo e, quando vendido, o valor de venda (lucro = venda - custo).
-- Opcionalmente aponta para a transação da compra (pix na conta ou compra no cartão)
-- e para a transação da venda.

create table if not exists public.aparelhos (
  id uuid primary key default gen_random_uuid(),
  modelo text not null,
  imei text,
  origem text not null default 'fornecedor' check (origem in ('fornecedor', 'cliente')),
  contraparte text,
  data_compra date not null,
  custo numeric(12, 2) not null check (custo >= 0),
  forma_compra text not null default 'pix' check (forma_compra in ('pix', 'cartao', 'dinheiro', 'outro')),
  compra_transacao_id uuid references public.transacoes(id) on delete set null,
  status text not null default 'estoque' check (status in ('estoque', 'vendido')),
  data_venda date,
  valor_venda numeric(12, 2) check (valor_venda is null or valor_venda >= 0),
  comprador text,
  venda_transacao_id uuid references public.transacoes(id) on delete set null,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists aparelhos_compra_idx on public.aparelhos (compra_transacao_id);
create index if not exists aparelhos_status_idx on public.aparelhos (status, data_compra desc);

drop trigger if exists trg_aparelhos_atualizado_em on public.aparelhos;
create trigger trg_aparelhos_atualizado_em before update on public.aparelhos
  for each row execute function public.fn_set_atualizado_em();

-- Acesso pela chave pública (mesmo padrão das outras tabelas)
alter table public.aparelhos enable row level security;
drop policy if exists acesso_sem_login on public.aparelhos;
create policy acesso_sem_login on public.aparelhos for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.aparelhos to anon, authenticated;
