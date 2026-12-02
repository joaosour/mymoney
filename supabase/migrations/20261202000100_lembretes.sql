-- Lembretes com notificação no celular (push), ligados a uma transação, fatura ou empréstimo.
-- O envio é feito pela função /api/enviar-lembretes (Vercel), chamada a cada minuto pelo
-- agendador do Supabase (pg_cron) — veja supabase/agendar_lembretes.sql.

create table if not exists public.lembretes (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  corpo text,
  quando timestamptz not null,
  -- Tela que abre ao tocar na notificação (ex.: /faturas?cartao=...)
  url text,
  transacao_id uuid references public.transacoes(id) on delete cascade,
  fatura_id uuid references public.faturas(id) on delete cascade,
  emprestimo_id uuid references public.emprestimos(id) on delete cascade,
  enviado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists lembretes_pendentes_idx on public.lembretes (quando) where enviado_em is null;

-- Aparelhos que aceitaram receber notificações (inscrição do navegador / app instalado)
create table if not exists public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em timestamptz not null default now()
);

-- Acesso pela chave pública (mesmo padrão das outras tabelas)
alter table public.lembretes enable row level security;
drop policy if exists acesso_sem_login on public.lembretes;
create policy acesso_sem_login on public.lembretes for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.lembretes to anon, authenticated;

alter table public.push_inscricoes enable row level security;
drop policy if exists acesso_sem_login on public.push_inscricoes;
create policy acesso_sem_login on public.push_inscricoes for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.push_inscricoes to anon, authenticated;

notify pgrst, 'reload schema';
