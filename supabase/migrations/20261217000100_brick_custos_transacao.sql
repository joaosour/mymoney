-- Brick: custo adicional (manutenção, peça…) ligado à despesa lançada no extrato. Se a transação for
-- apagada no extrato, o custo continua e só perde a ligação. Pode rodar mais de uma vez.
alter table public.brick_custos_adicionais
  add column if not exists transacao_id uuid references public.transacoes(id) on delete set null;
create index if not exists brick_custos_adicionais_transacao_idx on public.brick_custos_adicionais (transacao_id);

notify pgrst, 'reload schema';
