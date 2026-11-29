-- MyMoney: acesso pela chave pública (app sem login, por enquanto)
-- RLS fica ligado com uma política liberada; quando houver login, basta trocar as políticas.

alter table public.contas enable row level security;
alter table public.cartoes enable row level security;
alter table public.categorias enable row level security;
alter table public.faturas enable row level security;
alter table public.parcelamentos enable row level security;
alter table public.importacoes enable row level security;
alter table public.transacoes enable row level security;
alter table public.historico_alteracoes enable row level security;

create policy acesso_sem_login on public.contas for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.cartoes for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.categorias for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.faturas for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.parcelamentos for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.importacoes for all to anon, authenticated using (true) with check (true);
create policy acesso_sem_login on public.transacoes for all to anon, authenticated using (true) with check (true);
-- Histórico: o app só lê; quem grava é o trigger
create policy leitura_sem_login on public.historico_alteracoes for select to anon, authenticated using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.contas, public.cartoes, public.categorias, public.faturas,
  public.parcelamentos, public.importacoes, public.transacoes
  to anon, authenticated;
-- O Supabase concede tudo por padrão em tabelas novas; o histórico fica só leitura
revoke insert, update, delete, truncate on public.historico_alteracoes from anon, authenticated;
grant select on public.historico_alteracoes, public.vw_faturas_resumo to anon, authenticated;
grant execute on function public.fn_obter_fatura(uuid, date), public.fn_data_no_mes(date, integer) to anon, authenticated;
