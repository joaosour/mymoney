-- Brick: fotos anexadas a um interessado (print da conversa, para a pessoa lembrar quem é).
-- Os arquivos ficam no bucket "fotos" (o mesmo das fotos dos produtos), na pasta interessados/.
-- Pode rodar mais de uma vez. Não apaga dados.
create table if not exists public.brick_interessado_fotos (
  id uuid primary key default gen_random_uuid(),
  interessado_id bigint not null references public.brick_interessados (id) on delete cascade,
  url text not null,
  path text,
  criado_em timestamptz not null default now()
);
create index if not exists brick_interessado_fotos_interessado_idx on public.brick_interessado_fotos (interessado_id);

-- Acesso: mesmo padrão das outras tabelas do Brick (app sem login)
alter table public.brick_interessado_fotos enable row level security;
drop policy if exists acesso_sem_login on public.brick_interessado_fotos;
create policy acesso_sem_login on public.brick_interessado_fotos for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.brick_interessado_fotos to anon, authenticated;

notify pgrst, 'reload schema';
