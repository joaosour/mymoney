-- Nome personalizado de uma transação. A descrição continua sendo o nome real
-- (como veio na fatura); quando há apelido, a listagem mostra o apelido.
alter table public.transacoes add column if not exists apelido text;

notify pgrst, 'reload schema';
