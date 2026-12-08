-- Brick / Interessados: a bateria desejada passa a ser texto ("85%" exato ou "90%+" faixa).
-- Pode rodar mais de uma vez. Não apaga dados: o número que já estava vira "N%+".
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'brick_interessados' and column_name = 'bateria_min'
  ) then
    alter table public.brick_interessados drop constraint if exists brick_interessados_bateria_min_check;
    alter table public.brick_interessados alter column bateria_min type text using (case when bateria_min is null then null else bateria_min::text || '%+' end);
    alter table public.brick_interessados rename column bateria_min to bateria;
  end if;
end $$;

-- Caso a tabela tenha sido criada sem a coluna
alter table public.brick_interessados add column if not exists bateria text;
comment on column public.brick_interessados.bateria is 'Bateria desejada: "85%" (exata) ou "90%+" (dessa faixa para cima); null = qualquer';

notify pgrst, 'reload schema';
