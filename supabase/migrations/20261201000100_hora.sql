-- Horário da transação (opcional). Lançamentos feitos no app guardam a hora em que foram
-- registrados (quando a data é hoje); importações guardam a hora se o arquivo trouxer.
alter table public.transacoes add column if not exists hora time;

notify pgrst, 'reload schema';
