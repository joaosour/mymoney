-- Avisos automáticos (resumo do dia, saldos, atrasados, previstos/recorrentes e faturas).
-- Cada aviso enviado vira um lembrete já enviado, com uma "chave" única (ex.: resumo:2026-12-02),
-- assim o mesmo aviso nunca sai duas vezes, mesmo com o agendador rodando a cada minuto.
alter table public.lembretes add column if not exists chave text;
create unique index if not exists lembretes_chave_idx on public.lembretes (chave);
-- manual (criado por você) ou auto (gerado pelas regras em Mais → Notificações)
alter table public.lembretes add column if not exists origem text not null default 'manual' check (origem in ('manual', 'auto'));

notify pgrst, 'reload schema';
